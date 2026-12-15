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
import {
  INVOICE_CATEGORY_LABELS,
  type InvoiceCategory,
  type InvoiceSubsidyAllocation,
  type WarehouseInvoice,
} from "@/types/invoice.types";
import {
  SUBSIDY_CATEGORY_LABELS,
  type SubsidyReport,
} from "@/types/subsidy.types";

const mapTripExpenseTypeToInvoiceCategory = (
  expenseType?: string
): InvoiceCategory => {
  if (expenseType === "fuel" || expenseType === "transport") return "fuel";
  if (expenseType === "accommodation") return "accommodation";
  if (expenseType === "entry_fee") return "entry_fee";
  return "other";
};

export async function getInvoicesWarehouseAction(
  year: number = 2026,
  siteId: string = "bkgalabovo"
): Promise<{
  success: boolean;
  invoices?: WarehouseInvoice[];
  error?: string;
}> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();
    const cleanSiteId = siteId || "bkgalabovo";

    const [manualSnap, tripsSnap, expensesSnap, subsidySnap] =
      await Promise.all([
        adminDb
          .collection("invoices")
          .where("siteId", "==", cleanSiteId)
          .limit(1000)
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
        adminDb
          .collection("subsidy_reports")
          .where("siteId", "==", cleanSiteId)
          .limit(100)
          .get(),
      ]);

    // 1. Индекс на разпределенията по субсидии
    const allocationsByInvoiceId = new Map<
      string,
      InvoiceSubsidyAllocation[]
    >();
    const allocationsByTripId = new Map<string, InvoiceSubsidyAllocation[]>();

    subsidySnap.docs.forEach((d) => {
      const rep = { id: d.id, ...(d.data() as Omit<SubsidyReport, "id">) };
      if (Number(rep.year) !== year) return;

      (rep.externalExpenses || []).forEach((item) => {
        if (!item.invoiceId) return;
        const list = allocationsByInvoiceId.get(item.invoiceId) || [];
        list.push({
          subsidyId: rep.id,
          subsidyTitle: rep.title,
          subsidyGrantor: rep.grantor,
          subsidyPoint:
            item.subsidyPoint || SUBSIDY_CATEGORY_LABELS[item.category],
        });
        allocationsByInvoiceId.set(item.invoiceId, list);
      });

      (rep.selectedTripIds || []).forEach((tid) => {
        const list = allocationsByTripId.get(tid) || [];
        list.push({
          subsidyId: rep.id,
          subsidyTitle: rep.title,
          subsidyGrantor: rep.grantor,
          subsidyPoint: "Командировка",
        });
        allocationsByTripId.set(tid, list);
      });
    });

    // 2. Карта на командировките за годината
    const tripsById = new Map<
      string,
      BusinessTrip & { id: string; orderNum: string }
    >();
    tripsSnap.docs.forEach((d) => {
      const trip = { id: d.id, ...(d.data() as Omit<BusinessTrip, "id">) };
      if (getTripCalendarYear(trip) !== year) return;
      tripsById.set(d.id, {
        ...trip,
        orderNum: getTripOrderNumber(trip) || "—",
      });
    });

    const result: WarehouseInvoice[] = [];
    const seenIds = new Set<string>();

    // 3. Ръчно качени фактури в склада (пера, МТО, наеми и др.)
    manualSnap.docs.forEach((d) => {
      const data = d.data() as Partial<WarehouseInvoice>;
      if (Number(data.year) !== year) return;
      const invoiceId = d.id;
      seenIds.add(invoiceId);
      result.push({
        id: invoiceId,
        siteId: cleanSiteId,
        year,
        source: data.source === "trip" ? "trip" : "manual",
        category: (data.category as InvoiceCategory) || "other",
        description:
          data.description ||
          INVOICE_CATEGORY_LABELS[
            (data.category as InvoiceCategory) || "other"
          ],
        supplierName: data.supplierName || undefined,
        documentNumber: data.documentNumber || undefined,
        documentDate: data.documentDate || undefined,
        amountEUR: round2(Number(data.amountEUR) || 0),
        attachmentUrl: data.attachmentUrl || undefined,
        attachmentName: data.attachmentName || undefined,
        tripId: data.tripId || undefined,
        tripOrderNumber: data.tripOrderNumber || undefined,
        tripTitle: data.tripTitle || undefined,
        allocations: [
          ...(allocationsByInvoiceId.get(invoiceId) || []),
          ...(data.tripId ? allocationsByTripId.get(data.tripId) || [] : []),
        ],
        createdAt: data.createdAt,
      });
    });

    // 4. Автоматично извлечени фактури/бонове от командировки (trip_expenses)
    expensesSnap.docs.forEach((d) => {
      const exp = { id: d.id, ...(d.data() as Omit<TripExpense, "id">) };
      if (!exp.tripId) return;
      const trip = tripsById.get(exp.tripId);
      if (!trip) return;

      // Показваме разходи, които имат прикачен файл, номер на документ или сума > 0
      if (
        !exp.attachmentUrl &&
        !exp.documentNumber &&
        (exp.amountEUR || 0) <= 0
      )
        return;

      const invoiceId = `trip_exp_${d.id}`;
      if (seenIds.has(invoiceId)) return;
      seenIds.add(invoiceId);

      const category = mapTripExpenseTypeToInvoiceCategory(exp.expenseType);
      let effectiveAmountEUR = round2(Number(exp.amountEUR) || 0);
      let extraNote = "";
      if (exp.expenseType === "fuel") {
        const calc = computeTripRowTotals(trip, [exp]);
        if (calc.fuelTotal > 0) {
          extraNote = ` (${effectiveAmountEUR.toFixed(2)} €/л)`;
          effectiveAmountEUR = round2(calc.fuelTotal);
        }
      }
      const mergedAllocs = [
        ...(allocationsByInvoiceId.get(invoiceId) || []),
        ...(allocationsByTripId.get(exp.tripId) || []),
      ];

      result.push({
        id: invoiceId,
        siteId: cleanSiteId,
        year,
        source: "trip",
        category,
        description: `${
          exp.notes ||
          exp.supplierName ||
          `${INVOICE_CATEGORY_LABELS[category]} (${trip.title})`
        }${extraNote}`,
        supplierName: exp.supplierName || undefined,
        documentNumber: exp.documentNumber || undefined,
        documentDate:
          exp.documentDate ||
          (trip.startDate ? trip.startDate.split("T")[0] : undefined),
        amountEUR: effectiveAmountEUR,
        attachmentUrl: exp.attachmentUrl || undefined,
        attachmentName: exp.attachmentName || undefined,
        tripId: exp.tripId,
        tripOrderNumber: trip.orderNum,
        tripTitle: trip.title,
        allocations: mergedAllocs,
        createdAt: exp.createdAt || trip.startDate,
      });
    });

    result.sort((a, b) =>
      String(b.documentDate || b.createdAt || "").localeCompare(
        String(a.documentDate || a.createdAt || "")
      )
    );

    return { success: true, invoices: result };
  } catch (error) {
    console.error("Error in getInvoicesWarehouseAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на склада с фактури",
    };
  }
}

