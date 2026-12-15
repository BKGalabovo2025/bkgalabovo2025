"use server";
import "server-only";

import { getYear } from "date-fns";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ensureAdmin, ensureAdminWithSite } from "@/lib/auth-utils";
import { getAdminDb } from "@/lib/firebase-admin";
import { serverCache } from "@/lib/server-cache";
import { Attendee } from "@/types";

const EventPayloadSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    siteId: z.enum(["bkgalabovo", "recoveryzone"]).optional(),
    type: z.string().max(60).optional(),
    startTime: z.union([z.string(), z.date()]).optional(),
    endTime: z.union([z.string(), z.date()]).optional(),
    description: z.string().max(5000).optional(),
    location: z.string().max(250).optional(),
    standingsAttachments: z
      .array(
        z.object({
          id: z.string().min(1).max(128),
          name: z.string().min(1).max(300),
          url: z.string().min(1).max(2000),
          size: z.number().optional(),
          contentType: z.string().max(150).optional(),
          createdAt: z.string().max(100).optional(),
        })
      )
      .optional(),
  })
  .passthrough();

function invalidateClubScheduleCaches() {
  serverCache.invalidate("club:public-data");
  serverCache.invalidatePattern("events:");
  revalidatePath("/club");
  revalidatePath("/club/schedule");
  revalidatePath("/club/team");
  revalidatePath("/schedule");
  revalidatePath("/reports");
}

async function syncLinkedBusinessTripsParticipants(
  db: ReturnType<typeof getAdminDb>,
  eventId: string,
  attendees: Attendee[]
) {
  try {
    const tripsSnap = await db
      .collection("business_trips")
      .where("eventId", "==", eventId)
      .get();
    if (tripsSnap.empty) return;

    const attendedIds = Array.from(
      new Set(
        attendees.filter((a) => a.attended && a.memberId).map((a) => a.memberId)
      )
    );

    const memberMeta = new Map<
      string,
      { isCoach: boolean; signature?: string }
    >();
    if (attendedIds.length > 0) {
      const memberRefs = attendedIds.map((id) =>
        db.collection("members").doc(id)
      );
      const memberSnaps = await db.getAll(...memberRefs);
      for (const snap of memberSnaps) {
        if (snap.exists) {
          const m = snap.data() || {};
          memberMeta.set(snap.id, {
            isCoach: Boolean(m.isCoach),
            signature:
              typeof m.signature === "string" && m.signature
                ? m.signature
                : undefined,
          });
        }
      }
    }

    const nowIso = new Date().toISOString();
    const batch = db.batch();
    const updatedTripIds: string[] = [];

    for (const tripDoc of tripsSnap.docs) {
      const tripData = tripDoc.data() || {};
      if (tripData.status === "completed") continue;

      const coachIsAthlete = Boolean(tripData.coachIsAthlete);
      const coachId =
        typeof tripData.coachId === "string" ? tripData.coachId : "";

      const nextParticipantsIds = attendedIds.filter((id) => {
        if (id === "coach") return false;
        const meta = memberMeta.get(id);
        if (meta?.isCoach) {
          return coachIsAthlete && id === coachId;
        }
        return true;
      });

      const prevParticipantsIds: string[] = Array.isArray(
        tripData.participantsIds
      )
        ? tripData.participantsIds
        : [];
      const prevSorted = [...prevParticipantsIds].sort().join(",");
      const nextSorted = [...nextParticipantsIds].sort().join(",");

      const existingSignatures =
        (
          tripData.signatures as
            { athletes?: Record<string, string> } | undefined
        )?.athletes || {};
      const nextSignatures: Record<string, string> = { ...existingSignatures };
      let signaturesChanged = false;
      for (const id of nextParticipantsIds) {
        if (!nextSignatures[id]) {
          const sig = memberMeta.get(id)?.signature;
          if (sig) {
            nextSignatures[id] = sig;
            signaturesChanged = true;
          }
        }
      }

      if (prevSorted === nextSorted && !signaturesChanged) continue;

      const updatePayload: Record<string, unknown> = {
        participantsIds: nextParticipantsIds,
        updatedAt: nowIso,
      };
      if (signaturesChanged) {
        updatePayload["signatures.athletes"] = nextSignatures;
      }
      batch.update(tripDoc.ref, updatePayload);
      updatedTripIds.push(tripDoc.id);
    }

    if (updatedTripIds.length > 0) {
      await batch.commit();
      revalidatePath("/accounting", "layout");
      for (const tripId of updatedTripIds) {
        revalidatePath(`/accounting/trips/${tripId}`, "layout");
      }
    }
  } catch (err) {
    console.warn("Linked business trips sync warning:", err);
  }
}

