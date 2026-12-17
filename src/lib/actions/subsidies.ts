"use server";
import "server-only";

import {
  computeTripRowTotals,
  getTripCalendarYear,
  round2,
} from "@/app/(protected)/accounting/accounting-trip-helpers";
import { ensureAdminWithSite } from "@/lib/auth-utils";
import {
  getTripDecisionNumber,
  getTripFuelNumber,
  getTripOrderNumber,
  getTripProtocolNumber,
  getTripReportNumber,
  getTripStatementNumber,
} from "@/lib/business-trip-numbers";
import { getAdminDb } from "@/lib/firebase-admin";
import { serverCache } from "@/lib/server-cache";
import type { BusinessTrip, TripExpense } from "@/types/business-trip.types";
import type { SubsidyReport, SubsidyTripOption } from "@/types/subsidy.types";

export async function getSubsidyWorkspaceAction(
  year: number = 2026,
  siteId: string = "bkgalabovo",
  forceRefresh: boolean = false
): Promise<{
  success: boolean;
  reports?: SubsidyReport[];
  trips?: SubsidyTripOption[];
  error?: string;
}> {
  try {
    const cleanSiteId = siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const adminDb = getAdminDb();
    const cacheKey = `subsidy:${cleanSiteId}:${year}`;
    if (forceRefresh) {
      serverCache.invalidate(cacheKey);
    }

    const cached = await serverCache.get<{
      reports: SubsidyReport[];
      trips: SubsidyTripOption[];
    }>(
      cacheKey,
      async () => {
        const docKey = `${cleanSiteId}_${year}`;
        const cacheDoc = forceRefresh
          ? null
          : await adminDb
              .collection("subsidy_workspace_cache")
              .doc(docKey)
              .get();
        const cachedData = cacheDoc?.exists
          ? (cacheDoc.data() as {
              updatedAt?: string;
              reports?: SubsidyReport[];
              trips?: SubsidyTripOption[];
            })
          : null;

        if (
          cachedData?.updatedAt &&
          Array.isArray(cachedData.reports) &&
          Array.isArray(cachedData.trips)
        ) {
          const [subLatest, tripLatest, expLatest] = await Promise.allSettled([
            adminDb
              .collection("subsidy_reports")
              .orderBy("updatedAt", "desc")
              .limit(1)
              .get(),
            adminDb
              .collection("business_trips")
              .orderBy("updatedAt", "desc")
              .limit(1)
              .get(),
            adminDb
              .collection("trip_expenses")
              .orderBy("updatedAt", "desc")
              .limit(1)
              .get(),
          ]);

          const timestamps: string[] = [];
          for (const res of [subLatest, tripLatest, expLatest]) {
            if (res.status === "fulfilled" && !res.value.empty) {
              const ts = res.value.docs[0].data()?.updatedAt;
              if (typeof ts === "string") timestamps.push(ts);
            }
          }
          const latestSourceAt = timestamps.sort().pop();
          if (!latestSourceAt || latestSourceAt <= cachedData.updatedAt) {
            return { reports: cachedData.reports, trips: cachedData.trips };
          }
        }

        const [reportsSnap, tripsSnap, expensesSnap] = await Promise.all([
          adminDb
            .collection("subsidy_reports")
            .where("siteId", "==", cleanSiteId)
            .limit(100)
            .get(),
          adminDb
            .collection("business_trips")
            .where("siteId", "==", cleanSiteId)
            .limit(1000)
            .get(),
          adminDb
            .collection("trip_expenses")
            .where("siteId", "==", cleanSiteId)
            .limit(3000)
            .get(),
        ]);

        const reports: SubsidyReport[] = reportsSnap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<SubsidyReport, "id">),
          }))
          .filter((r) => Number(r.year) === year)
          .sort((a, b) =>
            String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
          );

        const expensesByTrip = new Map<string, TripExpense[]>();
        expensesSnap.docs.forEach((d) => {
          const exp = { id: d.id, ...(d.data() as Omit<TripExpense, "id">) };
          if (!exp.tripId) return;
          const list = expensesByTrip.get(exp.tripId) || [];
          list.push(exp);
          expensesByTrip.set(exp.tripId, list);
        });

        const trips: SubsidyTripOption[] = [];
        tripsSnap.docs.forEach((d) => {
          const trip = { id: d.id, ...(d.data() as Omit<BusinessTrip, "id">) };
          if (getTripCalendarYear(trip) !== year) return;
          const tripExps = expensesByTrip.get(d.id) || [];
          const calc = computeTripRowTotals(trip, tripExps);

          trips.push({
            id: d.id,
            orderNumber: getTripOrderNumber(trip) || "—",
            decisionNumber: getTripDecisionNumber(trip),
            protocolNumber: getTripProtocolNumber(trip),
            statementNumber: getTripStatementNumber(trip),
            fuelNumber: getTripFuelNumber(trip),
            reportNumber: getTripReportNumber(trip),
            title: trip.title || "Командировка",
            destination: trip.destination || "—",
            startDate: trip.startDate || "",
            endDate: trip.endDate || "",
            perDiemTotal: round2(calc.perDiemTotal),
            accomTotal: round2(calc.accomTotal),
            fuelTotal: round2(calc.fuelTotal),
            ...(calc.totalFleetDistanceKm > 0
              ? { fuelDistanceKm: round2(calc.totalFleetDistanceKm) }
              : {}),
            entryTotal: round2(calc.entryTotal),
            otherTotal: round2(calc.otherTotal),
            totalEUR: round2(calc.rowTotal),
            expenses: tripExps.map((e) => ({
              id: e.id || "",
              expenseType: e.expenseType,
              ...(e.documentNumber ? { documentNumber: e.documentNumber } : {}),
              ...(e.documentDate ? { documentDate: e.documentDate } : {}),
              ...(e.supplierName ? { supplierName: e.supplierName } : {}),
              amountEUR: round2(Number(e.amountEUR) || 0),
              ...(e.attachmentUrl ? { attachmentUrl: e.attachmentUrl } : {}),
              ...(e.attachmentName ? { attachmentName: e.attachmentName } : {}),
            })),
          });
        });

        trips.sort((a, b) =>
          String(a.startDate || "").localeCompare(String(b.startDate || ""))
        );

        try {
          await adminDb
            .collection("subsidy_workspace_cache")
            .doc(`${cleanSiteId}_${year}`)
            .set(
              JSON.parse(
                JSON.stringify({
                  siteId: cleanSiteId,
                  year,
                  updatedAt: new Date().toISOString(),
                  reports,
                  trips,
                })
              )
            );
        } catch (cacheErr) {
          console.warn("Failed to write subsidy_workspace_cache:", cacheErr);
        }

        return { reports, trips };
      },
      15_000
    );

    return { success: true, reports: cached.reports, trips: cached.trips };
  } catch (error) {
    console.error("Error in getSubsidyWorkspaceAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на данните за субсидии",
    };
  }
}

