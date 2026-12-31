"use server";
import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";

import { logAuditEvent } from "@/lib/audit-logger";
import { ensureAdmin, ensureAdminWithSite } from "@/lib/auth-utils";
import { isAutoDecision, isAutoProtocol } from "@/lib/business-trip-numbers";
import { getAdminDb } from "@/lib/firebase-admin";
import { serializeFirestoreData } from "@/lib/serialize-utils";
import { serverCache } from "@/lib/server-cache";
import { getAllMembersServer } from "@/services/member-service.server";
import { docToScheduleEvent } from "@/services/schedule-service";
import type { ScheduleEvent } from "@/types";
import {
  type BusinessTrip,
  BusinessTripSchema,
  type TripExpense,
  TripExpenseSchema,
} from "@/types/business-trip.types";
import type { Member } from "@/types/member.types";

const FIRESTORE_BATCH_LIMIT = 400;

function getSofiaYear(dateInput?: string): number {
  const target = dateInput ? new Date(dateInput) : new Date();
  const validDate = Number.isNaN(target.getTime()) ? new Date() : target;
  const yearStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Sofia",
    year: "numeric",
  }).format(validDate);
  return parseInt(yearStr, 10) || 2026;
}

async function allocateNextBusinessTripNumber(
  adminDb: FirebaseFirestore.Firestore,
  siteId: string,
  year: number
): Promise<number> {
  const counterRef = adminDb
    .collection("document_counters")
    .doc(`business_trips__${siteId}__${year}`);

  return adminDb.runTransaction(async (tx) => {
    const counterSnap = await tx.get(counterRef);
    let currentLast = counterSnap.exists
      ? Number(counterSnap.data()?.lastNumber || 0)
      : 0;

    if (!counterSnap.exists) {
      const existingSnap = await tx.get(
        adminDb.collection("business_trips").where("siteId", "==", siteId)
      );
      existingSnap.docs.forEach((d) => {
        const trip = d.data() as BusinessTrip;
        const tripYear = getSofiaYear(
          trip.startDate || trip.orderDate || trip.createdAt
        );
        if (tripYear === year && typeof trip.orderNumber === "number") {
          if (trip.orderNumber > currentLast) {
            currentLast = trip.orderNumber;
          }
        }
      });
    }

    const nextNumber = currentLast + 1;
    tx.set(
      counterRef,
      {
        siteId,
        year,
        lastNumber: nextNumber,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    return nextNumber;
  });
}

function revalidateAccountingPaths(tripId?: string): void {
  serverCache.invalidatePattern("accounting_bootstrap:");
  serverCache.invalidatePattern("subsidy:");
  try {
    revalidatePath("/accounting", "layout");
    revalidatePath("/reports/subsidies");
    if (tripId) {
      revalidatePath(`/accounting/trips/${tripId}`, "layout");
    }
  } catch {
    // Ignore outside Next.js request context (e.g. unit tests)
  }
}

/**
 * Server Action to assign sequential order numbers to business trips.
 * Uses Firebase Admin SDK to bypass client-side permission restrictions,
 * ensuring legacy documents without siteId get backfilled and numbered safely.
 */
export async function assignMissingBusinessTripNumbersAction(
  siteId: string = "bkgalabovo"
): Promise<{ success: boolean; count?: number; error?: string }> {
  try {
    await ensureAdminWithSite(undefined, siteId);
    const adminDb = getAdminDb();
    const tripsSnap = await adminDb
      .collection("business_trips")
      .limit(1000)
      .get();

    if (tripsSnap.empty) {
      return { success: true, count: 0 };
    }

    const trips: (BusinessTrip & { id: string })[] = [];
    tripsSnap.forEach((doc) => {
      const data = doc.data() as BusinessTrip;
      // Include trips belonging to this siteId, or legacy trips lacking siteId
      if (!data.siteId || data.siteId === siteId) {
        trips.push({ id: doc.id, ...data });
      }
    });

    const stamp = (t: BusinessTrip) =>
      t.orderDate || t.startDate || t.createdAt || "";
    const yearOf = (t: BusinessTrip) =>
      getSofiaYear(t.orderDate || t.startDate || t.createdAt);

    const maxByYear: Record<number, number> = {};
    trips.forEach((t) => {
      if (t.orderNumber) {
        const y = yearOf(t);
        maxByYear[y] = Math.max(maxByYear[y] ?? 0, t.orderNumber);
      }
    });

    const missing = trips
      .filter((t) => !t.orderNumber && t.id)
      .sort((a, b) => stamp(a).localeCompare(stamp(b)));

    const updatesById = new Map<string, Record<string, unknown>>();
    const now = new Date().toISOString();

    const queueUpdate = (docId: string, fields: Record<string, unknown>) => {
      const existing = updatesById.get(docId) ?? {};
      updatesById.set(docId, { ...existing, ...fields, updatedAt: now });
    };

    for (const t of missing) {
      const y = yearOf(t);
      const n = (maxByYear[y] ?? 0) + 1;
      maxByYear[y] = n;
      queueUpdate(t.id, {
        orderNumber: n,
        ...(isAutoDecision(t.usDecision) ? { usDecision: `${n}-УС` } : {}),
        siteId: t.siteId || siteId || "bkgalabovo",
      });
    }

    // Replace old ID-based decisions on already numbered trips
    for (const t of trips) {
      if (
        t.id &&
        t.orderNumber &&
        isAutoDecision(t.usDecision) &&
        t.usDecision !== `${t.orderNumber}-УС`
      ) {
        queueUpdate(t.id, {
          usDecision: `${t.orderNumber}-УС`,
          siteId: t.siteId || siteId || "bkgalabovo",
        });
      }
    }

    // Backfill siteId on legacy trips that lack it
    for (const t of trips) {
      if (t.id && !t.siteId) {
        queueUpdate(t.id, {
          siteId: siteId || "bkgalabovo",
        });
      }
    }

    const updatedCount = updatesById.size;
    if (updatedCount > 0) {
      let batch = adminDb.batch();
      let opCount = 0;
      for (const [docId, payload] of updatesById.entries()) {
        const ref = adminDb.collection("business_trips").doc(docId);
        batch.update(ref, payload);
        opCount++;
        if (opCount >= FIRESTORE_BATCH_LIMIT) {
          await batch.commit();
          batch = adminDb.batch();
          opCount = 0;
        }
      }
      if (opCount > 0) {
        await batch.commit();
      }
      revalidateAccountingPaths();
    }

    return { success: true, count: updatedCount };
  } catch (error) {
    console.error("Error in assignMissingBusinessTripNumbersAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при присвояване на номера",
    };
  }
}

/**
 * Server Action to renumber all business trips strictly chronologically by startDate.
 * Updates orderNumber (1..N), usDecision (<N>-УС), usProtocolNumber (<N>-ПР),
 * and replaces any hardcoded numbers in saved protocolText and reportText.
 */
export async function renumberAllBusinessTripsChronologicallyAction(
  siteId: string = "bkgalabovo"
): Promise<{ success: boolean; count?: number; error?: string }> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();
    const tripsSnap = await adminDb
      .collection("business_trips")
      .limit(1000)
      .get();

    if (tripsSnap.empty) {
      return { success: true, count: 0 };
    }

    const trips: (BusinessTrip & { id: string })[] = [];
    tripsSnap.forEach((doc) => {
      const data = doc.data() as BusinessTrip;
      if (
        (!data.siteId || data.siteId === siteId) &&
        data.status !== "completed"
      ) {
        trips.push({ id: doc.id, ...data });
      }
    });

    // Group by calendar year
    const yearOf = (t: BusinessTrip) => {
      const d = t.startDate || t.orderDate || t.createdAt || "";
      return new Date(d).getFullYear() || 2026;
    };

    const byYear = Object.groupBy(trips, (t) => yearOf(t)) as Record<
      number,
      (BusinessTrip & { id: string })[]
    >;

    const replaceTextNumbers = (
      text: string | undefined,
      oldNum: number | undefined,
      newNum: number
    ): string | undefined => {
      if (!text || oldNum === undefined || oldNum === newNum) return text;
      let res = text;
      res = res.replace(
        new RegExp(`(?<!\\d)${oldNum}-УС`, "g"),
        `${newNum}-УС`
      );
      res = res.replace(
        new RegExp(`(?<!\\d)${oldNum}-ПР`, "g"),
        `${newNum}-ПР`
      );
      res = res.replace(
        new RegExp(`(?<!\\d)${oldNum}-НР`, "g"),
        `${newNum}-НР`
      );
      res = res.replace(
        new RegExp(`(?<!\\d)${oldNum}-ВД`, "g"),
        `${newNum}-ВД`
      );
      res = res.replace(
        new RegExp(`(?<!\\d)${oldNum}-ПЛ`, "g"),
        `${newNum}-ПЛ`
      );
      res = res.replace(
        new RegExp(`(?<!\\d)${oldNum}-ПС`, "g"),
        `${newNum}-ПС`
      );
      res = res.replace(
        new RegExp(`(?<!\\d)${oldNum}-ДК`, "g"),
        `${newNum}-ДК`
      );

      res = res.replace(
        new RegExp(`(Заповед(?: за командировка)?\\s+№\\s*)${oldNum}\\b`, "gi"),
        `$1${newNum}`
      );
      res = res.replace(
        new RegExp(`(Решение(?: на УС)?\\s+№\\s*)${oldNum}\\b`, "gi"),
        `$1${newNum}`
      );
      res = res.replace(
        new RegExp(`(РЕШЕНИЕ\\s+№\\s*)${oldNum}\\b`, "g"),
        `$1${newNum}`
      );
      res = res.replace(
        new RegExp(`(Протокол\\s+№\\s*)${oldNum}\\b`, "gi"),
        `$1${newNum}`
      );
      return res;
    };

    let updatedCount = 0;
    let batch = adminDb.batch();
    let opCount = 0;
    const now = new Date().toISOString();

    for (const yearStr of Object.keys(byYear)) {
      const yearTrips = byYear[Number(yearStr)];
      // Sort strictly chronologically by startDate
      yearTrips.sort((a, b) => {
        const dateA = a.startDate || a.orderDate || a.createdAt || "";
        const dateB = b.startDate || b.orderDate || b.createdAt || "";
        return dateA.localeCompare(dateB);
      });

      for (let i = 0; i < yearTrips.length; i++) {
        const t = yearTrips[i];
        const newNum = i + 1;
        const oldNum = t.orderNumber;

        const shouldUpdateDecision =
          isAutoDecision(t.usDecision) ||
          (oldNum != null && t.usDecision?.trim() === `${oldNum}-УС`);
        const shouldUpdateProtocol =
          isAutoProtocol(t.usProtocolNumber) ||
          (oldNum != null && t.usProtocolNumber?.trim() === `${oldNum}-ПР`);

        const updatePayload: Record<string, unknown> = {
          orderNumber: newNum,
          ...(shouldUpdateDecision ? { usDecision: `${newNum}-УС` } : {}),
          ...(shouldUpdateProtocol ? { usProtocolNumber: `${newNum}-ПР` } : {}),
          siteId: t.siteId || siteId || "bkgalabovo",
          updatedAt: now,
        };

        if (!t.usDecisionDate && t.orderDate) {
          updatePayload.usDecisionDate = t.orderDate.slice(0, 10);
        }

        if (t.protocolText) {
          updatePayload.protocolText = replaceTextNumbers(
            t.protocolText,
            oldNum,
            newNum
          );
        }

        if (t.reportText) {
          updatePayload.reportText = replaceTextNumbers(
            t.reportText,
            oldNum,
            newNum
          );
        }

        const ref = adminDb.collection("business_trips").doc(t.id);
        batch.update(ref, updatePayload);
        updatedCount++;
        opCount++;

        if (opCount >= FIRESTORE_BATCH_LIMIT) {
          await batch.commit();
          batch = adminDb.batch();
          opCount = 0;
        }
      }
    }

    if (opCount > 0) {
      await batch.commit();
    }
    if (updatedCount > 0) {
      revalidateAccountingPaths();
    }

    return { success: true, count: updatedCount };
  } catch (error) {
    console.error(
      "Error in renumberAllBusinessTripsChronologicallyAction:",
      error
    );
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при хронологичното преномериране",
    };
  }
}

