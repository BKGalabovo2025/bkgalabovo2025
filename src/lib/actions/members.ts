"use server";
import "server-only";

import * as admin from "firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { logAuditEvent } from "@/lib/audit-logger";
import {
  ensureAdmin,
  ensureAdminFromSession,
  ensureAdminWithSite,
} from "@/lib/auth-utils";
import { getAdminDb, getAdminStorage } from "@/lib/firebase-admin";
import { getBackupDb } from "@/lib/firebase-admin-backup";
import { serializeFirestoreData } from "@/lib/serialize-utils";
import { serverCache } from "@/lib/server-cache";
import { Member, Sale, ScheduleEvent } from "@/types";
import { MemberSchema } from "@/types/member.types";

export type MemberActionState<T = unknown> = {
  errors?: { [key: string]: string[] | undefined };
  message?: string | null;
  success?: boolean;
  data?: T;
};

// --- Public Server Actions ---

/**
 * Creates a new member using Server Actions.
 */
export async function createMemberAction(
  idToken: string,
  memberData: Record<string, unknown>
): Promise<MemberActionState<{ id: string }>> {
  try {
    const targetSiteId = (memberData?.siteId as string) || undefined;
    const user = await ensureAdminWithSite(idToken, targetSiteId);
    const adminDb = getAdminDb();

    // Validation
    const validatedFields = MemberSchema.omit({
      id: true,
      name: true,
      updatedAt: true,
    })
      .extend({
        registrationDate: z.string().optional(),
      })
      .safeParse(memberData);

    if (!validatedFields.success) {
      return {
        success: false,
        errors: validatedFields.error.flatten().fieldErrors,
        message: "Грешка при валидация на данните.",
      };
    }

    const data = validatedFields.data;
    const cleanFirstName = data.firstName.trim();
    const cleanLastName = data.lastName.trim();
    const cleanMiddleName = data.middleName ? data.middleName.trim() : "";
    const cleanPhone = data.phone
      ? data.phone.trim().replace(/[\s-]/g, "")
      : "";
    const name = [cleanFirstName, cleanMiddleName, cleanLastName]
      .filter(Boolean)
      .join(" ");

    // Anti-duplicate protection: check for existing members with identical names in the club
    const existingSnap = await adminDb
      .collection("members")
      .where("firstName", "==", cleanFirstName)
      .where("lastName", "==", cleanLastName)
      .get();

    if (!existingSnap.empty) {
      const nowMs = Date.now();
      const currentSiteId = (data.siteId as string) || "bkgalabovo";

      for (const doc of existingSnap.docs) {
        const existingData = doc.data();
        const existingSiteId = existingData.siteId || "bkgalabovo";

        // 1. Rapid double-click / network retry idempotency lock (within 60s)
        const updatedAtDate = existingData.updatedAt?.toDate
          ? existingData.updatedAt.toDate()
          : null;
        const regDate = existingData.registrationDate?.toDate
          ? existingData.registrationDate.toDate()
          : null;
        const recentDate = updatedAtDate || regDate;
        if (recentDate && Math.abs(nowMs - recentDate.getTime()) < 60000) {
          return {
            success: true,
            message: `Членът ${name} бе създаден успешно.`,
            data: { id: doc.id },
          };
        }

        // 2. Exact phone number match (branch-aware: auto-link dual-role profiles across branches)
        const existingPhone = existingData.phone
          ? String(existingData.phone).trim().replace(/[\s-]/g, "")
          : "";
        const isTargetRecovery =
          currentSiteId === "recoveryzone" || Boolean(data.isRecoveryMember);
        const alreadyInTargetBranch = isTargetRecovery
          ? Boolean(existingData.isRecoveryMember) ||
            existingSiteId === "recoveryzone"
          : existingSiteId !== "recoveryzone" ||
            Boolean(existingData.isClubMember);

        if (cleanPhone && existingPhone && cleanPhone === existingPhone) {
          if (alreadyInTargetBranch) {
            return {
              success: false,
              message: `Вече съществува регистриран член "${name}" с телефон ${data.phone}. Моля, изберете съществуващия профил.`,
            };
          }

          await doc.ref.update({
            ...(isTargetRecovery
              ? { isRecoveryMember: true }
              : { isClubMember: true }),
            updatedAt: FieldValue.serverTimestamp(),
          });
          return {
            success: true,
            message: `Съществуващият профил "${name}" бе свързан успешно към избраното звено.`,
            data: { id: doc.id },
          };
        }

        // 3. Same site & matching middle name / no middle name -> prevent accidental re-creation
        const existingMiddle = existingData.middleName
          ? String(existingData.middleName).trim()
          : "";
        const sameMiddle =
          (!cleanMiddleName && !existingMiddle) ||
          cleanMiddleName.toLowerCase() === existingMiddle.toLowerCase();
        const sameSite = existingSiteId === currentSiteId;

        if (sameMiddle && sameSite) {
          const birthA = data.dateOfBirth
            ? String(data.dateOfBirth).slice(0, 10)
            : "";
          const birthB = existingData.dateOfBirth?.toDate
            ? existingData.dateOfBirth.toDate().toISOString().slice(0, 10)
            : existingData.dateOfBirth
              ? String(existingData.dateOfBirth).slice(0, 10)
              : "";

          if (birthA && birthB && birthA === birthB) {
            return {
              success: false,
              message: `Вече съществува регистриран член "${name}" със същата рождена дата (${birthA}). Моля, използвайте съществуващия профил.`,
            };
          }

          if (!cleanMiddleName && !existingMiddle) {
            return {
              success: false,
              message: `Вече съществува член с име "${name}". Ако става въпрос за друго лице, моля попълнете и бащино име, за да се разграничат.`,
            };
          }
        }
      }
    }

    const docRef = await adminDb.collection("members").add({
      hasSignedDeclaration: false,
      hasMedicalCertificate: false,
      isLicensed: false,
      ...data,
      firstName: cleanFirstName,
      lastName: cleanLastName,
      middleName: cleanMiddleName || undefined,
      status: "active",
      name,
      registrationDate: data.registrationDate
        ? new Date(data.registrationDate)
        : FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      createdBy: { uid: user.uid, email: user.email },
    });

    // Audit log
    await logAuditEvent({
      action: "create_member",
      targetCollection: "members",
      targetId: docRef.id,
      siteId: (data.siteId as string) || "bkgalabovo",
      details: `Създаден нов член: ${name}`,
      userId: user.uid,
      userEmail: user.email || undefined,
      metadata: { name, email: data.email, role: data.memberType || "athlete" },
    });

    // If member is created with a familyId, update the family document
    if (data.familyId) {
      await adminDb
        .collection("families")
        .doc(data.familyId as string)
        .update({
          memberIds: FieldValue.arrayUnion(docRef.id),
          updatedAt: FieldValue.serverTimestamp(),
        });
      revalidatePath(`/families/${data.familyId}`);
    }

    revalidatePath("/members");
    revalidatePath("/dashboard");
    revalidatePath("/club/team");
    serverCache.invalidatePattern("members:");

    return {
      success: true,
      message: `Членът ${name} бе създаден успешно.`,
      data: { id: docRef.id },
    };
  } catch (error: unknown) {
    console.error("createMemberAction Error:", error);
    return {
      success: false,
      message: `Сървърна грешка: ${error instanceof Error ? error.message : "Неизвестна грешка"}`,
    };
  }
}

