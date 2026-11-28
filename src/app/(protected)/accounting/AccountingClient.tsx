"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react/forbid-dom-props */

import { endOfMonth, format, parseISO, startOfMonth } from "date-fns";
import { bg } from "date-fns/locale";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileDown,
  FileSpreadsheet,
  Mail,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import type { AccountingSectionId } from "@/components/accounting/accounting-sections";
import { AccountingKpiRibbon } from "@/components/accounting/AccountingKpiRibbon";
import { AccountingNav } from "@/components/accounting/AccountingNav";

const BusinessTripManagerDialog = dynamic(
  () =>
    import("@/components/business-trips/BusinessTripManagerDialog").then(
      (m) => m.BusinessTripManagerDialog
    ),
  { ssr: false }
);
const BusinessTripPdfTemplates = dynamic(
  () =>
    import("@/components/business-trips/BusinessTripPdfTemplates").then(
      (m) => m.BusinessTripPdfTemplates
    ),
  { ssr: false }
);
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getSiteConfig } from "@/config/sites";
import { useAuth } from "@/context/auth-context";
import { useDeepLinkHighlight } from "@/hooks/useDeepLinkHighlight";
import {
  calculateTripEarlyReturnCorrection,
  calculateTripExpensesSummary,
  calculateTripTransportTotals,
  getTripTotalTravelersCount,
  needsMultiVehicleNotice,
} from "@/lib/business-trip-calc";
import { getTripCorrectionProtocolNumber } from "@/lib/business-trip-numbers";
import { formatDateShort } from "@/lib/date-utils";
import {
  generatePdfFromElement,
  getPdfBlobFromElement,
} from "@/lib/html-to-pdf";
import { businessTripService } from "@/services/business-trip-service";
import { useAppStore } from "@/store/use-app-store";
import {
  BusinessTrip,
  convertEurToBgn,
  TripExpense,
} from "@/types/business-trip.types";
import { ScheduleEvent } from "@/types/index";
import { Member } from "@/types/member.types";