export async function createBusinessTripAction(
  data: Omit<BusinessTrip, "id">
): Promise<{ success: boolean; id?: string; error?: string }> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();

    const athleteSignatures: Record<string, string> = {
      ...(data.signatures?.athletes || {}),
    };

    const chairmanSig = data.signatures?.chairman || null;
    const coachSig = data.signatures?.coach || null;

    if (
      Array.isArray(data.participantsIds) &&
      data.participantsIds.length > 0
    ) {
      const missingIds = data.participantsIds.filter(
        (id) => !athleteSignatures[id]
      );
      if (missingIds.length > 0) {
        try {
          const memberRefs = missingIds.map((id) =>
            adminDb.collection("members").doc(id)
          );
          const memberSnaps = await adminDb.getAll(...memberRefs);
          for (const memberSnap of memberSnaps) {
            if (memberSnap.exists) {
              const mData = memberSnap.data();
              if (mData?.signature && typeof mData.signature === "string") {
                athleteSignatures[memberSnap.id] = mData.signature;
              }
            }
          }
        } catch {
          // Silently continue if batch lookup fails
        }
      }
    }

    const now = new Date().toISOString();
    const siteId = data.siteId || "bkgalabovo";
    const tripYear = getSofiaYear(data.startDate || data.orderDate || now);
    const nextOrderNumber = await allocateNextBusinessTripNumber(
      adminDb,
      siteId,
      tripYear
    );

    const validatedData = BusinessTripSchema.omit({ id: true }).parse({
      ...data,
      siteId,
      orderNumber: data.orderNumber ?? nextOrderNumber,
      usDecision: data.usDecision || `${nextOrderNumber}-УС`,
      usProtocolNumber: data.usProtocolNumber || `${nextOrderNumber}-ПР`,
      signatures: {
        ...data.signatures,
        chairman: chairmanSig || undefined,
        coach: coachSig || undefined,
        athletes: athleteSignatures,
      },
      orderDate: data.orderDate || now,
      createdAt: now,
      updatedAt: now,
    });

    const sanitizedData = JSON.parse(JSON.stringify(validatedData));
    const docRef = await adminDb
      .collection("business_trips")
      .add(sanitizedData);

    await logAuditEvent({
      action: "create_business_trip",
      targetCollection: "business_trips",
      targetId: docRef.id,
      siteId,
      details: `Създадена командировка № ${nextOrderNumber} (${validatedData.destination || ""})`,
    }).catch(() => {});

    revalidateAccountingPaths(docRef.id);
    return { success: true, id: docRef.id };
  } catch (error) {
    console.error("Error in createBusinessTripAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при създаване на командировката",
    };
  }
}