/**
 * Updates an existing member.
 */
export async function updateMemberAction(
  id: string,
  idToken: string,
  memberData: Record<string, unknown>
): Promise<MemberActionState> {
  try {
    const user = await ensureAdmin(idToken);
    const adminDb = getAdminDb();
    const docRef = adminDb.collection("members").doc(id);

    const existingSnap = await docRef.get();
    if (!existingSnap.exists) {
      return {
        success: false,
        message: "Членът не бе намерен.",
      };
    }
    const existingData = existingSnap.data();
    let targetSiteId = (memberData?.siteId as string) || existingData?.siteId;
    if (targetSiteId === "Зала Гълъбово") {
      targetSiteId = "bkgalabovo";
    }
    const allowedSites = (user as { allowedSites?: string[] }).allowedSites;
    if (
      targetSiteId &&
      allowedSites &&
      allowedSites.length > 0 &&
      !allowedSites.includes(targetSiteId)
    ) {
      return {
        success: false,
        message: "Нямате достъп до този клон.",
      };
    }

    // Validation (allow partial updates)
    const validatedFields = MemberSchema.omit({
      id: true,
      name: true,
      updatedAt: true,
    })
      .extend({
        registrationDate: z.string().optional(),
      })
      .partial()
      .safeParse(memberData);

    if (!validatedFields.success) {
      return {
        success: false,
        errors: validatedFields.error.flatten().fieldErrors,
        message: "Грешка при валидация на данните.",
      };
    }

    const memberRef = adminDb.collection("members").doc(id);
    const data = validatedFields.data;

    // Recalculate name if name parts changed
    const currentSnap = await memberRef.get();
    if (!currentSnap.exists) throw new Error("Member not found.");
    const currentData = currentSnap.data()!;

    const firstName = data.firstName ?? currentData.firstName;
    const middleName = data.middleName ?? currentData.middleName;
    const lastName = data.lastName ?? currentData.lastName;

    const name = [firstName, middleName, lastName].filter(Boolean).join(" ");

    const updatePayload: Record<string, unknown> = {
      ...data,
      name,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: { uid: user.uid, email: user.email },
    };

    if (data.registrationDate) {
      updatePayload.registrationDate = new Date(data.registrationDate);
    }

    await memberRef.update(updatePayload);

    // Audit log
    await logAuditEvent({
      action: "update_member",
      targetCollection: "members",
      targetId: id,
      siteId:
        (data.siteId as string) ||
        (currentData.siteId as string) ||
        "bkgalabovo",
      details: `Редактирани данни на член: ${name}`,
      userId: user.uid,
      userEmail: user.email || undefined,
      metadata: { updatedFields: Object.keys(data) },
    });

    // Handle family changes if familyId is provided in the update
    if (data.familyId !== undefined && data.familyId !== currentData.familyId) {
      // Remove from old family
      if (currentData.familyId) {
        await adminDb
          .collection("families")
          .doc(currentData.familyId)
          .update({
            memberIds: FieldValue.arrayRemove(id),
            updatedAt: FieldValue.serverTimestamp(),
          });
        revalidatePath(`/families/${currentData.familyId}`);
      }

      // Add to new family
      if (data.familyId) {
        await adminDb
          .collection("families")
          .doc(data.familyId as string)
          .update({
            memberIds: FieldValue.arrayUnion(id),
            updatedAt: FieldValue.serverTimestamp(),
          });
        revalidatePath(`/families/${data.familyId}`);
      }
    }

    revalidatePath("/members");
    revalidatePath(`/members/${id}`);
    revalidatePath("/club/parents");
    revalidatePath("/club/team");
    serverCache.invalidatePattern("members:");
    serverCache.invalidatePattern("parent-dashboard:");

    return {
      success: true,
      message: "Данните на члена бяха актуализирани.",
    };
  } catch (error: unknown) {
    console.error("updateMemberAction Error:", error);
    return {
      success: false,
      message: "Грешка при актуализиране на данните.",
    };
  }
}

