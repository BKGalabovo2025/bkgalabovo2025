"use server";
import "server-only";

import crypto from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { ensureAdmin } from "@/lib/auth-utils";
import { getAdminDb } from "@/lib/firebase-admin";
import { checkRateLimit } from "@/lib/rate-limit";
import { serverCache } from "@/lib/server-cache";
import type { PublicTripSignDataDTO } from "@/types/business-trip.types";

interface ActionResponse<T = unknown> {
  success: boolean;
  message?: string;
  error?: string;
  data?: T;
}

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SIGNATURE_DATA_URL_REGEX = /^data:image\/(png|jpeg|webp);base64,/;

function isValidSignatureDataUrl(sig: unknown): sig is string {
  return (
    typeof sig === "string" &&
    SIGNATURE_DATA_URL_REGEX.test(sig) &&
    sig.length <= 1_500_000
  );
}

function isTokenExpired(expiresAt: unknown): boolean {
  if (typeof expiresAt !== "string" || !expiresAt) return false;
  const ts = Date.parse(expiresAt);
  return !Number.isNaN(ts) && ts < Date.now();
}

/**
 * Gets or creates a unique signing token for a trip participant (athlete).
 */
export async function getOrCreateTripSigningTokenAction(input: {
  tripId: string;
  memberId: string;
  memberName: string;
  siteId?: string;
  role?: string;
}): Promise<ActionResponse<{ token: string }>> {
  try {
    await ensureAdmin();
    if (!input.tripId || !input.memberId) {
      return {
        success: false,
        error: "Липсват задължителни параметри (tripId, memberId).",
      };
    }

    const adminDb = getAdminDb();
    const tripRef = adminDb.collection("business_trips").doc(input.tripId);
    const tripSnap = await tripRef.get();

    if (!tripSnap.exists) {
      return { success: false, error: "Командировката не беше намерена." };
    }

    const tripData = tripSnap.data() || {};
    const existingEntry = tripData.signingTokens?.[input.memberId];

    if (existingEntry?.token) {
      // Verify token doc exists in trip_signing_tokens
      const existingTokenDoc = await adminDb
        .collection("trip_signing_tokens")
        .doc(existingEntry.token)
        .get();

      if (
        existingTokenDoc.exists &&
        !isTokenExpired(existingTokenDoc.data()?.expiresAt)
      ) {
        return {
          success: true,
          data: { token: existingEntry.token },
        };
      }
    }

    // Generate new secure UUID token
    const token = crypto.randomUUID();
    const nowDate = new Date();
    const now = nowDate.toISOString();
    const expiresAt = new Date(nowDate.getTime() + TOKEN_TTL_MS).toISOString();
    const siteId = input.siteId || tripData.siteId || "bkgalabovo";

    await adminDb
      .collection("trip_signing_tokens")
      .doc(token)
      .set({
        token,
        tripId: input.tripId,
        memberId: input.memberId,
        memberName: input.memberName,
        role: input.role || "Състезател",
        siteId,
        createdAt: now,
        expiresAt,
      });

    await tripRef.update({
      [`signingTokens.${input.memberId}`]: {
        token,
        memberId: input.memberId,
        memberName: input.memberName,
        role: input.role || "Състезател",
        createdAt: now,
      },
      updatedAt: now,
    });

    return {
      success: true,
      data: { token },
    };
  } catch (error) {
    console.error("Error in getOrCreateTripSigningTokenAction:", error);
    return {
      success: false,
      error: "Грешка при генериране на линк за подписване.",
    };
  }
}

/**
 * Gets or creates a profile-wide signing token for a member so they can sign once
 * via a public link and automatically apply their signature to all past & future trips.
 */