const TRIP_FIELD_LABELS: Record<string, string> = {
  title: "Заглавие",
  destination: "Дестинация",
  startDate: "Начална дата",
  endDate: "Крайна дата",
  coachId: "Треньор / Ръководител",
  coachName: "Име на ръководител",
  coachRole: "Длъжност на ръководител",
  coachIsAthlete: "Треньор като състезател",
  organizer: "Организатор",
  hostClub: "Домакин",
  participantsIds: "Участници / Състезатели",
  transportType: "Вид транспорт",
  expensesCoverage: "Покрити разходи",
  vehicle: "Основно МПС / маршрут",
  additionalVehicles: "Допълнителни автомобили",
  publicTransportDailyFareEUR: "Билет обществен транспорт",
  publicTransportDaysCount: "Брой дни обществен транспорт",
  financials: "Финансови параметри",
  status: "Статус",
  orderDate: "Дата на заповед",
  orderNumber: "Номер на заповед",
  usDecision: "Решение на УС",
  usDecisionDate: "Дата на заседание на УС",
  usProtocolNumber: "Номер на протокол",
  usDecisionNotes: "Бележки на УС",
  usMeetingLocation: "Място на заседание на УС",
  usMeetingTime: "Час на заседание на УС",
  usBoardMembers: "Присъстващи членове на УС",
  usMeetingChair: "Председателстващ заседанието",
  usMeetingSecretary: "Протоколчик",
  protocolText: "Текст на протокола (ПР)",
  reportText: "Текст на доклада (ДК)",
  attachMatchProtocols: "Прикачване на протоколи/класиране",
  matchProtocols: "Файлове с класиране",
  actualDays: "Действителни дни",
  actualNights: "Действителни нощувки",
  participantOverrides: "Корекции на дни/нощувки по участник",
  signatures: "Подписи",
};