/**
 * Deletes a member.
 */
export async function deleteMemberAction(
  id: string,
  idToken: string
): Promise<MemberActionState> {
  try {
    const user = await ensureAdmin(idToken);
    const adminDb = getAdminDb();

    const memberRef = adminDb.collection("members").doc(id);
    const memberSnap = await memberRef.get();

    if (memberSnap.exists) {
      const data = memberSnap.data();
      const familyId = data?.familyId;
      const memberName = data?.name || id;
      const siteId = (data?.siteId as string) || "bkgalabovo";
      const allowedSites = (user as { allowedSites?: string[] }).allowedSites;
      if (
        siteId &&
        allowedSites &&
        allowedSites.length > 0 &&
        !allowedSites.includes(siteId)
      ) {
        return {
          success: false,
          message: "Нямате достъп до този клон.",
        };
      }

      // Guard: prevent hard deletion if member has paid sales or tournament history
      const [paidSalesSnap, tournamentEntriesSnap] = await Promise.all([
        adminDb.collection("sales").where("memberId", "==", id).limit(10).get(),
        adminDb
          .collection("tournament_entries")
          .where("memberId", "==", id)
          .limit(1)
          .get(),
      ]);

      const hasPaidSales = paidSalesSnap.docs.some(
        (d) => d.data().isPaid === true
      );
      if (hasPaidSales || !tournamentEntriesSnap.empty) {
        return {
          success: false,
          message:
            "Членът има платени продажби или участия в турнири и не може да бъде изтрит. Използвайте статус „Неактивен“.",
        };
      }

      // Audit log before deletion
      await logAuditEvent({
        action: "delete_member",
        targetCollection: "members",
        targetId: id,
        siteId,
        details: `Изтрит член: ${memberName}`,
        userId: user.uid,
        userEmail: user.email || undefined,
      });

      // Cascade clean linked parent_users, pending document_requests, declarations & shadow analytics
      const [parentUsersSnap, docReqsSnap, declarationsSnap, shadowSnap] =
        await Promise.all([
          adminDb
            .collection("parent_users")
            .where("linkedMemberIds", "array-contains", id)
            .get(),
          adminDb
            .collection("document_requests")
            .where("memberId", "==", id)
            .get(),
          adminDb
            .collection("member_declarations")
            .where("memberId", "==", id)
            .get(),
          adminDb
            .collection("member_shadow_analytics")
            .where("memberId", "==", id)
            .get(),
        ]);

      const cascadeBatch = adminDb.batch();
      parentUsersSnap.docs.forEach((pDoc) => {
        cascadeBatch.update(pDoc.ref, {
          linkedMemberIds: FieldValue.arrayRemove(id),
        });
      });
      docReqsSnap.docs.forEach((drDoc) => {
        if (drDoc.data().status === "pending") {
          cascadeBatch.update(drDoc.ref, {
            status: "cancelled",
            cancelledReason: "member_deleted",
          });
        }
      });
      declarationsSnap.docs.forEach((decDoc) =>
        cascadeBatch.delete(decDoc.ref)
      );
      shadowSnap.docs.forEach((shDoc) => cascadeBatch.delete(shDoc.ref));
      await cascadeBatch.commit();

      if (familyId) {
        const familyRef = adminDb.collection("families").doc(familyId);
        await familyRef.update({
          memberIds: FieldValue.arrayRemove(id),
          updatedAt: FieldValue.serverTimestamp(),
        });

        const familySnap = await familyRef.get();
        const familyData = familySnap.data();
        if (
          familyData &&
          (!familyData.memberIds || familyData.memberIds.length === 0)
        ) {
          await familyRef.delete();
          revalidatePath("/families");
        } else {
          revalidatePath(`/families/${familyId}`);
        }
      }
    }

    await memberRef.delete();

    revalidatePath("/members");
    revalidatePath("/club/parents");
    revalidatePath("/club/team");
    serverCache.invalidatePattern("members:");
    serverCache.invalidatePattern("parent-dashboard:");

    return {
      success: true,
      message: "Членът бе изтрит успешно.",
    };
  } catch (error: unknown) {
    console.error("deleteMemberAction Error:", error);
    return {
      success: false,
      message: "Грешка при изтриване на члена.",
    };
  }
}