export async function getOrCreateMemberTripSigningTokenAction(input: {
  memberId: string;
  memberName?: string;
  siteId?: string;
}): Promise<ActionResponse<{ token: string }>> {
  try {
    await ensureAdmin();
    if (!input.memberId) {
      return {
        success: false,
        error: "Липсва идентификатор на състезателя.",
      };
    }

    const adminDb = getAdminDb();
    const memberRef = adminDb.collection("members").doc(input.memberId);
    const memberSnap = await memberRef.get();

    if (!memberSnap.exists) {
      return { success: false, error: "Профилът не беше намерен." };
    }

    const memberData = memberSnap.data() || {};
    const existingToken = memberData.tripSigningToken as string | undefined;

    if (existingToken) {
      const existingTokenDoc = await adminDb
        .collection("trip_signing_tokens")
        .doc(existingToken)
        .get();

      if (
        existingTokenDoc.exists &&
        !isTokenExpired(existingTokenDoc.data()?.expiresAt)
      ) {
        return {
          success: true,
          data: { token: existingToken },
        };
      }
    }

    const token = crypto.randomUUID();
    const nowDate = new Date();
    const now = nowDate.toISOString();
    const expiresAt = new Date(nowDate.getTime() + TOKEN_TTL_MS).toISOString();
    const siteId = input.siteId || memberData.siteId || "bkgalabovo";
    const resolvedName =
      input.memberName ||
      [memberData.firstName, memberData.middleName, memberData.lastName]
        .filter(Boolean)
        .join(" ") ||
      "Състезател";

    await adminDb.collection("trip_signing_tokens").doc(token).set({
      token,
      mode: "profile",
      tripId: "",
      memberId: input.memberId,
      memberName: resolvedName,
      role: "Състезател / Участник",
      siteId,
      createdAt: now,
      expiresAt,
    });

    await memberRef.set(
      {
        tripSigningToken: token,
        updatedAt: now,
      },
      { merge: true }
    );

    serverCache.invalidatePattern("members:");
    revalidatePath("/members", "layout");
    revalidatePath(`/members/${input.memberId}`, "layout");

    return {
      success: true,
      data: { token },
    };
  } catch (error) {
    console.error("Error in getOrCreateMemberTripSigningTokenAction:", error);
    return {
      success: false,
      error: "Грешка при генериране на линк за подписване.",
    };
  }
}

/**
 * Public action: retrieves safe trip and participant metadata for signing page.
 */
export async function getPublicTripSignDataAction(
  token: string
): Promise<ActionResponse<PublicTripSignDataDTO>> {
  try {
    const hdrs = await headers();
    const ip =
      hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      hdrs.get("x-real-ip")?.trim() ||
      "unknown";
    const rate = await checkRateLimit(`trip-sign-read:${ip}`, 30, 60_000);
    if (!rate.allowed) {
      return {
        success: false,
        error: "Твърде много заявки. Моля, опитайте отново след малко.",
      };
    }

    if (!token || typeof token !== "string" || token.length < 8) {
      return { success: false, error: "Невалиден код за достъп." };
    }

    const adminDb = getAdminDb();
    const tokenSnap = await adminDb
      .collection("trip_signing_tokens")
      .doc(token)
      .get();

    if (!tokenSnap.exists) {
      return {
        success: false,
        error: "Линкът за подписване е невалиден, изтекъл или премахнат.",
      };
    }

    const tokenData = tokenSnap.data()!;

    if (isTokenExpired(tokenData.expiresAt)) {
      return {
        success: false,
        error:
          "Линкът за подписване е изтекъл. Моля, поискайте нов линк от администратора.",
      };
    }

    // Profile-wide signing token (saves signature to member profile and all trips)
    if (tokenData.mode === "profile" || !tokenData.tripId) {
      const memberSnap = await adminDb
        .collection("members")
        .doc(tokenData.memberId)
        .get();

      if (!memberSnap.exists) {
        return {
          success: false,
          error: "Профилът към този линк за подпис не беше намерен.",
        };
      }

      const memberData = memberSnap.data()!;
      const resolvedName =
        tokenData.memberName ||
        [memberData.firstName, memberData.middleName, memberData.lastName]
          .filter(Boolean)
          .join(" ") ||
        "Състезател";

      const dto: PublicTripSignDataDTO = {
        token,
        isProfileWide: true,
        tripId: "profile",
        memberId: tokenData.memberId,
        memberName: resolvedName,
        role: tokenData.role || "Състезател / Участник",
        tripTitle: "Електронен подпис за командировки и ведомости",
        destination: "Всички минали и бъдещи командировки",
        startDate: "",
        endDate: "",
        siteId: tokenData.siteId || memberData.siteId || "bkgalabovo",
        existingSignature: memberData.signature || null,
        signedAt: memberData.signatureUpdatedAt || null,
      };

      return {
        success: true,
        data: dto,
      };
    }

    const tripSnap = await adminDb
      .collection("business_trips")
      .doc(tokenData.tripId)
      .get();

    if (!tripSnap.exists) {
      return {
        success: false,
        error: "Командировката към този подпис не беше намерена.",
      };
    }

    const trip = tripSnap.data()!;
    const existingSig =
      trip.signatures?.athletes?.[tokenData.memberId] ||
      (trip.signatures as Record<string, string> | undefined)?.[
        tokenData.memberId
      ] ||
      null;

    const dto: PublicTripSignDataDTO = {
      token,
      tripId: tokenData.tripId,
      memberId: tokenData.memberId,
      memberName: tokenData.memberName,
      role: tokenData.role || "Състезател",
      tripTitle: trip.title || "Командировка за състезание",
      destination: trip.destination || "",
      startDate: trip.startDate || "",
      endDate: trip.endDate || "",
      organizer: trip.organizer || undefined,
      hostClub: trip.hostClub || undefined,
      coachName: trip.coachName || undefined,
      siteId: tokenData.siteId || trip.siteId || "bkgalabovo",
      existingSignature: existingSig,
    };

    return {
      success: true,
      data: dto,
    };
  } catch (error) {
    console.error("Error in getPublicTripSignDataAction:", error);
    return {
      success: false,
      error: "Възникна грешка при зареждане на данните за подписване.",
    };
  }
}