async function findMatchingSaleForAttendee(
  db: import("firebase-admin/firestore").Firestore,
  attendee: Attendee,
  monthLabel: string,
  monthKey: string
) {
  const salesRef = db.collection("sales");
  let matchedSale = null;

  const byLabel = await salesRef
    .where("type", "==", "training_service")
    .where("status", "==", "completed")
    .where("targetMonthLabels", "array-contains", monthLabel)
    .get();

  for (const docSnap of byLabel.docs) {
    const sData = docSnap.data();
    if (sData.isPaid !== true) continue;
    const targetIds =
      sData.memberIdsForAttendance ||
      (sData.memberIdForAttendance
        ? [sData.memberIdForAttendance]
        : sData.memberId
          ? [sData.memberId]
          : []);
    if (targetIds.includes(attendee.memberId)) {
      matchedSale = { id: docSnap.id, ...sData };
      break;
    }
  }

  if (!matchedSale) {
    const byMonth = await salesRef
      .where("type", "==", "training_service")
      .where("status", "==", "completed")
      .where("targetMonths", "array-contains", monthKey)
      .get();

    for (const docSnap of byMonth.docs) {
      const sData = docSnap.data();
      if (sData.isPaid !== true) continue;
      const targetIds =
        sData.memberIdsForAttendance ||
        (sData.memberIdForAttendance
          ? [sData.memberIdForAttendance]
          : sData.memberId
            ? [sData.memberId]
            : []);
      if (targetIds.includes(attendee.memberId)) {
        matchedSale = { id: docSnap.id, ...sData };
        break;
      }
    }
  }

  return matchedSale;
}

/**
 * Updates attendees for an event, automatically checking if any unpaid attendee
 * has a valid monthly subscription covering the event's month, and marking them as paid.
 */