/**
 * Bulk updates the status of multiple members.
 */
export async function bulkUpdateMemberStatusAction(
  memberIds: string[],
  status: "active" | "inactive" | "suspended",
  idToken: string
): Promise<MemberActionState> {
  try {
    const user = await ensureAdmin(idToken);
    const adminDb = getAdminDb();

    const allowedSites = (user as { allowedSites?: string[] }).allowedSites;
    if (allowedSites && allowedSites.length > 0 && memberIds.length > 0) {
      const memberRefs = memberIds.map((id) =>
        adminDb.collection("members").doc(id)
      );
      const memberSnaps = await adminDb.getAll(...memberRefs);
      for (const snap of memberSnaps) {
        if (!snap.exists) continue;
        let targetSiteId = snap.data()?.siteId as string | undefined;
        if (targetSiteId === "Зала Гълъбово") {
          targetSiteId = "bkgalabovo";
        }
        if (targetSiteId && !allowedSites.includes(targetSiteId)) {
          return {
            success: false,
            message: "Нямате достъп до този клон.",
          };
        }
      }
    }

    const batch = adminDb.batch();

    memberIds.forEach((id) => {
      const memberRef = adminDb.collection("members").doc(id);
      batch.update(memberRef, {
        status,
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: { uid: user.uid, email: user.email },
      });
    });

    await batch.commit();

    // Audit log
    await logAuditEvent({
      action: "toggle_member_status",
      targetCollection: "members",
      details: `Масова промяна на статус на ${memberIds.length} членове на "${status}"`,
      userId: user.uid,
      userEmail: user.email || undefined,
      metadata: { memberIds, status },
    });

    revalidatePath("/members");
    revalidatePath("/club/parents");
    revalidatePath("/club/team");
    serverCache.invalidatePattern("members:");
    serverCache.invalidatePattern("parent-dashboard:");

    return {
      success: true,
      message: `Статусът на ${memberIds.length} членове бе променен на ${status}.`,
    };
  } catch (error: unknown) {
    console.error("bulkUpdateMemberStatusAction Error:", error);
    return {
      success: false,
      message: "Грешка при масово обновяване на статуса.",
    };
  }
}