/**
 * Internal helper to save an athlete's signature to their member profile
 * and propagate it across other business trips where they are participants.
 */
async function propagateAthleteSignatureInternal(
  adminDb: FirebaseFirestore.Firestore,
  params: {
    memberId: string;
    signatureBase64: string;
    siteId?: string;
    skipTripId?: string;
    overwriteExisting?: boolean;
    allowChairpersonSync?: boolean;
  }
): Promise<{ updatedTripsCount: number }> {
  const {
    memberId,
    signatureBase64,
    siteId,
    skipTripId,
    overwriteExisting,
    allowChairpersonSync = true,
  } = params;
  const now = new Date().toISOString();

  // 1. Update member profile with the stored signature
  let isMiraGeorgieva = false;
  try {
    const memberRef = adminDb.collection("members").doc(memberId);
    const mSnap = await memberRef.get();
    if (mSnap.exists) {
      const mData = mSnap.data();
      const fn = (mData?.firstName || "").trim().toLowerCase();
      const ln = (mData?.lastName || "").trim().toLowerCase();
      if (fn === "мира" && ln === "георгиева") {
        isMiraGeorgieva = true;
      }
    }

    await memberRef.set(
      {
        signature: signatureBase64,
        signatureUpdatedAt: now,
        updatedAt: now,
      },
      { merge: true }
    );

    // If member is Mira Georgieva and caller is authorized, sync to club_settings/chairperson
    if (isMiraGeorgieva && allowChairpersonSync) {
      await adminDb.collection("club_settings").doc("chairperson").set(
        {
          signatureUrl: signatureBase64,
          updatedAt: now,
          updatedBy: "mira_georgieva_profile_sync",
        },
        { merge: true }
      );
    }
  } catch (err) {
    console.error(
      `Failed to update member ${memberId} profile signature:`,
      err
    );
    throw err;
  }

  // 2. Query matching business trips via indexed array-contains (or siteId for chairman/coach)
  let updatedTripsCount = 0;
  try {
    const tripsCol = adminDb.collection("business_trips");
    const candidateDocsMap = new Map<
      string,
      FirebaseFirestore.QueryDocumentSnapshot
    >();

    if (isMiraGeorgieva) {
      const miraSnap = await tripsCol
        .where("siteId", "==", siteId || "bkgalabovo")
        .limit(300)
        .get();
      for (const doc of miraSnap.docs) {
        candidateDocsMap.set(doc.id, doc);
      }
    } else {
      const [byNewField, byLegacyField] = await Promise.all([
        tripsCol.where("participantsIds", "array-contains", memberId).get(),
        tripsCol.where("participantIds", "array-contains", memberId).get(),
      ]);
      for (const doc of [...byNewField.docs, ...byLegacyField.docs]) {
        candidateDocsMap.set(doc.id, doc);
      }
    }

    const candidateDocs = Array.from(candidateDocsMap.values());
    if (candidateDocs.length > 0) {
      const BATCH_SIZE = 400;
      let batch = adminDb.batch();
      let opCount = 0;

      for (const doc of candidateDocs) {
        if (skipTripId && doc.id === skipTripId) continue;
        const data = doc.data();

        // Check siteId matching: allow same siteId, legacy missing, or "default"
        const isSiteMatch =
          !siteId ||
          !data.siteId ||
          data.siteId === "default" ||
          siteId === "default" ||
          data.siteId === siteId;
        if (!isSiteMatch) continue;

        // Check if member is a participant in this trip (supports both participantsIds and legacy participantIds)
        const participantList = [
          ...(Array.isArray(data.participantsIds) ? data.participantsIds : []),
          ...(Array.isArray(data.participantIds)
            ? (data.participantIds as string[])
            : []),
        ];
        const isParticipant = participantList.some(
          (id) =>
            String(id).trim().toLowerCase() === memberId.trim().toLowerCase()
        );

        const tripUpdates: Record<string, unknown> = {};

        // If member is Mira Georgieva, she signs as Chairman and as Coach across trips
        if (isMiraGeorgieva) {
          if (!data.signatures?.chairman || overwriteExisting) {
            tripUpdates["signatures.chairman"] = signatureBase64;
          }
          const coachLower = (data.coachName || "").toLowerCase();
          if (
            (coachLower.includes("мира") || !data.coachName) &&
            (!data.signatures?.coach || overwriteExisting)
          ) {
            tripUpdates["signatures.coach"] = signatureBase64;
          }
        }

        // If participant or coachIsAthlete:
        if (isParticipant || (isMiraGeorgieva && data.coachIsAthlete)) {
          const existingSig =
            data.signatures?.athletes?.[memberId] ||
            (data.signatures as Record<string, string> | undefined)?.[memberId];

          if (!existingSig || overwriteExisting) {
            tripUpdates[`signatures.athletes.${memberId}`] = signatureBase64;
          }
        }

        if (Object.keys(tripUpdates).length > 0) {
          tripUpdates["updatedAt"] = now;
          batch.update(doc.ref, tripUpdates);
          opCount++;
          updatedTripsCount++;

          if (opCount >= BATCH_SIZE) {
            await batch.commit();
            batch = adminDb.batch();
            opCount = 0;
          }
        }
      }

      if (opCount > 0) {
        await batch.commit();
      }
    }
  } catch (err) {
    console.error("Error propagating athlete signature to trips:", err);
  }

  return { updatedTripsCount };
}

