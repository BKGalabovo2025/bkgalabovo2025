"use server";
import "server-only";

import {
  computeTripRowTotals,
  getTripCalendarYear,
  round2,
} from "@/app/(protected)/accounting/accounting-trip-helpers";
import { ensureAdminWithSite } from "@/lib/auth-utils";
import {
  calculateTripExpensesSummary,
  calculateTripTransportTotals,
} from "@/lib/business-trip-calc";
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

export interface AdjustedTripFuelDetail {
  tripId: string;
  orderNumber: string;
  tripTitle: string;
  oldDistanceKm: number;
  newDistanceKm: number;
  oldLiters: number;
  newLiters: number;
  oldFuelEUR: number;
  newFuelEUR: number;
}

export async function adjustTripFuelDistanceAction(params: {
  tripId?: string;
  tripIds?: string[];
  deltaEUR: number;
  siteId?: string;
}): Promise<{
  success: boolean;
  tripId?: string;
  tripTitle?: string;
  oldDistanceKm?: number;
  newDistanceKm?: number;
  oldLiters?: number;
  newLiters?: number;
  oldFuelEUR?: number;
  newFuelEUR?: number;
  adjustedTrips?: AdjustedTripFuelDetail[];
  error?: string;
}> {
  try {
    const cleanSiteId = params.siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const deltaEUR = round2(Number(params.deltaEUR) || 0);
    if (Math.abs(deltaEUR) < 0.005) {
      return { success: false, error: "Няма разлика за изравняване." };
    }
    const uniqueTripIds = Array.from(
      new Set(
        (params.tripIds && params.tripIds.length > 0
          ? params.tripIds
          : params.tripId
            ? [params.tripId]
            : []
        ).filter(Boolean)
      )
    );
    if (uniqueTripIds.length === 0) {
      return { success: false, error: "Липсва избрана командировка." };
    }

    const adminDb = getAdminDb();

    const loaded = await Promise.all(
      uniqueTripIds.map(async (id) => {
        const tripRef = adminDb.collection("business_trips").doc(id);
        const [tripSnap, expSnap] = await Promise.all([
          tripRef.get(),
          adminDb.collection("trip_expenses").where("tripId", "==", id).get(),
        ]);
        if (!tripSnap.exists) return null;
        const trip = {
          id: tripSnap.id,
          ...(tripSnap.data() as Omit<BusinessTrip, "id">),
        };
        const tripExps = expSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TripExpense, "id">),
        }));
        if (trip.transportType !== "fuel_only" || !trip.vehicle) return null;
        const fuelNorm = Number(trip.vehicle.fuelNorm) || 0;
        if (fuelNorm <= 0) return null;
        const summary = calculateTripExpensesSummary(trip, tripExps);
        const transport = calculateTripTransportTotals(
          trip,
          summary.avgFuelPricePerLiterEUR
        );
        if (
          summary.avgFuelPricePerLiterEUR <= 0 ||
          summary.effectiveFuelEUR <= 0
        ) {
          return null;
        }
        const isDailyCommute = trip.vehicle.commuteMode === "daily_commute";
        const tripsCount = Math.max(1, transport.actualTripsCount || 1);
        const currentFieldKm = isDailyCommute
          ? Number(trip.vehicle.singleRoundTripKm ?? 0)
          : Number(trip.vehicle.distanceKm ?? transport.effectiveDistanceKm);
        if (currentFieldKm <= 0) return null;
        return {
          tripRef,
          trip,
          tripExps,
          summary,
          transport,
          isDailyCommute,
          tripsCount,
          currentFieldKm,
        };
      })
    );

    const group = loaded.filter((x): x is NonNullable<typeof x> => x !== null);
    if (group.length === 0) {
      return {
        success: false,
        error:
          "Избраните командировки нямат валидни данни за гориво, разходна норма или километри.",
      };
    }

    const totalCurrentFuelEUR = round2(
      group.reduce((s, g) => s + g.summary.effectiveFuelEUR, 0)
    );
    const targetTotalFuelEUR = round2(totalCurrentFuelEUR + deltaEUR);
    if (targetTotalFuelEUR <= 0) {
      return {
        success: false,
        error: "Целевата сума за гориво трябва да е по-голяма от 0 €.",
      };
    }

    // Дали всички командировки в групата са с еднакво разстояние до същото място
    const minKm = Math.min(...group.map((g) => g.currentFieldKm));
    const maxKm = Math.max(...group.map((g) => g.currentFieldKm));
    const useSharedAbsoluteKm =
      group.length === 1 || Math.abs(maxKm - minKm) <= 20;
    const baseKm = round2(
      group.reduce((s, g) => s + g.currentFieldKm, 0) / group.length
    );

    const evalGroup = (candidateKmOrDelta: number) => {
      const items = group.map((g) => {
        const candidateFieldKm = useSharedAbsoluteKm
          ? Math.max(0.01, candidateKmOrDelta)
          : Math.max(0.01, round2(g.currentFieldKm + candidateKmOrDelta));
        const testTrip: BusinessTrip = {
          ...g.trip,
          vehicle: {
            ...g.trip.vehicle!,
            ...(g.isDailyCommute
              ? { singleRoundTripKm: candidateFieldKm }
              : { distanceKm: candidateFieldKm }),
          },
        };
        const sum = calculateTripExpensesSummary(testTrip, g.tripExps);
        const trans = calculateTripTransportTotals(
          testTrip,
          sum.avgFuelPricePerLiterEUR
        );
        return {
          g,
          candidateFieldKm,
          effectiveDistanceKm: trans.effectiveDistanceKm,
          liters: sum.calcFuelLiters,
          fuelEUR: sum.effectiveFuelEUR,
        };
      });
      const totalFuelEUR = round2(items.reduce((s, it) => s + it.fuelEUR, 0));
      return {
        param: candidateKmOrDelta,
        items,
        totalFuelEUR,
        err: Math.abs(round2(totalFuelEUR - targetTotalFuelEUR)),
      };
    };

    const totalRatePerKm = group.reduce(
      (s, g) =>
        s + g.summary.effectiveFuelEUR / Math.max(0.1, g.currentFieldKm),
      0
    );
    const estDeltaKm = deltaEUR / totalRatePerKm;
    const estParam = useSharedAbsoluteKm
      ? Math.max(0.1, baseKm + estDeltaKm)
      : estDeltaKm;
    const searchRadius = Math.max(3, Math.ceil(Math.abs(estDeltaKm)) + 3);

    // Първо търсим със стъпка 0.1 км (еднаква за всички командировки до това място)
    let best = evalGroup(round2(estParam));
    const start01 = useSharedAbsoluteKm
      ? Math.max(0.1, Math.round((estParam - searchRadius) * 10) / 10)
      : Math.round((estParam - searchRadius) * 10) / 10;
    const end01 = Math.round((estParam + searchRadius) * 10) / 10;
    const refParam = useSharedAbsoluteKm ? baseKm : 0;

    for (let p = start01; p <= end01; p = Math.round((p + 0.1) * 10) / 10) {
      const res = evalGroup(p);
      if (
        res.err < best.err - 1e-9 ||
        (Math.abs(res.err - best.err) <= 1e-9 &&
          Math.abs(res.param - refParam) < Math.abs(best.param - refParam))
      ) {
        best = res;
      }
      if (best.err < 0.005) break;
    }

    // Ако стъпка 0.1 км прескача 1 стотинка, доизравняваме със стъпка 0.01 км (отново еднаква за цялата група)
    if (best.err >= 0.005) {
      const center = best.param;
      const start001 = useSharedAbsoluteKm
        ? Math.max(0.01, Math.round((center - 0.5) * 100) / 100)
        : Math.round((center - 0.5) * 100) / 100;
      const end001 = Math.round((center + 0.5) * 100) / 100;
      for (
        let p = start001;
        p <= end001;
        p = Math.round((p + 0.01) * 100) / 100
      ) {
        const res = evalGroup(p);
        if (
          res.err < best.err - 1e-9 ||
          (Math.abs(res.err - best.err) <= 1e-9 &&
            Math.abs(res.param - refParam) < Math.abs(best.param - refParam))
        ) {
          best = res;
        }
        if (best.err < 0.005) break;
      }
    }

    const now = new Date().toISOString();
    await Promise.all(
      best.items.map(({ g, candidateFieldKm }) => {
        const updatePayload: Record<string, unknown> = {
          updatedAt: now,
          ...(g.isDailyCommute
            ? {
                "vehicle.singleRoundTripKm": candidateFieldKm,
                "vehicle.distanceKm": round2(candidateFieldKm * g.tripsCount),
              }
            : {
                "vehicle.distanceKm": candidateFieldKm,
              }),
        };
        return g.tripRef.update(updatePayload);
      })
    );

    serverCache.invalidatePattern("subsidy:");
    serverCache.invalidatePattern("accounting_bootstrap:");

    const adjustedTrips: AdjustedTripFuelDetail[] = best.items.map((it) => ({
      tripId: it.g.trip.id || "",
      orderNumber: getTripOrderNumber(it.g.trip) || "—",
      tripTitle:
        it.g.trip.title || getTripOrderNumber(it.g.trip) || "Командировка",
      oldDistanceKm: round2(it.g.transport.effectiveDistanceKm),
      newDistanceKm: round2(it.effectiveDistanceKm),
      oldLiters: round2(it.g.summary.calcFuelLiters),
      newLiters: round2(it.liters),
      oldFuelEUR: round2(it.g.summary.effectiveFuelEUR),
      newFuelEUR: round2(it.fuelEUR),
    }));
    const first = adjustedTrips[0];

    return {
      success: true,
      tripId: first.tripId,
      tripTitle: first.tripTitle,
      oldDistanceKm: first.oldDistanceKm,
      newDistanceKm: first.newDistanceKm,
      oldLiters: first.oldLiters,
      newLiters: first.newLiters,
      oldFuelEUR: first.oldFuelEUR,
      newFuelEUR: first.newFuelEUR,
      adjustedTrips,
    };
  } catch (error) {
    console.error("Error in adjustTripFuelDistanceAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при изравняване на километрите и литрите.",
    };
  }
}