export async function updateAttendeesAction(
  idToken: string,
  eventId: string,
  attendees: Attendee[]
) {
  try {
    await ensureAdmin(idToken);
    const db = getAdminDb();

    // Fetch the event to get its date
    const eventRef = db.collection("events").doc(eventId);
    const eventSnap = await eventRef.get();

    if (!eventSnap.exists) {
      return {
        success: false,
        message: "Събитието не е открито.",
      };
    }

    const eventData = eventSnap.data();
    if (!eventData) {
      return {
        success: false,
        message: "Невалидни данни за събитието.",
      };
    }

    if (eventData.isCancelled === true) {
      return {
        success: false,
        message: "Не може да се отбелязват присъствия върху отменено събитие.",
      };
    }

    const eventStartDate = eventData.startDate;
    let d: Date;
    if (eventStartDate && typeof eventStartDate.toDate === "function") {
      d = eventStartDate.toDate();
    } else if (eventStartDate) {
      d = new Date(eventStartDate);
    } else {
      d = new Date();
    }

    // Generate the month label (e.g., "Май 2026") AND month key (e.g., "2026-05") in Europe/Sofia
    const sofiaParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Sofia",
      year: "numeric",
      month: "2-digit",
    }).formatToParts(d);
    const sofiaYear =
      sofiaParts.find((p) => p.type === "year")?.value || String(getYear(d));
    const sofiaMonthNum =
      sofiaParts.find((p) => p.type === "month")?.value || "01";
    const bgMonthRaw = new Intl.DateTimeFormat("bg-BG", {
      timeZone: "Europe/Sofia",
      month: "long",
    }).format(d);
    const monthLabel = `${bgMonthRaw.charAt(0).toUpperCase()}${bgMonthRaw.slice(1)} ${sofiaYear}`;

    const monthKey = `${sofiaYear}-${sofiaMonthNum}`; // e.g. "2026-05"
    const nowIso = new Date().toISOString();

    // Process attendees and check for active subscriptions
    const updatedAttendees = await Promise.all(
      attendees.map(async (attendee) => {
        // If they are not attending or already paid, return as is
        if (!attendee.attended || attendee.paymentStatus === "paid") {
          return attendee;
        }

        try {
          const matchedSale = await findMatchingSaleForAttendee(
            db,
            attendee,
            monthLabel,
            monthKey
          );

          if (matchedSale) {
            // Found an active subscription covering this month!
            return {
              ...attendee,
              paymentStatus: "paid" as const,
              paymentType: (((matchedSale as Record<string, unknown>)
                .paymentMode as string) || "subscription") as
                "subscription" | "individual",
              paymentDate: nowIso,
              saleId: matchedSale.id,
            };
          }
        } catch (err) {
          console.error(
            "Error checking sales for member %s:",
            attendee.memberId,
            err
          );
        }

        return attendee;
      })
    );

    const finalAttendees = await db.runTransaction(
      async (tx: FirebaseFirestore.Transaction) => {
        const freshSnap = await tx.get(eventRef);
        const freshList: Attendee[] = freshSnap.exists
          ? (freshSnap.data()?.attendees as Attendee[]) || []
          : [];
        const freshByMemberId = new Map<string, Attendee>();
        freshList.forEach((a) => {
          if (a?.memberId) freshByMemberId.set(a.memberId, a);
        });
        const merged = updatedAttendees
          .filter((a) => Boolean(a?.memberId && a.attended))
          .map((a) => {
            const prev = freshByMemberId.get(a.memberId);
            return {
              ...(prev || {}),
              ...a,
              ...(prev?.paymentStatus && !a.paymentStatus
                ? { paymentStatus: prev.paymentStatus }
                : {}),
              ...(prev?.paymentType && !a.paymentType
                ? { paymentType: prev.paymentType }
                : {}),
              ...(prev?.paymentDate && !a.paymentDate
                ? { paymentDate: prev.paymentDate }
                : {}),
              ...(prev?.saleId && !a.saleId ? { saleId: prev.saleId } : {}),
            };
          });
        const mergedIds = merged.map((a) => a.memberId);
        tx.update(eventRef, {
          attendees: merged,
          attendeeMemberIds: mergedIds,
        });
        return merged;
      }
    );

    // Bidirectional sync: if a planner_session is linked via scheduleEventId, sync training_attendance
    try {
      const linkedSessionsSnap = await db
        .collection("planner_sessions")
        .where("scheduleEventId", "==", eventId)
        .get();

      if (!linkedSessionsSnap.empty) {
        const syncBatch = db.batch();
        const eventSiteId = (eventData?.siteId as string) || "bkgalabovo";
        const eventDateStr =
          typeof eventData?.startDate === "string"
            ? eventData.startDate
            : nowIso;
        linkedSessionsSnap.docs.forEach(
          (sessionDoc: FirebaseFirestore.QueryDocumentSnapshot) => {
            updatedAttendees.forEach((att) => {
              const attRef = db
                .collection("training_attendance")
                .doc(`${sessionDoc.id}_${att.memberId}`);
              syncBatch.set(
                attRef,
                {
                  sessionId: sessionDoc.id,
                  siteId: eventSiteId,
                  memberId: att.memberId,
                  date: eventDateStr,
                  attended: Boolean(att.attended),
                  updatedAt: nowIso,
                },
                { merge: true }
              );
            });
          }
        );
        await syncBatch.commit();
      }
    } catch (syncErr) {
      console.warn("Planner attendance sync warning:", syncErr);
    }

    await syncLinkedBusinessTripsParticipants(db, eventId, finalAttendees);

    invalidateClubScheduleCaches();
    return { success: true, updatedAttendees: finalAttendees };
  } catch (error) {
    console.error("Error in updateAttendeesAction:", error);
    return {
      success: false,
      message: "Възникна грешка при обновяване.",
    };
  }
}

