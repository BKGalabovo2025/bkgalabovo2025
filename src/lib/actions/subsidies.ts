"use server";
import "server-only";

import {
  computeTripRowTotals,
  getTripCalendarYear,
  round2,
} from "@/app/(protected)/accounting/accounting-trip-helpers";
import { ensureAdmin } from "@/lib/auth-utils";
import { getTripOrderNumber } from "@/lib/business-trip-numbers";
import { getAdminDb } from "@/lib/firebase-admin";
import type { BusinessTrip, TripExpense } from "@/types/business-trip.types";
import type { SubsidyReport, SubsidyTripOption } from "@/types/subsidy.types";

export async function getSubsidyWorkspaceAction(
  year: number = 2026,
  siteId: string = "bkgalabovo"
): Promise<{
  success: boolean;
  reports?: SubsidyReport[];
  trips?: SubsidyTripOption[];
  error?: string;
}> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();
    const cleanSiteId = siteId || "bkgalabovo";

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
        title: trip.title || "Командировка",
        destination: trip.destination || "—",
        startDate: trip.startDate || "",
        endDate: trip.endDate || "",
        perDiemTotal: round2(calc.perDiemTotal),
        accomTotal: round2(calc.accomTotal),
        fuelTotal: round2(calc.fuelTotal),
        entryTotal: round2(calc.entryTotal),
        otherTotal: round2(calc.otherTotal),
        totalEUR: round2(calc.rowTotal),
      });
    });

    trips.sort((a, b) =>
      String(a.startDate || "").localeCompare(String(b.startDate || ""))
    );

    return { success: true, reports, trips };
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
    await ensureAdmin();
    const adminDb = getAdminDb();
    const now = new Date().toISOString();
    const cleanPayload = JSON.parse(
      JSON.stringify({
        siteId: report.siteId || "bkgalabovo",
        year: Number(report.year) || 2026,
        title: report.title || "Отчет по субсидия",
        grantor: report.grantor || "Община Гълъбово",
        totalAmountEUR: Number(report.totalAmountEUR) || 0,
        externalExpenses: Array.isArray(report.externalExpenses)
          ? report.externalExpenses
          : [],
        selectedTripIds: Array.isArray(report.selectedTripIds)
          ? report.selectedTripIds
          : [],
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
      return { success: true, id: report.id };
    }

    const docRef = await adminDb
      .collection("subsidy_reports")
      .add(cleanPayload);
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
    await ensureAdmin();
    const adminDb = getAdminDb();
    if (!id || id.startsWith("new_")) {
      return { success: true };
    }
    await adminDb.collection("subsidy_reports").doc(id).delete();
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