function snapToData<T>(
  doc: admin.firestore.QueryDocumentSnapshot | admin.firestore.DocumentSnapshot
): T {
  const data = doc.data();
  if (!data) return null as unknown as T;
  const convertTimestamps = (val: unknown): unknown => {
    if (!val) return val;
    if (typeof (val as { toDate?: unknown }).toDate === "function") {
      return (val as admin.firestore.Timestamp).toDate().toISOString();
    }
    if (Array.isArray(val)) {
      return val.map(convertTimestamps);
    }
    if (typeof val === "object") {
      const copy: Record<string, unknown> = {};
      for (const key of Object.keys(val)) {
        copy[key] = convertTimestamps((val as Record<string, unknown>)[key]);
      }
      return copy;
    }
    return val;
  };
  return {
    id: doc.id,
    ...(convertTimestamps(data) as Record<string, unknown>),
  } as T;
}

interface Family {
  id: string;
  name?: string;
  memberIds: string[];
  siteId?: string;
}

/**
 * Server action to fetch a member's complete profile data (member, family, family members, sales, attendances) concurrently.
 */
export async function getMemberProfileDataServerAction(
  memberId: string
): Promise<
  MemberActionState<{
    member: Member;
    family: Family | null;
    familyMembers: Member[];
    attendances: ScheduleEvent[];
    sales: Sale[];
  }>