const IGNORED_HISTORY_FIELDS = new Set([
  "id",
  "createdAt",
  "updatedAt",
  "editHistory",
  "protocolDownloadedAt",
  "decisionDownloadedAt",
  "orderDownloadedAt",
  "statementDownloadedAt",
  "fuelDownloadedAt",
  "attendanceDownloadedAt",
  "reportDownloadedAt",
  "matchProtocolDownloadedAt",
]);

async function appendTripHistoryEntry(
  adminDb: ReturnType<typeof getAdminDb>,
  tripId: string,
  entry: { at: string; by: string; fields: string[]; summary?: string }
): Promise<void> {
  try {
    await adminDb
      .collection("business_trips")
      .doc(tripId)
      .update({
        editHistory: FieldValue.arrayUnion(entry),
      });
  } catch (histErr) {
    console.warn("Failed to append trip editHistory entry:", histErr);
  }
}

export async function updateBusinessTripAction(
  id: string,
  data: Partial<BusinessTrip>
): Promise<{ success: boolean; error?: string }> {
  try {
    const adminUser = await ensureAdmin();
    const adminDb = getAdminDb();
    const tripRef = adminDb.collection("business_trips").doc(id);
    const prevSnap = await tripRef.get();
    const prevData = (prevSnap.exists ? prevSnap.data() : {}) as Record<
      string,
      unknown
    >;

    const sanitizedData = JSON.parse(JSON.stringify(data)) as Record<
      string,
      unknown
    >;
    const validatedData = BusinessTripSchema.partial().parse(
      sanitizedData
    ) as Record<string, unknown>;

    // CRITICAL: Zod .partial().parse() still applies .default() values (e.g.
    // participantsIds: [], status: "draft", coachIsAthlete: false) for omitted
    // keys! Strip any key that was NOT explicitly provided in `data` so partial
    // updates NEVER wipe participantsIds or reset status/coachIsAthlete.
    const immutableTripKeys = new Set(["id", "createdAt", "editHistory"]);
    const explicitKeys = new Set(Object.keys(sanitizedData));
    const safeValidatedData: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(validatedData)) {
      if (explicitKeys.has(key) && !immutableTripKeys.has(key)) {
        safeValidatedData[key] = val;
      }
    }

    const changedKeys = Object.keys(safeValidatedData).filter((k) => {
      if (IGNORED_HISTORY_FIELDS.has(k)) return false;
      return (
        JSON.stringify(prevData[k] ?? null) !==
        JSON.stringify(safeValidatedData[k] ?? null)
      );
    });

    const nowIso = new Date().toISOString();
    const updatePayload: Record<string, unknown> = {
      ...safeValidatedData,
      updatedAt: nowIso,
    };
    if (data.siteId) {
      updatePayload.siteId = data.siteId;
    }

    if (changedKeys.length > 0) {
      const changedLabels = changedKeys.map((k) => TRIP_FIELD_LABELS[k] || k);
      const historyEntry = {
        at: nowIso,
        by: adminUser.email || adminUser.uid,
        fields: changedLabels,
        summary: `Коригирани полета: ${changedLabels.join(", ")}`,
      };
      updatePayload.editHistory = FieldValue.arrayUnion(historyEntry);
    }

    await tripRef.update(updatePayload);

    // Синхронизиране на качените протоколи/класирания към свързаното събитие в графика
    if (
      explicitKeys.has("matchProtocols") &&
      Array.isArray(safeValidatedData.matchProtocols)
    ) {
      try {
        let linkedEventId =
          typeof safeValidatedData.eventId === "string"
            ? safeValidatedData.eventId
            : "";
        if (!linkedEventId) {
          const tripSnap = await adminDb
            .collection("business_trips")
            .doc(id)
            .get();
          const tripEventId = tripSnap.data()?.eventId;
          if (typeof tripEventId === "string") {
            linkedEventId = tripEventId;
          }
        }
        if (linkedEventId) {
          const eventRef = adminDb.collection("events").doc(linkedEventId);
          const eventSnap = await eventRef.get();
          if (eventSnap.exists) {
            const mappedStandings = (
              safeValidatedData.matchProtocols as Array<{
                id: string;
                name: string;
                url: string;
                size?: number;
                contentType?: string;
                createdAt?: string;
              }>
            ).map((p) => ({
              id: p.id,
              name: p.name,
              url: p.url,
              ...(typeof p.size === "number" ? { size: p.size } : {}),
              ...(p.contentType ? { contentType: p.contentType } : {}),
              createdAt: p.createdAt || new Date().toISOString(),
            }));
            await eventRef.update({
              standingsAttachments: mappedStandings,
              updatedAt: new Date().toISOString(),
            });
            try {
              revalidatePath("/schedule");
              revalidatePath("/reports");
            } catch {
              // Ignore outside Next.js request context
            }
          }
        }
      } catch (syncErr) {
        console.warn("Failed to sync matchProtocols to linked event:", syncErr);
      }
    }

    await logAuditEvent({
      action: "update_business_trip",
      targetCollection: "business_trips",
      targetId: id,
      siteId: (data.siteId as string) || "bkgalabovo",
      details: `Обновена командировка (${Object.keys(safeValidatedData).join(", ")})`,
      userId: adminUser.uid,
      userEmail: adminUser.email || undefined,
    }).catch(() => {});
    revalidateAccountingPaths(id);
    return { success: true };
  } catch (error) {
    console.error("Error in updateBusinessTripAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при обновяване на командировката",
    };
  }
}

