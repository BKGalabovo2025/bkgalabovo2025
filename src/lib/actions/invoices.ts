"use server";
import "server-only";

import {
  computeTripRowTotals,
  getTripCalendarYear,
  round2,
} from "@/app/(protected)/accounting/accounting-trip-helpers";
import { ensureAdminWithSite } from "@/lib/auth-utils";
import { getTripOrderNumber } from "@/lib/business-trip-numbers";
import { getAdminDb } from "@/lib/firebase-admin";
import { serverCache } from "@/lib/server-cache";
import type { BusinessTrip, TripExpense } from "@/types/business-trip.types";
import {
  type DocumentKind,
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
    const cleanSiteId = siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const adminDb = getAdminDb();
    const cacheKey = `invoices:${cleanSiteId}:${year}`;

    const invoices = await serverCache.get<WarehouseInvoice[]>(
      cacheKey,
      async () => {
        const docKey = `${cleanSiteId}_${year}`;
        const cacheDoc = await adminDb
          .collection("invoices_warehouse_cache")
          .doc(docKey)
          .get();
        const cachedData = cacheDoc.exists
          ? (cacheDoc.data() as {
              updatedAt?: string;
              invoices?: WarehouseInvoice[];
            })
          : null;

        if (cachedData?.updatedAt && Array.isArray(cachedData.invoices)) {
          const [invLatest, expLatest, tripLatest, subLatest] =
            await Promise.allSettled([
              adminDb
                .collection("invoices")
                .orderBy("updatedAt", "desc")
                .limit(1)
                .get(),
              adminDb
                .collection("trip_expenses")
                .orderBy("updatedAt", "desc")
                .limit(1)
                .get(),
              adminDb
                .collection("business_trips")
                .orderBy("updatedAt", "desc")
                .limit(1)
                .get(),
              adminDb
                .collection("subsidy_reports")
                .orderBy("updatedAt", "desc")
                .limit(1)
                .get(),
            ]);

          const timestamps: string[] = [];
          for (const res of [invLatest, expLatest, tripLatest, subLatest]) {
            if (res.status === "fulfilled" && !res.value.empty) {
              const ts = res.value.docs[0].data()?.updatedAt;
              if (typeof ts === "string") timestamps.push(ts);
            }
          }
          const latestSourceAt = timestamps.sort().pop();
          if (!latestSourceAt || latestSourceAt <= cachedData.updatedAt) {
            return cachedData.invoices;
          }
        }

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
        const allocationsByTripId = new Map<
          string,
          InvoiceSubsidyAllocation[]
        >();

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
        const tripExpById = new Map<string, TripExpense>();
        expensesSnap.docs.forEach((d) => {
          tripExpById.set(d.id, {
            id: d.id,
            ...(d.data() as Omit<TripExpense, "id">),
          });
        });

        const computeFuelMetrics = (
          trip: (BusinessTrip & { id: string; orderNum: string }) | undefined,
          exp: TripExpense | undefined,
          rawAmount: number
        ) => {
          if (!trip || !exp || exp.expenseType !== "fuel") {
            return {
              amountEUR: round2(rawAmount),
              fuelUnitPriceEUR: undefined,
              fuelLiters: undefined,
              fuelDistanceKm: undefined,
            };
          }
          const calc = computeTripRowTotals(trip, [exp]);
          const unitPrice = round2(Number(exp.amountEUR) || 0);
          const totalFuel =
            calc.fuelTotal > 0 ? round2(calc.fuelTotal) : unitPrice;
          const liters =
            unitPrice > 0 && calc.fuelTotal > 0
              ? round2(calc.fuelTotal / unitPrice)
              : undefined;
          return {
            amountEUR: totalFuel,
            fuelUnitPriceEUR: unitPrice > 0 ? unitPrice : undefined,
            fuelLiters: liters,
            fuelDistanceKm:
              calc.totalFleetDistanceKm > 0
                ? Math.round(calc.totalFleetDistanceKm * 10) / 10
                : undefined,
          };
        };

        // 3. Ръчно качени или синхронизирани фактури в склада
        manualSnap.docs.forEach((d) => {
          const data = d.data() as Partial<WarehouseInvoice> & {
            tripExpenseId?: string;
          };
          if (Number(data.year) !== year) return;
          const invoiceId = d.id;
          seenIds.add(invoiceId);
          if (data.tripExpenseId) {
            seenIds.add(`trip_exp_${data.tripExpenseId}`);
          }

          const linkedExpId = invoiceId.startsWith("trip_exp_")
            ? invoiceId.slice("trip_exp_".length)
            : undefined;
          const linkedExp = linkedExpId
            ? tripExpById.get(linkedExpId)
            : undefined;
          const linkedTrip = data.tripId
            ? tripsById.get(data.tripId)
            : undefined;
          const fuelMetrics =
            data.source === "trip" && linkedExp?.expenseType === "fuel"
              ? computeFuelMetrics(
                  linkedTrip,
                  linkedExp,
                  Number(data.amountEUR) || 0
                )
              : {
                  amountEUR: round2(Number(data.amountEUR) || 0),
                  fuelUnitPriceEUR: data.fuelUnitPriceEUR,
                  fuelLiters: data.fuelLiters,
                  fuelDistanceKm: data.fuelDistanceKm,
                };

          result.push({
            id: invoiceId,
            siteId: cleanSiteId,
            year,
            source: data.source === "trip" ? "trip" : "manual",
            documentKind:
              data.documentKind === "payment_order"
                ? "payment_order"
                : "invoice",
            category: (data.category as InvoiceCategory) || "other",
            description:
              data.description ||
              INVOICE_CATEGORY_LABELS[
                (data.category as InvoiceCategory) || "other"
              ],
            supplierName: data.supplierName || undefined,
            documentNumber: data.documentNumber || undefined,
            documentDate: data.documentDate || undefined,
            amountEUR: fuelMetrics.amountEUR,
            fuelUnitPriceEUR: fuelMetrics.fuelUnitPriceEUR,
            fuelLiters: fuelMetrics.fuelLiters,
            fuelDistanceKm: fuelMetrics.fuelDistanceKm,
            attachmentUrl: data.attachmentUrl || undefined,
            attachmentName: data.attachmentName || undefined,
            tripId: data.tripId || undefined,
            tripOrderNumber: data.tripOrderNumber || undefined,
            tripTitle: data.tripTitle || undefined,
            allocations: [
              ...(allocationsByInvoiceId.get(invoiceId) || []),
              ...(data.tripId
                ? allocationsByTripId.get(data.tripId) || []
                : []),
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
          const fuelMetrics = computeFuelMetrics(
            trip,
            exp,
            Number(exp.amountEUR) || 0
          );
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
            description:
              exp.notes ||
              exp.supplierName ||
              `${INVOICE_CATEGORY_LABELS[category]} (${trip.title})`,
            supplierName: exp.supplierName || undefined,
            documentNumber: exp.documentNumber || undefined,
            documentDate:
              exp.documentDate ||
              (trip.startDate ? trip.startDate.split("T")[0] : undefined),
            amountEUR: fuelMetrics.amountEUR,
            fuelUnitPriceEUR: fuelMetrics.fuelUnitPriceEUR,
            fuelLiters: fuelMetrics.fuelLiters,
            fuelDistanceKm: fuelMetrics.fuelDistanceKm,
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

        try {
          await adminDb
            .collection("invoices_warehouse_cache")
            .doc(`${cleanSiteId}_${year}`)
            .set(
              JSON.parse(
                JSON.stringify({
                  siteId: cleanSiteId,
                  year,
                  updatedAt: new Date().toISOString(),
                  invoices: result,
                })
              )
            );
        } catch (cacheErr) {
          console.warn("Failed to write invoices_warehouse_cache:", cacheErr);
        }

        return result;
      },
      10 * 60_000
    );

    return { success: true, invoices };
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
  documentKind?: DocumentKind;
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
    const cleanSiteId = payload.siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const adminDb = getAdminDb();
    const now = new Date().toISOString();
    const cleanPayload = JSON.parse(
      JSON.stringify({
        siteId: cleanSiteId,
        year: Number(payload.year) || 2026,
        source: "manual",
        documentKind:
          payload.documentKind === "payment_order"
            ? "payment_order"
            : "invoice",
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
    serverCache.invalidatePattern("invoices:");
    serverCache.invalidatePattern("subsidy:");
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
    const adminDb = getAdminDb();
    if (!invoiceId || invoiceId.startsWith("trip_exp_")) {
      await ensureAdminWithSite(undefined, "bkgalabovo");
      return {
        success: false,
        error:
          "Фактурите от командировки се управляват от съответната командировка.",
      };
    }
    const invRef = adminDb.collection("invoices").doc(invoiceId);
    const invSnap = await invRef.get();
    const invSiteId =
      (invSnap.exists ? (invSnap.data()?.siteId as string) : undefined) ||
      "bkgalabovo";
    await ensureAdminWithSite(undefined, invSiteId);
    await invRef.delete();
    serverCache.invalidatePattern("invoices:");
    serverCache.invalidatePattern("subsidy:");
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

export interface InvoiceTripLinkOption {
  id: string;
  orderNumber: string;
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
}

export async function getTripsForInvoiceLinkingAction(
  year: number = 2026,
  siteId: string = "bkgalabovo"
): Promise<{
  success: boolean;
  trips?: InvoiceTripLinkOption[];
  error?: string;
}> {
  try {
    const cleanSiteId = siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const adminDb = getAdminDb();
    const cacheKey = `invoices:trips-options:${cleanSiteId}:${year}`;

    const trips = await serverCache.get<InvoiceTripLinkOption[]>(
      cacheKey,
      async () => {
        const snap = await adminDb
          .collection("business_trips")
          .where("siteId", "==", cleanSiteId)
          .limit(1000)
          .get();

        const list: InvoiceTripLinkOption[] = [];
        snap.docs.forEach((d) => {
          const trip = {
            id: d.id,
            ...(d.data() as Omit<BusinessTrip, "id">),
          };
          if (getTripCalendarYear(trip) !== year) return;
          list.push({
            id: d.id,
            orderNumber: getTripOrderNumber(trip) || "—",
            title: trip.title || "Командировка",
            destination: trip.destination || "—",
            startDate: trip.startDate || "",
            endDate: trip.endDate || "",
          });
        });
        list.sort((a, b) =>
          String(b.startDate || "").localeCompare(String(a.startDate || ""))
        );
        return list;
      },
      10 * 60_000
    );

    return { success: true, trips };
  } catch (error) {
    console.error("Error in getTripsForInvoiceLinkingAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на командировките",
    };
  }
}

export async function linkInvoiceToTripAction(
  invoiceId: string,
  tripId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const adminDb = getAdminDb();

    if (!invoiceId || invoiceId.startsWith("trip_exp_")) {
      await ensureAdminWithSite(undefined, "bkgalabovo");
      return {
        success: false,
        error: "Тази фактура вече е обвързана с командировка.",
      };
    }

    const [invSnap, tripSnap] = await Promise.all([
      adminDb.collection("invoices").doc(invoiceId).get(),
      adminDb.collection("business_trips").doc(tripId).get(),
    ]);

    if (!invSnap.exists) {
      await ensureAdminWithSite(undefined, "bkgalabovo");
      return { success: false, error: "Фактурата не е намерена." };
    }
    if (!tripSnap.exists) {
      await ensureAdminWithSite(undefined, "bkgalabovo");
      return { success: false, error: "Командировката не е намерена." };
    }

    const invData = invSnap.data() as Partial<WarehouseInvoice>;
    const tripData = {
      id: tripSnap.id,
      ...(tripSnap.data() as Omit<BusinessTrip, "id">),
    };
    const targetSiteId = invData.siteId || tripData.siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, targetSiteId);
    if (
      invData.siteId &&
      tripData.siteId &&
      invData.siteId !== tripData.siteId
    ) {
      return {
        success: false,
        error: "Фактурата и командировката принадлежат на различни звена.",
      };
    }
    const now = new Date().toISOString();

    const expenseType =
      invData.category === "accommodation"
        ? "accommodation"
        : invData.category === "fuel"
          ? "fuel"
          : invData.category === "entry_fee"
            ? "entry_fee"
            : "other";

    let isoDocDate: string | undefined;
    if (invData.documentDate) {
      const parsed = new Date(invData.documentDate);
      if (!Number.isNaN(parsed.getTime())) {
        isoDocDate = parsed.toISOString();
      }
    }

    const expPayload = JSON.parse(
      JSON.stringify({
        tripId,
        siteId: invData.siteId || tripData.siteId || "bkgalabovo",
        expenseType,
        amountEUR: round2(Number(invData.amountEUR) || 0),
        ...(invData.documentNumber
          ? { documentNumber: invData.documentNumber }
          : {}),
        ...(isoDocDate ? { documentDate: isoDocDate } : {}),
        ...(invData.supplierName ? { supplierName: invData.supplierName } : {}),
        ...(invData.description ? { notes: invData.description } : {}),
        ...(invData.attachmentUrl
          ? { attachmentUrl: invData.attachmentUrl }
          : {}),
        ...(invData.attachmentName
          ? { attachmentName: invData.attachmentName }
          : {}),
        createdAt: now,
        updatedAt: now,
      })
    );

    const expRef = await adminDb.collection("trip_expenses").add(expPayload);
    const orderNum = getTripOrderNumber(tripData) || "—";

    await adminDb
      .collection("invoices")
      .doc(invoiceId)
      .update({
        tripId,
        tripOrderNumber: orderNum,
        tripTitle: tripData.title || "Командировка",
        tripExpenseId: expRef.id,
        updatedAt: now,
      });

    serverCache.invalidatePattern("invoices:");
    serverCache.invalidatePattern("subsidy:");
    return { success: true };
  } catch (error) {
    console.error("Error in linkInvoiceToTripAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при свързване на фактурата с командировка",
    };
  }
}