function buildFallbackEventForTrip(trip: BusinessTrip): ScheduleEvent {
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

async function resolveAttachmentExtension(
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

interface TripRowCalculations {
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

const round2 = (n: number) => Math.round(n * 100) / 100;

function getTripCalendarYear(trip: BusinessTrip): number {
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

function computeTripRowTotals(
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

function getTripStatusBadge(status?: string) {
  if (status === "approved") {
    return {
      variant: "default" as const,
      className: "border-transparent bg-blue-600 text-white",
      text: "Одобрена",
    };
  }
  if (status === "completed") {
    return {
      variant: "secondary" as const,
      className:
        "border-emerald-200 bg-emerald-100 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
      text: "Отчетена",
    };
  }
  return {
    variant: "outline" as const,
    className:
      "border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400",
    text: "Чернова",
  };
}

interface TripReadiness {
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

function getTripReadiness(
  trip: BusinessTrip,
  tripExps: TripExpense[],
  membersDict?: Record<string, Member>
): TripReadiness {
  const hasOrder = Boolean(trip.orderNumber);
  const expensesCount = tripExps.length;
  const hasExpenses =
    expensesCount > 0 ||
    trip.transportType === "free" ||
    trip.expensesCoverage === "food_only";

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

function TripReadinessBadges({ readiness }: { readiness: TripReadiness }) {
  const pillBase =
    "inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-medium border";
  const okClass =
    "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300";
  const warnClass =
    "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300";

  return (
    <div
      className="flex flex-wrap items-center justify-end gap-1"
      title={
        readiness.isComplete
          ? "Всички документи и подписи са попълнени"
          : `Липсват: ${readiness.missingLabels.join(" • ")}`
      }
    >
      <span
        className={`${pillBase} ${readiness.hasOrder ? okClass : warnClass}`}
        title={
          readiness.hasOrder ? "Издадена заповед" : "Липсва номер на заповед"
        }
      >
        №
      </span>
      <span
        className={`${pillBase} ${readiness.hasSignatures ? okClass : warnClass}`}
        title={
          readiness.hasSignatures
            ? "Всички подписи са събрани"
            : `Подписи: ${readiness.signedAthletes}/${readiness.totalAthletes} състезатели`
        }
      >
        ✍
        {readiness.totalAthletes > 0
          ? ` ${readiness.signedAthletes}/${readiness.totalAthletes}`
          : ""}
      </span>
      <span
        className={`${pillBase} ${readiness.hasExpenses ? okClass : warnClass}`}
        title={
          readiness.expensesCount > 0
            ? `${readiness.expensesCount} прикачени фактури/разхода`
            : readiness.hasExpenses
              ? "Безплатен транспорт (без фактури)"
              : "Няма въведени фактури/разходи"
        }
      >
        🧾 {readiness.expensesCount}
      </span>
      <span
        className={`${pillBase} ${readiness.hasReport ? okClass : warnClass}`}
        title={readiness.hasReport ? "Докладът е попълнен" : "Липсва доклад"}
      >
        📄
      </span>
    </div>
  );
}

type TripStatusValue = "draft" | "approved" | "completed";

interface TripStatusDropdownBadgeProps {
  trip: BusinessTrip;
  statusBadge: {
    variant: "default" | "secondary" | "outline";
    className: string;
    text: string;
  };
  onStatusChange: (trip: BusinessTrip, newStatus: TripStatusValue) => void;
}

function TripStatusDropdownBadge({
  trip,
  statusBadge,
  onStatusChange,
}: TripStatusDropdownBadgeProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
          title="Кликнете за бърза смяна на статуса"
        >
          <Badge
            variant={statusBadge.variant}
            className={`cursor-pointer gap-1 px-1.5 py-0.5 text-[10px] font-medium capitalize transition-opacity hover:opacity-85 ${statusBadge.className}`}
          >
            {statusBadge.text}
            <ChevronDown className="size-2.5 opacity-70" />
          </Badge>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-36">
        {(
          [
            { value: "draft", label: "Чернова" },
            { value: "approved", label: "Одобрена" },
            { value: "completed", label: "Отчетена" },
          ] as const
        ).map((opt) => (
          <DropdownMenuItem
            key={opt.value}
            disabled={trip.status === opt.value}
            onClick={() => onStatusChange(trip, opt.value)}
            className="cursor-pointer text-xs"
          >
            {opt.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface TripMobileCardProps {
  trip: BusinessTrip;
  coachName: string;
  total: number;
  readiness: TripReadiness;
  statusBadge: {
    variant: "default" | "secondary" | "outline";
    className: string;
    text: string;
  };
  onManage: (trip: BusinessTrip) => void;
  onStatusChange: (trip: BusinessTrip, newStatus: TripStatusValue) => void;
}

function TripMobileCard({
  trip,
  coachName,
  total,
  readiness,
  statusBadge,
  onManage,
  onStatusChange,
}: TripMobileCardProps) {
  return (
    <div
      id={`trip-mobile-${trip.id}`}
      className="space-y-2 rounded-xl border border-zinc-100 bg-zinc-50/50 p-3 transition-colors dark:border-zinc-800/80 dark:bg-zinc-800/30"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              📅 {formatDateShort(trip.startDate)}
            </span>
            <Badge
              variant="outline"
              className="border-zinc-200 bg-white px-1.5 py-0 font-mono text-[10px] font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
            >
              {trip.orderNumber ? `№ ${trip.orderNumber}` : "Без №"}
            </Badge>
          </div>
          <h4
            className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100"
            title={trip.title}
          >
            <Link
              href={`/accounting/trips/${trip.id}`}
              className="hover:underline hover:text-blue-600 dark:hover:text-blue-400"
            >
              {trip.title}
            </Link>
          </h4>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            {trip.destination && (
              <p
                className="truncate text-xs text-zinc-500 dark:text-zinc-400"
                title={trip.destination}
              >
                📍 {trip.destination}
              </p>
            )}
            {trip.vehicle?.commuteMode === "daily_commute" && (
              <Badge
                variant="outline"
                className="border-blue-200 bg-blue-50 px-1 py-0 text-[9px] font-medium text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300"
              >
                🚗 {trip.vehicle.actualTripsCount ?? trip.actualDays ?? 1} курса
              </Badge>
            )}
            {trip.actualDays != null && (
              <Badge
                variant="outline"
                className="border-amber-200 bg-amber-50 px-1 py-0 text-[9px] font-medium text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
              >
                ⏱️ {trip.actualDays} дни
              </Badge>
            )}
            {needsMultiVehicleNotice(trip) && (
              <Badge
                variant="outline"
                title={`Пътуват ${getTripTotalTravelersCount(trip)} души с лично МПС, но е въведен само 1 автомобил — проверете дали е нужен 2-ри/3-ти.`}
                className="border-amber-300 bg-amber-50 px-1 py-0 text-[9px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
              >
                🚗 &gt;6 души · 1 МПС
              </Badge>
            )}
          </div>
        </div>
        <TripStatusDropdownBadge
          trip={trip}
          statusBadge={statusBadge}
          onStatusChange={onStatusChange}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/60 pt-1.5 text-xs dark:border-zinc-800/60">
        <div className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
          <span className="max-w-35 truncate">👤 {coachName}</span>
          <span>•</span>
          {trip.financials.isCommercialActivity ? (
            <Badge
              variant="outline"
              className="border-orange-200 bg-orange-50 px-1.5 py-0.2 text-[10px] font-medium text-orange-600 dark:border-orange-900/60 dark:bg-orange-950/40 dark:text-orange-400"
            >
              Стопанска
            </Badge>
          ) : (
            <Badge
              variant="outline"
              className="border-green-200 bg-green-50 px-1.5 py-0.2 text-[10px] font-medium text-green-700 dark:border-green-900/60 dark:bg-green-950/40 dark:text-green-400"
            >
              Нестопанска
            </Badge>
          )}
        </div>

        <div className="text-right">
          <span className="font-bold text-zinc-900 dark:text-white">
            €{total.toFixed(2)}
          </span>
          <span className="ml-1 text-[10px] text-zinc-400">
            ({convertEurToBgn(total).toFixed(2)} лв.)
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <TripReadinessBadges readiness={readiness} />
        <div className="flex items-center gap-1.5">
          <Button
            asChild
            variant="default"
            size="sm"
            className="h-7 bg-blue-600 px-2.5 text-xs font-semibold text-white shadow-none hover:bg-blue-700"
            title="Отвори пълната страница на командировката"
          >
            <Link href={`/accounting/trips/${trip.id}`}>Отвори</Link>
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-7 border-zinc-200 text-zinc-600 hover:border-blue-300 hover:text-blue-600 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-blue-700"
            onClick={() => onManage(trip)}
            title="Бърз преглед и редакция в прозорец"
            aria-label="Бърз преглед и редакция в прозорец"
          >
            <SlidersHorizontal className="size-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}

const ITEMS_PER_PAGE = 8;

export default function AccountingClient({
  section = "all",
}: {
  section?: AccountingSectionId;
}) {
  const site = getSiteConfig();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [trips, setTrips] = useState<BusinessTrip[]>([]);
  const [expenses, setExpenses] = useState<Record<string, TripExpense[]>>({});
  const [membersDict, setMembersDict] = useState<Record<string, Member>>({});
  const [events, setEvents] = useState<ScheduleEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [zipProgress, setZipProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [isRenumbering, setIsRenumbering] = useState(false);
  const [nowMs, setNowMs] = useState(0);
  useEffect(() => {
    setNowMs(Date.now());
  }, []);
  const { user } = useAuth();

  // Modal states
  const [selectedEvent, setSelectedEvent] = useState<ScheduleEvent | null>(
    null
  );
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [isTripManagerOpen, setIsTripManagerOpen] = useState(false);
  const [isEmailDialogOpen, setIsEmailDialogOpen] = useState(false);
  const [emailRecipient, setEmailRecipient] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);

  // Филтри – живеят в URL (?month=YYYY-MM&status=...), секцията е маршрут.
  const monthParam = searchParams.get("month");
  const statusParam = searchParams.get("status");
  const selectedMonth = useMemo(() => {
    if (monthParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam)) {
      return startOfMonth(parseISO(`${monthParam}-01`));
    }
    return startOfMonth(new Date());
  }, [monthParam]);
  const activityFilter: "all" | "commercial" | "non-commercial" = section;
  const statusFilter: "all" | "draft" | "approved" | "completed" =
    statusParam === "draft" ||
    statusParam === "approved" ||
    statusParam === "completed"
      ? statusParam
      : "all";

  const updateParams = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      Object.entries(patch).forEach(([k, v]) => {
        if (v === null) next.delete(k);
        else next.set(k, v);
      });
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );
  const setSelectedMonth = useCallback(
    (d: Date) => updateParams({ month: format(d, "yyyy-MM") }),
    [updateParams]
  );
  const setStatusFilter = (val: string) =>
    updateParams({ status: val === "all" ? null : val });
  const onlyIncomplete = searchParams.get("incomplete") === "1";
  const rawMissing = searchParams.get("missing");
  const missingFilter: "all" | "signatures" | "invoices" | "report" =
    rawMissing === "signatures" ||
    rawMissing === "invoices" ||
    rawMissing === "report"
      ? rawMissing
      : "all";
  const toggleOnlyIncomplete = () =>
    updateParams({
      incomplete: onlyIncomplete ? null : "1",
      missing: onlyIncomplete ? null : rawMissing,
    });
  const setMissingFilter = (
    val: "all" | "signatures" | "invoices" | "report"
  ) =>
    updateParams({
      missing: val === "all" ? null : val,
      incomplete: val === "all" ? (onlyIncomplete ? "1" : null) : "1",
    });
  const periodMode: "month" | "year" =
    searchParams.get("view") === "year" ? "year" : "month";
  const setPeriodMode = (mode: "month" | "year") =>
    updateParams({ view: mode === "year" ? "year" : null });
  const deepLinkHandled = useRef(false);
  const tripSearchQuery = searchParams.get("q") || "";
  const [localSearchQuery, setLocalSearchQuery] = useState(tripSearchQuery);

  useEffect(() => {
    setLocalSearchQuery(tripSearchQuery);
  }, [tripSearchQuery]);

  useEffect(() => {
    if (localSearchQuery === tripSearchQuery) return;
    const timer = setTimeout(() => {
      updateParams({ q: localSearchQuery || null, page: null });
    }, 250);
    return () => clearTimeout(timer);
  }, [localSearchQuery, tripSearchQuery, updateParams]);
  const isRenumberPreviewOpen = searchParams.get("action") === "renumber";
  const setIsRenumberPreviewOpen = useCallback(
    (open: boolean) => updateParams({ action: open ? "renumber" : null }),
    [updateParams]
  );
  const currentPage = Math.max(1, Number(searchParams.get("page")) || 1);
  const setCurrentPage = useCallback(
    (pageOrFn: number | ((p: number) => number)) => {
      const next =
        typeof pageOrFn === "function" ? pageOrFn(currentPage) : pageOrFn;
      const target = next > 1 ? String(next) : null;
      if ((searchParams.get("page") || null) !== target) {
        updateParams({ page: target });
      }
    },
    [currentPage, searchParams, updateParams]
  );

  const { activeBranch } = useAppStore();
  const siteId = activeBranch || "bkgalabovo";

  useEffect(() => {
    let cancelled = false;
    const fetchData = async () => {
      setLoading(true);
      try {
        const { getAccountingBootstrapAction } =
          await import("@/lib/actions/business-trips");
        const res = await getAccountingBootstrapAction(siteId);
        if (cancelled) return;
        if (!res.success || !res.data) {
          throw new Error(res.error || "Неуспешно зареждане");
        }
        const {
          trips: fetchedTrips,
          expenses: fetchedExpenses,
          members: fetchedMembers,
          events: evts,
        } = res.data;

        setTrips(fetchedTrips);

        const dict: Record<string, Member> = {};
        fetchedMembers.forEach((m) => {
          if (m.id) dict[m.id] = m;
        });
        setMembersDict(dict);

        setEvents(evts);

        const expensesMap: Record<string, TripExpense[]> = {};
        fetchedTrips.forEach((trip) => {
          if (trip.id) expensesMap[trip.id] = [];
        });
        fetchedExpenses.forEach((exp) => {
          if (exp.tripId) {
            if (!expensesMap[exp.tripId]) expensesMap[exp.tripId] = [];
            expensesMap[exp.tripId].push(exp);
          }
        });
        setExpenses(expensesMap);
      } catch (error) {
        console.error(error);
        if (!cancelled) {
          toast.error("Грешка при зареждане на данните");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    fetchData();
    return () => {
      cancelled = true;
    };
  }, [siteId]);

  const loadData = async () => {
    // Only refresh trips and expenses to reflect edits/deletions quickly
    try {
      const [fetchedTrips, fetchedExpenses] = await Promise.all([
        businessTripService.getTrips(siteId),
        businessTripService.getExpensesBySite(siteId),
      ]);
      setTrips(fetchedTrips);

      const expensesMap: Record<string, TripExpense[]> = {};
      fetchedTrips.forEach((trip) => {
        if (trip.id) expensesMap[trip.id] = [];
      });
      fetchedExpenses.forEach((exp) => {
        if (exp.tripId) {
          if (!expensesMap[exp.tripId]) expensesMap[exp.tripId] = [];
          expensesMap[exp.tripId].push(exp);
        }
      });
      setExpenses(expensesMap);
    } catch (e) {
      console.error("Error refreshing data after edit", e);
      toast.error("Грешка при обновяване на счетоводните данни.");
    }
  };

  const targetDeepLinkId = searchParams.get("id") || searchParams.get("tripId");
  useDeepLinkHighlight("trip", !loading && trips.length > 0, "tripId");

  // Автоматично превключване към месеца на командировката при директен линк
  const monthAdjustedRef = useRef(false);
  useEffect(() => {
    if (
      loading ||
      !targetDeepLinkId ||
      monthAdjustedRef.current ||
      trips.length === 0
    ) {
      return;
    }
    const target = trips.find((t) => t.id === targetDeepLinkId);
    if (!target) return;
    monthAdjustedRef.current = true;
    if (target.startDate) {
      const targetMonth = startOfMonth(parseISO(target.startDate));
      const targetMonthStr = format(targetMonth, "yyyy-MM");
      const currentMonthStr = format(selectedMonth, "yyyy-MM");
      if (targetMonthStr !== currentMonthStr) {
        setSelectedMonth(targetMonth);
      }
    }
  }, [loading, targetDeepLinkId, trips, selectedMonth, setSelectedMonth]);

  // Дълбок линк ?modal=true отваря диалога на събитието, ако е изрично указан.
  const wantsModal =
    searchParams.get("modal") === "true" || !!searchParams.get("manageTrip");
  const effectiveManageId = searchParams.get("manageTrip") || targetDeepLinkId;

  useEffect(() => {
    if (loading || !wantsModal || !effectiveManageId || deepLinkHandled.current)
      return;
    const trip = trips.find((t) => t.id === effectiveManageId);
    deepLinkHandled.current = true;
    if (trip) {
      const ev =
        events.find((e) => e.id === trip.eventId) ||
        buildFallbackEventForTrip(trip);
      setSelectedEvent(ev);
      setSelectedTripId(trip.id || null);
      setIsTripManagerOpen(true);
    }
  }, [loading, wantsModal, effectiveManageId, trips, events]);

  // Дълбок линк (?action=new-trip) пренасочва към единния екран /accounting/trips/new
  const wantsNewTrip =
    searchParams.get("action") === "new-trip" ||
    searchParams.get("action") === "new" ||
    searchParams.get("newTrip") === "true";

  useEffect(() => {
    if (wantsNewTrip) {
      router.replace("/accounting/trips/new");
    }
  }, [wantsNewTrip, router]);

  const handleManageTrip = (trip: BusinessTrip) => {
    const ev =
      events.find((e) => e.id === trip.eventId) ||
      buildFallbackEventForTrip(trip);
    setSelectedEvent(ev);
    setSelectedTripId(trip.id || null);
    setIsTripManagerOpen(true);
    if (trip.id) {
      updateParams({ tripId: trip.id, modal: "true" });
    }
  };

  // Derived state (filtered data)
  const baseFilteredTrips = useMemo(() => {
    return trips.filter((trip) => {
      // 1. Month / Year filter
      const tripDate = parseISO(trip.startDate);
      const isSameYear = tripDate.getFullYear() === selectedMonth.getFullYear();
      const isSameMonth =
        isSameYear && tripDate.getMonth() === selectedMonth.getMonth();
      if (periodMode === "year" ? !isSameYear : !isSameMonth) return false;

      // 2. Activity filter
      if (
        activityFilter === "commercial" &&
        !trip.financials.isCommercialActivity
      )
        return false;
      if (
        activityFilter === "non-commercial" &&
        trip.financials.isCommercialActivity
      )
        return false;

      // 3. Status filter
      if (statusFilter !== "all" && trip.status !== statusFilter) return false;

      // 4. Search query
      if (localSearchQuery.trim()) {
        const q = localSearchQuery.toLowerCase().trim();
        const qNum = q.replace(/^№\s*/i, "").trim();
        const coach = membersDict[trip.coachId];
        const coachName = coach
          ? `${coach.firstName} ${coach.lastName}`.toLowerCase()
          : "";
        const titleMatches = trip.title.toLowerCase().includes(q);
        const destMatches = (trip.destination || "").toLowerCase().includes(q);
        const coachMatches = coachName.includes(q);
        const orderMatches =
          Boolean(trip.orderNumber) &&
          qNum.length > 0 &&
          String(trip.orderNumber).includes(qNum);
        if (!titleMatches && !destMatches && !coachMatches && !orderMatches)
          return false;
      }

      return true;
    });
  }, [
    trips,
    selectedMonth,
    periodMode,
    activityFilter,
    statusFilter,
    localSearchQuery,
    membersDict,
  ]);

  const incompleteInMonthCount = useMemo(() => {
    return baseFilteredTrips.filter(
      (trip) =>
        !getTripReadiness(trip, expenses[trip.id!] || [], membersDict)
          .isComplete
    ).length;
  }, [baseFilteredTrips, expenses, membersDict]);

  const filteredTrips = useMemo(() => {
    if (!onlyIncomplete && missingFilter === "all") return baseFilteredTrips;
    return baseFilteredTrips.filter((trip) => {
      const readiness = getTripReadiness(
        trip,
        expenses[trip.id!] || [],
        membersDict
      );
      if (readiness.isComplete) return false;
      if (missingFilter === "signatures") {
        return !readiness.hasSignatures;
      }
      if (missingFilter === "invoices") {
        return !readiness.hasExpenses;
      }
      if (missingFilter === "report") {
        return !readiness.hasReport;
      }
      return true;
    });
  }, [baseFilteredTrips, onlyIncomplete, missingFilter, expenses, membersDict]);

  const chronologicalPreview = useMemo(() => {
    const byYear = new Map<number, BusinessTrip[]>();
    trips.forEach((trip) => {
      const year = getTripCalendarYear(trip);
      const list = byYear.get(year) || [];
      list.push(trip);
      byYear.set(year, list);
    });

    const years = Array.from(byYear.keys()).sort((a, b) => a - b);
    const items: {
      trip: BusinessTrip;
      year: number;
      newNumber: number;
      changed: boolean;
    }[] = [];

    years.forEach((year) => {
      const yearTrips = [...(byYear.get(year) || [])].sort((a, b) =>
        (a.startDate || "").localeCompare(b.startDate || "")
      );
      yearTrips.forEach((trip, index) => {
        const newNumber = index + 1;
        items.push({
          trip,
          year,
          newNumber,
          changed: trip.orderNumber !== newNumber,
        });
      });
    });

    return items;
  }, [trips]);

  const numberingIssuesCount = useMemo(() => {
    if (trips.length === 0) return 0;
    const orderCountsByYear = new Map<string, number>();
    trips.forEach((t) => {
      if (t.orderNumber) {
        const key = `${getTripCalendarYear(t)}-${t.orderNumber}`;
        orderCountsByYear.set(key, (orderCountsByYear.get(key) || 0) + 1);
      }
    });
    return trips.filter((t) => {
      if (!t.orderNumber) return true;
      const key = `${getTripCalendarYear(t)}-${t.orderNumber}`;
      return (orderCountsByYear.get(key) || 0) > 1;
    }).length;
  }, [trips]);

  const handleStatusChange = async (
    trip: BusinessTrip,
    newStatus: TripStatusValue
  ) => {
    if (!trip.id || trip.status === newStatus) return;
    const prevStatus = trip.status;
    setTrips((prev) =>
      prev.map((t) => (t.id === trip.id ? { ...t, status: newStatus } : t))
    );
    try {
      await businessTripService.updateTrip(trip.id, {
        status: newStatus,
        siteId: trip.siteId || siteId,
      });
      const label =
        newStatus === "approved"
          ? "Одобрена"
          : newStatus === "completed"
            ? "Отчетена"
            : "Чернова";
      toast.success(`Статусът на „${trip.title}“ е променен на ${label}`);
    } catch (err) {
      console.error(err);
      setTrips((prev) =>
        prev.map((t) => (t.id === trip.id ? { ...t, status: prevStatus } : t))
      );
      toast.error("Грешка при промяна на статуса.");
    }
  };

  const prevFiltersKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const key = `${format(selectedMonth, "yyyy-MM")}|${periodMode}|${activityFilter}|${statusFilter}|${localSearchQuery}|${onlyIncomplete}|${missingFilter}`;
    if (prevFiltersKeyRef.current === null) {
      prevFiltersKeyRef.current = key;
      return;
    }
    if (prevFiltersKeyRef.current !== key) {
      prevFiltersKeyRef.current = key;
      setCurrentPage(1);
    }
  }, [
    selectedMonth,
    periodMode,
    activityFilter,
    statusFilter,
    localSearchQuery,
    onlyIncomplete,
    missingFilter,
    setCurrentPage,
  ]);

  // Автоматично преминаване към страницата на командировката в списъка при deep link
  useEffect(() => {
    if (!targetDeepLinkId || filteredTrips.length === 0) return;
    const idx = filteredTrips.findIndex((t) => t.id === targetDeepLinkId);
    if (idx >= 0) {
      const targetPage = Math.floor(idx / ITEMS_PER_PAGE) + 1;
      if (targetPage !== currentPage) {
        setCurrentPage(targetPage);
      }
    }
  }, [targetDeepLinkId, filteredTrips, currentPage, setCurrentPage]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredTrips.length / ITEMS_PER_PAGE)
  );
  const safePage = Math.min(currentPage, totalPages);
  const paginatedTrips = useMemo(() => {
    const startIndex = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredTrips.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredTrips, safePage]);

  // Calculate KPIs from unified rounded row totals
  const kpis = useMemo(() => {
    let totalKM = 0;
    let totalPerDiem = 0;
    let totalAccommodation = 0;
    let totalFuelAndTransport = 0;
    let totalOther = 0;
    let totalEntryFees = 0;
    let totalEur = 0;

    filteredTrips.forEach((trip) => {
      const tripExp = expenses[trip.id!] || [];
      const row = computeTripRowTotals(trip, tripExp);
      totalKM += row.totalFleetDistanceKm;
      totalPerDiem += row.perDiemTotal;
      totalAccommodation += row.accomTotal;
      totalFuelAndTransport += row.fuelTotal;
      totalEntryFees += row.entryTotal;
      totalOther += row.otherTotal;
      totalEur += row.rowTotal;
    });

    const roundedTotalEur = round2(totalEur);

    return {
      totalKM: Math.round(totalKM * 10) / 10,
      totalPerDiem: round2(totalPerDiem),
      totalAccommodation: round2(totalAccommodation),
      totalFuelAndTransport: round2(totalFuelAndTransport),
      totalEntryFees: round2(totalEntryFees),
      totalOther: round2(totalOther),
      totalEur: roundedTotalEur,
      totalBgn: convertEurToBgn(roundedTotalEur),
    };
  }, [filteredTrips, expenses]);

  // Handlers for month / year navigation
  const prevMonth = () => {
    const d = new Date(selectedMonth);
    if (periodMode === "year") d.setFullYear(d.getFullYear() - 1);
    else d.setMonth(d.getMonth() - 1);
    setSelectedMonth(d);
  };

  const nextMonth = () => {
    const d = new Date(selectedMonth);
    if (periodMode === "year") d.setFullYear(d.getFullYear() + 1);
    else d.setMonth(d.getMonth() + 1);
    setSelectedMonth(d);
  };

  const goToCurrentMonth = () => {
    updateParams({ month: null });
  };

  const buildExcelBuffer = async () => {
    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Отчет Разходи");

    sheet.columns = [
      { header: "Дата", key: "date", width: 15 },
      { header: "Командировка / Събитие", key: "event", width: 30 },
      { header: "Треньор", key: "coach", width: 25 },
      { header: "Дейност", key: "activity", width: 15 },
      {
        header: "Гориво/Транспорт (EUR)",
        key: "transport",
        width: 25,
        style: { numFmt: "0.00" },
      },
      {
        header: "Нощувки (EUR)",
        key: "accommodation",
        width: 20,
        style: { numFmt: "0.00" },
      },
      {
        header: "Дневни/Храна (EUR)",
        key: "food",
        width: 20,
        style: { numFmt: "0.00" },
      },
      {
        header: "Такса участие (EUR)",
        key: "entryFee",
        width: 20,
        style: { numFmt: "0.00" },
      },
      {
        header: "Други (EUR)",
        key: "other",
        width: 15,
        style: { numFmt: "0.00" },
      },
      {
        header: "Общо (EUR)",
        key: "totalEur",
        width: 15,
        style: { numFmt: "0.00" },
      },
      {
        header: "Общо (BGN)",
        key: "totalBgn",
        width: 15,
        style: { numFmt: "0.00" },
      },
      {
        header: "Корекция / Забележка",
        key: "correctionNote",
        width: 34,
      },
    ];

    sheet.getRow(1).font = { bold: true };

    filteredTrips.forEach((trip) => {
      const coach = membersDict[trip.coachId];
      const coachName = coach
        ? `${coach.firstName} ${coach.lastName}`
        : "Неизвестен";

      const exps = expenses[trip.id!] || [];
      const {
        fuelTotal,
        perDiemTotal,
        accomTotal,
        entryTotal,
        otherTotal,
        rowTotal,
      } = computeTripRowTotals(trip, exps);
      const earlyCorr = calculateTripEarlyReturnCorrection(trip);
      const correctionNote = earlyCorr.hasCorrection
        ? `Констативен протокол № ${getTripCorrectionProtocolNumber(trip)} (${earlyCorr.actualDays}/${earlyCorr.plannedDays} дни)`
        : "";

      sheet.addRow({
        date: formatDateShort(trip.startDate),
        event: trip.title,
        coach: coachName,
        activity: trip.financials.isCommercialActivity
          ? "Стопанска"
          : "Нестопанска",
        transport: round2(fuelTotal),
        accommodation: round2(accomTotal),
        food: round2(perDiemTotal),
        entryFee: round2(entryTotal),
        other: round2(otherTotal),
        totalEur: round2(rowTotal),
        totalBgn: round2(convertEurToBgn(rowTotal)),
        correctionNote,
      });
    });

    const totalRow = sheet.addRow({
      date: "",
      event: "ОБЩО",
      coach: "",
      activity: "",
      transport: round2(kpis.totalFuelAndTransport),
      accommodation: round2(kpis.totalAccommodation),
      food: round2(kpis.totalPerDiem),
      entryFee: round2(kpis.totalEntryFees),
      other: round2(kpis.totalOther),
      totalEur: round2(kpis.totalEur),
      totalBgn: round2(kpis.totalBgn),
      correctionNote: "",
    });
    totalRow.font = { bold: true };

    return await workbook.xlsx.writeBuffer();
  };

  const handleExportExcel = async () => {
    try {
      const buffer = await buildExcelBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Otchet_${format(
        selectedMonth,
        periodMode === "year" ? "yyyy" : "MM_yyyy"
      )}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Excel отчетът беше експортиран успешно!");
    } catch (err) {
      console.error("Excel export failed:", err);
      toast.error("Възникна грешка при експортиране към Excel.");
    }
  };

  const handlePrintProtocol = async () => {
    setIsGeneratingPdf(true);
    toast.info("Генериране на PDF протокол...");
    const isYear = periodMode === "year";
    const periodSuffix = format(selectedMonth, isYear ? "yyyy" : "MM_yyyy");
    const filename = isYear
      ? `Годишен_протокол_${periodSuffix}.pdf`
      : `Месечен_протокол_${periodSuffix}.pdf`;
    setTimeout(async () => {
      try {
        const el = document.getElementById("pdf-protocol-template");
        if (el) {
          await generatePdfFromElement(el, filename);
          toast.success("Протоколът е генериран успешно!");
        } else {
          toast.error("Шаблонът на протокола не бе намерен.");
        }
      } catch (err) {
        console.error("Protocol PDF error:", err);
        toast.error("Грешка при генериране на PDF протокола.");
      } finally {
        setIsGeneratingPdf(false);
      }
    }, 100);
  };

  const handleDownloadAll = async () => {
    const isYear = periodMode === "year";
    const periodSuffix = format(selectedMonth, isYear ? "yyyy" : "MM_yyyy");
    if (filteredTrips.length === 0) {
      toast.error(
        isYear
          ? "Няма командировки за тази година."
          : "Няма командировки за този месец."
      );
      return;
    }

    setIsZipping(true);
    toast.info("Генериране на пакета с документи... Моля, изчакайте.");

    try {
      // Wait for React to mount the hidden BusinessTripPdfTemplates container
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );

      const [{ default: JSZip }, { saveAs }] = await Promise.all([
        import("jszip"),
        import("file-saver"),
      ]);
      const zip = new JSZip();
      let failedAttachmentsCount = 0;

      // 1. Generate Monthly/Annual Protocol
      const protocolEl = document.getElementById("pdf-protocol-template");
      if (protocolEl) {
        const protocolBlob = await getPdfBlobFromElement(
          protocolEl,
          "portrait"
        );
        zip.file(
          isYear
            ? `Годишен_протокол_${periodSuffix}.pdf`
            : `Месечен_протокол_${periodSuffix}.pdf`,
          protocolBlob
        );
      }

      // 2. Loop through all filtered trips to generate their PDFs
      for (let i = 0; i < filteredTrips.length; i++) {
        setZipProgress({ current: i + 1, total: filteredTrips.length });
        const trip = filteredTrips[i];
        const tId = trip.id;

        // Sanitize trip title to avoid Windows ZIP invalid folder names (remove slashes, colons, quotes, etc.)
        const safeTitle = (trip.title || "Командировка")
          .replace(/[<>:"\/\\|?*\x00-\x1F]+/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 50);

        const folderName = `Командировка_${i + 1}_${safeTitle || "Trip"}`;
        const tripFolder = zip.folder(folderName);
        if (!tripFolder) continue;

        // 0. Board Protocol
        const boardProtocolEl = document.getElementById(
          `pdf-board-protocol-template-${tId}`
        );
        if (boardProtocolEl) {
          const blob = await getPdfBlobFromElement(boardProtocolEl, "portrait");
          tripFolder.file(`00_Протокол_УС_${safeTitle}.pdf`, blob);
        }

        // 1. Board Decision
        const decisionEl = document.getElementById(
          `pdf-board-decision-template-${tId}`
        );
        if (decisionEl) {
          const blob = await getPdfBlobFromElement(decisionEl, "portrait");
          tripFolder.file(`01_Решение_УС_${safeTitle}.pdf`, blob);
        }

        // 2. Order
        const orderEl = document.getElementById(`pdf-order-template-${tId}`);
        if (orderEl) {
          const blob = await getPdfBlobFromElement(orderEl, "portrait");
          tripFolder.file(`02_Заповед_${safeTitle}.pdf`, blob);
        }

        // Statement
        const statementEl = document.getElementById(
          `pdf-statement-template-${tId}`
        );
        if (statementEl) {
          const blob = await getPdfBlobFromElement(statementEl, "landscape");
          tripFolder.file(`03_Ведомост_${safeTitle}.pdf`, blob);
        }

        // Attendance
        const attEl = document.getElementById(`pdf-attendance-template-${tId}`);
        if (attEl) {
          const blob = await getPdfBlobFromElement(attEl, "portrait");
          tripFolder.file(`04_Присъствен_лист_${safeTitle}.pdf`, blob);
        }

        // Fuel (if exists)
        const fuelEl = document.getElementById(
          `pdf-fuel-report-template-${tId}`
        );
        if (fuelEl) {
          const blob = await getPdfBlobFromElement(fuelEl, "landscape");
          tripFolder.file(`05_Пътен_лист_${safeTitle}.pdf`, blob);
        }

        // Report (Доклад за извършената работа)
        const reportEl = document.getElementById(`pdf-report-template-${tId}`);
        if (reportEl) {
          const blob = await getPdfBlobFromElement(reportEl, "portrait");
          tripFolder.file(`06_Доклад_отчет_${safeTitle}.pdf`, blob);
        }

        // Correction Protocol (Констативен протокол за предсрочно приключване и корекция, при промяна)
        const correctionEl = document.getElementById(
          `pdf-correction-protocol-template-${tId}`
        );
        if (correctionEl) {
          const blob = await getPdfBlobFromElement(correctionEl, "portrait");
          tripFolder.file(`06b_Протокол_корекция_${safeTitle}.pdf`, blob);
        }

        // Attachments
        const tripExps = expenses[tId!] || [];
        for (let j = 0; j < tripExps.length; j++) {
          const exp = tripExps[j];
          if (exp.attachmentUrl) {
            try {
              const response = await fetch(exp.attachmentUrl);
              if (!response.ok) {
                failedAttachmentsCount++;
                console.warn(
                  `Could not fetch expense attachment: ${response.status}`
                );
                continue;
              }
              const blob = await response.blob();
              const ext = await resolveAttachmentExtension(
                blob,
                exp.attachmentName || exp.documentNumber || null,
                exp.attachmentUrl
              );
              const safeDocNum = String(exp.documentNumber || j + 1).replace(
                /[/\\:*?"<>|]/g,
                "_"
              );
              const filename = `07_Фактура_${j + 1}_${exp.expenseType}_${safeDocNum}.${ext}`;
              tripFolder.file(filename, blob);

              if (exp.id) {
                businessTripService
                  .logExpenseAttachmentDownload(exp.id)
                  .catch(() => {});
              }
            } catch (err) {
              failedAttachmentsCount++;
              console.error("Failed to fetch attachment:", err);
            }
          }
        }

        // Match Protocols
        const tripProtocols = trip.matchProtocols || [];
        for (let p = 0; p < tripProtocols.length; p++) {
          const proto = tripProtocols[p];
          if (proto.url) {
            try {
              const response = await fetch(proto.url);
              if (!response.ok) {
                failedAttachmentsCount++;
                console.warn(
                  `Could not fetch protocol attachment: ${response.status}`
                );
                continue;
              }
              const blob = await response.blob();
              const ext = await resolveAttachmentExtension(
                blob,
                proto.name,
                proto.url
              );
              const filename = `06_Протокол_срещи_${p + 1}_${safeTitle}.${ext}`;
              tripFolder.file(filename, blob);

              if (tId && proto.id) {
                businessTripService
                  .logTripProtocolDownload(tId, proto.id)
                  .catch(() => {});
              }
            } catch (err) {
              failedAttachmentsCount++;
              console.error("Failed to fetch protocol attachment:", err);
            }
          }
        }

        // Записваме времето на изтегляне на всички генерирани документи за командировката
        const nowIso = new Date().toISOString();
        const downloadTimestamps: Partial<BusinessTrip> = {};
        if (boardProtocolEl) downloadTimestamps.protocolDownloadedAt = nowIso;
        if (decisionEl) downloadTimestamps.decisionDownloadedAt = nowIso;
        if (orderEl) downloadTimestamps.orderDownloadedAt = nowIso;
        if (statementEl) downloadTimestamps.statementDownloadedAt = nowIso;
        if (attEl) downloadTimestamps.attendanceDownloadedAt = nowIso;
        if (fuelEl) downloadTimestamps.fuelDownloadedAt = nowIso;
        if (reportEl) downloadTimestamps.reportDownloadedAt = nowIso;

        if (tId && Object.keys(downloadTimestamps).length > 0) {
          businessTripService
            .updateTrip(tId, downloadTimestamps)
            .catch(() => {});
        }
      }

      if (Object.keys(zip.files).length === 0) {
        toast.error("Не бяха намерени документи за архивиране.");
        setIsZipping(false);
        return;
      }

      try {
        const excelBuffer = await buildExcelBuffer();
        zip.file(`00_Счетоводен_Опис_${periodSuffix}.xlsx`, excelBuffer);
      } catch (excelErr) {
        console.warn("Could not attach Excel summary to ZIP:", excelErr);
      }

      const content = await zip.generateAsync({
        type: "blob",
        mimeType: "application/zip",
        compression: "DEFLATE",
        compressionOptions: { level: 6 },
        platform: "DOS",
      });
      saveAs(content, `Счетоводен_Пакет_${periodSuffix}.zip`);
      if (failedAttachmentsCount > 0) {
        toast.warning(
          `Пакетът беше изтеглен, но ${failedAttachmentsCount} прикачени файла не успяха да се изтеглят.`
        );
      } else {
        toast.success("Пакетът беше изтеглен успешно!");
      }
    } catch (error) {
      console.error(error);
      toast.error("Грешка при генерирането на пакета.");
    } finally {
      setIsZipping(false);
      setZipProgress(null);
    }
  };

  const handlePreviewProtocol = () => {
    setIsGeneratingPdf(true);
    setTimeout(() => {
      const el = document.getElementById("pdf-protocol-template");
      if (el) {
        import("@/lib/html-to-pdf").then((m) => {
          m.previewPdfFromElement(el, "portrait").finally(() =>
            setIsGeneratingPdf(false)
          );
        });
      } else {
        setIsGeneratingPdf(false);
      }
    }, 100);
  };

  const handleEmailProtocol = () => {
    setEmailRecipient(
      site.contact.email || user?.email || "bkgalabovo2014@gmail.com"
    );
    setEmailError(null);
    setIsEmailDialogOpen(true);
  };

  const confirmSendEmailProtocol = (e: React.FormEvent) => {
    e.preventDefault();
    const email = emailRecipient.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setEmailError("Моля, въведете валиден имейл адрес.");
      return;
    }

    setIsEmailDialogOpen(false);
    setEmailError(null);
    setIsGeneratingPdf(true);
    toast.info("Подготовка на имейл...");

    const isYear = periodMode === "year";
    const periodSuffix = format(selectedMonth, isYear ? "yyyy" : "MM_yyyy");
    const filename = isYear
      ? `Годишен_протокол_${periodSuffix}.pdf`
      : `Месечен_протокол_${periodSuffix}.pdf`;
    const subject = isYear
      ? `Годишен приемо-предавателен протокол (${format(selectedMonth, "yyyy")} г.)`
      : `Месечен приемо-предавателен протокол (${format(selectedMonth, "MM.yyyy")})`;
    const messageText = isYear
      ? `Прикачен е годишният приемо-предавателен протокол от ${site.shortName} за отчетна ${format(selectedMonth, "yyyy")} г.`
      : `Прикачен е месечният приемо-предавателен протокол от ${site.shortName} за отчетен месец ${format(selectedMonth, "MM.yyyy")}.`;

    setTimeout(() => {
      const el = document.getElementById("pdf-protocol-template");
      if (el) {
        import("@/lib/html-to-pdf").then((m) => {
          m.getPdfBase64FromElement(el, "portrait")
            .then(async (base64Data) => {
              const attachmentContent = base64Data.split(",")[1] || base64Data;

              const token = await user?.getIdToken();

              const res = await fetch("/api/send-email", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                  to: email,
                  subject,
                  template: "marketing",
                  data: {
                    messageText,
                  },
                  attachments: [
                    {
                      filename,
                      content: attachmentContent,
                      encoding: "base64",
                    },
                  ],
                }),
              });

              if (!res.ok) throw new Error("Failed to send email");
              toast.success("Протоколът е изпратен успешно!");
            })
            .catch((err) => {
              console.error(err);
              toast.error("Възникна грешка при изпращането.");
            })
            .finally(() => setIsGeneratingPdf(false));
        });
      } else {
        setIsGeneratingPdf(false);
      }
    }, 100);
  };

  const handleRenumberAllChronologically = () => {
    if (isRenumbering) return;
    setIsRenumberPreviewOpen(true);
  };

  const confirmRenumberAllChronologically = async () => {
    if (isRenumbering) return;
    setIsRenumberPreviewOpen(false);

    setIsRenumbering(true);
    toast.info("Преномериране на всички командировки...");
    try {
      const updatedCount =
        await businessTripService.renumberAllTripsChronologically(siteId);
      toast.success(`Успешно преномерирани ${updatedCount} командировки!`);
      await loadData();
    } catch (err: any) {
      console.error(err);
      toast.error(
        err?.message || "Възникна неочаквана грешка при преномерирането."
      );
    } finally {
      setIsRenumbering(false);
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-muted-foreground">
        Зареждане на счетоводни данни...
      </div>
    );
  }

  const isCommercial =
    section === "commercial" || pathname?.startsWith("/accounting/commercial");
  const isNonCommercial =
    section === "non-commercial" ||
    pathname?.startsWith("/accounting/non-commercial");

  const breadcrumbs = isCommercial
    ? [
        { label: "Начало", href: "/dashboard" },
        { label: "Счетоводство", href: "/accounting" },
        { label: "Стопанска дейност" },
      ]
    : isNonCommercial
      ? [
          { label: "Начало", href: "/dashboard" },
          { label: "Счетоводство", href: "/accounting" },
          { label: "Нестопанска дейност" },
        ]
      : [{ label: "Начало", href: "/dashboard" }, { label: "Счетоводство" }];

  return (
    <div className="relative space-y-3 pb-6 duration-500 animate-in fade-in">
      {/* ── Compact Page Header ── */}
      <PageHeader
        title="Счетоводни отчети"
        description="Глобален преглед на разходите и командировките по месеци."
        breadcrumbs={breadcrumbs}
      >
        <div className="grid w-full grid-cols-2 items-center gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:gap-2">
          <Button
            asChild
            size="sm"
            className="col-span-2 h-8 justify-center rounded-lg bg-emerald-600 px-2.5 text-xs text-white shadow-xs hover:bg-emerald-700 sm:col-span-1"
          >
            <Link href="/accounting/trips/new">
              <Plus className="mr-1.5 size-3.5" />
              Нова командировка
            </Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportExcel}
            className="h-8 justify-center rounded-lg border-slate-200 px-2.5 text-xs dark:border-zinc-800"
          >
            <FileDown className="mr-1.5 size-3.5" /> Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleDownloadAll}
            disabled={isZipping || filteredTrips.length === 0}
            className="h-8 justify-center rounded-lg border-indigo-200 bg-indigo-50/60 px-2.5 text-xs text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200"
          >
            <FileDown className="mr-1.5 size-3.5" />
            {isZipping
              ? zipProgress
                ? `Генериране (${zipProgress.current}/${zipProgress.total})...`
                : "Генериране..."
              : "ZIP Пакет"}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="default"
                size="sm"
                disabled={isGeneratingPdf}
                className="col-span-2 h-8 justify-center rounded-lg bg-zinc-950 px-2.5 text-xs text-white shadow-xs hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 sm:col-span-1"
              >
                {isGeneratingPdf ? "Зареждане..." : "Протокол"}
                <ChevronDown className="ml-1 size-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem
                onClick={handlePreviewProtocol}
                className="cursor-pointer text-xs"
              >
                <Eye className="mr-2 size-3.5" />
                <span>Преглед на протокол</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handlePrintProtocol}
                className="cursor-pointer text-xs"
              >
                <FileDown className="mr-2 size-3.5" />
                <span>Изтегли PDF</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleEmailProtocol}
                className="cursor-pointer text-xs"
              >
                <Mail className="mr-2 size-3.5" />
                <span>Изпрати по имейл</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={handleRenumberAllChronologically}
                disabled={isRenumbering}
                className="cursor-pointer text-xs text-amber-600 focus:text-amber-700 dark:text-amber-400 dark:focus:text-amber-300"
              >
                <RotateCcw
                  className={`mr-2 size-3.5 ${isRenumbering ? "animate-spin" : ""}`}
                />
                <span>
                  {isRenumbering
                    ? "Преномериране..."
                    : "Преномерирай хронологично"}
                </span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {numberingIssuesCount > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRenumberAllChronologically}
              className="col-span-2 h-8 justify-center gap-1.5 rounded-lg border-amber-300 bg-amber-50/80 px-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70 sm:col-span-1"
              title="Има командировки без номер или с дублиран номер на заповед. Кликнете за преглед и преномериране."
            >
              <AlertTriangle className="size-3.5 shrink-0" />
              <span>{numberingIssuesCount} без/дубл. №</span>
            </Button>
          )}
          {(() => {
            if (!nowMs || onlyIncomplete) return null;
            const threeDaysAgoMs = nowMs - 3 * 24 * 60 * 60 * 1000;
            const overdueCount = baseFilteredTrips.filter(
              (t) =>
                t.status !== "completed" &&
                t.endDate &&
                new Date(t.endDate).getTime() < threeDaysAgoMs
            ).length;
            if (overdueCount === 0) return null;
            return (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={toggleOnlyIncomplete}
                className="col-span-2 h-8 justify-center gap-1.5 rounded-lg border-rose-300 bg-rose-50/80 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70 sm:col-span-1"
                title="Командировки с изминал 3-дневен срок за отчитане по НКС. Кликнете за филтриране."
              >
                <AlertTriangle className="size-3.5 shrink-0" />
                <span>{overdueCount} просрочени за отчет</span>
              </Button>
            );
          })()}
        </div>
      </PageHeader>

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <AccountingNav />
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-8 rounded-xl border-zinc-200/80 bg-white px-2.5 text-xs font-medium text-zinc-700 hover:border-blue-300 hover:text-blue-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300 dark:hover:border-blue-700 dark:hover:text-blue-400"
          >
            <Link href="/reports" title="Към финансовите справки и анализи">
              <BarChart3 className="mr-1.5 size-3.5 text-blue-600 dark:text-blue-400" />
              Справки &amp; Анализи
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-8 rounded-xl border-zinc-200/80 bg-white px-2.5 text-xs font-medium text-zinc-700 hover:border-emerald-300 hover:text-emerald-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300 dark:hover:border-emerald-700 dark:hover:text-emerald-400"
          >
            <Link href="/reports/annual">
              <FileSpreadsheet className="mr-1.5 size-3.5 text-emerald-600 dark:text-emerald-400" />
              Годишен отчет (ГФО)
            </Link>
          </Button>
        </div>
      </div>

      {/* ── Compact Streamlined Toolbar (Month/Year + Search + Filters) ── */}
      <div className="flex flex-col gap-2 rounded-xl border border-zinc-200/80 bg-white p-2 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/80 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center justify-between gap-1.5 md:justify-start">
          <div className="flex items-center rounded-lg border border-zinc-200/80 bg-zinc-100/80 p-0.5 dark:border-zinc-800 dark:bg-zinc-950/60">
            <button
              type="button"
              onClick={() => setPeriodMode("month")}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                periodMode === "month"
                  ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-white"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              Месец
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode("year")}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                periodMode === "year"
                  ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-white"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              Година
            </button>
          </div>

          <Button
            variant="outline"
            size="icon"
            onClick={prevMonth}
            aria-label={
              periodMode === "year" ? "Предишна година" : "Предишен месец"
            }
            className="size-7.5 shrink-0 rounded-lg"
          >
            <ChevronLeft className="size-3.5" />
          </Button>
          <div className="min-w-28 text-center text-xs font-semibold capitalize text-zinc-900 dark:text-zinc-100">
            {periodMode === "year"
              ? `${format(selectedMonth, "yyyy")} г.`
              : format(selectedMonth, "MMMM yyyy", { locale: bg })}
          </div>
          <Button
            variant="outline"
            size="icon"
            onClick={nextMonth}
            aria-label={
              periodMode === "year" ? "Следваща година" : "Следващ месец"
            }
            className="size-7.5 shrink-0 rounded-lg"
          >
            <ChevronRight className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={goToCurrentMonth}
            className="h-7.5 shrink-0 px-2 text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            Текущ
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <div className="relative min-w-36 flex-1 sm:w-48 sm:flex-none">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Търси събитие, треньор, №..."
              value={localSearchQuery}
              onChange={(e) => setLocalSearchQuery(e.target.value)}
              className="h-7.5 w-full pl-7 text-xs"
            />
          </div>

          <Select
            value={statusFilter}
            onValueChange={(val: any) => setStatusFilter(val)}
          >
            <SelectTrigger
              aria-label="Филтър по статус"
              className="h-7.5 min-w-26 flex-1 text-xs sm:w-28 sm:flex-none"
            >
              <SelectValue placeholder="Статус" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Всички статуси</SelectItem>
              <SelectItem value="draft">Чернови</SelectItem>
              <SelectItem value="approved">Одобрени</SelectItem>
              <SelectItem value="completed">Отчетени</SelectItem>
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant={onlyIncomplete ? "default" : "outline"}
            size="sm"
            onClick={toggleOnlyIncomplete}
            className={
              onlyIncomplete
                ? "h-7.5 gap-1.5 rounded-lg bg-amber-600 px-2.5 text-xs font-semibold text-white hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500"
                : "h-7.5 gap-1.5 rounded-lg border-zinc-200 px-2.5 text-xs font-medium text-zinc-700 hover:border-amber-300 hover:bg-amber-50/70 hover:text-amber-700 dark:border-zinc-800 dark:text-zinc-300 dark:hover:border-amber-800 dark:hover:bg-amber-950/30 dark:hover:text-amber-300"
            }
            title="Показва само командировки с липсваща заповед, подписи, фактури или доклад"
          >
            <AlertTriangle className="size-3.5 shrink-0" />
            <span>Само с липси</span>
            {incompleteInMonthCount > 0 && (
              <span
                className={
                  onlyIncomplete
                    ? "rounded-full bg-white/20 px-1.5 py-0 text-[10px] font-bold"
                    : "rounded-full bg-amber-100 px-1.5 py-0 text-[10px] font-bold text-amber-800 dark:bg-amber-900/60 dark:text-amber-200"
                }
              >
                {incompleteInMonthCount}
              </span>
            )}
          </Button>
          {onlyIncomplete && (
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: "signatures", label: "Без подписи" },
                  { id: "invoices", label: "Без фактури" },
                  { id: "report", label: "Без доклад" },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() =>
                    setMissingFilter(
                      missingFilter === chip.id ? "all" : chip.id
                    )
                  }
                  className={
                    missingFilter === chip.id
                      ? "h-7 rounded-lg bg-amber-500/20 px-2 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-400 dark:bg-amber-950/60 dark:text-amber-200 dark:ring-amber-700"
                      : "h-7 rounded-lg border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-600 hover:border-amber-300 hover:text-amber-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-amber-700 dark:hover:text-amber-300"
                  }
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── 5-Metric Ribbon (Compact Single Row on Laptop, 2-Col on Mobile) ── */}
      <AccountingKpiRibbon kpis={kpis} />

      {(() => {
        const multiCarNoticeTrips = baseFilteredTrips.filter(
          needsMultiVehicleNotice
        );
        if (multiCarNoticeTrips.length === 0) return null;
        return (
          <div className="flex flex-col gap-2 rounded-xl border border-amber-300/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                Командировки с над 6 души и лично МПС, но отбелязан само 1
                автомобил ({multiCarNoticeTrips.length}):
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 pl-6">
              {multiCarNoticeTrips.map((t) => (
                <Link
                  key={t.id}
                  href={`/accounting/trips/${t.id}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-medium text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-800 dark:bg-zinc-900 dark:text-amber-200 dark:hover:bg-amber-900/50"
                  title="Отворете командировката, за да добавите 2-ри/3-ти автомобил при нужда"
                >
                  <span>
                    {t.orderNumber ? `№${t.orderNumber}` : "Чернова"} •{" "}
                    {t.title.replace(/^[Кк]омандировка:\s*/u, "")}
                  </span>
                  <span className="font-bold text-amber-700 dark:text-amber-300">
                    ({getTripTotalTravelersCount(t)} души)
                  </span>
                </Link>
              ))}
            </div>
          </div>
        );
      })()}

      {/* ── Compact Table ── */}
      <div className="overflow-hidden rounded-xl border border-zinc-200/80 bg-white shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/80">
        <div className="flex items-center justify-between border-b border-zinc-100 px-3.5 py-2 dark:border-zinc-800">
          <h3 className="text-xs font-semibold text-zinc-900 dark:text-white">
            Детайлен опис на командировките
          </h3>
          <Badge variant="outline" className="text-[10px] font-normal">
            {filteredTrips.length}{" "}
            {filteredTrips.length === 1 ? "командировка" : "командировки"}
          </Badge>
        </div>

        {/* 1. Mobile Cards View (<md) */}
        <div className="space-y-2.5 p-2 md:hidden">
          {filteredTrips.length === 0 ? (
            onlyIncomplete && baseFilteredTrips.length > 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                <CheckCircle2 className="size-6 text-emerald-600 dark:text-emerald-400" />
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  Всички командировки за периода са напълно окомплектовани!
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={toggleOnlyIncomplete}
                  className="h-7 rounded-lg text-[11px]"
                >
                  Покажи всички
                </Button>
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Няма намерени записи за този период.
              </div>
            )
          ) : (
            paginatedTrips.map((trip) => {
              const coach = membersDict[trip.coachId];
              const coachName = coach
                ? `${coach.firstName} ${coach.lastName}`
                : "Неизвестен";

              const tripExps = expenses[trip.id!] || [];
              const { total } = computeTripRowTotals(trip, tripExps);
              const readiness = getTripReadiness(trip, tripExps, membersDict);
              const statusBadge = getTripStatusBadge(trip.status);

              return (
                <TripMobileCard
                  key={trip.id}
                  trip={trip}
                  coachName={coachName}
                  total={total}
                  readiness={readiness}
                  statusBadge={statusBadge}
                  onManage={handleManageTrip}
                  onStatusChange={handleStatusChange}
                />
              );
            })
          )}
        </div>

        {/* 2. Desktop Table View (>=md) */}
        <div className="hidden md:block">
          <Table className="w-full text-xs">
            <TableHeader className="bg-zinc-50/95 dark:bg-zinc-900/95">
              <TableRow className="border-b text-[11px]">
                <TableHead className="w-20 px-2.5 py-2">Дата</TableHead>
                <TableHead className="min-w-40 max-w-60 px-2.5 py-2">
                  Командировка
                </TableHead>
                <TableHead className="min-w-25 max-w-35 px-2.5 py-2">
                  Треньор
                </TableHead>
                <TableHead className="w-24 p-2">Дейност</TableHead>
                <TableHead className="w-24 p-2">Статус</TableHead>
                <TableHead className="w-24 px-2.5 py-2 text-right">
                  Сума (EUR)
                </TableHead>
                <TableHead className="w-36 p-2 text-right">Готовност</TableHead>
                <TableHead className="w-24 px-2.5 py-2 text-right">
                  Действия
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredTrips.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400"
                  >
                    {onlyIncomplete && baseFilteredTrips.length > 0 ? (
                      <div className="flex flex-col items-center justify-center gap-2">
                        <CheckCircle2 className="size-6 text-emerald-600 dark:text-emerald-400" />
                        <span className="font-medium text-emerald-700 dark:text-emerald-300">
                          Всички командировки за периода са напълно
                          окомплектовани!
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={toggleOnlyIncomplete}
                          className="h-7 rounded-lg text-[11px]"
                        >
                          Покажи всички
                        </Button>
                      </div>
                    ) : (
                      "Няма намерени записи за този период."
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                paginatedTrips.map((trip) => {
                  const coach = membersDict[trip.coachId];
                  const coachName = coach
                    ? `${coach.firstName} ${coach.lastName}`
                    : "Неизвестен";

                  const tripExps = expenses[trip.id!] || [];
                  const { total } = computeTripRowTotals(trip, tripExps);
                  const readiness = getTripReadiness(
                    trip,
                    tripExps,
                    membersDict
                  );
                  const statusBadge = getTripStatusBadge(trip.status);

                  return (
                    <TableRow
                      key={trip.id}
                      id={`trip-${trip.id}`}
                      className="border-b transition-colors hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40"
                    >
                      <TableCell className="whitespace-nowrap px-2.5 py-1.5 font-medium text-zinc-600 dark:text-zinc-400">
                        {formatDateShort(trip.startDate)}
                      </TableCell>
                      <TableCell className="min-w-40 max-w-60 px-2.5 py-1.5">
                        <div className="flex items-center gap-1.5">
                          <Badge
                            variant="outline"
                            className="shrink-0 border-zinc-200 bg-zinc-50 px-1.5 py-0 font-mono text-[10px] font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                            title={
                              trip.orderNumber
                                ? `Заповед № ${trip.orderNumber}`
                                : "Липсва номер на заповед"
                            }
                          >
                            {trip.orderNumber ? `№ ${trip.orderNumber}` : "—"}
                          </Badge>
                          <Link
                            href={`/accounting/trips/${trip.id}`}
                            className="block truncate font-medium text-zinc-900 hover:text-blue-600 hover:underline dark:text-zinc-100 dark:hover:text-blue-400"
                            title={trip.title}
                          >
                            {trip.title}
                          </Link>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {trip.destination && (
                            <span
                              className="truncate text-[10px] text-zinc-400"
                              title={trip.destination}
                            >
                              📍 {trip.destination}
                            </span>
                          )}
                          {trip.vehicle?.commuteMode === "daily_commute" && (
                            <Badge
                              variant="outline"
                              className="border-blue-200 bg-blue-50 px-1 py-0 text-[9px] font-medium text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300"
                            >
                              🚗{" "}
                              {trip.vehicle.actualTripsCount ??
                                trip.actualDays ??
                                1}{" "}
                              курса
                            </Badge>
                          )}
                          {trip.actualDays != null && (
                            <Badge
                              variant="outline"
                              className="border-amber-200 bg-amber-50 px-1 py-0 text-[9px] font-medium text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
                            >
                              ⏱️ {trip.actualDays} дни
                            </Badge>
                          )}
                          {needsMultiVehicleNotice(trip) && (
                            <Badge
                              variant="outline"
                              title={`Пътуват ${getTripTotalTravelersCount(trip)} души с лично МПС, но е въведен само 1 автомобил — проверете дали е нужен 2-ри/3-ти.`}
                              className="border-amber-300 bg-amber-50 px-1 py-0 text-[9px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                            >
                              🚗 &gt;6 души · 1 МПС
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="min-w-25 max-w-35 px-2.5 py-1.5">
                        <span className="block truncate" title={coachName}>
                          {coachName}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap px-2 py-1.5">
                        {trip.financials.isCommercialActivity ? (
                          <Badge
                            variant="outline"
                            className="border-orange-200 bg-orange-50 px-1.5 py-0.5 text-[10px] font-medium text-orange-600 dark:border-orange-900/60 dark:bg-orange-950/40 dark:text-orange-400"
                          >
                            Стопанска
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-green-200 bg-green-50 px-1.5 py-0.5 text-[10px] font-medium text-green-700 dark:border-green-900/60 dark:bg-green-950/40 dark:text-green-400"
                          >
                            Нестопанска
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap px-2 py-1.5">
                        <TripStatusDropdownBadge
                          trip={trip}
                          statusBadge={statusBadge}
                          onStatusChange={handleStatusChange}
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap px-2.5 py-1.5 text-right">
                        <span className="font-bold text-zinc-900 dark:text-white">
                          €{total.toFixed(2)}
                        </span>
                        <span className="block text-[10px] text-zinc-400">
                          {convertEurToBgn(total).toFixed(2)} лв.
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap px-2.5 py-1.5 text-right">
                        <TripReadinessBadges readiness={readiness} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap px-2.5 py-1.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            asChild
                            variant="default"
                            size="sm"
                            className="h-7 bg-blue-600 px-2.5 text-xs font-semibold text-white shadow-none hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
                            title="Отвори пълната страница на командировката"
                          >
                            <Link href={`/accounting/trips/${trip.id}`}>
                              Отвори
                            </Link>
                          </Button>
                          <Button
                            variant="outline"
                            size="icon"
                            className="size-7 border-zinc-200 text-zinc-600 hover:border-blue-300 hover:text-blue-600 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-blue-700"
                            onClick={() => handleManageTrip(trip)}
                            title="Бърз преглед и редакция в прозорец"
                            aria-label="Бърз преглед и редакция в прозорец"
                          >
                            <SlidersHorizontal className="size-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* ── Compact Adaptive Pagination Bar ── */}
        {filteredTrips.length > 0 && (
          <div className="flex flex-col items-center justify-between gap-2 border-t border-zinc-100 px-3.5 py-2 text-xs text-muted-foreground sm:flex-row dark:border-zinc-800">
            <span>
              Показване на {(safePage - 1) * ITEMS_PER_PAGE + 1}–
              {Math.min(safePage * ITEMS_PER_PAGE, filteredTrips.length)} от{" "}
              {filteredTrips.length}
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage(Math.max(1, safePage - 1))}
                  disabled={safePage <= 1}
                  className="h-6.5 px-2 text-[11px]"
                >
                  Предишна
                </Button>
                <span className="text-[11px]">
                  {safePage} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setCurrentPage(Math.min(totalPages, safePage + 1))
                  }
                  disabled={safePage >= totalPages}
                  className="h-6.5 px-2 text-[11px]"
                >
                  Следваща
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Hidden PDF Template for Protocol (Unified Template for Month & Year Mode) */}
      <div style={{ position: "absolute", left: "-9999px", top: 0 }}>
        {(() => {
          const pPadding = "8mm 12mm";
          const pFontSize = "7.5pt";
          const cellPadding = "3pt 5pt";
          const logoHeight = "32pt";
          const isYearMode = periodMode === "year";

          return (
            <div
              id="pdf-protocol-template"
              className="pdf-page bg-white text-black"
              style={{
                width: "210mm",
                minHeight: "297mm",
                fontFamily:
                  'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
                fontSize: pFontSize,
                color: "#000",
                backgroundColor: "#fff",
                lineHeight: "1.25",
                padding: pPadding,
                boxSizing: "border-box",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                position: "relative",
              }}
            >
              {/* Top Section: Header & Title & Intro */}
              <div>
                {/* Club Header */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    borderBottom: "1.5px solid #000",
                    paddingBottom: "4pt",
                    marginBottom: "6pt",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8pt",
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={site.logoUrl || "/icons/LOGO.jpg"}
                      alt="Logo"
                      style={{ height: logoHeight, objectFit: "contain" }}
                    />
                    <div>
                      <p
                        style={{
                          fontWeight: "700",
                          fontSize: "12pt",
                          margin: 0,
                          color: "#000",
                          textAlign: "left",
                          lineHeight: "1.2",
                        }}
                      >
                        &bdquo;{site.shortName.toUpperCase()}&ldquo;
                      </p>
                      {site.bulstat && (
                        <p
                          style={{
                            fontSize: "7.5pt",
                            margin: "1pt 0 0 0",
                            color: "#000",
                            textAlign: "left",
                          }}
                        >
                          БУЛСТАТ: {site.bulstat} | {site.contact.address}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Protocol Title */}
                <div
                  style={{
                    textAlign: "center",
                    margin: "5pt 0 7pt 0",
                  }}
                >
                  <h2
                    style={{
                      fontSize: "12pt",
                      fontWeight: "bold",
                      margin: 0,
                      color: "#000",
                      letterSpacing: "0.5px",
                    }}
                  >
                    {isYearMode
                      ? "ГОДИШЕН ПРИЕМО-ПРЕДАВАТЕЛЕН ПРОТОКОЛ"
                      : "МЕСЕЧЕН ПРИЕМО-ПРЕДАВАТЕЛЕН ПРОТОКОЛ"}
                  </h2>
                  <p
                    style={{
                      fontSize: "8.5pt",
                      margin: "2pt 0 0 0",
                      color: "#000",
                    }}
                  >
                    За отчитане на транспортни и командировъчни разходи
                  </p>
                  <p
                    style={{
                      fontSize: "8.5pt",
                      margin: "2pt 0 0 0",
                      fontWeight: "bold",
                      color: "#000",
                    }}
                  >
                    {isYearMode ? (
                      <>Отчетна година: {format(selectedMonth, "yyyy")} г.</>
                    ) : (
                      <>
                        Отчетен месец:{" "}
                        <span style={{ textTransform: "capitalize" }}>
                          {format(selectedMonth, "MMMM yyyy", { locale: bg })}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                {/* Intro paragraph */}
                <p
                  style={{
                    fontSize: "7.5pt",
                    marginBottom: "6pt",
                    textIndent: "15pt",
                    textAlign: "justify",
                    lineHeight: "1.25",
                    color: "#000",
                  }}
                >
                  Днес,{" "}
                  {isYearMode
                    ? `31.12.${format(selectedMonth, "yyyy")}`
                    : format(endOfMonth(selectedMonth), "dd.MM.yyyy")}{" "}
                  г., се състави настоящият приемо-предавателен протокол,
                  удостоверяващ предаването на първични счетоводни документи
                  (фактури, фискални бонове, билети и др.), ведно с прилежащите
                  им Заповеди за командировки, Пътни листи, отчети и констативни
                  протоколи за предсрочно приключване и корекция (при промяна),
                  доказващи извършените разходи за дейността на клуба{" "}
                  {isYearMode
                    ? `през ${format(selectedMonth, "yyyy")} г.`
                    : `през месец ${format(selectedMonth, "MMMM yyyy", { locale: bg })}.`}
                </p>

                {/* Table of Trips */}
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: pFontSize,
                    marginBottom: "5pt",
                    color: "#000",
                  }}
                >
                  <thead>
                    <tr>
                      <th
                        style={{
                          border: "1px solid #000",
                          padding: cellPadding,
                          backgroundColor: "#f8fafc",
                          fontWeight: "bold",
                          verticalAlign: "middle",
                          textAlign: "center",
                          color: "#000",
                          width: "18pt",
                        }}
                      >
                        №
                      </th>
                      <th
                        style={{
                          border: "1px solid #000",
                          padding: cellPadding,
                          backgroundColor: "#f8fafc",
                          fontWeight: "bold",
                          verticalAlign: "middle",
                          textAlign: "left",
                          color: "#000",
                        }}
                      >
                        Командировка / Събитие
                      </th>
                      <th
                        style={{
                          border: "1px solid #000",
                          padding: cellPadding,
                          backgroundColor: "#f8fafc",
                          fontWeight: "bold",
                          verticalAlign: "middle",
                          textAlign: "left",
                          color: "#000",
                          width: "75pt",
                        }}
                      >
                        Водач / Треньор
                      </th>
                      <th
                        style={{
                          border: "1px solid #000",
                          padding: cellPadding,
                          backgroundColor: "#f8fafc",
                          fontWeight: "bold",
                          verticalAlign: "middle",
                          textAlign: "center",
                          color: "#000",
                          width: "55pt",
                        }}
                      >
                        Вид дейност
                      </th>
                      <th
                        style={{
                          border: "1px solid #000",
                          padding: cellPadding,
                          backgroundColor: "#f8fafc",
                          fontWeight: "bold",
                          verticalAlign: "middle",
                          textAlign: "center",
                          color: "#000",
                          width: "85pt",
                        }}
                      >
                        Документи (бр.)
                      </th>
                      <th
                        style={{
                          border: "1px solid #000",
                          padding: cellPadding,
                          backgroundColor: "#f8fafc",
                          fontWeight: "bold",
                          verticalAlign: "middle",
                          textAlign: "right",
                          color: "#000",
                          width: "55pt",
                        }}
                      >
                        Сума (EUR)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTrips.map((trip, idx) => {
                      const coach = membersDict[trip.coachId];
                      const coachName = coach
                        ? `${coach.firstName} ${coach.lastName}`
                        : "Неизвестен";
                      const sDate = parseISO(trip.startDate);
                      const eDate = parseISO(trip.endDate);
                      const tripExps = expenses[trip.id!] || [];
                      const { total } = computeTripRowTotals(trip, tripExps);

                      const hasFuelDoc = Boolean(
                        trip.vehicle?.distanceKm || trip.vehicle?.brand
                      );
                      const hasDecisionDoc = Boolean(
                        trip.usDecision || trip.decisionDownloadedAt
                      );
                      const earlyCorrection =
                        calculateTripEarlyReturnCorrection(trip);
                      const docLabels: string[] = [
                        "Заповед",
                        "Ведомост",
                        "Присъств. лист",
                        "Доклад",
                      ];
                      if (hasDecisionDoc) docLabels.push("Решение УС");
                      if (hasFuelDoc) docLabels.push("Отчет гориво");
                      if (earlyCorrection.hasCorrection) {
                        docLabels.push(
                          `Прот. корекция № ${getTripCorrectionProtocolNumber(trip)}`
                        );
                      }
                      if (tripExps.length > 0)
                        docLabels.push(`+${tripExps.length} разх. док.`);
                      const matchProtocolsCount =
                        trip.matchProtocols?.length || 0;
                      if (matchProtocolsCount > 0)
                        docLabels.push(`+${matchProtocolsCount} спортни прот.`);
                      const totalDocsCount =
                        4 +
                        (hasDecisionDoc ? 1 : 0) +
                        (hasFuelDoc ? 1 : 0) +
                        (earlyCorrection.hasCorrection ? 1 : 0) +
                        tripExps.length +
                        matchProtocolsCount;

                      return (
                        <tr key={trip.id}>
                          <td
                            style={{
                              border: "1px solid #000",
                              padding: cellPadding,
                              verticalAlign: "middle",
                              textAlign: "center",
                              color: "#000",
                            }}
                          >
                            {idx + 1}
                          </td>
                          <td
                            style={{
                              border: "1px solid #000",
                              padding: cellPadding,
                              verticalAlign: "middle",
                              color: "#000",
                            }}
                          >
                            <div
                              style={{ fontWeight: "600", lineHeight: "1.2" }}
                            >
                              {trip.title}
                            </div>
                            <div
                              style={{
                                fontSize: "6.5pt",
                                marginTop: "1pt",
                              }}
                            >
                              {format(sDate, "dd.MM.yyyy")}
                              {eDate &&
                                trip.endDate !== trip.startDate &&
                                ` до ${format(eDate, "dd.MM.yyyy")}`}
                              {trip.destination ? ` в ${trip.destination}` : ""}
                            </div>
                          </td>
                          <td
                            style={{
                              border: "1px solid #000",
                              padding: cellPadding,
                              verticalAlign: "middle",
                              color: "#000",
                            }}
                          >
                            {coachName}
                          </td>
                          <td
                            style={{
                              border: "1px solid #000",
                              padding: cellPadding,
                              verticalAlign: "middle",
                              textAlign: "center",
                              color: "#000",
                            }}
                          >
                            {trip.financials.isCommercialActivity
                              ? "Стопанска"
                              : "Нестопанска"}
                          </td>
                          <td
                            style={{
                              border: "1px solid #000",
                              padding: cellPadding,
                              verticalAlign: "middle",
                              textAlign: "center",
                              color: "#000",
                            }}
                          >
                            <div style={{ fontWeight: "700" }}>
                              {totalDocsCount} бр.
                            </div>
                            <div
                              style={{
                                fontSize: "6pt",
                                color: "#000",
                                marginTop: "1pt",
                                lineHeight: "1.1",
                              }}
                            >
                              ({docLabels.join(", ")})
                            </div>
                          </td>
                          <td
                            style={{
                              border: "1px solid #000",
                              padding: cellPadding,
                              verticalAlign: "middle",
                              textAlign: "right",
                              color: "#000",
                              fontWeight: "600",
                            }}
                          >
                            <div>€{total.toFixed(2)}</div>
                            <div
                              style={{
                                fontSize: "9px",
                                fontWeight: "400",
                                color: "#555",
                              }}
                            >
                              {convertEurToBgn(total).toFixed(2)} лв.
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    <tr style={{ fontWeight: "bold", color: "#000" }}>
                      <td
                        colSpan={5}
                        style={{
                          border: "1px solid #000",
                          padding: cellPadding,
                          verticalAlign: "middle",
                          textAlign: "right",
                          backgroundColor: "#f8fafc",
                          color: "#000",
                        }}
                      >
                        {isYearMode
                          ? "ОБЩО ЗА ГОДИНАТА (EUR):"
                          : "ОБЩО ЗА МЕСЕЦА (EUR):"}
                      </td>
                      <td
                        style={{
                          border: "1px solid #000",
                          padding: cellPadding,
                          verticalAlign: "middle",
                          textAlign: "right",
                          backgroundColor: "#f8fafc",
                          color: "#000",
                        }}
                      >
                        €{kpis.totalEur.toFixed(2)}
                      </td>
                    </tr>
                    <tr style={{ fontWeight: "bold", color: "#000" }}>
                      <td
                        colSpan={5}
                        style={{
                          border: "1px solid #000",
                          padding: cellPadding,
                          verticalAlign: "middle",
                          textAlign: "right",
                          backgroundColor: "#f8fafc",
                          color: "#000",
                        }}
                      >
                        РАВНОСМЕТКА В ЛЕВА (BGN):
                      </td>
                      <td
                        style={{
                          border: "1px solid #000",
                          padding: cellPadding,
                          verticalAlign: "middle",
                          textAlign: "right",
                          backgroundColor: "#f8fafc",
                          color: "#000",
                        }}
                      >
                        {kpis.totalBgn.toFixed(2)} лв.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Bottom Section: Declaration & Signatures */}
              <div>
                <p
                  style={{
                    fontSize: "7.2pt",
                    textIndent: "15pt",
                    textAlign: "justify",
                    lineHeight: "1.2",
                    margin: "4pt 0 6pt 0",
                    color: "#000",
                  }}
                >
                  Долуподписаният Председател на {site.name} декларира, че
                  отразените в протокола разходи са реално извършени, свързани
                  са изцяло с основната дейност на сдружението и приложените към
                  тях разходооправдателни документи отговарят на изискванията на
                  Закона за счетоводството (ЗСч) и ЗКПО. Всички командировъчни
                  разходи са оформени съгласно Наредбата за командировките в
                  страната (НКС).
                </p>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    padding: "0 25pt",
                    marginTop: "6pt",
                    color: "#000",
                  }}
                >
                  <div style={{ textAlign: "center" }}>
                    <p
                      style={{
                        fontWeight: "bold",
                        margin: 0,
                        fontSize: "8pt",
                      }}
                    >
                      ПРЕДАЛ (Председател):
                    </p>
                    <p
                      style={{
                        margin: "14pt 0 2pt 0",
                      }}
                    >
                      .......................................
                    </p>
                    <p style={{ fontSize: "6.5pt", margin: 0 }}>(подпис)</p>
                  </div>
                  <div style={{ textAlign: "center" }}>
                    <p
                      style={{
                        fontWeight: "bold",
                        margin: 0,
                        fontSize: "8pt",
                      }}
                    >
                      ПРИЕЛ (Счетоводител):
                    </p>
                    <p
                      style={{
                        margin: "14pt 0 2pt 0",
                      }}
                    >
                      .......................................
                    </p>
                    <p style={{ fontSize: "6.5pt", margin: 0 }}>(подпис)</p>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Reused Trip Manager Dialog from Schedule route */}
      {selectedEvent &&
        (() => {
          const matchedTrip = selectedTripId
            ? trips.find((t) => t.id === selectedTripId)
            : trips.find((t) => t.id === effectiveManageId);
          return (
            <BusinessTripManagerDialog
              event={selectedEvent}
              initialTripId={selectedTripId || matchedTrip?.id}
              initialTrip={matchedTrip}
              initialMembersDict={membersDict}
              initialExpenses={
                matchedTrip?.id ? expenses[matchedTrip.id] : undefined
              }
              open={isTripManagerOpen}
              onOpenChange={(open) => {
                setIsTripManagerOpen(open);
                if (!open) {
                  setSelectedTripId(null);
                  deepLinkHandled.current = false;
                  updateParams({
                    tripId: null,
                    modal: null,
                    manageTrip: null,
                  });
                  loadData(); // refresh table if they edited/deleted anything
                }
              }}
            />
          );
        })()}

      {/* Send Protocol by Email Dialog */}
      <Dialog open={isEmailDialogOpen} onOpenChange={setIsEmailDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <Mail className="size-4 text-blue-600 dark:text-blue-400" />
            Изпращане на протокол по имейл
          </DialogTitle>
          <DialogDescription className="text-xs">
            Въведете имейл адреса, на който да изпратим{" "}
            {periodMode === "year"
              ? `годишния протокол за ${format(selectedMonth, "yyyy")} г.`
              : `месечния протокол за ${format(selectedMonth, "MM.yyyy")}`}
            .
          </DialogDescription>
          <form onSubmit={confirmSendEmailProtocol} className="space-y-3 pt-1">
            <div className="space-y-1">
              <Input
                type="email"
                value={emailRecipient}
                onChange={(e) => {
                  setEmailRecipient(e.target.value);
                  if (emailError) setEmailError(null);
                }}
                placeholder="accountant@example.com"
                autoFocus
                required
                className="h-9 text-xs"
              />
              {emailError && (
                <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {emailError}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsEmailDialogOpen(false)}
                className="h-8 rounded-xl text-xs"
              >
                Отказ
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isGeneratingPdf}
                className="h-8 rounded-xl text-xs font-semibold"
              >
                <Mail className="mr-1.5 size-3.5" />
                Изпрати
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Chronological Renumber Preview Dialog */}
      <Dialog
        open={isRenumberPreviewOpen}
        onOpenChange={setIsRenumberPreviewOpen}
      >
        <DialogContent className="flex max-h-[85vh] max-w-lg flex-col gap-0 overflow-hidden p-0">
          <div className="shrink-0 border-b border-zinc-100 px-5 py-4 dark:border-zinc-800">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <RotateCcw className="size-4 text-amber-600 dark:text-amber-400" />
              Хронологично преномериране
            </DialogTitle>
            <DialogDescription className="mt-1 text-xs">
              Ще бъдат актуализирани номерата на заповедите (№ 1..N за всяка
              календарна година), решенията на УС и протоколите според началната
              дата на всяка командировка.
            </DialogDescription>
          </div>

          <div className="flex-1 space-y-1.5 overflow-y-auto px-5 py-3">
            {chronologicalPreview.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Няма командировки за преномериране.
              </p>
            ) : (
              chronologicalPreview.map(({ trip, year, newNumber, changed }) => (
                <div
                  key={trip.id || `${year}-${newNumber}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900/50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-zinc-900 dark:text-zinc-100">
                      {trip.title}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      📅 {formatDateShort(trip.startDate)} · {year} г.
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 font-mono text-[11px]">
                    <span className="text-zinc-400">
                      {trip.orderNumber ? `№ ${trip.orderNumber}` : "Без №"}
                    </span>
                    <span className="text-zinc-400">→</span>
                    <Badge
                      variant={changed ? "default" : "secondary"}
                      className={
                        changed
                          ? "bg-amber-600 text-[10px] text-white"
                          : "text-[10px]"
                      }
                    >
                      № {newNumber}
                    </Badge>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-zinc-100 bg-zinc-50/80 px-5 py-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <span className="text-[11px] text-muted-foreground">
              Промени:{" "}
              <strong>
                {chronologicalPreview.filter((x) => x.changed).length}
              </strong>{" "}
              от {chronologicalPreview.length}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsRenumberPreviewOpen(false)}
                className="h-8 rounded-xl text-xs"
              >
                Отказ
              </Button>
              <Button
                size="sm"
                onClick={confirmRenumberAllChronologically}
                disabled={isRenumbering || chronologicalPreview.length === 0}
                className="h-8 rounded-xl bg-amber-600 text-xs font-semibold text-white hover:bg-amber-700"
              >
                <CheckCircle2 className="mr-1.5 size-3.5" />
                Потвърди преномерирането
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Hidden Templates for ZIP Generation (Mounted ONLY while zipping) */}
      {isZipping && (
        <div
          style={{
            position: "absolute",
            left: "-9999px",
            top: "-9999px",
            opacity: 0,
            pointerEvents: "none",
          }}
        >
          {filteredTrips.map((trip) => {
            const tripEvent = events.find((e) => e.id === trip.eventId);
            return (
              <BusinessTripPdfTemplates
                key={trip.id}
                trip={trip}
                event={tripEvent}
                membersDict={membersDict}
                expenses={expenses[trip.id!] || []}
                idSuffix={`-${trip.id}`}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