/**
 * Public action: submits athlete's blue signature for the business trip.
 * Automatically saves the signature to the athlete's profile and propagates it
 * to all other trips where this athlete is a participant but lacks a signature.
 */
export async function submitPublicTripSignatureAction(input: {
  token: string;
  signatureBase64: string;
}): Promise<ActionResponse<{ updatedTripsCount?: number }>> {
  try {
    const hdrs = await headers();
    const ip =
      hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      hdrs.get("x-real-ip")?.trim() ||
      "unknown";
    const rate = await checkRateLimit(`trip-sign-submit:${ip}`, 10, 60_000);
    if (!rate.allowed) {
      return {
        success: false,
        error: "Твърде много опити за подписване. Моля, изчакайте минута.",
      };
    }

    const { token, signatureBase64 } = input;

    if (!token || typeof token !== "string" || token.length < 8) {
      return { success: false, error: "Невалиден код за достъп." };
    }

    if (!isValidSignatureDataUrl(signatureBase64)) {
      return { success: false, error: "Невалиден формат на подписа." };
    }

    const adminDb = getAdminDb();
    const tokenSnap = await adminDb
      .collection("trip_signing_tokens")
      .doc(token)
      .get();

    if (!tokenSnap.exists) {
      return {
        success: false,
        error: "Линкът за подписване е невалиден или премахнат.",
      };
    }

    const tokenData = tokenSnap.data()!;

    if (isTokenExpired(tokenData.expiresAt)) {
      return {
        success: false,
        error:
          "Линкът за подписване е изтекъл. Моля, поискайте нов линк от администратора.",
      };
    }

    // Profile-wide signing token: save to member profile & apply to all trips
    if (tokenData.mode === "profile" || !tokenData.tripId) {
      const res = await propagateAthleteSignatureInternal(adminDb, {
        memberId: tokenData.memberId,
        signatureBase64,
        siteId: tokenData.siteId,
        allowChairpersonSync: false,
      });

      const message =
        res.updatedTripsCount > 0
          ? `Подписът беше съхранен в профила и автоматично приложен към ${res.updatedTripsCount} ведомости!`
          : "Подписът беше съхранен в профила и ще се прилага автоматично за всички бъдещи командировки!";

      serverCache.invalidatePattern("members:");
      revalidatePath("/members", "layout");
      revalidatePath(`/members/${tokenData.memberId}`, "layout");
      revalidatePath("/accounting", "layout");
      revalidatePath("/accounting/trips", "layout");

      return {
        success: true,
        message,
        data: { updatedTripsCount: res.updatedTripsCount },
      };
    }

    const tripRef = adminDb.collection("business_trips").doc(tokenData.tripId);
    const tripSnap = await tripRef.get();

    if (!tripSnap.exists) {
      return { success: false, error: "Командировката не беше намерена." };
    }

    if (tripSnap.data()?.status === "completed") {
      return {
        success: false,
        error: "Командировката е приключена и заключена за редакция.",
      };
    }

    const now = new Date().toISOString();

    await tripRef.update({
      [`signatures.athletes.${tokenData.memberId}`]: signatureBase64,
      updatedAt: now,
    });

    // Auto-propagate to member profile and other unsigned trips!
    let propagatedCount = 0;
    try {
      const res = await propagateAthleteSignatureInternal(adminDb, {
        memberId: tokenData.memberId,
        signatureBase64,
        siteId: tokenData.siteId || tripSnap.data()?.siteId,
        skipTripId: tokenData.tripId,
        allowChairpersonSync: false,
      });
      propagatedCount = res.updatedTripsCount;
    } catch (err) {
      console.error("Error auto-propagating trip signature:", err);
    }

    const message =
      propagatedCount > 0
        ? `Подписът беше записан успешно във ведомостта и автоматично приложен към още ${propagatedCount} ваши участия!`
        : "Подписът беше записан успешно във ведомостта!";

    serverCache.invalidatePattern("members:");
    revalidatePath("/members", "layout");
    revalidatePath("/accounting", "layout");
    revalidatePath("/accounting/trips", "layout");

    return {
      success: true,
      message,
      data: { updatedTripsCount: propagatedCount },
    };
  } catch (error) {
    console.error("Error in submitPublicTripSignatureAction:", error);
    return {
      success: false,
      error: "Грешка при записване на подписа. Моля, опитайте отново.",
    };
  }
}