export async function getEventsFeedAction(params: {
  siteId: string;
  timeframe?: "today" | "upcoming" | "past" | "all";
}) {
  try {
    const { ensureAdminWithSite } = await import("@/lib/auth-utils");
    await ensureAdminWithSite(undefined, params.siteId);
    const db = getAdminDb();
    const { siteId, timeframe = "all" } = params;
    let eventsQuery = db.collection("events").where("siteId", "==", siteId);

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);
    const startOfTomorrow = new Date(now);
    startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);
    startOfTomorrow.setHours(0, 0, 0, 0);

    if (timeframe === "today") {
      eventsQuery = eventsQuery
        .where("startDate", ">=", startOfToday.toISOString())
        .where("startDate", "<=", endOfToday.toISOString())
        .orderBy("startDate", "asc");
    } else if (timeframe === "upcoming") {
      eventsQuery = eventsQuery
        .where("startDate", ">=", startOfTomorrow.toISOString())
        .orderBy("startDate", "asc");
    } else if (timeframe === "past") {
      eventsQuery = eventsQuery
        .where("startDate", "<", startOfToday.toISOString())
        .orderBy("startDate", "desc");
    } else {
      eventsQuery = eventsQuery.orderBy("startDate", "desc");
    }

    const snap = await eventsQuery.get();
    const events = snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    }));

    return { success: true, events };
  } catch (error) {
    console.error("getEventsFeedAction Error:", error);
    return { success: false, events: [] };
  }
}

export async function createEventAction(
  idToken: string,
  eventData: Record<string, unknown>
) {
  try {
    const parsed = EventPayloadSchema.safeParse(eventData);
    if (!parsed.success) {
      return { success: false, message: "Невалидни данни за събитие." };
    }
    const targetSiteId = parsed.data.siteId || "bkgalabovo";
    await ensureAdminWithSite(idToken, targetSiteId);
    const db = getAdminDb();
    const ref = await db.collection("events").add({
      ...parsed.data,
      siteId: targetSiteId,
      createdAt: new Date().toISOString(),
    });
    invalidateClubScheduleCaches();
    return {
      success: true,
      id: ref.id,
      message: "Събитието е създадено успешно.",
    };
  } catch (err) {
    console.error("createEventAction Error:", err);
    return {
      success: false,
      message: "Грешка при създаване на събитие.",
    };
  }
}

export async function updateEventAction(
  idToken: string,
  eventId: string,
  eventData: Record<string, unknown>
) {
  try {
    const idParsed = z.string().min(1).max(128).safeParse(eventId);
    const parsed = EventPayloadSchema.partial().safeParse(eventData);
    if (!idParsed.success || !parsed.success) {
      return { success: false, message: "Невалидни данни за обновяване." };
    }
    const db = getAdminDb();
    const eventRef = db.collection("events").doc(idParsed.data);
    const eventSnap = await eventRef.get();
    if (!eventSnap.exists) {
      return { success: false, message: "Събитието не е намерено." };
    }
    const eventSiteId =
      typeof eventSnap.data()?.siteId === "string" && eventSnap.data()?.siteId
        ? (eventSnap.data()!.siteId as string)
        : "bkgalabovo";
    await ensureAdminWithSite(idToken, eventSiteId);
    await eventRef.update({
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    });
    if (Array.isArray(parsed.data.standingsAttachments)) {
      await syncStandingsToLinkedTrips(
        db,
        idParsed.data,
        parsed.data.standingsAttachments
      );
    }
    invalidateClubScheduleCaches();
    return { success: true, message: "Събитието е обновено успешно." };
  } catch (err) {
    console.error("updateEventAction Error:", err);
    return { success: false, message: "Грешка при обновяване на събитие." };
  }
}