export async function saveSubsidyReportAction(
  report: SubsidyReport
): Promise<{ success: boolean; id?: string; error?: string }> {
  try {
    const cleanSiteId = report.siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const adminDb = getAdminDb();
    const now = new Date().toISOString();
    const cleanYear = Number(report.year) || 2026;
    const incomingExpenses = Array.isArray(report.externalExpenses)
      ? report.externalExpenses
      : [];
    const incomingTripIds = Array.isArray(report.selectedTripIds)
      ? report.selectedTripIds
      : [];

    // Сървърна защита от дублиране на фактури и командировки между различни субсидии (ММС, Община и др.)
    const incomingInvoiceIds = new Set(
      incomingExpenses
        .map((e) => e.invoiceId)
        .filter((id): id is string => Boolean(id))
    );
    const incomingTripIdSet = new Set(incomingTripIds);

    if (incomingInvoiceIds.size > 0 || incomingTripIdSet.size > 0) {
      const existingSnap = await adminDb
        .collection("subsidy_reports")
        .where("siteId", "==", cleanSiteId)
        .limit(100)
        .get();

      for (const docSnap of existingSnap.docs) {
        if (docSnap.id === report.id) continue;
        const other = docSnap.data() as Partial<SubsidyReport>;
        if (Number(other.year) !== cleanYear) continue;

        for (const otherExp of other.externalExpenses || []) {
          if (
            otherExp.invoiceId &&
            incomingInvoiceIds.has(otherExp.invoiceId)
          ) {
            return {
              success: false,
              error: `Фактурата "${otherExp.description}" вече е отчетена в субсидия "${other.title || docSnap.id}" (${otherExp.subsidyPoint || "—"}). Не се допуска дублиране.`,
            };
          }
        }

        for (const otherTid of other.selectedTripIds || []) {
          if (incomingTripIdSet.has(otherTid)) {
            let tripLabel = otherTid;
            try {
              const tripSnap = await adminDb
                .collection("business_trips")
                .doc(otherTid)
                .get();
              if (tripSnap.exists) {
                const td = tripSnap.data() || {};
                const no = td.orderNumber ? `№ ${td.orderNumber} ` : "";
                const name = td.tournamentName || td.title || "";
                tripLabel =
                  `${no}${name ? `(${name})` : ""}`.trim() || otherTid;
              }
            } catch {
              // ignore lookup error, fallback to ID
            }
            return {
              success: false,
              error: `Командировка ${tripLabel} вече е отчетена в субсидия "${other.title || docSnap.id}". Не се допуска дублиране.`,
            };
          }
        }
      }
    }

    const cleanPayload = JSON.parse(
      JSON.stringify({
        siteId: cleanSiteId,
        year: cleanYear,
        title: report.title || "Отчет по субсидия",
        grantor: report.grantor || "Община Гълъбово",
        totalAmountEUR: Number(report.totalAmountEUR) || 0,
        externalExpenses: incomingExpenses,
        selectedTripIds: incomingTripIds,
        ...(report.capSettings ? { capSettings: report.capSettings } : {}),
        notes: report.notes || "",
        createdAt: report.createdAt || now,
        updatedAt: now,
      })
    );

    if (report.id && !report.id.startsWith("new_")) {
      await adminDb
        .collection("subsidy_reports")
        .doc(report.id)
        .set(cleanPayload, { merge: true });
      serverCache.invalidatePattern("subsidy:");
      serverCache.invalidatePattern("invoices:");
      return { success: true, id: report.id };
    }

    const docRef = await adminDb
      .collection("subsidy_reports")
      .add(cleanPayload);
    serverCache.invalidatePattern("subsidy:");
    serverCache.invalidatePattern("invoices:");
    return { success: true, id: docRef.id };
  } catch (error) {
    console.error("Error in saveSubsidyReportAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при запис на отчета за субсидия",
    };
  }
}

export async function deleteSubsidyReportAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const adminDb = getAdminDb();
    if (!id || id.startsWith("new_")) {
      await ensureAdminWithSite(undefined, "bkgalabovo");
      return { success: true };
    }
    const docRef = adminDb.collection("subsidy_reports").doc(id);
    const existingSnap = await docRef.get().catch(() => null);
    const existingData = existingSnap?.exists
      ? (existingSnap.data() as { siteId?: string; year?: number })
      : null;

    await ensureAdminWithSite(undefined, existingData?.siteId || "bkgalabovo");
    await docRef.delete();

    if (existingData?.siteId && existingData?.year) {
      await adminDb
        .collection("subsidy_workspace_cache")
        .doc(`${existingData.siteId}_${existingData.year}`)
        .delete()
        .catch(() => undefined);
    }

    serverCache.invalidatePattern("subsidy:");
    serverCache.invalidatePattern("invoices:");
    return { success: true };
  } catch (error) {
    console.error("Error in deleteSubsidyReportAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при изтриване на отчета за субсидия",
    };
  }
}