/**
 * Admin action: saves an athlete's direct device signature for a trip,
 * persists it to the athlete's member profile, and propagates it across all other trips.
 */
export async function saveDirectAthleteSignatureAction(input: {
  tripId?: string;
  memberId: string;
  signatureBase64: string;
  siteId?: string;
  propagateAll?: boolean;
}): Promise<ActionResponse<{ updatedTripsCount: number }>> {
  try {
    await ensureAdmin();
    const {
      tripId,
      memberId,
      signatureBase64,
      siteId,
      propagateAll = true,
    } = input;

    if (!memberId) {
      return { success: false, error: "Липсва идентификатор на състезателя." };
    }

    if (!isValidSignatureDataUrl(signatureBase64)) {
      return { success: false, error: "Невалиден формат на подписа." };
    }

    const adminDb = getAdminDb();
    const now = new Date().toISOString();

    // 1. If tripId is provided, update that trip
    if (tripId) {
      const tripRef = adminDb.collection("business_trips").doc(tripId);
      await tripRef.update({
        [`signatures.athletes.${memberId}`]: signatureBase64,
        updatedAt: now,
      });
    }

    // 2. Persist to member profile and propagate
    let updatedTripsCount = 0;
    if (propagateAll) {
      const res = await propagateAthleteSignatureInternal(adminDb, {
        memberId,
        signatureBase64,
        siteId,
        skipTripId: tripId,
      });
      updatedTripsCount = res.updatedTripsCount;
    } else {
      // Just save to member profile without propagating to trips
      const memberRef = adminDb.collection("members").doc(memberId);
      const memberSnap = await memberRef.get();
      await memberRef.set(
        {
          signature: signatureBase64,
          signatureUpdatedAt: now,
          updatedAt: now,
        },
        { merge: true }
      );
      const mData = memberSnap.data();
      const fullName =
        `${mData?.firstName || ""} ${mData?.lastName || ""}`.toLowerCase();
      if (
        memberId === "2kNiT9VeLWOnK8kpnSsR" ||
        (fullName.includes("мира") && fullName.includes("георгиева"))
      ) {
        await adminDb.collection("club_settings").doc("chairperson").set(
          {
            signatureUrl: signatureBase64,
            updatedAt: now,
          },
          { merge: true }
        );
      }
    }

    const totalSigned = tripId ? updatedTripsCount + 1 : updatedTripsCount;
    const msg =
      updatedTripsCount > 0
        ? `Подписът беше записан успешно и приложен към общо ${totalSigned} ведомости!`
        : "Подписът беше записан успешно!";

    serverCache.invalidatePattern("members:");
    revalidatePath("/members", "layout");
    revalidatePath(`/members/${memberId}`, "layout");
    revalidatePath("/accounting", "layout");
    revalidatePath("/accounting/trips", "layout");

    return {
      success: true,
      message: msg,
      data: { updatedTripsCount },
    };
  } catch (error) {
    console.error("Error in saveDirectAthleteSignatureAction:", error);
    return {
      success: false,
      error: "Грешка при запазване и синхронизиране на подписа.",
    };
  }
}

/**
 * Admin action: Batch-applies an athlete's stored signature to all trips
 * where they are listed as participant but do not have a signature yet.
 */
