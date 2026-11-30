"use client";

import { ChevronDown, SlidersHorizontal } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  getTripTotalTravelersCount,
  needsMultiVehicleNotice,
} from "@/lib/business-trip-calc";
import { formatDateShort } from "@/lib/date-utils";
import { BusinessTrip, convertEurToBgn } from "@/types/business-trip.types";

import { type TripReadiness } from "../accounting-trip-helpers";

export type TripStatusValue = "draft" | "approved" | "completed";

export function getTripStatusBadge(status?: string) {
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

export function TripReadinessBadges({
  readiness,
}: {
  readiness: TripReadiness;
}) {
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

interface TripStatusDropdownBadgeProps {
  trip: BusinessTrip;
  statusBadge: {
    variant: "default" | "secondary" | "outline";
    className: string;
    text: string;
  };
  onStatusChange: (trip: BusinessTrip, newStatus: TripStatusValue) => void;
}

export function TripStatusDropdownBadge({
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

export function TripMobileCard({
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
