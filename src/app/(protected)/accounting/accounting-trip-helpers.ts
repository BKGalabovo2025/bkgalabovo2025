import {
  calculateTripExpensesSummary,
  calculateTripTransportTotals,
} from "@/lib/business-trip-calc";
import { BusinessTrip, TripExpense } from "@/types/business-trip.types";
import { ScheduleEvent } from "@/types/index";
import { Member } from "@/types/member.types";

export function buildFallbackEventForTrip(trip: BusinessTrip): ScheduleEvent {
  return {
    id: trip.eventId || trip.id || "event",
    title: trip.title,
    startDate: trip.startDate,
    endDate: trip.endDate,
    type: "competition",
    siteId: trip.siteId,
    description: trip.destination,
    location: trip.destination || "",
    attendees: [],
    attendeeMemberIds: [],
  } as unknown as ScheduleEvent;
}

export async function resolveAttachmentExtension(
  blob: Blob,
  fallbackName?: string | null,
  fallbackUrl?: string | null
): Promise<string> {
  // 1. Check Magic Bytes from Blob
  try {
    const slice = await blob.slice(0, 16).arrayBuffer();
    const bytes = new Uint8Array(slice);
    const headerStr = String.fromCharCode(...bytes.subarray(0, 8));

    if (headerStr.startsWith("%PDF")) return "pdf";
    if (headerStr.startsWith("{\\rtf")) return "rtf";
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
      return "jpg";
    if (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    )
      return "png";
    if (headerStr.startsWith("GIF8")) return "gif";
    if (
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      bytes[2] === 0x03 &&
      bytes[3] === 0x04
    ) {
      if (fallbackName) {
        const m = fallbackName.match(/\.(docx|xlsx|pptx|zip)$/i);
        if (m) return m[1].toLowerCase();
      }
      if (fallbackUrl) {
        const m = fallbackUrl.split("?")[0].match(/\.(docx|xlsx|pptx|zip)$/i);
        if (m) return m[1].toLowerCase();
      }
      return "docx";
    }
    if (
      bytes[0] === 0xd0 &&
      bytes[1] === 0xcf &&
      bytes[2] === 0x11 &&
      bytes[3] === 0xe0
    ) {
      if (fallbackName) {
        const m = fallbackName.match(/\.(doc|xls)$/i);
        if (m) return m[1].toLowerCase();
      }
      return "doc";
    }
  } catch (err) {
    console.warn("Could not check magic bytes:", err);
  }

  // 2. Check original filename extension
  if (fallbackName) {
    const extMatch = fallbackName.match(/\.([a-zA-Z0-9]+)$/);
    if (extMatch && extMatch[1].length <= 5) {
      return extMatch[1].toLowerCase();
    }
  }

  // 3. Check URL path before query parameters
  if (fallbackUrl) {
    try {
      const cleanUrl = fallbackUrl.split("?")[0];
      const extMatch = cleanUrl.match(/\.([a-zA-Z0-9]+)$/);
      if (extMatch && extMatch[1].length <= 5) {
        return extMatch[1].toLowerCase();
      }
    } catch {
      // ignore
    }
  }

  // 4. Check MIME type
  if (blob.type) {
    const mime = blob.type.toLowerCase();
    if (mime.includes("pdf")) return "pdf";
    if (mime.includes("rtf")) return "rtf";
    if (mime.includes("wordprocessingml") || mime.includes("msword"))
      return "docx";
    if (mime.includes("spreadsheetml") || mime.includes("excel")) return "xlsx";
    if (mime.includes("jpeg") || mime.includes("jpg")) return "jpg";
    if (mime.includes("png")) return "png";
    if (mime.includes("webp")) return "webp";
    if (mime.includes("gif")) return "gif";
  }

  return "pdf";
}

export interface TripRowCalculations {
  total: number;
  rowTotal: number;
  fuelTotal: number;
  perDiemTotal: number;
  accomTotal: number;
  entryTotal: number;
  otherTotal: number;
  totalFleetDistanceKm: number;
  expensesCount: number;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

export function getTripCalendarYear(trip: BusinessTrip): number {
  const dateStr = trip.startDate || trip.orderDate || trip.createdAt || "";
  const parsed = new Date(dateStr);
  if (!Number.isNaN(parsed.getTime())) {
    return Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "Europe/Sofia",
        year: "numeric",
      }).format(parsed)
    );
  }
  return Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Sofia",
      year: "numeric",
    }).format(new Date())
  );
}

