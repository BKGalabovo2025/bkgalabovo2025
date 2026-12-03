"use server";
import "server-only";

import { cookies } from "next/headers";

import { ensureAdminWithSite } from "@/lib/auth-utils";
import { calculateTripExpensesSummary } from "@/lib/business-trip-calc";
import { getCachedSalesForBranch } from "@/lib/db/sales";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  classifySaleRevenueCategory,
  isRecognizedRevenueSale,
  roundCurrency,
} from "@/lib/sale-predicates";
import { getAllMembersServer } from "@/services/member-service.server";
import { Member, Sale } from "@/types";
import { BusinessTrip, TripExpense } from "@/types/business-trip.types";

export interface FinancialReportData {
  total: number;
  tripsExpensesTotal: number;
  tripsCount: number;
  netBalance: number;
  chartData: { name: string; value: number; color: string }[];
  sales: (Sale & { memberName: string; linkedMemberName?: string | null })[];
}

export async function generateFinancialReportAction(
  startDateStr: string | null,
  endDateStr: string | null,
  paymentType: string = "all"
): Promise<FinancialReportData> {
  const cookieStore = await cookies();
  const activeBranch = cookieStore.get("activeBranch")?.value || "bkgalabovo";
  await ensureAdminWithSite(undefined, activeBranch);

  const [allSales, allMembers] = await Promise.all([
    getCachedSalesForBranch(activeBranch),
    getAllMembersServer(),
  ]);

  const memberMap = new Map<string, Member>(allMembers.map((m) => [m.id!, m]));

  const getSofiaDayBoundary = (dateStr: string, endOfDay: boolean): Date => {
    const parsed = new Date(dateStr);
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Sofia",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(parsed);
    const yp = Number(parts.find((p) => p.type === "year")?.value || "1970");
    const mp = Number(parts.find((p) => p.type === "month")?.value || "1");
    const dp = Number(parts.find((p) => p.type === "day")?.value || "1");
    const wallUtc = Date.UTC(
      yp,
      mp - 1,
      dp,
      endOfDay ? 23 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 999 : 0
    );
    const getSofiaOffsetAt = (utcMs: number) => {
      const p = new Intl.DateTimeFormat("en-US", {
        timeZone: "Europe/Sofia",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).formatToParts(new Date(utcMs));
      const g = (t: string) =>
        Number(p.find((x) => x.type === t)?.value || "0");
      const h = g("hour") === 24 ? 0 : g("hour");
      return (
        Date.UTC(
          g("year"),
          g("month") - 1,
          g("day"),
          h,
          g("minute"),
          g("second")
        ) - utcMs
      );
    };
    const off1 = getSofiaOffsetAt(wallUtc);
    const off2 = getSofiaOffsetAt(wallUtc - off1);
    return new Date(wallUtc - off2);
  };

  const startDate = startDateStr
    ? getSofiaDayBoundary(startDateStr, false)
    : null;
  const endDate = endDateStr ? getSofiaDayBoundary(endDateStr, true) : null;

  // Filter on the server
  const filteredSales = allSales.filter((s) => {
    const saleDate = new Date(s.saleDate);

    const isInDateRange =
      (!startDate || saleDate >= startDate) &&
      (!endDate || saleDate <= endDate);

    const isTypeMatch =
      paymentType === "all" ||
      s.type === paymentType ||
      (!s.type && paymentType === "inventory");

    return isInDateRange && isTypeMatch;
  });

  const paidSales = filteredSales.filter(
    (s) =>
      isRecognizedRevenueSale(s) ||
      (s.status === "completed" && s.isPaid === true && s.type === "camp_fee")
  );
  const totalRevenue = roundCurrency(
    paidSales.reduce((acc, s) => acc + (s.totalAmount || 0), 0)
  );

  let shopRev = 0;
  let trainingRev = 0;
  let generalRev = 0;
  let recoveryRev = 0;
  let campRev = 0;

  for (const s of paidSales) {
    const amt = s.totalAmount || 0;
    if (s.type === "camp_fee") {
      campRev += amt;
      continue;
    }
    const category = classifySaleRevenueCategory(s);
    if (category === "trainings") {
      trainingRev += amt;
    } else if (category === "recovery") {
      recoveryRev += amt;
    } else if (category === "courts" || category === "services") {
      generalRev += amt;
    } else {
      shopRev += amt;
    }
  }

  const chartData = [
    {
      name: "Екипировка и Магазин",
      value: roundCurrency(shopRev),
      color: "#2563eb",
    },
    {
      name: "Тренировки и Карти",
      value: roundCurrency(trainingRev),
      color: "#10b981",
    },
    { name: "Услуги", value: roundCurrency(generalRev), color: "#f59e0b" },
    {
      name: "Recovery Zone",
      value: roundCurrency(recoveryRev),
      color: "#8b5cf6",
    },
    { name: "Лагери", value: roundCurrency(campRev), color: "#06b6d4" },
  ].filter((d) => d.value > 0);

  // Sort latest first and map member names to reduce client-side mapping
  const enrichedSales = filteredSales
    .sort(
      (a, b) => new Date(b.saleDate).getTime() - new Date(a.saleDate).getTime()
    )
    .map((s) => {
      const member = s.memberId ? memberMap.get(s.memberId) : null;
      const memberFullName = member
        ? `${member.firstName} ${member.lastName}`.trim()
        : "";
      const clientName = (s.clientName || "").trim();

      // If clientName is provided and differs from linked member (e.g. parent booking recovery zone with shared phone),
      // prioritize the actual client who made the booking/purchase!
      let memberName = clientName || memberFullName || "Гост";
      let linkedMemberName: string | null = null;
      if (
        clientName &&
        memberFullName &&
        clientName.toLowerCase() !== memberFullName.toLowerCase() &&
        clientName !== "Външен клиент" &&
        clientName !== "Външен гост"
      ) {
        memberName = clientName;
        linkedMemberName = memberFullName;
      } else if (!clientName && memberFullName) {
        memberName = memberFullName;
      }

      return {
        ...s,
        memberName,
        linkedMemberName,
      };
    });

  let tripsExpensesTotal = 0;
  let tripsCount = 0;
  try {
    const adminDb = getAdminDb();
    let tripsQuery: FirebaseFirestore.Query = adminDb
      .collection("business_trips")
      .where("siteId", "==", activeBranch);
    if (startDate) {
      tripsQuery = tripsQuery.where(
        "startDate",
        ">=",
        startDate.toISOString().slice(0, 10)
      );
    }
    if (endDate) {
      tripsQuery = tripsQuery.where("startDate", "<=", endDate.toISOString());
    }
    let tripsSnap: FirebaseFirestore.QuerySnapshot;
    try {
      tripsSnap = await tripsQuery.get();
    } catch (indexErr) {
      console.warn(
        "[reports] Falling back to siteId-only business_trips query due to missing composite index:",
        indexErr instanceof Error ? indexErr.message : indexErr
      );
      tripsSnap = await adminDb
        .collection("business_trips")
        .where("siteId", "==", activeBranch)
        .limit(500)
        .get();
    }

    const matchingTrips: { id: string; trip: BusinessTrip }[] = [];
    tripsSnap.docs.forEach((doc) => {
      const trip = { id: doc.id, ...doc.data() } as BusinessTrip;
      if (trip.status === "draft") return;
      const tripDate = new Date(trip.startDate);
      const isInRange =
        (!startDate || tripDate >= startDate) &&
        (!endDate || tripDate <= endDate);
      if (isInRange) {
        matchingTrips.push({ id: doc.id, trip });
      }
    });

    const expensesByTrip: Record<string, TripExpense[]> = {};
    const matchingTripIds = matchingTrips.map((m) => m.id);
    for (let i = 0; i < matchingTripIds.length; i += 30) {
      const chunk = matchingTripIds.slice(i, i + 30);
      const expSnap = await adminDb
        .collection("trip_expenses")
        .where("tripId", "in", chunk)
        .get();
      expSnap.docs.forEach((doc) => {
        const exp = { id: doc.id, ...doc.data() } as TripExpense;
        if (exp.tripId) {
          if (!expensesByTrip[exp.tripId]) expensesByTrip[exp.tripId] = [];
          expensesByTrip[exp.tripId].push(exp);
        }
      });
    }

    matchingTrips.forEach(({ id, trip }) => {
      tripsCount += 1;
      const tripExps = expensesByTrip[id] || [];
      const summary = calculateTripExpensesSummary(trip, tripExps);
      tripsExpensesTotal += summary.totalEstimatedCostEUR;
    });
  } catch (err) {
    console.warn("Неуспешно зареждане на разходи по командировки:", err);
  }

  const roundedTripsExpenses = roundCurrency(tripsExpensesTotal);

  return {
    total: totalRevenue,
    tripsExpensesTotal: roundedTripsExpenses,
    tripsCount,
    netBalance: roundCurrency(totalRevenue - roundedTripsExpenses),
    chartData,
    sales: enrichedSales,
  };
}