export async function deleteBusinessTripAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();

    const tripRef = adminDb.collection("business_trips").doc(id);
    const tripSnap = await tripRef.get();
    if (!tripSnap.exists) {
      return { success: true };
    }

    const tripData = tripSnap.data() || {};
    const tripSiteId =
      typeof tripData.siteId === "string" && tripData.siteId
        ? tripData.siteId
        : "bkgalabovo";
    await ensureAdminWithSite(undefined, tripSiteId);

    if (tripData.status === "completed") {
      return {
        success: false,
        error:
          "Приключена командировка не може да бъде изтрита. Отключете я първо.",
      };
    }

    const [expensesSnap, tokensSnap] = await Promise.all([
      adminDb.collection("trip_expenses").where("tripId", "==", id).get(),
      adminDb.collection("trip_signing_tokens").where("tripId", "==", id).get(),
    ]);

    const refsToDelete = [
      ...expensesSnap.docs.map((d) => d.ref),
      ...tokensSnap.docs.map((d) => d.ref),
      tripRef,
    ];
    for (let i = 0; i < refsToDelete.length; i += FIRESTORE_BATCH_LIMIT) {
      const batch = adminDb.batch();
      refsToDelete
        .slice(i, i + FIRESTORE_BATCH_LIMIT)
        .forEach((ref) => batch.delete(ref));
      await batch.commit();
    }

    await logAuditEvent({
      action: "delete_business_trip",
      targetCollection: "business_trips",
      targetId: id,
      details: `Изтрита командировка ID: ${id}`,
    }).catch(() => {});

    // Do not retroactively renumber existing/completed trips on deletion to preserve audit trail.
    revalidateAccountingPaths(id);
    return { success: true };
  } catch (error) {
    console.error("Error in deleteBusinessTripAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при изтриване на командировката",
    };
  }
}

export async function addTripExpenseAction(
  data: Omit<TripExpense, "id">
): Promise<{ success: boolean; id?: string; error?: string }> {
  try {
    const adminUser = await ensureAdmin();
    const adminDb = getAdminDb();

    const validatedData = TripExpenseSchema.omit({ id: true }).parse({
      ...data,
      createdAt: new Date().toISOString(),
    });
    const sanitizedData = JSON.parse(JSON.stringify(validatedData));

    const docRef = await adminDb.collection("trip_expenses").add(sanitizedData);
    await appendTripHistoryEntry(adminDb, validatedData.tripId, {
      at: new Date().toISOString(),
      by: adminUser.email || adminUser.uid,
      fields: ["Добавен разход"],
      summary: `Добавен разход: ${validatedData.expenseType} (${validatedData.amountEUR.toFixed(2)} EUR${validatedData.documentNumber ? `, док. № ${validatedData.documentNumber}` : ""})`,
    });
    revalidateAccountingPaths(validatedData.tripId);
    return { success: true, id: docRef.id };
  } catch (error) {
    console.error("Error in addTripExpenseAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при добавяне на разхода",
    };
  }
}

export async function updateTripExpenseAction(
  id: string,
  data: Partial<TripExpense>
): Promise<{ success: boolean; error?: string }> {
  try {
    const adminUser = await ensureAdmin();
    const adminDb = getAdminDb();

    const expenseRef = adminDb.collection("trip_expenses").doc(id);
    const expenseSnap = await expenseRef.get();
    const existingExpense = expenseSnap.exists
      ? (expenseSnap.data() as Partial<TripExpense>)
      : {};

    const sanitizedInput = JSON.parse(JSON.stringify(data)) as Record<
      string,
      unknown
    >;
    const validatedData = TripExpenseSchema.partial().parse(
      sanitizedInput
    ) as Record<string, unknown>;

    const immutableExpenseKeys = new Set([
      "id",
      "createdAt",
      "tripId",
      "siteId",
    ]);
    const explicitKeys = new Set(Object.keys(sanitizedInput));
    const safeValidatedData: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(validatedData)) {
      if (explicitKeys.has(key) && !immutableExpenseKeys.has(key)) {
        safeValidatedData[key] = val;
      }
    }

    await expenseRef.update({
      ...safeValidatedData,
      updatedAt: new Date().toISOString(),
    });
    const linkedTripId =
      typeof data.tripId === "string"
        ? data.tripId
        : typeof existingExpense.tripId === "string"
          ? existingExpense.tripId
          : undefined;
    if (linkedTripId) {
      const amt =
        typeof safeValidatedData.amountEUR === "number"
          ? safeValidatedData.amountEUR
          : typeof existingExpense.amountEUR === "number"
            ? existingExpense.amountEUR
            : undefined;
      await appendTripHistoryEntry(adminDb, linkedTripId, {
        at: new Date().toISOString(),
        by: adminUser.email || adminUser.uid,
        fields: ["Корекция на разход"],
        summary: `Редактиран разход${amt != null ? ` (${amt.toFixed(2)} EUR)` : ""}${existingExpense.documentNumber ? `, док. № ${existingExpense.documentNumber}` : ""}`,
      });
    }
    revalidateAccountingPaths(linkedTripId);
    return { success: true };
  } catch (error) {
    console.error("Error in updateTripExpenseAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при обновяване на разхода",
    };
  }
}

export async function deleteTripExpenseAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const adminUser = await ensureAdmin();
    const adminDb = getAdminDb();

    const expenseRef = adminDb.collection("trip_expenses").doc(id);
    const expenseSnap = await expenseRef.get();
    const existingExpense = expenseSnap.exists
      ? (expenseSnap.data() as Partial<TripExpense>)
      : {};
    await expenseRef.delete();
    if (existingExpense.tripId) {
      await appendTripHistoryEntry(adminDb, existingExpense.tripId, {
        at: new Date().toISOString(),
        by: adminUser.email || adminUser.uid,
        fields: ["Изтрит разход"],
        summary: `Изтрит разход: ${existingExpense.expenseType || "разход"}${typeof existingExpense.amountEUR === "number" ? ` (${existingExpense.amountEUR.toFixed(2)} EUR)` : ""}${existingExpense.documentNumber ? `, док. № ${existingExpense.documentNumber}` : ""}`,
      });
    }
    revalidateAccountingPaths(existingExpense.tripId);
    return { success: true };
  } catch (error) {
    console.error("Error in deleteTripExpenseAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при изтриване на разхода",
    };
  }
}

