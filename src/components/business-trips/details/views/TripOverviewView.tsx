"use client";

import {
  AlertTriangle,
  Calendar,
  Camera,
  Car,
  CheckCircle2,
  Clock,
  Euro,
  FileText,
  Lock,
  MapPin,
  Pencil,
  PenTool,
  RefreshCw,
  Repeat,
  Shield,
  SlidersHorizontal,
  Sparkles,
  User,
  Users,
} from "lucide-react";
import Link from "next/link";
import React, { useState } from "react";
import { toast } from "sonner";

import { useTripDetails } from "@/components/business-trips/details/TripDetailsContext";
import { Badge } from "@/components/ui/badge";
import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
import {
  buildTripRouteLabel,
  calculateTripExpensesSummary,
  calculateTripStatementTotals,
  calculateTripTransportTotals,
  EUR_TO_BGN_RATE,
  getEffectiveTripRates,
  getTripTotalTravelersCount,
  needsMultiVehicleNotice,
} from "@/lib/business-trip-calc";
import { checkTripCompleteness } from "@/lib/business-trip-checklist";
import { formatDateShort } from "@/lib/date-utils";
import { businessTripService } from "@/services/business-trip-service";

export function TripOverviewView() {
  const {
    trip,
    event,
    expenses,
    membersDict,
    isLocked,
    openDialog,
    refreshData,
  } = useTripDetails();
  const [isSyncingEvent, setIsSyncingEvent] = useState(false);

  const coach = trip.coachId ? membersDict[trip.coachId] : null;
  const coachName = coach
    ? `${coach.firstName} ${coach.lastName}`
    : trip.coachName || "Не е избран";

  const expenseSummary = calculateTripExpensesSummary(trip, expenses);
  const transportCalc = calculateTripTransportTotals(trip);
  const statementTotals = calculateTripStatementTotals(trip);

  const coverage = trip.expensesCoverage || "transport_food_sleep";
  const hasFoodCoverage = coverage !== "transport_only";
  const basePerDiemEUR = hasFoodCoverage
    ? (trip.financials.perDiemOverrideEUR ??
      trip.financials.perDiemRateEUR ??
      0)
    : 0;
  const effectiveRates = getEffectiveTripRates(basePerDiemEUR);

  const isDailyCommute = trip.vehicle?.commuteMode === "daily_commute";
  const displayPerDiemEUR =
    statementTotals.personTotals[0]?.perDiemRateEUR ??
    (hasFoodCoverage
      ? isDailyCommute
        ? effectiveRates.noStayRate
        : effectiveRates.fullRate
      : 0);
  const displayPerDiemBGN = displayPerDiemEUR * EUR_TO_BGN_RATE;
  const displayedNights =
    trip.actualNights != null
      ? trip.actualNights
      : statementTotals.plannedNights;

  const activeAthleteIds = (trip.participantsIds || []).filter(
    (id) => !membersDict[id]?.isCoach
  );
  const signedAthletesCount = activeAthleteIds.filter((id) =>
    Boolean(trip.signatures?.athletes?.[id])
  ).length;

  const getCoverageInfo = (cov?: string) => {
    switch (cov) {
      case "transport_only":
        return {
          badge: "Само транспорт",
          desc: "Клубът поема единствено транспорт / гориво. Дневни и квартирни пари НЕ се изплащат (еднодневен турнир наблизо).",
          icon: "🚗",
        };
      case "food_only":
        return {
          badge: "Само дневни пари",
          desc: "Клубът поема дневните пари за храна. Транспортът и нощувките са без разход за клуба.",
          icon: "🍽️",
        };
      case "sleep_only":
        return {
          badge: "Само нощувки",
          desc: "Клубът поема единствено квартирните разходи срещу фактура. Транспортът и дневните пари са без разход за клуба.",
          icon: "🛏️",
        };
      case "food_and_sleep":
        return {
          badge: "Дневни + Нощувки",
          desc: "Клубът поема дневните пари и квартирните разходи срещу фактура. Транспортът е без разход за клуба.",
          icon: "🛏️",
        };
      case "transport_and_food":
        return {
          badge: "Транспорт + Дневни пари",
          desc: "Клубът поема гориво/пътни и дневни пари. Нощувки не се поемат (еднодневно пътуване или настаняване без хотелски разход).",
          icon: "🚗🍽️",
        };
      case "transport_food_sleep":
      default:
        return {
          badge: "Пълен пакет",
          desc: "Клубът поема всички командировъчни разходи: транспорт, дневни пари и квартирни (нощувки).",
          icon: "✅",
        };
    }
  };

  const covInfo = getCoverageInfo(trip.expensesCoverage);

  const eventEndDate = event?.endDate || event?.startDate;
  const datesDiffer = Boolean(
    event &&
    (event.startDate !== trip.startDate || eventEndDate !== trip.endDate)
  );
  const locationDiffers = Boolean(
    event?.location?.trim() &&
    event.location.trim() !== (trip.destination || "").trim()
  );
  const normalizeParticipantIds = (ids: string[]) =>
    Array.from(
      new Set(
        ids.filter((id) => {
          if (!id || id === "coach") return false;
          if (membersDict[id]?.isCoach) {
            return Boolean(trip.coachIsAthlete && id === trip.coachId);
          }
          return trip.coachIsAthlete ? true : id !== trip.coachId;
        })
      )
    ).sort();
  const rawEventAttendees =
    event?.attendees && event.attendees.length > 0
      ? event.attendees
          .filter((a) => a.attended !== false)
          .map((a) => a.memberId)
      : event?.attendeeMemberIds || [];
  const normalizedEventAttendees = normalizeParticipantIds(rawEventAttendees);
  const normalizedTripParticipants = normalizeParticipantIds(
    trip.participantsIds || []
  );
  const attendeesDiffer = Boolean(
    event &&
    normalizedEventAttendees.join(",") !== normalizedTripParticipants.join(",")
  );
  const hasScheduleDrift = datesDiffer || locationDiffers || attendeesDiffer;

  const handleSyncFromSchedule = async () => {
    if (!event || !trip.id) return;
    setIsSyncingEvent(true);
    try {
      await businessTripService.updateTrip(trip.id, {
        startDate: event.startDate,
        endDate: eventEndDate || event.startDate,
        ...(event.location?.trim()
          ? { destination: event.location.trim() }
          : {}),
        participantsIds: normalizedEventAttendees,
      });
      toast.success("Данните са синхронизирани с графика.");
      await refreshData();
    } catch (e) {
      console.error(e);
      toast.error("Грешка при синхронизиране с графика.");
    } finally {
      setIsSyncingEvent(false);
    }
  };

  return (
    <div className="space-y-6">
      {hasScheduleDrift && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-300/80 bg-amber-50/70 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-amber-800/70 dark:bg-amber-950/30">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="text-xs text-amber-900 dark:text-amber-200">
              <p className="font-bold">
                Открита е промяна в свързаното събитие от Графика
              </p>
              <p className="mt-0.5 text-[11px] text-amber-800/90 dark:text-amber-300/90">
                Разминавания:{" "}
                {[
                  datesDiffer ? "дати" : null,
                  locationDiffers ? "локация" : null,
                  attendeesDiffer ? "участници" : null,
                ]
                  .filter(Boolean)
                  .join(", ")}
                .
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isLocked || isSyncingEvent}
            onClick={handleSyncFromSchedule}
            className="shrink-0 rounded-xl border-amber-400 bg-white text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-zinc-900 dark:text-amber-300 dark:hover:bg-amber-950/60"
          >
            <RefreshCw
              className={`mr-1.5 size-3.5 ${isSyncingEvent ? "animate-spin" : ""}`}
            />
            {isSyncingEvent ? "Синхронизиране..." : "Синхронизирай от графика"}
          </Button>
        </div>
      )}

      {needsMultiVehicleNotice(trip) && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-300/80 bg-amber-50/70 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-amber-800/70 dark:bg-amber-950/30">
          <div className="flex items-start gap-2.5">
            <Car className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="text-xs text-amber-900 dark:text-amber-200">
              <p className="font-bold">
                Пътуват {getTripTotalTravelersCount(trip)} души с лично МПС, но
                е отбелязан само 1 автомобил
              </p>
              <p className="mt-0.5 text-[11px] text-amber-800/90 dark:text-amber-300/90">
                Ако сте пътували с 2-ра или 3-та кола, добавете автомобила и
                водача му — Протоколът, Решението, Заповедта, Пътният лист и
                Докладът ще се обновят автоматично.
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isLocked}
            onClick={() => openDialog("edit")}
            className="shrink-0 rounded-xl border-amber-400 bg-white text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-zinc-900 dark:text-amber-300 dark:hover:bg-amber-950/60"
          >
            <Car className="mr-1.5 size-3.5" />
            Добави 2-ри / 3-ти автомобил
          </Button>
        </div>
      )}
      {/* Треньорски полеви режим (Мобилни бързи действия) */}
      <div className="rounded-2xl border border-indigo-200/70 bg-indigo-50/40 p-3.5 dark:border-indigo-900/50 dark:bg-indigo-950/20">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-indigo-900 dark:text-indigo-200">
            Бърз треньорски режим (в залата / на път)
          </span>
          {isLocked && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <Lock className="size-3" />
              Приключена и отчетена
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {isLocked ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled
                className="h-11 justify-start gap-2.5 rounded-xl border-indigo-200 bg-white px-3.5 text-xs font-semibold text-zinc-900 dark:border-indigo-800/60 dark:bg-zinc-900 dark:text-zinc-100"
              >
                <Camera className="size-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <span>Качи / Сканирай разход</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled
                className="h-11 justify-start gap-2.5 rounded-xl border-indigo-200 bg-white px-3.5 text-xs font-semibold text-zinc-900 dark:border-indigo-800/60 dark:bg-zinc-900 dark:text-zinc-100"
              >
                <PenTool className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>Подписи на състезатели</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled
                className="h-11 justify-start gap-2.5 rounded-xl border-indigo-200 bg-white px-3.5 text-xs font-semibold text-zinc-900 dark:border-indigo-800/60 dark:bg-zinc-900 dark:text-zinc-100"
              >
                <FileText className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>Спортен доклад</span>
              </Button>
            </>
          ) : (
            <>
              <Button
                asChild
                variant="outline"
                className="h-11 justify-start gap-2.5 rounded-xl border-indigo-200 bg-white px-3.5 text-xs font-semibold text-zinc-900 hover:bg-indigo-50 dark:border-indigo-800/60 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-indigo-950/50"
              >
                <Link
                  href={`/accounting/trips/${trip.id}/expenses?action=add-expense`}
                >
                  <Camera className="size-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span>Качи / Сканирай разход</span>
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="h-11 justify-start gap-2.5 rounded-xl border-indigo-200 bg-white px-3.5 text-xs font-semibold text-zinc-900 hover:bg-indigo-50 dark:border-indigo-800/60 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-indigo-950/50"
              >
                <Link
                  href={`/accounting/trips/${trip.id}/athletes?action=signatures`}
                >
                  <PenTool className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>Подписи на състезатели</span>
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="h-11 justify-start gap-2.5 rounded-xl border-indigo-200 bg-white px-3.5 text-xs font-semibold text-zinc-900 hover:bg-indigo-50 dark:border-indigo-800/60 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-indigo-950/50"
              >
                <Link
                  href={`/accounting/trips/${trip.id}/report?action=report`}
                >
                  <FileText className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>Спортен доклад</span>
                </Link>
              </Button>
            </>
          )}
        </div>
      </div>

      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <BentoCard className="flex flex-col justify-between rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-none dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Общо разходи
            </span>
            <div className="rounded-xl bg-blue-50 p-2 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
              <Euro className="size-4" />
            </div>
          </div>
          <div className="mt-2">
            <p className="text-2xl font-bold tracking-tight text-foreground">
              <Link
                href={`/accounting/trips/${trip.id}/expenses`}
                title="Към финансовите разходи"
                className="hover:text-blue-600 dark:hover:text-blue-400"
              >
                €{expenseSummary.totalEstimatedCostEUR.toFixed(2)}
              </Link>
            </p>
            <p className="text-[11px] text-muted-foreground">
              {expenseSummary.totalEstimatedCostBGN.toFixed(2)} лв.
              {expenseSummary.calcPerDiemEUR > 0
                ? ` • Дневни: €${expenseSummary.calcPerDiemEUR.toFixed(2)}`
                : ""}
              {!expenseSummary.hasFuelReceipts &&
              expenseSummary.effectiveFuelEUR > 0
                ? ` • Гориво: €${expenseSummary.effectiveFuelEUR.toFixed(2)}`
                : ""}
              {" • "}
              {expenses.length} фактури
              {expenseSummary.invoicedPlusFuelEUR > 0
                ? ` (€${expenseSummary.invoicedPlusFuelEUR.toFixed(2)})`
                : ""}
            </p>
          </div>
        </BentoCard>

        <BentoCard className="flex flex-col justify-between rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-none dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Ръководител
            </span>
            <div className="rounded-xl bg-purple-50 p-2 text-purple-600 dark:bg-purple-950/50 dark:text-purple-400">
              <User className="size-4" />
            </div>
          </div>
          <div className="mt-2">
            <p className="truncate text-base font-bold text-foreground">
              {coach && trip.coachId ? (
                <Link
                  href={`/members/${trip.coachId}`}
                  title="Профил на ръководителя"
                  className="hover:text-blue-600 hover:underline dark:hover:text-blue-400"
                >
                  {coachName}
                </Link>
              ) : (
                coachName
              )}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-[11px] text-muted-foreground">
                {coach?.phone || "Няма телефон"}
              </p>
              {trip.coachIsAthlete && (
                <span className="inline-flex items-center rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                  Треньор & Състезател
                </span>
              )}
            </div>
          </div>
        </BentoCard>

        <BentoCard className="flex flex-col justify-between rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-none dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Състезатели
            </span>
            <div className="rounded-xl bg-emerald-50 p-2 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
              <Users className="size-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="flex items-baseline gap-1.5">
              <p className="text-2xl font-bold tracking-tight text-foreground">
                <Link
                  href={`/accounting/trips/${trip.id}/athletes`}
                  title="Към списъка със състезатели"
                  className="hover:text-blue-600 dark:hover:text-blue-400"
                >
                  {trip.participantsIds?.length || 0}
                </Link>
              </p>
              {trip.coachIsAthlete && (
                <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  (+1 ръководител-състезател)
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {signedAthletesCount} подписани
            </p>
          </div>
        </BentoCard>

        <BentoCard className="flex flex-col justify-between rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-none dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Заповед №
            </span>
            <div className="rounded-xl bg-amber-50 p-2 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
              <FileText className="size-4" />
            </div>
          </div>
          <div className="mt-2">
            <p className="text-2xl font-bold tracking-tight text-foreground">
              <Link
                href={`/accounting/trips/${trip.id}/order`}
                title="Преглед на официалната заповед"
                className="hover:text-amber-600 dark:hover:text-amber-400"
              >
                № {trip.orderNumber || "—"}
              </Link>
            </p>
            <p className="text-[11px] text-muted-foreground">
              Решение УС:{" "}
              {trip.usDecision ? (
                <Link
                  href={`/accounting/trips/${trip.id}/protocol`}
                  title="Към протокола на УС"
                  className="hover:underline hover:text-emerald-600 dark:hover:text-emerald-400"
                >
                  {trip.usDecision}
                </Link>
              ) : (
                "—"
              )}
            </p>
          </div>
        </BentoCard>
      </div>

      {/* ── Travel Parameters & Expense Coverage Bento Card ── */}
      <BentoCard className="space-y-4 rounded-2xl border border-blue-200/70 bg-linear-to-br from-blue-50/40 via-white to-indigo-50/20 p-5 shadow-none dark:border-blue-900/40 dark:from-blue-950/20 dark:via-zinc-950 dark:to-indigo-950/10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-100 pb-3 dark:border-zinc-800">
          <div className="space-y-0.5">
            <h3 className="text-sm font-bold tracking-wider text-blue-950 uppercase dark:text-blue-300 flex items-center gap-2">
              <Sparkles className="size-4 text-blue-600 dark:text-blue-400" />
              Параметри на пътуването & Покритие на разходи от клуба
            </h3>
            <p className="text-xs text-muted-foreground">
              Точният режим на пътуване, видовете поети разходи и финансовите
              ставки за състезанието
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLocked}
              onClick={() => openDialog("statement")}
              className="h-8 rounded-xl border-blue-300 bg-white text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:bg-zinc-900 dark:text-blue-300 dark:hover:bg-blue-950/50"
              title={
                isLocked
                  ? "Командировката е заключена. Отключете я за корекции."
                  : "Корекция на присъствени дни, курсове на пътуване или отпадане на състезатели"
              }
            >
              <Pencil className="mr-1.5 size-3.5 text-blue-600 dark:text-blue-400" />
              Корекция дни / курсове
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLocked}
              onClick={() => openDialog("edit")}
              className="h-8 rounded-xl border-zinc-200 text-xs font-semibold dark:border-zinc-800"
              title={
                isLocked
                  ? "Командировката е заключена. Отключете я за корекции."
                  : "Редактирай покритие на разходи, автомобил или ставки"
              }
            >
              <Pencil className="mr-1.5 size-3.5 text-muted-foreground" />
              Редактирай параметри
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {/* Режим на пътуване */}
          <div className="rounded-xl border border-zinc-100 bg-white/80 p-3.5 space-y-1.5 dark:border-zinc-800 dark:bg-zinc-900/60">
            <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5">
              <Repeat className="size-3.5 text-indigo-500" />
              Режим на пътуване:
            </span>
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className={
                  isDailyCommute
                    ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                    : "border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
                }
              >
                <span aria-hidden="true">{isDailyCommute ? "🔄 " : "🏨 "}</span>
                {isDailyCommute
                  ? "Еднодневно пътуване (без нощувка)"
                  : "Еднократно пътуване с престой"}
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {isDailyCommute
                ? `Отборът пътува всеки състезателен ден и се прибира в гр. Гълъбово без преспиване. Курсове: ${transportCalc.plannedTripsCount} план. (${transportCalc.actualTripsCount} реализирани) • ${transportCalc.effectiveDistanceKm} км.`
                : `Отборът пътува еднократно и преспива на място (${displayedNights} нощувки).`}
            </p>
          </div>

          {/* Покритие на разходи */}
          <div className="rounded-xl border border-zinc-100 bg-white/80 p-3.5 space-y-1.5 dark:border-zinc-800 dark:bg-zinc-900/60">
            <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5">
              <Shield className="size-3.5 text-emerald-500" />
              Какво поема клубът като разход:
            </span>
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 font-bold"
              >
                <span aria-hidden="true">{covInfo.icon} </span>
                {covInfo.badge}
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {covInfo.desc}
            </p>
          </div>

          {/* Ставки & Финанси */}
          <div className="rounded-xl border border-zinc-100 bg-white/80 p-3.5 space-y-1.5 dark:border-zinc-800 dark:bg-zinc-900/60">
            <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5">
              <Euro className="size-3.5 text-blue-500" />
              Ставки и лимити (на лице):
            </span>
            <div className="space-y-1 text-[11px] font-medium text-foreground/80">
              <p>
                <span aria-hidden="true">🍽️ </span>Дневни пари:{" "}
                <strong>
                  €{displayPerDiemEUR.toFixed(2)} / ден (
                  {displayPerDiemBGN.toFixed(2)} лв.)
                </strong>
              </p>
              <p>
                <span aria-hidden="true">🛏️ </span>Квартирни пари:{" "}
                <strong>
                  €{(trip.financials.accommodationRateEUR ?? 0).toFixed(2)} /
                  нощувка (
                  {(
                    (trip.financials.accommodationRateEUR ?? 0) *
                    EUR_TO_BGN_RATE
                  ).toFixed(2)}{" "}
                  лв.)
                </strong>
              </p>
              <p>
                <span aria-hidden="true">🎟️ </span>Такса участие:{" "}
                <strong>
                  {trip.financials.entryFeeEUR
                    ? `€${trip.financials.entryFeeEUR}`
                    : "Поета от клуба / без такса"}
                </strong>
              </p>
            </div>
          </div>
        </div>
      </BentoCard>

      {/* Main Details Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <BentoCard className="space-y-4 rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-none lg:col-span-2 dark:border-zinc-800 dark:bg-zinc-950">
          <h3 className="text-sm font-bold tracking-wider text-zinc-900 uppercase dark:text-white">
            Информация за командировката
          </h3>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
            <div className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 size-4 text-muted-foreground" />
              <div>
                <span className="font-semibold text-muted-foreground">
                  Дестинация:
                </span>
                <p className="text-sm font-bold text-foreground">
                  {trip.destination}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Calendar className="mt-0.5 size-4 text-muted-foreground" />
              <div>
                <span className="font-semibold text-muted-foreground">
                  Период:
                </span>
                <p className="text-sm font-bold text-foreground">
                  {formatDateShort(trip.startDate)} –{" "}
                  {formatDateShort(trip.endDate)}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Car className="mt-0.5 size-4 text-muted-foreground" />
              <div>
                <span className="font-semibold text-muted-foreground">
                  Транспорт:
                </span>
                <p className="text-sm font-bold text-foreground">
                  {trip.transportType === "fuel_only"
                    ? `Личен автомобил (${trip.vehicle?.brand || "—"}, ${trip.vehicle?.regNumber || "—"})`
                    : trip.transportType === "club_paid"
                      ? "Клубен транспорт"
                      : trip.transportType === "free"
                        ? "Безплатен (осигурен)"
                        : "Обществен транспорт"}
                </p>
                {trip.vehicle?.fuelType && (
                  <p className="text-[11px] text-muted-foreground">
                    Гориво: {trip.vehicle.fuelType} • Норма:{" "}
                    {trip.vehicle.fuelNorm || "—"} л/100км
                  </p>
                )}
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Маршрут: {buildTripRouteLabel(trip, coach)}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Shield className="mt-0.5 size-4 text-muted-foreground" />
              <div>
                <span className="font-semibold text-muted-foreground">
                  Дейност:
                </span>
                <p className="text-sm font-bold text-foreground">
                  {trip.financials.isCommercialActivity
                    ? "Стопанска дейност"
                    : "Нестопанска дейност"}
                </p>
              </div>
            </div>
          </div>

          {event && (
            <div className="rounded-xl border border-zinc-100 bg-zinc-50/70 p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/40">
              <span className="font-semibold text-muted-foreground">
                Свързано събитие:
              </span>
              <div className="mt-1 flex items-center justify-between">
                <span className="font-bold text-foreground">{event.title}</span>
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                >
                  <Link href={`/schedule?eventId=${event.id}`}>
                    Към графика
                  </Link>
                </Button>
              </div>
            </div>
          )}
        </BentoCard>

        {/* Checklist & Quick Print Box */}
        <BentoCard className="flex flex-col justify-between space-y-4 rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-none dark:border-zinc-800 dark:bg-zinc-950">
          {(() => {
            const checklist = checkTripCompleteness(trip, expenses);
            return (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold tracking-wider text-zinc-900 uppercase dark:text-white">
                    Чеклист за готовност
                  </h3>
                  <Badge
                    variant="outline"
                    className={
                      checklist.length === 0
                        ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                    }
                  >
                    {checklist.length === 0
                      ? "100% готова"
                      : `${checklist.length} забележки`}
                  </Badge>
                </div>

                {checklist.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      Всички документи, подписи и разходи са налични и
                      окомплектовани.
                    </span>
                  </div>
                ) : (
                  <ul className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {checklist.map((item) => (
                      <li
                        key={item.id}
                        className={`rounded-xl border px-3 py-2 text-xs ${
                          item.severity === "error"
                            ? "border-rose-200 bg-rose-50/60 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/25 dark:text-rose-200"
                            : "border-amber-200 bg-amber-50/60 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/25 dark:text-amber-200"
                        }`}
                        title={item.hint}
                      >
                        <p className="font-semibold">{item.message}</p>
                        {item.hint && (
                          <p className="mt-0.5 text-[11px] opacity-80">
                            {item.hint}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="space-y-2 pt-1">
                  <Button
                    variant="outline"
                    className="w-full justify-start text-xs rounded-xl border-blue-200 bg-blue-50/50 text-blue-800 hover:bg-blue-100 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-300 font-semibold"
                    onClick={() => openDialog("manager")}
                  >
                    <SlidersHorizontal className="mr-2 size-3.5 text-blue-600 dark:text-blue-400" />
                    Бърз печат и имейл (всички бланки)
                  </Button>
                  <Button
                    variant="outline"
                    disabled={trip.status === "completed"}
                    className="w-full justify-start text-xs rounded-xl"
                    onClick={() => openDialog("statement")}
                  >
                    <Pencil className="mr-2 size-3.5 text-amber-600 dark:text-amber-400" />
                    Корекция дни / курсове / ведомост
                  </Button>
                </div>
              </div>
            );
          })()}
        </BentoCard>
      </div>

      {/* История на корекциите */}
      <BentoCard className="p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="size-4 text-primary" />
            <h3 className="text-sm font-bold text-foreground">
              История на корекциите
            </h3>
          </div>
          <Badge variant="outline" className="text-[11px]">
            {Array.isArray(trip.editHistory) ? trip.editHistory.length : 0}{" "}
            записа
          </Badge>
        </div>

        {!Array.isArray(trip.editHistory) || trip.editHistory.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Няма записани последващи корекции за тази командировка. Всяка бъдеща
            промяна по данните, документите или разходите ще се записва тук с
            дата, час и автор.
          </p>
        ) : (
          <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {[...trip.editHistory].reverse().map((entry, idx) => (
              <li
                key={`${entry.at}-${idx}`}
                className="rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    {new Date(entry.at).toLocaleString("bg-BG", {
                      timeZone: "Europe/Sofia",
                    })}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {entry.by}
                  </span>
                </div>
                {entry.summary && (
                  <p className="mt-1 text-foreground/90">{entry.summary}</p>
                )}
                {entry.fields && entry.fields.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {entry.fields.map((f, fIdx) => (
                      <Badge
                        key={`${f}-${fIdx}`}
                        variant="secondary"
                        className="text-[10px] font-medium"
                      >
                        {f}
                      </Badge>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </BentoCard>
    </div>
  );
}