async function syncStandingsToLinkedTrips(
  db: ReturnType<typeof getAdminDb>,
  eventId: string,
  standingsAttachments: Array<{
    id: string;
    name: string;
    url: string;
    size?: number;
    contentType?: string;
    createdAt?: string;
  }>
) {
  try {
    const tripsSnap = await db
      .collection("business_trips")
      .where("eventId", "==", eventId)
      .get();
    if (tripsSnap.empty) return;

    const now = new Date().toISOString();
    await Promise.all(
      tripsSnap.docs.map(async (tripDoc) => {
        const existingProtocols = Array.isArray(tripDoc.data().matchProtocols)
          ? (tripDoc.data().matchProtocols as Array<{
              id?: string;
              url?: string;
              downloadedAt?: string;
            }>)
          : [];
        const downloadedByUrl = new Map(
          existingProtocols
            .filter((p) => p?.url && p.downloadedAt)
            .map((p) => [p.url!, p.downloadedAt!])
        );
        const mappedProtocols = standingsAttachments.map((s) => ({
          id: s.id,
          name: s.name,
          url: s.url,
          ...(typeof s.size === "number" ? { size: s.size } : {}),
          ...(s.contentType ? { contentType: s.contentType } : {}),
          createdAt: s.createdAt || now,
          ...(downloadedByUrl.has(s.url)
            ? { downloadedAt: downloadedByUrl.get(s.url) }
            : {}),
        }));
        await tripDoc.ref.update({
          matchProtocols: mappedProtocols,
          updatedAt: now,
        });
      })
    );
    try {
      revalidatePath("/accounting", "layout");
    } catch {
      // Ignore outside Next.js request context
    }
  } catch (syncErr) {
    console.warn("Failed to sync standings to linked business trips:", syncErr);
  }
}

export async function syncEventStandingsToTripsAction(
  idToken: string,
  eventId: string,
  standingsAttachments: Array<{
    id: string;
    name: string;
    url: string;
    size?: number;
    contentType?: string;
    createdAt?: string;
  }>
) {
  try {
    const idParsed = z.string().min(1).max(128).safeParse(eventId);
    if (!idParsed.success) return { success: false };
    const db = getAdminDb();
    const eventSnap = await db.collection("events").doc(idParsed.data).get();
    if (!eventSnap.exists) return { success: false };
    const eventSiteId =
      typeof eventSnap.data()?.siteId === "string" && eventSnap.data()?.siteId
        ? (eventSnap.data()!.siteId as string)
        : "bkgalabovo";
    await ensureAdminWithSite(idToken, eventSiteId);
    await syncStandingsToLinkedTrips(db, idParsed.data, standingsAttachments);
    invalidateClubScheduleCaches();
    return { success: true };
  } catch (err) {
    console.warn("syncEventStandingsToTripsAction Error:", err);
    return { success: false };
  }
}