export async function logExpenseAttachmentDownloadAction(
  expenseId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();

    await adminDb.collection("trip_expenses").doc(expenseId).update({
      attachmentDownloadedAt: new Date().toISOString(),
    });
    revalidateAccountingPaths();
    return { success: true };
  } catch (error) {
    console.error("Error in logExpenseAttachmentDownloadAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при запис на свалянето",
    };
  }
}

export async function getBusinessTripsAction(
  siteId: string = "bkgalabovo"
): Promise<{ success: boolean; data?: BusinessTrip[]; error?: string }> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();
    const snap = await adminDb
      .collection("business_trips")
      .where("siteId", "==", siteId)
      .get();

    const trips = snap.docs.map((doc) =>
      serializeFirestoreData({ id: doc.id, ...doc.data() })
    ) as BusinessTrip[];

    trips.sort(
      (a, b) =>
        new Date(b.startDate || 0).getTime() -
        new Date(a.startDate || 0).getTime()
    );
    return { success: true, data: trips };
  } catch (error) {
    console.error("Error in getBusinessTripsAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на командировките",
    };
  }
}

export async function getBusinessTripsByEventIdAction(
  eventId: string,
  siteId: string = "bkgalabovo"
): Promise<{ success: boolean; data?: BusinessTrip[]; error?: string }> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();
    const snap = await adminDb
      .collection("business_trips")
      .where("siteId", "==", siteId)
      .where("eventId", "==", eventId)
      .get();

    const trips = snap.docs.map((doc) =>
      serializeFirestoreData({ id: doc.id, ...doc.data() })
    ) as BusinessTrip[];

    trips.sort(
      (a, b) =>
        new Date(b.startDate || 0).getTime() -
        new Date(a.startDate || 0).getTime()
    );
    return { success: true, data: trips };
  } catch (error) {
    console.error("Error in getBusinessTripsByEventIdAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на командировките за събитието",
    };
  }
}

export async function getBusinessTripByIdAction(
  id: string
): Promise<{ success: boolean; data?: BusinessTrip | null; error?: string }> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();
    const docSnap = await adminDb.collection("business_trips").doc(id).get();
    if (!docSnap.exists) {
      return { success: true, data: null };
    }
    const trip = serializeFirestoreData({
      id: docSnap.id,
      ...docSnap.data(),
    }) as BusinessTrip;
    return { success: true, data: trip };
  } catch (error) {
    console.error("Error in getBusinessTripByIdAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на командировката",
    };
  }
}

export async function getTripExpensesAction(
  tripId: string,
  siteId?: string
): Promise<{ success: boolean; data?: TripExpense[]; error?: string }> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();
    let ref: FirebaseFirestore.Query = adminDb
      .collection("trip_expenses")
      .where("tripId", "==", tripId);
    if (siteId) {
      ref = ref.where("siteId", "==", siteId);
    }
    const snap = await ref.get();
    const expenses = snap.docs.map((doc) =>
      serializeFirestoreData({ id: doc.id, ...doc.data() })
    ) as TripExpense[];

    expenses.sort(
      (a, b) =>
        new Date(b.createdAt || 0).getTime() -
        new Date(a.createdAt || 0).getTime()
    );
    return { success: true, data: expenses };
  } catch (error) {
    console.error("Error in getTripExpensesAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на разходите",
    };
  }
}

export async function getExpensesBySiteAction(
  siteId: string = "bkgalabovo"
): Promise<{ success: boolean; data?: TripExpense[]; error?: string }> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();
    const snap = await adminDb
      .collection("trip_expenses")
      .where("siteId", "==", siteId)
      .get();

    const expenses = snap.docs.map((doc) =>
      serializeFirestoreData({ id: doc.id, ...doc.data() })
    ) as TripExpense[];

    expenses.sort(
      (a, b) =>
        new Date(b.createdAt || 0).getTime() -
        new Date(a.createdAt || 0).getTime()
    );
    return { success: true, data: expenses };
  } catch (error) {
    console.error("Error in getExpensesBySiteAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на всички разходи",
    };
  }
}

export async function getAccountingBootstrapAction(
  siteId: string = "bkgalabovo"
): Promise<{
  success: boolean;
  data?: {
    trips: BusinessTrip[];
    expenses: TripExpense[];
    members: Member[];
    events: ScheduleEvent[];
  };
  error?: string;
}> {
  try {
    await ensureAdminWithSite(undefined, siteId);
    const cacheKey = `accounting_bootstrap:${siteId}`;
    const data = await serverCache.get(
      cacheKey,
      async () => {
        const adminDb = getAdminDb();
        const [tripsSnap, expSnap, members, eventsSnap] = await Promise.all([
          adminDb
            .collection("business_trips")
            .where("siteId", "==", siteId)
            .limit(500)
            .get(),
          adminDb
            .collection("trip_expenses")
            .where("siteId", "==", siteId)
            .limit(2000)
            .get(),
          getAllMembersServer(siteId),
          adminDb
            .collection("events")
            .where("siteId", "==", siteId)
            .limit(2000)
            .get(),
        ]);

        const trips = tripsSnap.docs.map((doc) =>
          serializeFirestoreData({ id: doc.id, ...doc.data() })
        ) as BusinessTrip[];
        trips.sort(
          (a, b) =>
            new Date(b.startDate || 0).getTime() -
            new Date(a.startDate || 0).getTime()
        );

        const expenses = expSnap.docs.map((doc) =>
          serializeFirestoreData({ id: doc.id, ...doc.data() })
        ) as TripExpense[];
        expenses.sort(
          (a, b) =>
            new Date(b.createdAt || 0).getTime() -
            new Date(a.createdAt || 0).getTime()
        );

        const events = eventsSnap.docs
          .map((d) => docToScheduleEvent(d as never))
          .filter(Boolean)
          .filter((ev) => {
            const evSiteId = (ev as ScheduleEvent & { siteId?: string }).siteId;
            return (
              evSiteId === siteId || (!evSiteId && siteId === "bkgalabovo")
            );
          })
          .map((ev) => serializeFirestoreData(ev)) as ScheduleEvent[];

        return { trips, expenses, members, events };
      },
      5 * 60_000
    );

    return {
      success: true,
      data,
    };
  } catch (error) {
    console.error("Error in getAccountingBootstrapAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на счетоводния модул",
    };
  }
}