> {
  try {
    const user = await ensureAdminFromSession();
    if (!user) throw new Error("Unauthorized");

    const cleanMemberId = decodeURIComponent(memberId || "").trim();
    if (!cleanMemberId) {
      return {
        success: false,
        message: "Невалиден идентификатор на член.",
      };
    }

    const adminDb = getAdminDb();

    // 1. Resilient Member Lookup:
    // A: Direct doc get on primary / resilient adminDb
    let memberSnap:
      | admin.firestore.DocumentSnapshot
      | admin.firestore.QueryDocumentSnapshot
      | null = null;

    try {
      const snap = await adminDb.collection("members").doc(cleanMemberId).get();
      if (snap.exists) {
        memberSnap = snap;
      }
    } catch (err) {
      console.warn("[getMemberProfileData] Primary doc get failed:", err);
    }

    // B: Direct doc get on backup DB if not found
    if (!memberSnap || !memberSnap.exists) {
      const backupDb = getBackupDb();
      if (backupDb) {
        try {
          const bSnap = await backupDb
            .collection("members")
            .doc(cleanMemberId)
            .get();
          if (bSnap.exists) {
            memberSnap = bSnap;
          }
        } catch (err) {
          console.warn("[getMemberProfileData] Backup doc get failed:", err);
        }
      }
    }

    // C: Query by internal `id` field in case doc.id differs
    if (!memberSnap || !memberSnap.exists) {
      try {
        const querySnap = await adminDb
          .collection("members")
          .where("id", "==", cleanMemberId)
          .limit(1)
          .get();
        if (!querySnap.empty) {
          memberSnap = querySnap.docs[0];
        } else {
          const backupDb = getBackupDb();
          if (backupDb) {
            const bQuerySnap = await backupDb
              .collection("members")
              .where("id", "==", cleanMemberId)
              .limit(1)
              .get();
            if (!bQuerySnap.empty) {
              memberSnap = bQuerySnap.docs[0];
            }
          }
        }
      } catch (err) {
        console.warn("[getMemberProfileData] Query by id field failed:", err);
      }
    }

    let memberData: Member | null = null;
    if (memberSnap && memberSnap.exists) {
      memberData = snapToData<Member>(memberSnap);
    } else {
      // D: Check cached all members list
      try {
        const { getAllMembersServer } =
          await import("@/services/member-service.server");
        const all = await getAllMembersServer();
        const found = all.find(
          (m) =>
            m.id === cleanMemberId ||
            (m as Record<string, unknown>)._id === cleanMemberId
        );
        if (found) {
          memberData = found;
        }
      } catch (err) {
        console.warn(
          "[getMemberProfileData] getAllMembersServer fallback failed:",
          err
        );
      }
    }

    if (!memberData) {
      return {
        success: false,
        message: "Членът не бе намерен.",
      };
    }

    const effectiveMemberId = memberData.id || cleanMemberId;
    const familiesColRef = adminDb.collection("families");
    const eventsColRef = adminDb.collection("events");

    // Fetch family search and events concurrently with safe catches
    const [familyQuerySnap, eventsQuerySnap] = await Promise.all([
      familiesColRef
        .where("memberIds", "array-contains", effectiveMemberId)
        .get()
        .catch(() => ({
          empty: true,
          docs: [] as admin.firestore.QueryDocumentSnapshot[],
        })),
      eventsColRef
        .where("attendeeMemberIds", "array-contains", effectiveMemberId)
        .get()
        .catch(() => ({
          empty: true,
          docs: [] as admin.firestore.QueryDocumentSnapshot[],
        })),
    ]);

    // Sort attendances by startDate desc
    const attendances = eventsQuerySnap.docs
      .map((d) => snapToData<ScheduleEvent>(d))
      .sort(
        (a, b) =>
          new Date(b.startDate).getTime() - new Date(a.startDate).getTime()
      );

    let family: Family | null = null;
    let familyMembers: Member[] = [];
    const targetMemberIds = [effectiveMemberId];

    if (!familyQuerySnap.empty) {
      const familyDoc = familyQuerySnap.docs[0];
      family = serializeFirestoreData({
        ...familyDoc.data(),
        id: familyDoc.id,
      }) as Family;

      const otherMemberIds = (family.memberIds || []).filter(
        (id) => id !== effectiveMemberId
      );
      if (otherMemberIds.length > 0) {
        targetMemberIds.push(...otherMemberIds);

        // Fetch other family members concurrently
        const otherMembersSnaps = await Promise.all(
          otherMemberIds.map((id) =>
            adminDb
              .collection("members")
              .doc(id)
              .get()
              .catch(() => null)
          )
        );
        familyMembers = otherMembersSnaps
          .filter((snap): snap is admin.firestore.DocumentSnapshot =>
            Boolean(snap?.exists)
          )
          .map((snap) => snapToData<Member>(snap));
      }
    }

    // Fetch sales for all family members (or single member if no family) concurrently
    const salesSnaps = await Promise.all(
      targetMemberIds.map((id) =>
        adminDb
          .collection("sales")
          .where("memberId", "==", id)
          .get()
          .catch(() => ({
            docs: [] as admin.firestore.QueryDocumentSnapshot[],
          }))
      )
    );

    // Also fetch sales where memberIdsForAttendance contains the memberId
    const salesAttendanceSnaps = await Promise.all(
      targetMemberIds.map((id) =>
        adminDb
          .collection("sales")
          .where("memberIdsForAttendance", "array-contains", id)
          .get()
          .catch(() => ({
            docs: [] as admin.firestore.QueryDocumentSnapshot[],
          }))
      )
    );

    // Merge and deduplicate sales
    const salesMap = new Map<string, Sale>();

    salesSnaps.forEach((querySnap) => {
      querySnap.docs.forEach((doc) => {
        const sale = snapToData<Sale>(doc);
        salesMap.set(sale.id, sale);
      });
    });

    salesAttendanceSnaps.forEach((querySnap) => {
      querySnap.docs.forEach((doc) => {
        const sale = snapToData<Sale>(doc);
        salesMap.set(sale.id, sale);
      });
    });

    const sales = Array.from(salesMap.values()).sort(
      (a, b) => new Date(b.saleDate).getTime() - new Date(a.saleDate).getTime()
    );

    return {
      success: true,
      data: {
        member: memberData,
        family,
        familyMembers,
        attendances,
        sales,
      },
    };
  } catch (error: unknown) {
    console.error("getMemberProfileDataServerAction Error:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "������ ��� ��������� �� �������.",
    };
  }
}

/**
 * Fetches all members safely on the server using Admin SDK.
 * Bypasses client-side auth race conditions and security rules latency.
 */
export async function getMembersAction(siteId?: string): Promise<{
  success: boolean;
  data: Member[];
  error?: string;
}> {
  try {
    const { getAllMembersServer } =
      await import("@/services/member-service.server");
    const members = await getAllMembersServer(siteId);
    return { success: true, data: members };
  } catch (error) {
    console.error("getMembersAction error:", error);
    return {
      success: false,
      data: [],
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на списъка с членове",
    };
  }
}

/**
 * Uploads a physical medical certificate (photo / PDF) for a member by Admin.
 */