export async function batchApplyAthleteSignatureToTripsAction(input: {
  memberId: string;
  siteId?: string;
  overwriteExisting?: boolean;
}): Promise<ActionResponse<{ updatedTripsCount: number }>> {
  try {
    await ensureAdmin();
    const { memberId, siteId, overwriteExisting = false } = input;

    if (!memberId) {
      return { success: false, error: "Липсва идентификатор на състезателя." };
    }

    const adminDb = getAdminDb();
    const memberSnap = await adminDb.collection("members").doc(memberId).get();

    if (!memberSnap.exists) {
      return { success: false, error: "Състезателят не беше намерен." };
    }

    const memberData = memberSnap.data() || {};
    const signatureBase64 = memberData.signature;

    if (!signatureBase64 || typeof signatureBase64 !== "string") {
      return {
        success: false,
        error:
          "Състезателят все още няма съхранен електронен подпис в профила си.",
      };
    }

    const res = await propagateAthleteSignatureInternal(adminDb, {
      memberId,
      signatureBase64,
      siteId,
      overwriteExisting,
    });

    const msg =
      res.updatedTripsCount > 0
        ? `Съхраненият подпис беше успешно приложен към ${res.updatedTripsCount} ведомости!`
        : "Всички ведомости за този състезател вече са подписани.";

    serverCache.invalidatePattern("members:");
    revalidatePath("/members", "layout");
    revalidatePath(`/members/${memberId}`, "layout");
    revalidatePath("/accounting", "layout");
    revalidatePath("/accounting/trips", "layout");

    return {
      success: true,
      message: msg,
      data: { updatedTripsCount: res.updatedTripsCount },
    };
  } catch (error) {
    console.error("Error in batchApplyAthleteSignatureToTripsAction:", error);
    return {
      success: false,
      error: "Грешка при прилагане на подписа към ведомостите.",
    };
  }
}

/**
 * Admin action: Saves or updates an athlete's signature directly from the member profile
 * and immediately applies it to all their business trips.
 */
export async function saveMemberStoredSignatureAction(input: {
  memberId: string;
  signatureBase64: string;
  siteId?: string;
}): Promise<ActionResponse<{ updatedTripsCount: number }>> {
  try {
    await ensureAdmin();
    const { memberId, signatureBase64, siteId } = input;

    if (!memberId) {
      return { success: false, error: "Липсва идентификатор на състезателя." };
    }

    if (!isValidSignatureDataUrl(signatureBase64)) {
      return { success: false, error: "Невалиден формат на подписа." };
    }

    const adminDb = getAdminDb();
    const res = await propagateAthleteSignatureInternal(adminDb, {
      memberId,
      signatureBase64,
      siteId,
    });

    const msg =
      res.updatedTripsCount > 0
        ? `Подписът беше съхранен в профила и автоматично приложен към ${res.updatedTripsCount} ведомости!`
        : "Подписът беше съхранен успешно в профила на състезателя!";

    serverCache.invalidatePattern("members:");
    revalidatePath("/members", "layout");
    revalidatePath(`/members/${memberId}`, "layout");
    revalidatePath("/accounting", "layout");
    revalidatePath("/accounting/trips", "layout");

    return {
      success: true,
      message: msg,
      data: { updatedTripsCount: res.updatedTripsCount },
    };
  } catch (error) {
    console.error("Error in saveMemberStoredSignatureAction:", error);
    return {
      success: false,
      error: "Грешка при съхраняване на подписа в профила.",
    };
  }
}

/**
 * Admin action: Clears stored signature from member's profile.
 */
export async function clearMemberStoredSignatureAction(input: {
  memberId: string;
}): Promise<ActionResponse<void>> {
  try {
    await ensureAdmin();
    const { memberId } = input;

    if (!memberId) {
      return { success: false, error: "Липсва идентификатор на състезателя." };
    }

    const adminDb = getAdminDb();
    await adminDb.collection("members").doc(memberId).update({
      signature: FieldValue.delete(),
      signatureUpdatedAt: FieldValue.delete(),
      updatedAt: new Date().toISOString(),
    });

    serverCache.invalidatePattern("members:");
    revalidatePath("/members", "layout");
    revalidatePath(`/members/${memberId}`, "layout");
    revalidatePath("/accounting", "layout");
    revalidatePath("/accounting/trips", "layout");

    return {
      success: true,
      message: "Съхраненият подпис беше премахнат от профила на състезателя.",
    };
  } catch (error) {
    console.error("Error in clearMemberStoredSignatureAction:", error);
    return {
      success: false,
      error: "Грешка при премахване на подписа от профила.",
    };
  }
}

/**
 * Clears an athlete's signature on a trip (Admin action).
 */