export async function getTournamentResultsSummaryAction(
  eventId: string,
  participantIds: string[] = []
): Promise<{ success: boolean; summary?: string; error?: string }> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();

    const eventSnap = await adminDb.collection("events").doc(eventId).get();
    if (!eventSnap.exists) {
      return { success: false, error: "Събитието не е намерено в графика." };
    }
    const eventData = eventSnap.data() as {
      tournamentId?: string | null;
      title?: string;
    };
    const tournamentId = eventData?.tournamentId;
    if (!tournamentId) {
      return {
        success: false,
        error: "Към това събитие няма свързан турнир в модул „Турнири“.",
      };
    }

    const [tSnap, entriesSnap, matchesSnap] = await Promise.all([
      adminDb.collection("tournaments").doc(tournamentId).get(),
      adminDb
        .collection("tournament_entries")
        .where("tournamentId", "==", tournamentId)
        .get(),
      adminDb
        .collection("tournament_matches")
        .where("tournamentId", "==", tournamentId)
        .get(),
    ]);

    if (!tSnap.exists) {
      return { success: false, error: "Свързаният турнир не е намерен." };
    }

    const tournament = tSnap.data() as { name?: string; title?: string };
    const entries = entriesSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as {
        memberId?: string;
        partnerMemberId?: string;
        externalName?: string;
        categoryId?: string;
        pointsAwarded?: number;
      }),
    }));

    const clubEntries = entries.filter(
      (e) =>
        (e.memberId &&
          (participantIds.length === 0 ||
            participantIds.includes(e.memberId))) ||
        (e.partnerMemberId &&
          (participantIds.length === 0 ||
            participantIds.includes(e.partnerMemberId)))
    );

    if (clubEntries.length === 0) {
      return {
        success: false,
        error: "Няма записани клубни участници в свързания турнир.",
      };
    }

    const matches = matchesSnap.docs.map(
      (d) =>
        d.data() as {
          player1EntryId?: string | null;
          player2EntryId?: string | null;
          winnerEntryId?: string;
          status?: string;
          stage?: string;
        }
    );

    const clubEntryIds = new Set(clubEntries.map((e) => e.id));
    let totalMatches = 0;
    let totalWins = 0;
    matches.forEach((m) => {
      if (m.status !== "completed") return;
      const p1Club = Boolean(
        m.player1EntryId && clubEntryIds.has(m.player1EntryId)
      );
      const p2Club = Boolean(
        m.player2EntryId && clubEntryIds.has(m.player2EntryId)
      );
      if (p1Club || p2Club) {
        totalMatches++;
        if (m.winnerEntryId && clubEntryIds.has(m.winnerEntryId)) {
          totalWins++;
        }
      }
    });

    const tName =
      tournament.name || tournament.title || eventData.title || "Турнир";
    const lines = [
      `\nРезултати от модул „Турнири“ (${tName}):`,
      `- Записани участия на клубни състезатели: ${clubEntries.length}`,
      `- Изиграни срещи: ${totalMatches}, от които победи: ${totalWins}`,
    ];

    return { success: true, summary: lines.join("\n") };
  } catch (error) {
    console.error("Error in getTournamentResultsSummaryAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при импортиране на резултатите от турнира",
    };
  }
}

export async function logTripProtocolDownloadAction(
  tripId: string,
  protocolId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();

    const tripRef = adminDb.collection("business_trips").doc(tripId);
    const snap = await tripRef.get();
    if (!snap.exists) {
      return { success: true };
    }
    const tripData = snap.data() as BusinessTrip;
    const now = new Date().toISOString();

    let updatedProtocols = tripData.matchProtocols;
    if (updatedProtocols && protocolId) {
      updatedProtocols = updatedProtocols.map((p) =>
        p.id === protocolId ? { ...p, downloadedAt: now } : p
      );
    }

    await tripRef.update({
      matchProtocolDownloadedAt: now,
      ...(updatedProtocols ? { matchProtocols: updatedProtocols } : {}),
      updatedAt: now,
    });
    revalidateAccountingPaths(tripId);
    return { success: true };
  } catch (error) {
    console.error("Error in logTripProtocolDownloadAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при запис на свалянето на протокола",
    };
  }
}

export interface VehiclePreset {
  id: string;
  label: string;
  brand: string;
  regNumber: string;
  fuelType: "бензин" | "дизел" | "газ";
  fuelNorm: number;
}

export async function getTripVehiclePresetsAction(): Promise<{
  success: boolean;
  presets: VehiclePreset[];
}> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();
    const snap = await adminDb
      .collection("club_settings")
      .doc("trip_presets")
      .get();
    if (!snap.exists) {
      return { success: true, presets: [] };
    }
    const data = snap.data() as { vehicles?: VehiclePreset[] };
    return {
      success: true,
      presets: Array.isArray(data?.vehicles) ? data.vehicles : [],
    };
  } catch (error) {
    console.error("Error in getTripVehiclePresetsAction:", error);
    return { success: false, presets: [] };
  }
}