export function computeTripRowTotals(
  trip: BusinessTrip,
  tripExps: TripExpense[] = []
): TripRowCalculations {
  const summary = calculateTripExpensesSummary(trip, tripExps);
  const transportCalc = calculateTripTransportTotals(
    trip,
    summary.avgFuelPricePerLiterEUR
  );

  let expPerDiem = 0;
  let expAccom = 0;
  let expEntry = 0;
  let expTransport = 0;
  let expOther = 0;

  tripExps.forEach((ex) => {
    const amount = ex.amountEUR || 0;
    if (ex.expenseType === "accommodation") expAccom += amount;
    else if (ex.expenseType === "food") expPerDiem += amount;
    else if (ex.expenseType === "entry_fee") expEntry += amount;
    else if (ex.expenseType === "transport") expTransport += amount;
    else if (ex.expenseType !== "fuel") {
      expOther += amount;
    }
  });

  const calcEntry =
    trip.financials.hasEntryFee === false
      ? 0
      : trip.financials.entryFeeEUR || 0;

  const perDiemTotal = round2(
    expPerDiem > 0 ? expPerDiem : summary.calcPerDiemEUR
  );
  const accomTotal = round2(expAccom > 0 ? expAccom : summary.calcAccomEUR);
  const entryTotal = round2(expEntry > 0 ? expEntry : calcEntry);
  const fuelTotal = round2(
    summary.effectiveFuelEUR +
      (expTransport > 0 ? expTransport : transportCalc.calcPublicTransportEUR)
  );
  const otherTotal = round2(expOther);
  const rowTotal = round2(
    perDiemTotal + accomTotal + entryTotal + fuelTotal + otherTotal
  );

  return {
    total: rowTotal,
    rowTotal,
    fuelTotal,
    perDiemTotal,
    accomTotal,
    entryTotal,
    otherTotal,
    totalFleetDistanceKm: transportCalc.totalFleetDistanceKm,
    expensesCount: tripExps.length,
  };
}

export interface TripReadiness {
  hasOrder: boolean;
  hasExpenses: boolean;
  expensesCount: number;
  signedAthletes: number;
  totalAthletes: number;
  hasSignatures: boolean;
  hasReport: boolean;
  missingCount: number;
  isComplete: boolean;
  missingLabels: string[];
}

export function getTripReadiness(
  trip: BusinessTrip,
  tripExps: TripExpense[],
  membersDict?: Record<string, Member>
): TripReadiness {
  const hasOrder = Boolean(trip.orderNumber);
  const expensesCount = tripExps.length;
  const requiresAccomInvoice =
    trip.expensesCoverage === "sleep_only" ||
    trip.expensesCoverage === "food_and_sleep";
  const hasExpenses =
    expensesCount > 0 ||
    (!requiresAccomInvoice &&
      (trip.transportType === "free" || trip.expensesCoverage === "food_only"));

  const participants = (trip.participantsIds || []).filter(
    (id) => !membersDict?.[id]?.isCoach
  );
  const totalAthletes = participants.length;
  const signedAthletes = participants.filter((id) =>
    Boolean(trip.signatures?.athletes?.[id])
  ).length;
  const hasCoachSig = Boolean(trip.signatures?.coach);
  const hasChairmanSig = Boolean(trip.signatures?.chairman);
  const hasSignatures =
    hasCoachSig &&
    hasChairmanSig &&
    (totalAthletes === 0 || signedAthletes >= totalAthletes);

  const hasReport = Boolean(
    trip.reportText && trip.reportText.trim().length > 0
  );

  const missingLabels: string[] = [];
  if (!hasOrder) missingLabels.push("Заповед №");
  if (!hasSignatures) {
    const missingSigParts: string[] = [];
    if (!hasChairmanSig) missingSigParts.push("Председател");
    if (!hasCoachSig) missingSigParts.push("Треньор");
    if (totalAthletes > 0 && signedAthletes < totalAthletes) {
      missingSigParts.push(`Състезатели ${signedAthletes}/${totalAthletes}`);
    }
    missingLabels.push(`Подписи (${missingSigParts.join(", ")})`);
  }
  if (!hasExpenses) missingLabels.push("Фактури");
  if (!hasReport) missingLabels.push("Доклад");

  const missingCount = missingLabels.length;
  return {
    hasOrder,
    hasExpenses,
    expensesCount,
    signedAthletes,
    totalAthletes,
    hasSignatures,
    hasReport,
    missingCount,
    isComplete: missingCount === 0,
    missingLabels,
  };
}