export async function clearTripAthleteSignatureAction(input: {
  tripId: string;
  memberId: string;
}): Promise<ActionResponse<void>> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();
    const tripRef = adminDb.collection("business_trips").doc(input.tripId);

    await tripRef.update({
      [`signatures.athletes.${input.memberId}`]: FieldValue.delete(),
      updatedAt: new Date().toISOString(),
    });

    serverCache.invalidatePattern("members:");
    revalidatePath("/members", "layout");
    revalidatePath(`/members/${input.memberId}`, "layout");
    revalidatePath("/accounting", "layout");
    revalidatePath("/accounting/trips", "layout");

    return { success: true, message: "Подписът беше премахнат." };
  } catch (error) {
    console.error("Error in clearTripAthleteSignatureAction:", error);
    return { success: false, error: "Грешка при изчистване на подписа." };
  }
}

/**
 * Robust extractor to find an athlete's signature in a business trip document,
 * handling nested maps, legacy flat keys, case-sensitivity, or single-signature objects.
 */
function extractAthleteSignatureFromTrip(
  data: Record<string, unknown>,
  memberId: string
): string | null {
  const normId = memberId.trim().toLowerCase();

  // 1. Nested in data.signatures.athletes
  const sigs = data.signatures as Record<string, unknown> | undefined;
  if (sigs && typeof sigs === "object") {
    const athletes = sigs.athletes as Record<string, unknown> | undefined;
    if (athletes && typeof athletes === "object") {
      if (typeof athletes[memberId] === "string" && athletes[memberId]) {
        return athletes[memberId] as string;
      }
      for (const [k, v] of Object.entries(athletes)) {
        if (k.trim().toLowerCase() === normId && typeof v === "string" && v) {
          return v;
        }
      }
    }

    // 2. Direct key under signatures: data.signatures[memberId]
    if (typeof sigs[memberId] === "string" && sigs[memberId]) {
      return sigs[memberId] as string;
    }
    for (const [k, v] of Object.entries(sigs)) {
      if (k.trim().toLowerCase() === normId && typeof v === "string" && v) {
        return v;
      }
    }
  }

  // 3. Flat dotted keys in data (e.g. "signatures.athletes.MEMBERID")
  for (const [k, v] of Object.entries(data)) {
    if (
      k.toLowerCase().includes(normId) &&
      typeof v === "string" &&
      v.startsWith("data:image/")
    ) {
      return v;
    }
  }

  return null;
}

/**
 * Admin action: Finds any existing signature for a member from their past business trips,
 * saves it to their profile, and propagates it across all their other unsigned trips.
 */
export async function syncMemberSignatureFromTripsAction(input: {
  memberId: string;
  tripId?: string;
  signatureBase64?: string;
  siteId?: string;
}): Promise<
  ActionResponse<{
    signatureBase64: string;
    sourceTripTitle: string;
    updatedTripsCount: number;
  }>