export async function saveTripVehiclePresetAction(
  preset: Omit<VehiclePreset, "id">
): Promise<{ success: boolean; presets?: VehiclePreset[]; error?: string }> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();
    const ref = adminDb.collection("club_settings").doc("trip_presets");
    const snap = await ref.get();
    const existing = snap.exists
      ? ((snap.data() as { vehicles?: VehiclePreset[] })?.vehicles ?? [])
      : [];

    const normalizedReg = preset.regNumber.trim().toUpperCase();
    const filtered = existing.filter(
      (v) => v.regNumber.trim().toUpperCase() !== normalizedReg
    );
    const next: VehiclePreset[] = [
      {
        ...preset,
        regNumber: normalizedReg,
        id: normalizedReg || `${Date.now()}`,
      },
      ...filtered,
    ].slice(0, 12);

    await ref.set(
      {
        vehicles: next,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    return { success: true, presets: next };
  } catch (error) {
    console.error("Error in saveTripVehiclePresetAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при запазване на МПС шаблона",
    };
  }
}

/**
 * Adds athletes discovered in uploaded tournament protocols/standings
 * to both the business trip (participantsIds) and the linked schedule event.
 */
export async function addMissingAthletesFromProtocolAction(
  tripId: string,
  memberIds: string[]
): Promise<{ success: boolean; addedCount?: number; error?: string }> {
  try {
    const cleanIds = Array.from(
      new Set(memberIds.filter((id) => typeof id === "string" && id.trim()))
    );
    if (cleanIds.length === 0) {
      return { success: true, addedCount: 0 };
    }

    const adminDb = getAdminDb();
    const tripRef = adminDb.collection("business_trips").doc(tripId);
    const tripSnap = await tripRef.get();
    if (!tripSnap.exists) {
      return { success: false, error: "Командировката не е намерена." };
    }

    const tripData = tripSnap.data() as BusinessTrip;
    const siteId = tripData.siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, siteId);

    if (tripData.status === "completed") {
      return {
        success: false,
        error:
          "Приключена командировка е заключена. Отключете я преди добавяне на участници.",
      };
    }

    const memberRefs = cleanIds.map((id) =>
      adminDb.collection("members").doc(id)
    );
    const memberSnaps = await adminDb.getAll(...memberRefs);
    const membersById = new Map<string, Member>();
    for (const snap of memberSnaps) {
      if (snap.exists) {
        membersById.set(snap.id, { id: snap.id, ...snap.data() } as Member);
      }
    }

    const nowIso = new Date().toISOString();
    const existingParticipantIds = new Set(tripData.participantsIds || []);
    const nextParticipantsIds = [...(tripData.participantsIds || [])];
    const nextSignatures = { ...(tripData.signatures?.athletes || {}) };
    let tripAdded = 0;

    for (const id of cleanIds) {
      const m = membersById.get(id);
      if (!m) continue;
      if (m.isCoach && id === tripData.coachId && !tripData.coachIsAthlete) {
        continue;
      }
      if (!existingParticipantIds.has(id)) {
        existingParticipantIds.add(id);
        nextParticipantsIds.push(id);
        tripAdded++;
      }
      if (
        !nextSignatures[id] &&
        typeof m.signature === "string" &&
        m.signature
      ) {
        nextSignatures[id] = m.signature;
      }
    }

    const batch = adminDb.batch();
    batch.update(tripRef, {
      participantsIds: nextParticipantsIds,
      "signatures.athletes": nextSignatures,
      updatedAt: nowIso,
    });

    let eventAdded = 0;
    if (tripData.eventId) {
      const eventRef = adminDb.collection("events").doc(tripData.eventId);
      const eventSnap = await eventRef.get();
      if (eventSnap.exists) {
        const eventData = eventSnap.data() || {};
        const existingAttendees = Array.isArray(eventData.attendees)
          ? [...(eventData.attendees as Array<Record<string, unknown>>)]
          : [];
        const existingEventIds = new Set(
          existingAttendees.map((a) => String(a.memberId || ""))
        );

        for (const id of cleanIds) {
          if (existingEventIds.has(id)) {
            const idx = existingAttendees.findIndex((a) => a.memberId === id);
            if (idx !== -1 && !existingAttendees[idx].attended) {
              existingAttendees[idx] = {
                ...existingAttendees[idx],
                attended: true,
              };
              eventAdded++;
            }
            continue;
          }
          const m = membersById.get(id);
          if (!m) continue;
          const fullName =
            [m.firstName, m.middleName, m.lastName]
              .filter(Boolean)
              .join(" ")
              .trim() ||
            m.name ||
            "Unknown";
          existingAttendees.push({
            memberId: id,
            name: fullName,
            attended: true,
            ...(m.isCoach ? { paymentStatus: "paid" } : {}),
          });
          existingEventIds.add(id);
          eventAdded++;
        }

        const attendeeMemberIds = existingAttendees
          .filter((a) => Boolean(a.attended) && typeof a.memberId === "string")
          .map((a) => String(a.memberId));

        batch.update(eventRef, {
          attendees: existingAttendees,
          attendeeMemberIds,
          updatedAt: nowIso,
        });
      }
    }

    await batch.commit();
    revalidateAccountingPaths(tripId);
    try {
      revalidatePath("/schedule");
    } catch {
      // ignore outside request context
    }

    return { success: true, addedCount: Math.max(tripAdded, eventAdded) };
  } catch (error) {
    console.error("Error in addMissingAthletesFromProtocolAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при добавяне на участниците",
    };
  }
}