export async function uploadAdminMedicalCertificateAction(input: {
  memberId: string;
  fileBase64: string;
  fileName?: string;
  certificateDate: string;
  idToken: string;
}): Promise<{ success: boolean; fileUrl?: string; error?: string }> {
  try {
    const user = await ensureAdmin(input.idToken);
    const adminDb = getAdminDb();
    const memberRef = adminDb.collection("members").doc(input.memberId);
    const memberDoc = await memberRef.get();

    if (!memberDoc.exists) {
      return { success: false, error: "Членът не е намерен." };
    }

    let fileUrl = input.fileBase64;
    try {
      const storage = getAdminStorage();
      const bucket = storage.bucket();
      const [header, base64Data] = input.fileBase64.split(",");
      if (base64Data) {
        const mimeType = header?.match(/:(.*?);/)?.[1] || "image/jpeg";
        const ext = mimeType.includes("pdf") ? "pdf" : "jpg";
        const filename = `medical-certificates/${input.memberId}_${Date.now()}.${ext}`;
        const file = bucket.file(filename);
        await file.save(Buffer.from(base64Data, "base64"), {
          contentType: mimeType,
          public: true,
          metadata: { cacheControl: "public, max-age=31536000" },
        });
        fileUrl = `https://storage.googleapis.com/${bucket.name}/${filename}`;
      }
    } catch (storageErr) {
      console.warn("Storage upload fallback to base64:", storageErr);
      fileUrl = input.fileBase64;
    }

    const now = new Date().toISOString();
    await memberRef.update({
      hasMedicalCertificate: true,
      medicalCertificateDate: input.certificateDate,
      medicalCertificateHandedAt: now,
      medicalCertificateUrl: fileUrl,
      medicalCertificateFileName: input.fileName || "medical-certificate",
      medicalCertificateUploadedAt: now,
      medicalCertificateStatus: "valid",
      updatedAt: FieldValue.serverTimestamp(),
    });

    await logAuditEvent({
      action: "update_member",
      targetCollection: "members",
      targetId: input.memberId,
      userId: user.uid,
      userEmail: user.email || "admin@bkgalabovo.com",
      details: `Качено медицинско свидетелство за състезател ID: ${input.memberId}`,
    });

    serverCache.invalidatePattern("members:");
    serverCache.invalidatePattern("parent-dashboard:");
    revalidatePath(`/members/${input.memberId}`);
    revalidatePath("/members");
    revalidatePath("/club/parents");
    revalidatePath("/club/team");

    return { success: true, fileUrl };
  } catch (error) {
    console.error("uploadAdminMedicalCertificateAction error:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при качване на медицинско свидетелство.",
    };
  }
}

/**
 * Safely merges a duplicate member profile (`sourceMemberId`) into `targetMemberId`,
 * reassigning sales, reservations, document requests, declarations, and certificates,
 * and archiving the source profile with an audit trail.
 */