> {
  try {
    await ensureAdmin();
    const { memberId, tripId, signatureBase64, siteId } = input;

    if (!memberId) {
      return { success: false, error: "Липсва идентификатор на състезателя." };
    }

    const adminDb = getAdminDb();
    let foundSig: string | null = signatureBase64 || null;
    let foundTripTitle = "Командировка";

    // 1. If tripId is specified and foundSig not yet given, check that trip
    if (!foundSig && tripId) {
      const snap = await adminDb.collection("business_trips").doc(tripId).get();
      if (snap.exists) {
        const data = snap.data() || {};
        foundTripTitle = (data.title as string) || "Командировка";
        foundSig = extractAthleteSignatureFromTrip(data, memberId);
      }
    }

    // 2. Otherwise search all trips where member participated
    if (!foundSig) {
      const tripsSnap = await adminDb
        .collection("business_trips")
        .where("participantsIds", "array-contains", memberId)
        .get();

      const sortedDocs = tripsSnap.docs.sort((a, b) => {
        const dateA = a.data().startDate || a.data().createdAt || "";
        const dateB = b.data().startDate || b.data().createdAt || "";
        return dateB.localeCompare(dateA);
      });

      for (const doc of sortedDocs) {
        const data = doc.data();
        const sig = extractAthleteSignatureFromTrip(data, memberId);
        if (sig) {
          foundSig = sig;
          foundTripTitle = (data.title as string) || "Командировка";
          break;
        }
      }
    }

    // 3. Fallback: search all trips where memberId is in participantsIds/participantIds OR explicitly keyed under memberId
    if (!foundSig) {
      const allTripsSnap = await adminDb
        .collection("business_trips")
        .limit(500)
        .get();
      const normId = memberId.trim().toLowerCase();
      for (const doc of allTripsSnap.docs) {
        const data = doc.data();
        const participantList = [
          ...(Array.isArray(data.participantsIds) ? data.participantsIds : []),
          ...(Array.isArray(data.participantIds)
            ? (data.participantIds as string[])
            : []),
        ];
        const isParticipant = participantList.some(
          (id) => String(id).trim().toLowerCase() === normId
        );
        const sigs = data.signatures as Record<string, unknown> | undefined;
        const athletes = sigs?.athletes as Record<string, unknown> | undefined;
        const hasExplicitKey =
          Boolean(
            athletes &&
            Object.keys(athletes).some((k) => k.trim().toLowerCase() === normId)
          ) ||
          Boolean(
            sigs &&
            Object.keys(sigs).some((k) => k.trim().toLowerCase() === normId)
          );
        if (!isParticipant && !hasExplicitKey) continue;

        const sig = extractAthleteSignatureFromTrip(data, memberId);
        if (sig) {
          foundSig = sig;
          foundTripTitle = (data.title as string) || "Командировка";
          break;
        }
      }
    }

    if (!foundSig) {
      return {
        success: false,
        error:
          "Не беше открит съществуващ подпис за този състезател в командировките.",
      };
    }

    // 4. Propagate and save to member profile
    const res = await propagateAthleteSignatureInternal(adminDb, {
      memberId,
      signatureBase64: foundSig,
      siteId,
    });

    const msg =
      res.updatedTripsCount > 0
        ? `Подписът от „${foundTripTitle}“ беше успешно запазен в профила и приложен към ${res.updatedTripsCount} командировки!`
        : `Подписът от „${foundTripTitle}“ беше успешно запазен в профила на състезателя!`;

    serverCache.invalidatePattern("members:");
    revalidatePath("/members", "layout");
    revalidatePath(`/members/${memberId}`, "layout");
    revalidatePath("/accounting", "layout");
    revalidatePath("/accounting/trips", "layout");

    return {
      success: true,
      message: msg,
      data: {
        signatureBase64: foundSig,
        sourceTripTitle: foundTripTitle,
        updatedTripsCount: res.updatedTripsCount,
      },
    };
  } catch (error) {
    console.error("Error in syncMemberSignatureFromTripsAction:", error);
    return {
      success: false,
      error: "Грешка при синхронизиране на подписа от командировка.",
    };
  }
}

/**
 * Admin action: Scans all business trips, finds any existing athlete signatures,
 * backfills them into the respective member profiles, and propagates them.
 */
export async function backfillAllAthleteSignaturesFromTripsAction(
  siteId?: string
): Promise<
  ActionResponse<{ syncedMembersCount: number; updatedTripsCount: number }>
> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();
    const tripsSnap = await adminDb
      .collection("business_trips")
      .limit(500)
      .get();

    if (tripsSnap.empty) {
      return {
        success: true,
        data: { syncedMembersCount: 0, updatedTripsCount: 0 },
      };
    }

    const memberSignatures = new Map<string, { sig: string; date: string }>();

    for (const doc of tripsSnap.docs) {
      const data = doc.data();
      const isSiteMatch =
        !siteId ||
        !data.siteId ||
        data.siteId === "default" ||
        siteId === "default" ||
        data.siteId === siteId;
      if (!isSiteMatch) continue;

      const athletes = data.signatures?.athletes || {};
      const tripDate = data.startDate || data.createdAt || "";

      for (const [mId, sig] of Object.entries(athletes)) {
        if (typeof sig === "string" && sig.startsWith("data:image/")) {
          const current = memberSignatures.get(mId);
          if (!current || tripDate > current.date) {
            memberSignatures.set(mId, { sig, date: tripDate });
          }
        }
      }
    }

    let syncedMembersCount = 0;
    let totalTripsUpdated = 0;

    for (const [mId, info] of memberSignatures.entries()) {
      const res = await propagateAthleteSignatureInternal(adminDb, {
        memberId: mId,
        signatureBase64: info.sig,
        siteId,
      });
      syncedMembersCount++;
      totalTripsUpdated += res.updatedTripsCount;
    }

    serverCache.invalidatePattern("members:");
    revalidatePath("/members", "layout");
    revalidatePath("/accounting", "layout");
    revalidatePath("/accounting/trips", "layout");

    return {
      success: true,
      message: `Синхронизирани са ${syncedMembersCount} профила и са обновени ${totalTripsUpdated} ведомости.`,
      data: { syncedMembersCount, updatedTripsCount: totalTripsUpdated },
    };
  } catch (error) {
    console.error(
      "Error in backfillAllAthleteSignaturesFromTripsAction:",
      error
    );
    return {
      success: false,
      error: "Грешка при глобално синхронизиране на подписите.",
    };
  }
}