export async function deleteEventAction(idToken: string, eventId: string) {
  try {
    const db = getAdminDb();
    const eventRef = db.collection("events").doc(eventId);
    const eventSnap = await eventRef.get();
    if (!eventSnap.exists) {
      return { success: false, message: "Събитието не е намерено." };
    }
    const eventSiteId =
      typeof eventSnap.data()?.siteId === "string" && eventSnap.data()?.siteId
        ? (eventSnap.data()!.siteId as string)
        : "bkgalabovo";
    await ensureAdminWithSite(idToken, eventSiteId);

    // Проверка за обвързана командировка в модул „Счетоводство“
    const linkedTripsSnap = await db
      .collection("business_trips")
      .where("eventId", "==", eventId)
      .limit(1)
      .get();
    if (!linkedTripsSnap.empty) {
      const tripData = linkedTripsSnap.docs[0].data() as {
        orderNumber?: number;
        title?: string;
      };
      const orderLabel = tripData.orderNumber
        ? `Заповед № ${tripData.orderNumber}`
        : tripData.title || "командировка";
      return {
        success: false,
        blockedByTrip: true,
        message: `Събитието не може да бъде изтрито, защото е обвързано със счетоводна документация (${orderLabel}).`,
      };
    }

    await db.collection("events").doc(eventId).delete();
    invalidateClubScheduleCaches();
    return { success: true, message: "Събитието е изтрито успешно." };
  } catch (err) {
    console.error("deleteEventAction Error:", err);
    return { success: false, message: "Грешка при изтриване на събитие." };
  }
}

/**
 * Извлича детайлите на събитие от графика за Shadow синхронизация.
 */
export async function getScheduleEventByIdAction(
  eventId: string,
  idToken?: string
) {
  try {
    await ensureAdmin(idToken);
    const db = getAdminDb();
    const docSnap = await db.collection("events").doc(eventId).get();
    if (!docSnap.exists) {
      return {
        success: false,
        message: "Събитието не е открито в графика.",
        event: null,
      };
    }
    const data = docSnap.data() || {};
    return {
      success: true,
      event: {
        id: docSnap.id,
        title: (data.title as string) || "Тренировка",
        startDate: (data.startDate as string) || "",
        endDate: (data.endDate as string) || "",
        type: (data.type as string) || "training",
        attendees: Array.isArray(data.attendees)
          ? (data.attendees as Attendee[])
          : [],
        attendeeMemberIds: Array.isArray(data.attendeeMemberIds)
          ? (data.attendeeMemberIds as string[])
          : [],
      },
    };
  } catch (err) {
    console.error("getScheduleEventByIdAction Error:", err);
    return {
      success: false,
      message: "Грешка при извличане на събитие от графика.",
      event: null,
    };
  }
}

/**
 * Валидира присъствията от завършена Shadow тренировка обратно в клубния график.
 */
export async function syncShadowAttendanceToScheduleAction(
  eventId: string,
  presentPlayers: Array<{ id: string; displayName?: string }>,
  idToken?: string
) {
  try {
    await ensureAdmin(idToken);
    const db = getAdminDb();
    const eventRef = db.collection("events").doc(eventId);
    const snap = await eventRef.get();
    if (!snap.exists) {
      return { success: false, message: "Събитието от графика не е открито." };
    }
    const data = snap.data() || {};
    const existingAttendees: Attendee[] = Array.isArray(data.attendees)
      ? [...(data.attendees as Attendee[])]
      : [];

    const memberIdsSet = new Set<string>(
      Array.isArray(data.attendeeMemberIds)
        ? (data.attendeeMemberIds as string[])
        : []
    );

    presentPlayers.forEach((p) => {
      memberIdsSet.add(p.id);
      const existing = existingAttendees.find((a) => a.memberId === p.id);
      if (existing) {
        existing.attended = true;
      } else {
        existingAttendees.push({
          memberId: p.id,
          name: p.displayName || "Състезател",
          attended: true,
        });
      }
    });

    await eventRef.update({
      attendees: existingAttendees,
      attendeeMemberIds: Array.from(memberIdsSet),
      updatedAt: new Date().toISOString(),
    });

    await syncLinkedBusinessTripsParticipants(db, eventId, existingAttendees);

    invalidateClubScheduleCaches();
    return {
      success: true,
      message:
        "Присъствията от Shadow тренировката бяха автоматично валидирани в клубния дневник на графика.",
    };
  } catch (err) {
    console.error("syncShadowAttendanceToScheduleAction Error:", err);
    return {
      success: false,
      message: "Грешка при синхронизация на присъствията към графика.",
    };
  }
}