export async function createManualInvoiceAction(payload: {
  siteId?: string;
  year: number;
  category: InvoiceCategory;
  description: string;
  supplierName?: string;
  documentNumber?: string;
  documentDate?: string;
  amountEUR: number;
  attachmentUrl?: string;
  attachmentName?: string;
}): Promise<{ success: boolean; id?: string; error?: string }> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();
    const now = new Date().toISOString();
    const cleanPayload = JSON.parse(
      JSON.stringify({
        siteId: payload.siteId || "bkgalabovo",
        year: Number(payload.year) || 2026,
        source: "manual",
        category: payload.category || "other",
        description: payload.description.trim(),
        ...(payload.supplierName?.trim()
          ? { supplierName: payload.supplierName.trim() }
          : {}),
        ...(payload.documentNumber?.trim()
          ? { documentNumber: payload.documentNumber.trim() }
          : {}),
        ...(payload.documentDate ? { documentDate: payload.documentDate } : {}),
        amountEUR: round2(Number(payload.amountEUR) || 0),
        ...(payload.attachmentUrl
          ? { attachmentUrl: payload.attachmentUrl }
          : {}),
        ...(payload.attachmentName
          ? { attachmentName: payload.attachmentName }
          : {}),
        createdAt: now,
        updatedAt: now,
      })
    );

    const ref = await adminDb.collection("invoices").add(cleanPayload);
    return { success: true, id: ref.id };
  } catch (error) {
    console.error("Error in createManualInvoiceAction:", error);
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Грешка при запис на фактура",
    };
  }
}

export async function deleteManualInvoiceAction(
  invoiceId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await ensureAdmin();
    const adminDb = getAdminDb();
    if (!invoiceId || invoiceId.startsWith("trip_exp_")) {
      return {
        success: false,
        error:
          "Фактурите от командировки се управляват от съответната командировка.",
      };
    }
    await adminDb.collection("invoices").doc(invoiceId).delete();
    return { success: true };
  } catch (error) {
    console.error("Error in deleteManualInvoiceAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при изтриване на фактура",
    };
  }
}