export async function mergeMembersAction(
  sourceMemberId: string,
  targetMemberId: string,
  siteId = "bkgalabovo"
): Promise<{
  success: boolean;
  reassignedCount?: number;
  error?: string;
}> {
  try {
    if (
      !sourceMemberId ||
      !targetMemberId ||
      sourceMemberId === targetMemberId
    ) {
      return {
        success: false,
        error: "Невалидни идентификатори за обединяване на профили.",
      };
    }

    const user = await ensureAdminWithSite(undefined, siteId);
    const adminDb = getAdminDb();

    const sourceRef = adminDb.collection("members").doc(sourceMemberId);
    const targetRef = adminDb.collection("members").doc(targetMemberId);
    const [sourceSnap, targetSnap] = await Promise.all([
      sourceRef.get(),
      targetRef.get(),
    ]);

    if (!sourceSnap.exists || !targetSnap.exists) {
      return {
        success: false,
        error: "Единият или двата профила не са намерени.",
      };
    }

    const sourceData = sourceSnap.data() || {};
    const targetData = targetSnap.data() || {};

    const belongsToBranch = (data: Record<string, unknown>) => {
      if (siteId === "recoveryzone") {
        return data.siteId === "recoveryzone" || Boolean(data.isRecoveryMember);
      }
      return (
        (data.siteId || "bkgalabovo") !== "recoveryzone" ||
        Boolean(data.isClubMember)
      );
    };

    if (!belongsToBranch(sourceData) || !belongsToBranch(targetData)) {
      return {
        success: false,
        error: "Единият или двата профила не принадлежат към избрания клон.",
      };
    }

    const collectionsToReassign = [
      "sales",
      "reservations",
      "document_requests",
      "signed_declarations",
      "certificates",
      "member_declarations",
      "memberSubscriptions",
      "parent_requests",
      "parent_absences",
      "parent_corrections",
      "tournament_entries",
      "beep_test_results",
      "member_assessments",
      "member_shadow_analytics",
      "training_attendance",
      "theory_results",
    ];

    const [snaps, eventsSnap, parentUsersSnap] = await Promise.all([
      Promise.all(
        collectionsToReassign.map((colName) =>
          adminDb
            .collection(colName)
            .where("memberId", "==", sourceMemberId)
            .get()
        )
      ),
      adminDb
        .collection("events")
        .where("attendeeMemberIds", "array-contains", sourceMemberId)
        .get(),
      adminDb
        .collection("parent_users")
        .where("linkedMemberIds", "array-contains", sourceMemberId)
        .get(),
    ]);

    const refsToUpdate: admin.firestore.DocumentReference[] = [];
    snaps.forEach((snap) => {
      snap.docs.forEach((d) => refsToUpdate.push(d.ref));
    });

    const mergedBranchIds = Array.from(
      new Set([
        ...(Array.isArray(targetData.branchIds) ? targetData.branchIds : []),
        ...(Array.isArray(sourceData.branchIds) ? sourceData.branchIds : []),
      ])
    );

    const nowIso = new Date().toISOString();
    const arrayUpdates: {
      ref: admin.firestore.DocumentReference;
      payload: Record<string, unknown>;
    }[] = [];

    eventsSnap.docs.forEach((d) => {
      const attendees = Array.isArray(d.data()?.attendeeMemberIds)
        ? (d.data().attendeeMemberIds as string[])
        : [];
      const nextAttendees = Array.from(
        new Set(
          attendees.map((id) => (id === sourceMemberId ? targetMemberId : id))
        )
      );
      arrayUpdates.push({
        ref: d.ref,
        payload: { attendeeMemberIds: nextAttendees, updatedAt: nowIso },
      });
    });

    parentUsersSnap.docs.forEach((d) => {
      const linked = Array.isArray(d.data()?.linkedMemberIds)
        ? (d.data().linkedMemberIds as string[])
        : [];
      const nextLinked = Array.from(
        new Set(
          linked.map((id) => (id === sourceMemberId ? targetMemberId : id))
        )
      );
      arrayUpdates.push({
        ref: d.ref,
        payload: { linkedMemberIds: nextLinked, updatedAt: nowIso },
      });
    });

    const batchSize = 400;
    for (let i = 0; i < refsToUpdate.length; i += batchSize) {
      const batch = adminDb.batch();
      refsToUpdate.slice(i, i + batchSize).forEach((ref) => {
        batch.update(ref, {
          memberId: targetMemberId,
          mergedFromMemberId: sourceMemberId,
          updatedAt: nowIso,
        });
      });
      await batch.commit();
    }

    for (let i = 0; i < arrayUpdates.length; i += batchSize) {
      const batch = adminDb.batch();
      arrayUpdates.slice(i, i + batchSize).forEach(({ ref, payload }) => {
        batch.update(ref, payload);
      });
      await batch.commit();
    }

    const finalBatch = adminDb.batch();
    finalBatch.update(targetRef, {
      branchIds: mergedBranchIds,
      isClubMember: Boolean(targetData.isClubMember || sourceData.isClubMember),
      isRecoveryMember: Boolean(
        targetData.isRecoveryMember || sourceData.isRecoveryMember
      ),
      updatedAt: FieldValue.serverTimestamp(),
    });
    finalBatch.update(sourceRef, {
      status: "inactive",
      mergedIntoMemberId: targetMemberId,
      mergedAt: nowIso,
      updatedAt: FieldValue.serverTimestamp(),
    });
    await finalBatch.commit();

    await logAuditEvent({
      action: "update_member",
      targetCollection: "members",
      targetId: targetMemberId,
      siteId,
      userId: user.uid,
      userEmail: user.email || "admin@bkgalabovo.com",
      details: `Обединен дублиран профил ${sourceMemberId} -> ${targetMemberId} (${refsToUpdate.length} прехвърлени записа)`,
      metadata: {
        sourceMemberId,
        targetMemberId,
        reassignedCount: refsToUpdate.length,
      },
    });

    serverCache.invalidatePattern("members:");
    revalidatePath("/members");
    revalidatePath(`/members/${targetMemberId}`);
    revalidatePath(`/members/${sourceMemberId}`);

    return { success: true, reassignedCount: refsToUpdate.length };
  } catch (error) {
    console.error("mergeMembersAction error:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при обединяване на профилите.",
    };
  }
}
