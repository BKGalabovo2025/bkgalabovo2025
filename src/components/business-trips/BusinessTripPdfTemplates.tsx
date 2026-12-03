"use client";
/* eslint-disable react/forbid-dom-props */

/* eslint-disable @next/next/no-img-element */

import { differenceInCalendarDays, format } from "date-fns";
import { bg } from "date-fns/locale";
import React from "react";

import { getSiteConfig } from "@/config/sites";
import {
  buildTripRouteDescription,
  buildTripRouteLabel,
  calculateTripEarlyReturnCorrection,
  calculateTripTransportTotals,
  calculateTripVehiclesBreakdown,
  formatDestPlace,
  getEffectiveTripRates,
  isTripCoverageWithoutAccom,
  resolvePersonRate,
  usesCoachOriginRoute,
} from "@/lib/business-trip-calc";
import {
  getTripAttendanceNumber,
  getTripCorrectionProtocolNumber,
  getTripDecisionNumber,
  getTripFuelNumber,
  getTripOrderNumber,
  getTripProtocolNumber,
  getTripReportNumber,
  getTripStatementNumber,
  resolveTripNumbers,
} from "@/lib/business-trip-numbers";
import {
  cleanProtocolText,
  DEFAULT_BOARD_MEMBERS_TEXT,
  extractBoardMembers,
  formatOrgName,
  generateDefaultProtocolText,
  isFemalePerson,
} from "@/lib/business-trip-protocol";
import { generateDefaultReportText } from "@/lib/business-trip-report";
import { BusinessTrip, TripExpense } from "@/types/business-trip.types";
import { ScheduleEvent } from "@/types/index";
import { Member } from "@/types/member.types";

import {
  eurToBgn,
  fmtEUR,
  numToWordsBG,
  PAGE_A4_PAGE,
  PAGE_LAND_PAGE,
  roundEUR,
  TD,
  TH,
} from "./pdf-templates/pdf-formatters";

interface BusinessTripPdfTemplatesProps {
  trip: BusinessTrip;
  event?: ScheduleEvent;
  membersDict: Record<string, Member>;
  expenses: TripExpense[];
  showBgn?: boolean;
  idSuffix?: string;
}

export function BusinessTripPdfTemplates({
  trip: tripProp,
  event,
  membersDict,
  expenses = [],
  idSuffix = "",
}: BusinessTripPdfTemplatesProps) {
  if (!tripProp) return null;
  const trip = resolveTripNumbers(tripProp);

  const site = getSiteConfig();

  const coach = membersDict[trip.coachId];
  const coachName =
    trip.coachName ||
    (coach ? `${coach.firstName} ${coach.lastName}` : "___________________");
  const baseCoachRole =
    trip.coachRole || (coach?.isCoach ? "Треньор" : "Ръководител");
  const coachRole =
    trip.coachIsAthlete && !baseCoachRole.includes("състезател")
      ? `${baseCoachRole} и състезател`
      : baseCoachRole;

  const participantOverrides = trip.participantOverrides ?? {};

  const effectiveTripParticipantIds =
    trip.participantsIds && trip.participantsIds.length > 0
      ? trip.participantsIds
      : (event?.attendees
          ?.map((a) => a.memberId)
          .filter((id) => {
            const m = membersDict[id];
            return m && !m.isCoach;
          }) ?? []);

  // Филтрираме треньора от участниците, за да гарантираме, че във финансовата ведомост
  // треньорът има точно 1 ред с единични дневни и квартирни (без дублиране).
  const partMembers = effectiveTripParticipantIds
    .filter((id) => id !== trip.coachId && id !== "coach")
    .map((id) => membersDict[id])
    .filter(Boolean) as Member[];

  // Build allPeople with per-person overrides; filter out excluded participants
  const allPeopleRaw = [
    {
      name: coachName,
      role: coachRole,
      member: coach,
      ovKey: "coach" as string,
    },
    ...partMembers.map((m) => ({
      name: `${m.firstName} ${m.lastName}`,
      role: m.isCoach ? "Треньор" : "Състезател",
      member: m,
      ovKey: m.id as string,
    })),
  ];

  // Списък на състезателите за текстовите документи (Решение, Заповед, Доклад)
  // Ако coachIsAthlete е истина, името на треньора се добавя в списъка на състезателите
  const plannedAthletesList = trip.coachIsAthlete
    ? [
        `${coachName} (${coachRole.toLowerCase()})`,
        ...partMembers.map((m) => `${m.firstName} ${m.lastName}`),
      ]
    : partMembers.map((m) => `${m.firstName} ${m.lastName}`);
  const plannedAthletesText = plannedAthletesList.join(", ") || "—";

  // Първоначално планиран състав (за Решение на УС и Нареждане за командировка, издадени ПРЕДИ пътуването)
  const plannedPeople = allPeopleRaw;
  const totalPlannedPeople = plannedPeople.length;

  // Действителен състав за финансовата ведомост (изключва лица с excluded: true)
  const allPeople = allPeopleRaw.filter(
    (p) => !(participantOverrides[p.ovKey]?.excluded ?? false)
  );
  const totalPeople = allPeople.length;

  const fmtDate = (d?: string) => {
    if (!d) return "—";
    const clean = d.replace(/\s*г\.?$/u, "").trim();
    const ddmmyyyy = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(clean);
    if (ddmmyyyy) {
      const [, day, month, year] = ddmmyyyy;
      return `${day.padStart(2, "0")}.${month.padStart(2, "0")}.${year}`;
    }
    try {
      return format(new Date(clean), "dd.MM.yyyy", { locale: bg });
    } catch {
      return clean;
    }
  };
  const startD = new Date(trip.startDate);
  const endD = new Date(trip.endDate);
  const isStartValid = !isNaN(startD.getTime());
  const isEndValid = !isNaN(endD.getTime());
  const coverage = trip.expensesCoverage;
  const coverageHasAccom =
    coverage === "food_and_sleep" || coverage === "transport_food_sleep";
  // Същите правила като calculateTripStatementTotals (business-trip-calc.ts)
  const basePerDiemEUR =
    coverage === "transport_only"
      ? 0
      : (trip.financials.perDiemOverrideEUR ??
        trip.financials.perDiemRateEUR ??
        0);
  const coverageExcludesAccom = isTripCoverageWithoutAccom(
    coverage,
    trip.financials.accommodationRateEUR ?? 0,
    basePerDiemEUR
  );
  const transportCalc = calculateTripTransportTotals(trip);
  const isDailyCommute = transportCalc.isDailyCommute;
  const hasNoAccom = isDailyCommute || coverageExcludesAccom;

  // Първоначално планирани дни и нощи по дати на командировката (за Решение на УС и Нареждане)
  const plannedDays =
    isStartValid && isEndValid
      ? Math.max(1, differenceInCalendarDays(endD, startD) + 1)
      : 1;
  const plannedNights =
    hasNoAccom || !isStartValid || !isEndValid
      ? 0
      : Math.max(0, differenceInCalendarDays(endD, startD));
  // Действително реализирани дни/нощи на отбора (използват се САМО във Ведомостта)
  const numDays = trip.actualDays != null ? trip.actualDays : plannedDays;
  const numNights = hasNoAccom
    ? 0
    : trip.actualNights != null
      ? trip.actualNights
      : trip.actualDays != null && numDays < plannedDays
        ? Math.min(plannedNights, Math.max(0, numDays - 1))
        : plannedNights;

  const perDiemEUR = roundEUR(basePerDiemEUR);
  const perDiemBGN = eurToBgn(perDiemEUR);
  const hasPerDiem = perDiemEUR > 0;
  const accomEUR = trip.financials.accommodationRateEUR ?? 0;
  const accomBGN = eurToBgn(accomEUR);
  const hasFuel = trip.transportType === "fuel_only";
  const fuelNorm = trip.vehicle?.fuelNorm ?? 0;
  const distKm =
    transportCalc.effectiveDistanceKm > 0
      ? transportCalc.effectiveDistanceKm
      : (trip.vehicle?.distanceKm ?? 0);
  const singleKm = transportCalc.singleRoundTripKm;
  const actualTrips = transportCalc.actualTripsCount;
  const plannedTrips = transportCalc.plannedTripsCount;
  const plannedDistKm =
    isDailyCommute && singleKm > 0 && plannedTrips > 0
      ? Math.round(plannedTrips * singleKm * 10) / 10
      : distKm;

  const eventLabel =
    (
      {
        competition: "състезание",
        camp: "лагер-сбор",
        training: "тренировка",
        event: "мероприятие",
      } as Record<string, string>
    )[event?.type || ""] || "";
  const cleanTitle = trip.title.replace(/^[Кк]омандировка:\s*/u, "");
  const isSameDay =
    isStartValid && isEndValid && differenceInCalendarDays(endD, startD) === 0;
  const yearStr = isStartValid
    ? format(startD, "yyyy")
    : String(new Date().getFullYear());
  const dateRangeStr = isSameDay
    ? `на ${fmtDate(trip.startDate)} г.`
    : `от ${fmtDate(trip.startDate)} г. до ${fmtDate(trip.endDate)} г.`;
  const titleWithLabel = eventLabel
    ? `${eventLabel} - ${cleanTitle}, ${dateRangeStr} в ${trip.destination}`
    : `${cleanTitle}, ${dateRangeStr} в ${trip.destination}`;

  const fuelExpenses = expenses.filter((e) => e.expenseType === "fuel");
  const avgPricePerLiterEUR =
    fuelExpenses.length > 0
      ? fuelExpenses.reduce((sum, e) => sum + e.amountEUR, 0) /
        fuelExpenses.length
      : 0;
  const vehiclesBreakdown = calculateTripVehiclesBreakdown(
    trip,
    avgPricePerLiterEUR,
    coachName,
    fuelExpenses
  );
  const hasMultipleVehicles = vehiclesBreakdown.length > 1;
  const totalFleetDistKm = vehiclesBreakdown.reduce(
    (sum, v) => sum + v.distanceKm,
    0
  );
  const plannedTotalFleetDistKm =
    isDailyCommute && plannedDistKm > 0 && distKm > 0
      ? Math.round((totalFleetDistKm - distKm + plannedDistKm) * 10) / 10
      : totalFleetDistKm;
  const totalLiters =
    Math.round(
      vehiclesBreakdown.reduce((sum, v) => sum + v.calcFuelLiters, 0) * 100
    ) / 100;
  const finalFuelBGN =
    Math.round(
      vehiclesBreakdown.reduce((sum, v) => sum + v.calcFuelBGN, 0) * 100
    ) / 100;
  const finalFuelEUR =
    Math.round(
      vehiclesBreakdown.reduce((sum, v) => sum + v.calcFuelEUR, 0) * 100
    ) / 100;

  const entryEUR = trip.financials.entryFeeEUR ?? 0;
  const hasEntryFee = Boolean(trip.financials.hasEntryFee ?? entryEUR > 0);

  const accomExpenses = expenses.filter(
    (e) => e.expenseType === "accommodation"
  );
  const actualAccomTotalEUR = accomExpenses.reduce(
    (sum, e) => sum + e.amountEUR,
    0
  );

  // Планирани нощувки (за Решение на УС и Нареждане)
  const hasPlannedAccom =
    (coverageHasAccom && plannedNights > 0) ||
    (!coverageExcludesAccom &&
      ((accomEUR > 0 && plannedNights > 0) ||
        (plannedNights > 0 && (trip.financials.perDiemRateEUR ?? 0) >= 20)));

  // Действителни нощувки (за финансовата ведомост)
  const hasAccom =
    (coverageHasAccom && numNights > 0) ||
    (!coverageExcludesAccom &&
      ((accomEUR > 0 && numNights > 0) ||
        actualAccomTotalEUR > 0 ||
        (numNights > 0 && (trip.financials.perDiemRateEUR ?? 0) >= 20)));

  const transportExpenses = expenses.filter(
    (e) => e.expenseType === "transport"
  );
  const baseTransportEUR = transportExpenses.reduce(
    (sum, e) => sum + e.amountEUR,
    0
  );
  const transportTotalEUR = roundEUR(baseTransportEUR + finalFuelEUR);
  const transportTotalBGN = roundEUR(eurToBgn(baseTransportEUR) + finalFuelBGN);

  // Person-nights and person-days across non-excluded participants
  const totalPersonNights = allPeople.reduce((sum, p) => {
    const pOv = participantOverrides[p.ovKey];
    let pNights: number;
    if (pOv?.actualNights != null && pOv.actualNights >= 0) {
      pNights = pOv.actualNights;
    } else if (pOv?.stayedOvernight === false) {
      pNights = 0;
    } else {
      pNights = numNights;
    }
    return sum + pNights;
  }, 0);

  // Rate per night
  let accomRatePerNightEUR: number;
  if (actualAccomTotalEUR > 0) {
    accomRatePerNightEUR =
      totalPersonNights > 0 ? actualAccomTotalEUR / totalPersonNights : 0;
  } else {
    accomRatePerNightEUR = accomEUR;
  }

  // Individual person calculation function
  const getPersonCalc = (p: (typeof allPeople)[0], globalIndex: number) => {
    const isFirstPerson = globalIndex === 0;
    const pOv = participantOverrides[p.ovKey];
    const pDays =
      pOv?.actualDays != null && pOv.actualDays >= 0 ? pOv.actualDays : numDays;
    let pNights: number;
    if (pOv?.actualNights != null && pOv.actualNights >= 0) {
      pNights = pOv.actualNights;
    } else if (pOv?.stayedOvernight === false) {
      pNights = 0;
    } else {
      pNights = numNights;
    }

    // Когато командированият не нощува, дневните пари са ставката за без нощувка (11 € или 50% от пълната)
    const { fullRate, noStayRate } = getEffectiveTripRates(perDiemEUR);
    const isNoStay = pNights === 0 || pOv?.stayedOvernight === false;
    const pPerDiemRateEUR = resolvePersonRate(
      pOv?.perDiemRateEUR,
      isNoStay,
      noStayRate,
      fullRate
    );
    const pPerDiemRateBGN = eurToBgn(pPerDiemRateEUR);

    const pDiemEURpp = hasPerDiem ? roundEUR(pPerDiemRateEUR * pDays) : 0;
    const pDiemBGNpp = Math.round(eurToBgn(pDiemEURpp) * 100) / 100;

    const pAcomEURpp = hasAccom ? roundEUR(accomRatePerNightEUR * pNights) : 0;
    const pAcomBGNpp = Math.round(eurToBgn(pAcomEURpp) * 100) / 100;

    const personTransportEUR = isFirstPerson ? transportTotalEUR : 0;
    const personTransportBGN = isFirstPerson ? transportTotalBGN : 0;

    const personTotalEUR = roundEUR(
      pDiemEURpp + pAcomEURpp + personTransportEUR
    );
    const personTotalBGN = roundEUR(
      pDiemBGNpp + pAcomBGNpp + personTransportBGN
    );

    return {
      pDays,
      pNights,
      isNoStay,
      pPerDiemRateEUR,
      pPerDiemRateBGN,
      pDiemEURpp,
      pDiemBGNpp,
      pAcomEURpp,
      pAcomBGNpp,
      personTransportEUR,
      personTransportBGN,
      personTotalEUR,
      personTotalBGN,
    };
  };

  const plannedPersonCalcs = allPeople.map((_, idx) => {
    const isFirstPerson = idx === 0;
    const { fullRate, noStayRate } = getEffectiveTripRates(perDiemEUR);
    const pPerDiemRateEUR = plannedNights === 0 ? noStayRate : fullRate;
    const pPerDiemRateBGN = eurToBgn(pPerDiemRateEUR);

    const pDiemEURpp = hasPerDiem ? roundEUR(pPerDiemRateEUR * plannedDays) : 0;
    const pDiemBGNpp = Math.round(eurToBgn(pDiemEURpp) * 100) / 100;

    const pAcomEURpp =
      hasPlannedAccom && accomEUR > 0 ? roundEUR(accomEUR * plannedNights) : 0;
    const pAcomBGNpp = Math.round(eurToBgn(pAcomEURpp) * 100) / 100;

    const plannedFuelEUR =
      isDailyCommute && totalFleetDistKm > 0
        ? roundEUR((finalFuelEUR * plannedTotalFleetDistKm) / totalFleetDistKm)
        : finalFuelEUR;
    const plannedFuelBGN =
      isDailyCommute && totalFleetDistKm > 0
        ? roundEUR((finalFuelBGN * plannedTotalFleetDistKm) / totalFleetDistKm)
        : finalFuelBGN;
    const plannedTransportEUR = roundEUR(baseTransportEUR + plannedFuelEUR);
    const plannedTransportBGN = roundEUR(
      eurToBgn(baseTransportEUR) + plannedFuelBGN
    );

    const personTransportEUR = isFirstPerson ? plannedTransportEUR : 0;
    const personTransportBGN = isFirstPerson ? plannedTransportBGN : 0;

    const personTotalEUR = roundEUR(
      pDiemEURpp + pAcomEURpp + personTransportEUR
    );
    const personTotalBGN = roundEUR(
      pDiemBGNpp + pAcomBGNpp + personTransportBGN
    );

    return {
      pDays: plannedDays,
      pNights: plannedNights,
      isNoStay: plannedNights === 0,
      pPerDiemRateEUR,
      pPerDiemRateBGN,
      pDiemEURpp,
      pDiemBGNpp,
      pAcomEURpp,
      pAcomBGNpp,
      personTransportEUR,
      personTransportBGN,
      plannedTransportEUR,
      plannedTransportBGN,
      personTotalEUR,
      personTotalBGN,
    };
  });

  const plannedTransportTotalEUR =
    plannedPersonCalcs[0]?.plannedTransportEUR ?? transportTotalEUR;
  const plannedTransportTotalBGN =
    plannedPersonCalcs[0]?.plannedTransportBGN ?? transportTotalBGN;
  const plannedGrandEUR = plannedPersonCalcs.reduce(
    (sum, c) => sum + c.personTotalEUR,
    0
  );
  const plannedGrandBGN = plannedPersonCalcs.reduce(
    (sum, c) => sum + c.personTotalBGN,
    0
  );

  const allPersonCalcs = allPeople.map((p, idx) => getPersonCalc(p, idx));

  const orderNum = getTripOrderNumber(trip);
  const decisionNum = getTripDecisionNumber(trip);
  const protocolNum =
    trip.usProtocolNumber?.trim() || getTripProtocolNumber(trip);
  const statementNum = getTripStatementNumber(trip);
  const fuelNum = getTripFuelNumber(trip);
  const attendanceNum = getTripAttendanceNumber(trip);
  const reportNum = getTripReportNumber(trip);
  const correctionNum = getTripCorrectionProtocolNumber(trip);
  const earlyCorrection = calculateTripEarlyReturnCorrection(trip);

  const orderDate = fmtDate(trip.orderDate || trip.createdAt || trip.startDate);
  const decisionDate = trip.usDecisionDate
    ? fmtDate(trip.usDecisionDate)
    : orderDate;

  const getDecisionHeader = (): string => {
    const raw = decisionNum;
    const cleanNum = raw.startsWith("№") ? raw : `№ ${raw}`;
    if (cleanNum.includes("/") || cleanNum.toLowerCase().includes("от")) {
      return cleanNum;
    }
    const cleanDate = decisionDate.replace(/\s*г\.?$/u, "").trim();
    return `${cleanNum} / ${cleanDate} г.`;
  };

  const formatDecisionWithDate = (rawDecision?: string | null): string => {
    const raw = (rawDecision || decisionNum || "").trim();
    if (!raw || raw === "____") return "";
    const cleanNum = raw.startsWith("№") ? raw : `№ ${raw}`;
    if (cleanNum.includes("/") || cleanNum.toLowerCase().includes("от")) {
      return cleanNum;
    }
    const cleanDate = decisionDate.replace(/\s*г\.?$/u, "").trim();
    return `${cleanNum} от ${cleanDate} г.`;
  };

  const destCity = trip.destination || "___________";
  const coachOriginRoute = usesCoachOriginRoute(trip, coach);
  const routeLabel = buildTripRouteLabel(trip, coach);
  const routeDescription = buildTripRouteDescription(trip, coach);

  const transportShort: Record<string, string> = {
    club_paid: "Клубен транспорт",
    free: "Безплатен (организиран)",
    fuel_only: trip.vehicle?.brand
      ? `Лично МПС ${trip.vehicle.brand}`
      : "Лично МПС",
    public: "Обществен транспорт (влак, автобус, самолет)",
  };
  const tShort = transportShort[trip.transportType] ?? trip.transportType;

  const plannedSecs = [
    hasPerDiem && "diem",
    "transport",
    hasPlannedAccom && "accom",
    hasEntryFee && "entry",
  ].filter(Boolean);
  const snPlanned = (s: string) => plannedSecs.indexOf(s) + 1;

  const mol = site.contact.mol || "М. Георгиева";
  const chair = trip.usMeetingChair?.trim() || mol;
  const secretary = trip.usMeetingSecretary?.trim() || "Член на УС";
  const meetingLocation =
    trip.usMeetingLocation?.trim() ||
    "гр. Гълъбово, в седалището на сдружението";
  const meetingTime = trip.usMeetingTime?.trim() || "18:00 ч.";

  // Use only signatures explicitly placed for this specific business trip
  const effectiveChairmanSig = trip.signatures?.chairman;
  const effectiveCoachSig = trip.signatures?.coach;

  const renderDecisionTransportText = () => {
    if (hasFuel) {
      if (hasMultipleVehicles) {
        const carsDesc = vehiclesBreakdown
          .map(
            (v) =>
              `${v.index}) лек автомобил, марка ${v.brand}, рег. № ${v.regNumber}, водач ${v.driverName} (${v.driverRole}, разходна норма ${v.fuelNorm > 0 ? v.fuelNorm : "0"} л/100 км, пробег ${v.distanceKm > 0 ? `${v.distanceKm} км` : "по отчет"})`
          )
          .join("; ");
        return (
          <span style={{ marginLeft: "15pt", display: "inline-block" }}>
            Съгласно Наредбата за командировките в страната разрешава пътуването
            да се извърши с{" "}
            <strong>{vehiclesBreakdown.length} лични МПС</strong>: {carsDesc}.
            Общият разход за изразходвано гориво се отчита по официалните
            разходни норми на съответните МПС за маршрута <em>{routeLabel}</em>{" "}
            (общо{" "}
            {plannedTotalFleetDistKm > 0
              ? `${plannedTotalFleetDistKm} км`
              : "по отчет"}
            ) и се възстановява срещу представен пътен лист (Отчет за гориво) и
            разходооправдателен документ (включително при обща фактура /
            фискален бон на името на клуба).
            {routeDescription ? ` ${routeDescription}` : ""}
          </span>
        );
      }
      return (
        <span style={{ marginLeft: "15pt", display: "inline-block" }}>
          Съгласно Наредбата за командировките в страната разрешава пътуването
          да се извърши с: <strong>лично МПС</strong>, вид лек автомобил, марка{" "}
          <strong>{trip.vehicle?.brand || "неопределена"}</strong>, рег. №{" "}
          <strong>{trip.vehicle?.regNumber || "неопределен"}</strong>
          {trip.vehicle?.fuelType
            ? `, вид гориво: ${trip.vehicle.fuelType}`
            : ""}
          , при разходна норма{" "}
          <strong>{fuelNorm > 0 ? fuelNorm : "0"} л/100 км</strong>. Разходът за
          изразходвано гориво се отчита по официални разходни норми за маршрута{" "}
          <em>{routeLabel}</em> (
          {plannedDistKm > 0 ? `${plannedDistKm} км` : "по отчет"}) и се
          възстановява на водача срещу представен пътен лист (Отчет за гориво) и
          разходооправдателен документ (фактура / фискален бон на името на
          клуба).{routeDescription ? ` ${routeDescription}` : ""}
        </span>
      );
    }
    if (trip.transportType === "free") {
      return (
        <span style={{ marginLeft: "15pt", display: "inline-block" }}>
          Транспортът е организиран и осигурен безплатно. Не се начисляват пътни
          пари на командированите лица.
        </span>
      );
    }
    if (trip.transportType === "public") {
      return (
        <span style={{ marginLeft: "15pt", display: "inline-block" }}>
          Пътуването да се осъществи с:{" "}
          <strong>обществен транспорт (влак, автобус, самолет)</strong> срещу
          представени оригинални билети за отиване и връщане.
        </span>
      );
    }
    return (
      <span style={{ marginLeft: "15pt", display: "inline-block" }}>
        Пътуването да се осъществи с: <strong>{tShort}</strong> срещу
        представени билети или първични транспортни документи.
      </span>
    );
  };

  const renderOrderTransportText = () => {
    if (hasFuel) {
      if (hasMultipleVehicles) {
        const carsDesc = vehiclesBreakdown
          .map(
            (v) =>
              `${v.index}) лек автомобил, марка ${v.brand}, рег. № ${v.regNumber}, водач ${v.driverName} (${v.driverRole}, норма ${v.fuelNorm > 0 ? v.fuelNorm : "0"} л/100 км, ${v.distanceKm > 0 ? `${v.distanceKm} км` : "по отчет"})`
          )
          .join("; ");
        return (
          <p style={{ marginBottom: "4pt" }}>
            {snPlanned("transport")}. Транспорт:{" "}
            <strong>
              Разрешавам пътуването да се извърши с {vehiclesBreakdown.length}{" "}
              лични МПС
            </strong>
            : {carsDesc}. Общият разход за гориво се отчита по официални
            разходни норми за маршрута <em>{routeLabel}</em> (общо{" "}
            {plannedTotalFleetDistKm > 0
              ? `${plannedTotalFleetDistKm} км`
              : "по отчет"}
            ) и се възстановява срещу представен пътен лист и
            разходооправдателен документ (включително при обща фактура / касов
            бон за заредено гориво на името на клуба).
            {routeDescription ? ` ${routeDescription}` : ""}
          </p>
        );
      }
      return (
        <p style={{ marginBottom: "4pt" }}>
          {snPlanned("transport")}. Транспорт:{" "}
          <strong>Разрешавам пътуването да се извърши с лично МПС</strong>, вид
          лек автомобил, марка{" "}
          <strong>{trip.vehicle?.brand || "неопределена"}</strong>, рег. №{" "}
          <strong>{trip.vehicle?.regNumber || "неопределен"}</strong>
          {trip.vehicle?.fuelType
            ? `, вид гориво: ${trip.vehicle.fuelType}`
            : ""}
          , с разходна норма{" "}
          <strong>{fuelNorm > 0 ? fuelNorm : "0"} л/100 км</strong>. Разходът за
          гориво се отчита по официални разходни норми за маршрута{" "}
          <em>{routeLabel}</em> (
          {plannedDistKm > 0 ? `${plannedDistKm} км` : "по отчет"}) и се
          възстановява срещу представен пътен лист и разходооправдателен
          документ (фактура / касов бон за заредено гориво на името на клуба).
          {routeDescription ? ` ${routeDescription}` : ""}
        </p>
      );
    }
    if (trip.transportType === "free") {
      return (
        <p style={{ marginBottom: "4pt" }}>
          {snPlanned("transport")}. Транспорт: Транспортът е организиран и
          осигурен безплатно. Не се начисляват пътни пари на командированите
          лица.
        </p>
      );
    }
    if (trip.transportType === "public") {
      return (
        <p style={{ marginBottom: "4pt" }}>
          {snPlanned("transport")}. Транспорт: Пътуването да се извърши с:{" "}
          <strong>обществен транспорт (влак, автобус, самолет)</strong> — срещу
          представени оригинални билети за отиване и връщане.
        </p>
      );
    }
    return (
      <p style={{ marginBottom: "4pt" }}>
        {snPlanned("transport")}. Транспорт: Пътуването да се извърши с:{" "}
        <strong>{tShort}</strong> (срещу фактура или билет).
      </p>
    );
  };

  return (
    <div style={{ position: "absolute", left: "-9999px", top: 0 }}>
      {/* ══════════════════════════════════════════════════════
          DOC 0.0: ПРОТОКОЛ НА УПРАВИТЕЛНИЯ СЪВЕТ (BOARD PROTOCOL / MINUTES)
      ══════════════════════════════════════════════════════ */}
      <div
        id={`pdf-board-protocol-template${idSuffix}`}
        className="pdf-page bg-white text-black"
        style={PAGE_A4_PAGE}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: "1.5px solid #000",
            paddingBottom: "6pt",
            marginBottom: "8pt",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8pt" }}>
            <img
              src="/icons/LOGO.jpg"
              alt="Logo"
              style={{ height: "36pt", objectFit: "contain" }}
            />
            <div>
              <p
                style={{
                  fontWeight: "700",
                  fontSize: "13pt",
                  margin: 0,
                  color: "#000",
                }}
              >
                {formatOrgName(site.shortName, true)}
              </p>
              {site.bulstat && (
                <p
                  style={{
                    fontSize: "8pt",
                    margin: "1pt 0 0 0",
                    color: "#000",
                  }}
                >
                  БУЛСТАТ: {site.bulstat} | {site.contact.address}
                </p>
              )}
            </div>
          </div>
        </div>

        <div style={{ textAlign: "center", marginBottom: "8pt" }}>
          <p
            style={{
              fontWeight: "800",
              fontSize: "12.5pt",
              letterSpacing: "3px",
              margin: 0,
              color: "#000",
            }}
          >
            П Р О Т О К О Л № {protocolNum}
          </p>
          <p
            style={{
              fontSize: "10pt",
              fontWeight: "700",
              marginTop: "2pt",
              color: "#000",
            }}
          >
            ОТ ЗАСЕДАНИЕ НА УПРАВИТЕЛНИЯ СЪВЕТ НА{" "}
            {formatOrgName(site.name, true)}
          </p>
          <p style={{ fontSize: "10pt", marginTop: "2pt", color: "#000" }}>
            <span>от {decisionDate.replace(/\s*г\.?$/u, "").trim()} г.</span>
          </p>
        </div>

        <div
          style={{
            lineHeight: "1.35",
            textAlign: "justify",
            fontSize: "8.5pt",
            color: "#000",
          }}
        >
          <div
            style={{
              whiteSpace: "pre-wrap",
              lineHeight: "1.42",
              textAlign: "justify",
              fontSize: "8.5pt",
              color: "#000",
            }}
          >
            {cleanProtocolText(
              trip.protocolText && trip.protocolText.trim().length > 0
                ? trip.protocolText.trim()
                : generateDefaultProtocolText(trip, site, membersDict, {
                    meetingDate: decisionDate,
                    meetingTime,
                    meetingLocation,
                    meetingChair: chair,
                    meetingSecretary: secretary,
                    boardMembers:
                      trip.usBoardMembers?.trim() || DEFAULT_BOARD_MEMBERS_TEXT,
                    protocolNumber: protocolNum,
                  }),
              isFemalePerson(chair, membersDict),
              site.shortName
            )}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: "20pt",
            marginTop: "auto",
            paddingTop: "6pt",
          }}
        >
          <div
            style={{
              flex: 1,
              border: "1px solid #000",
              borderRadius: "8px",
              padding: "8pt",
              textAlign: "center",
              backgroundColor: "#f8fafc",
            }}
          >
            <p
              style={{
                fontWeight: "700",
                fontSize: "8.5pt",
                margin: 0,
                color: "#000",
                textTransform: "uppercase",
              }}
            >
              Председател на заседанието
            </p>
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                height: "36pt",
              }}
            >
              {effectiveChairmanSig ? (
                <img
                  src={effectiveChairmanSig}
                  alt="signature"
                  style={{ height: "32pt", objectFit: "contain" }}
                />
              ) : (
                <span style={{ color: "#000" }}>
                  ..................................
                </span>
              )}
            </div>
            <p style={{ fontSize: "8pt", margin: 0, color: "#000" }}>
              / {chair} /
            </p>
          </div>

          <div
            style={{
              flex: 1,
              border: "1px solid #000",
              borderRadius: "8px",
              padding: "8pt",
              textAlign: "center",
              backgroundColor: "#f8fafc",
            }}
          >
            <p
              style={{
                fontWeight: "700",
                fontSize: "8.5pt",
                margin: 0,
                color: "#000",
                textTransform: "uppercase",
              }}
            >
              Членове на УС
            </p>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                alignItems: "flex-start",
                minHeight: "36pt",
                fontSize: "8pt",
                color: "#000",
                gap: "2pt",
                paddingLeft: "8pt",
                paddingRight: "8pt",
                width: "100%",
              }}
            >
              {(() => {
                const extracted = extractBoardMembers(
                  trip.usBoardMembers || DEFAULT_BOARD_MEMBERS_TEXT,
                  chair
                );
                const displayMembers =
                  extracted.length > 0
                    ? extracted
                    : secretary &&
                        secretary.trim().toLowerCase() !== "член на ус"
                      ? [secretary]
                      : [];

                if (displayMembers.length === 0) {
                  return (
                    <>
                      <p
                        style={{
                          margin: "1pt 0",
                          width: "100%",
                          textAlign: "left",
                        }}
                      >
                        1. ........................................ (подпис)
                      </p>
                      <p
                        style={{
                          margin: "1pt 0",
                          width: "100%",
                          textAlign: "left",
                        }}
                      >
                        2. ........................................ (подпис)
                      </p>
                    </>
                  );
                }

                return displayMembers.map((mName, idx) => (
                  <p
                    key={idx}
                    style={{
                      margin: "1pt 0",
                      width: "100%",
                      textAlign: "left",
                    }}
                  >
                    {idx + 1}. ........................................ /{" "}
                    {mName} /
                  </p>
                ));
              })()}
            </div>
          </div>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════
          DOC 0: РЕШЕНИЕ НА УПРАВИТЕЛНИЯ СЪВЕТ (BOARD DECISION)
      ══════════════════════════════════════════════════════ */}
      <div
        id={`pdf-board-decision-template${idSuffix}`}
        className="pdf-page bg-white text-black"
        style={PAGE_A4_PAGE}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: "1.5px solid #000",
            paddingBottom: "6pt",
            marginBottom: "8pt",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8pt" }}>
            <img
              src="/icons/LOGO.jpg"
              alt="Logo"
              style={{ height: "36pt", objectFit: "contain" }}
            />
            <div>
              <p
                style={{
                  fontWeight: "700",
                  fontSize: "13pt",
                  margin: 0,
                  color: "#000",
                }}
              >
                {formatOrgName(site.shortName, true)}
              </p>
              {site.bulstat && (
                <p
                  style={{
                    fontSize: "8pt",
                    margin: "1pt 0 0 0",
                    color: "#000",
                  }}
                >
                  БУЛСТАТ: {site.bulstat} | {site.contact.address}
                </p>
              )}
            </div>
          </div>
        </div>

        <div style={{ textAlign: "center", marginBottom: "8pt" }}>
          <p
            style={{
              fontWeight: "800",
              fontSize: "12.5pt",
              letterSpacing: "3px",
              margin: 0,
              color: "#000",
            }}
          >
            Р Е Ш Е Н И Е № {decisionNum}
          </p>
          <p
            style={{
              fontSize: "10pt",
              fontWeight: "700",
              marginTop: "2pt",
              color: "#000",
            }}
          >
            НА УПРАВИТЕЛНИЯ СЪВЕТ НА {formatOrgName(site.name, true)}
          </p>
          <p style={{ fontSize: "10pt", marginTop: "2pt", color: "#000" }}>
            <span>от {decisionDate.replace(/\s*г\.?$/u, "").trim()} г.</span>
          </p>
        </div>

        <p
          style={{
            marginBottom: "4pt",
            textAlign: "justify",
            textIndent: "15pt",
            lineHeight: "1.35",
          }}
        >
          Днес, <strong>{decisionDate} г.</strong>, Управителният съвет на{" "}
          {formatOrgName(site.name)}, на основание Устава на сдружението,
          официалната Наредба (регламент) на{" "}
          {trip.organizer?.trim() || "БФ Бадминтон"} и разпоредбите на Наредбата
          за командировките в страната (НКС), проведе заседание относно
          финансовото, организационното и транспортното обезпечаване на
          предстоящо спортно участие.
        </p>

        <p
          style={{
            textAlign: "center",
            fontWeight: "700",
            fontSize: "10pt",
            margin: "6pt 0 4pt 0",
            letterSpacing: "2px",
            color: "#000",
          }}
        >
          УПРАВИТЕЛНИЯТ СЪВЕТ РЕШИ:
        </p>

        <div style={{ lineHeight: "1.38", textAlign: "justify" }}>
          <p style={{ marginBottom: "3.5pt" }}>
            <strong>1.</strong> Одобрява участието на състезатели и треньори на{" "}
            {formatOrgName(site.name)} в: <strong>{trip.title}</strong>,
            провеждащо се в периода{" "}
            <strong>
              {fmtDate(trip.startDate)} г.
              {trip.startDate !== trip.endDate
                ? ` — ${fmtDate(trip.endDate)} г.`
                : ""}
            </strong>{" "}
            в <strong>{formatDestPlace(destCity)}</strong>.
          </p>

          <p style={{ marginBottom: "3.5pt" }}>
            <strong>2.</strong> Утвърждава състава на официалната клубна
            делегация в общ брой от <strong>{totalPlannedPeople}</strong>{" "}
            {totalPlannedPeople === 1 ? "човек" : "души"}:
          </p>
          <div style={{ marginLeft: "15pt", marginBottom: "4pt" }}>
            <p style={{ margin: "1.5pt 0" }}>
              • Ръководител / Треньор: <strong>{coachName}</strong> ({coachRole}
              )
            </p>
            <p style={{ margin: "1.5pt 0" }}>
              • Състезатели: <strong>{plannedAthletesText}</strong>
            </p>
          </div>

          <p style={{ marginBottom: "3.5pt" }}>
            <strong>3.</strong> Транспортни условия и придвижване:
            <br />
            {renderDecisionTransportText()}
          </p>

          <p style={{ marginBottom: "3.5pt" }}>
            <strong>4.</strong> Финансово осигуряване на командированите лица:
            <br />
            <span
              style={{
                marginLeft: "15pt",
                display: "block",
                marginTop: "1.5pt",
              }}
            >
              а/ <strong>Дневни пари:</strong>{" "}
              {hasPerDiem ? (
                <>
                  по <strong>{fmtEUR(perDiemEUR)}</strong> (
                  {perDiemBGN.toFixed(2)} лв.) / на ден за едно лице за{" "}
                  <strong>{plannedDays}</strong>{" "}
                  {plannedDays === 1 ? "ден" : "дни"}.
                </>
              ) : (
                "не се дължат (осигурена храна)."
              )}
            </span>
            <span
              style={{
                marginLeft: "15pt",
                display: "block",
                marginTop: "1.5pt",
              }}
            >
              б/ <strong>Нощувки / Квартирни:</strong>{" "}
              {!hasPlannedAccom && "не се предвиждат нощувки."}
              {hasPlannedAccom && trip.financials.accommodationRateEUR > 0 && (
                <>
                  по <strong>{fmtEUR(accomEUR)}</strong> ({accomBGN.toFixed(2)}{" "}
                  лв.) / на нощ за едно лице за <strong>{plannedNights}</strong>{" "}
                  {plannedNights === 1 ? "нощ" : "нощи"} (срещу фактура).
                </>
              )}
              {hasPlannedAccom && trip.financials.accommodationRateEUR <= 0 && (
                <>
                  настаняване срещу представена фактура на името на клуба за{" "}
                  <strong>{plannedNights}</strong>{" "}
                  {plannedNights === 1 ? "нощ" : "нощи"}.
                </>
              )}
            </span>
            {hasEntryFee && (
              <span
                style={{
                  marginLeft: "15pt",
                  display: "block",
                  marginTop: "1.5pt",
                }}
              >
                в/ <strong>Входни такси за турнира:</strong>{" "}
                {entryEUR > 0 ? (
                  <>
                    в размер на <strong>{fmtEUR(entryEUR)}</strong> (
                    {eurToBgn(entryEUR).toFixed(2)} лв.) за отбора срещу
                    официална квитанция/фактура от организатора.
                  </>
                ) : (
                  "съгласно наредбата на състезанието срещу официална квитанция/фактура от организатора."
                )}
              </span>
            )}
          </p>

          {trip.usDecisionNotes && (
            <p style={{ marginBottom: "3.5pt" }}>
              <strong>5.</strong> Допълнителни разпореждания на УС:
              <br />
              <span
                style={{
                  marginLeft: "15pt",
                  display: "block",
                  marginTop: "1.5pt",
                }}
              >
                {trip.usDecisionNotes}
              </span>
            </p>
          )}

          <p style={{ marginBottom: "4pt" }}>
            <strong>{trip.usDecisionNotes ? "6." : "5."}</strong> Възлага на
            Председателя на Управителния съвет (<strong>{mol}</strong>) да
            издаде писмена Заповед (Нареждане за командировка) на основание
            настоящото Решение и да организира финансовото отчитане.
          </p>
        </div>

        <p
          style={{
            marginTop: "6pt",
            marginBottom: "8pt",
            fontSize: "9pt",
            fontWeight: "600",
            color: "#000",
          }}
        >
          Разходите по настоящото решение са изцяло за сметка на „
          {site.shortName}“ гр. Гълъбово.
        </p>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            marginTop: "auto",
            paddingTop: "6pt",
            gap: "16pt",
          }}
        >
          <div
            style={{
              flex: 1,
              border: "1px solid #000",
              borderRadius: "6px",
              padding: "6pt 8pt",
              textAlign: "center",
              minHeight: "48pt",
            }}
          >
            <p
              style={{
                fontWeight: "700",
                fontSize: "8.5pt",
                margin: 0,
                color: "#000",
                textTransform: "uppercase",
              }}
            >
              Председател на УС
            </p>
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                height: "34pt",
              }}
            >
              {effectiveChairmanSig ? (
                <img
                  src={effectiveChairmanSig}
                  alt="signature"
                  style={{ height: "32pt", objectFit: "contain" }}
                />
              ) : (
                <span style={{ color: "#000" }}>
                  ..................................
                </span>
              )}
            </div>
            <p style={{ fontSize: "7.5pt", margin: 0, color: "#000" }}>
              / {mol} /
            </p>
          </div>

          <div
            style={{
              flex: 1,
              border: "1px solid #000",
              borderRadius: "6px",
              padding: "6pt 8pt",
              textAlign: "center",
              minHeight: "48pt",
              backgroundColor: "#f8fafc",
            }}
          >
            <p
              style={{
                fontWeight: "700",
                fontSize: "8.5pt",
                margin: 0,
                color: "#000",
                textTransform: "uppercase",
              }}
            >
              Членове на Управителния съвет
            </p>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                alignItems: "center",
                minHeight: "34pt",
                fontSize: "8pt",
                color: "#000",
              }}
            >
              {(() => {
                const extracted = extractBoardMembers(
                  trip.usBoardMembers || DEFAULT_BOARD_MEMBERS_TEXT,
                  mol
                );
                if (extracted.length > 0) {
                  return extracted.map((mName, idx) => (
                    <p key={idx} style={{ margin: "1.5pt 0" }}>
                      {idx + 1}. ........................................ /{" "}
                      {mName} /
                    </p>
                  ));
                }
                return (
                  <>
                    <p style={{ margin: "1.5pt 0" }}>
                      1. ........................................ (подпис)
                    </p>
                    <p style={{ margin: "1.5pt 0" }}>
                      2. ........................................ (подпис)
                    </p>
                  </>
                );
              })()}
            </div>
            <p style={{ fontSize: "7.5pt", margin: 0, color: "#000" }}>
              {protocolNum && protocolNum !== "____"
                ? `Протокол № ${protocolNum} от заседание на УС`
                : "Протокол от заседание на УС"}
            </p>
          </div>
        </div>
      </div>

      <div
        id={`pdf-order-template${idSuffix}`}
        className="pdf-page bg-white text-black"
        style={PAGE_A4_PAGE}
      >
        <div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderBottom: "2px solid #000",
              paddingBottom: "8pt",
              marginBottom: "10pt",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10pt" }}>
              <img
                src="/icons/LOGO.jpg"
                alt="Logo"
                style={{ height: "40pt", objectFit: "contain" }}
              />
              <div>
                <p
                  style={{
                    fontWeight: "700",
                    fontSize: "13pt",
                    margin: 0,
                    color: "#000",
                  }}
                >
                  {formatOrgName(site.shortName, true)}
                </p>
                {site.bulstat && (
                  <p
                    style={{
                      fontSize: "8.5pt",
                      margin: "2pt 0 0 0",
                      color: "#000",
                    }}
                  >
                    БУЛСТАТ: {site.bulstat} | {site.contact.address}
                  </p>
                )}
              </div>
            </div>
          </div>
          <div style={{ textAlign: "center", marginBottom: "10pt" }}>
            <p
              style={{
                fontWeight: "800",
                fontSize: "13pt",
                letterSpacing: "4px",
                margin: 0,
              }}
            >
              Н А Р Е Ж Д А Н Е № {orderNum}
            </p>
            <p
              style={{
                fontSize: "9.5pt",
                fontWeight: "700",
                marginTop: "2pt",
                marginBottom: 0,
                color: "#000",
              }}
            >
              ЗА КОМАНДИРОВКА В СТРАНАТА
            </p>
            <p style={{ fontSize: "10pt", marginTop: "2pt", color: "#000" }}>
              от {orderDate.replace(/\s*г\.?$/u, "").trim()} г.
            </p>
          </div>
          <p
            style={{
              marginBottom: "6pt",
              textAlign: "justify",
              fontSize: "9pt",
              lineHeight: "1.4",
            }}
          >
            На основание Наредбата за командировките в страната, официалната
            Наредба (регламент) на {trip.organizer?.trim() || "БФ Бадминтон"}
            {trip.usDecision ? (
              <>
                {" "}
                и Решение на Управителния съвет{" "}
                <strong>
                  {trip.usDecision.startsWith("№")
                    ? trip.usDecision
                    : `№ ${trip.usDecision}`}
                </strong>
                {trip.usDecisionDate
                  ? ` от ${fmtDate(trip.usDecisionDate)} г.`
                  : ` от ${decisionDate} г.`}
              </>
            ) : (
              <>
                {" "}
                и Решение на Управителния съвет № {decisionNum} от{" "}
                {decisionDate} г.
              </>
            )}
            ,
          </p>
          <p
            style={{
              textAlign: "center",
              fontWeight: "700",
              fontSize: "11pt",
              marginBottom: "6pt",
              letterSpacing: "3px",
              color: "#000",
            }}
          >
            К О М А Н Д И Р О В А М:
          </p>
          <p
            style={{ marginBottom: "6pt", lineHeight: "1.4", fontSize: "9pt" }}
          >
            До <strong style={{ color: "#000" }}>{destCity}</strong> и обратно
            до гр. Гълъбово
            {coachOriginRoute
              ? " (за водача с лично МПС — с тръгване и прибиране от гр. Хасково през гр. Гълъбово, Спортна зала „Енергетик“, за вземане и връщане на състезателите)"
              : ""}
            , за участие в:{" "}
            <strong style={{ color: "#000" }}>{trip.title}</strong> (
            {fmtDate(trip.startDate)}
            {trip.startDate !== trip.endDate
              ? ` - ${fmtDate(trip.endDate)}`
              : ""}
            ), на следните служебни лица:
          </p>
          <div
            style={{
              marginLeft: "6pt",
              marginBottom: "6pt",
              marginTop: "2pt",
              ...(plannedPeople.length > 7
                ? {
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    columnGap: "20pt",
                    rowGap: plannedPeople.length > 14 ? "1pt" : "2pt",
                  }
                : {}),
            }}
          >
            {plannedPeople.map((p, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: plannedPeople.length > 4 ? "0.5pt 0" : "1.5pt 0",
                  fontSize:
                    plannedPeople.length > 12
                      ? "8pt"
                      : plannedPeople.length > 6
                        ? "8.5pt"
                        : "9pt",
                }}
              >
                <span style={{ width: "16pt", color: "#000" }}>{i + 1}.</span>
                <strong
                  style={{
                    fontWeight: "600",
                    color: "#000",
                    marginRight: "4pt",
                  }}
                >
                  {p.name}
                </strong>
                <span style={{ color: "#000" }}>— {p.role.toLowerCase()}</span>
              </div>
            ))}
          </div>
          <p style={{ marginBottom: "4pt", fontSize: "9pt" }}>
            На групата от <strong>{totalPlannedPeople}</strong>{" "}
            {totalPlannedPeople === 1 ? "човек" : "души"} да се осигурят
            средства, както следва:
          </p>
          {hasPerDiem && (
            <p style={{ marginBottom: "3pt", fontSize: "9pt" }}>
              {snPlanned("diem")}. Дневни на{" "}
              <strong>{totalPlannedPeople}</strong>{" "}
              {totalPlannedPeople === 1 ? "човек" : "души"} по{" "}
              <strong>{fmtEUR(perDiemEUR)}</strong> ({perDiemBGN.toFixed(2)}{" "}
              лв.) / на ден за едно лице за <strong>{plannedDays}</strong>{" "}
              {plannedDays === 1 ? "ден" : "дни"}.
            </p>
          )}
          {renderOrderTransportText()}
          {hasPlannedAccom && (
            <p style={{ marginBottom: "3pt", fontSize: "9pt" }}>
              {snPlanned("accom")}. Нощувки —{" "}
              <strong>{totalPlannedPeople}</strong>{" "}
              {totalPlannedPeople === 1 ? "човек" : "души"}{" "}
              {trip.financials.accommodationRateEUR > 0 ? (
                <>
                  по <strong>{fmtEUR(accomEUR)}</strong> ({accomBGN.toFixed(2)}{" "}
                  лв.) / на нощ за едно лице (срещу фактура){" "}
                </>
              ) : (
                <>(срещу фактура) </>
              )}{" "}
              за <strong>{plannedNights}</strong>{" "}
              {plannedNights === 1 ? "нощ" : "нощи"}.
            </p>
          )}
          {hasEntryFee && (
            <p style={{ marginBottom: "3pt", fontSize: "9pt" }}>
              {snPlanned("entry")}. Входни такси за участие{" "}
              {entryEUR > 0 ? (
                <>
                  — общо <strong>{fmtEUR(entryEUR)}</strong> (
                  {eurToBgn(entryEUR).toFixed(2)} лв.) (срещу фактура или
                  квитанция от организатора).
                </>
              ) : (
                "(срещу фактура или квитанция от организатора)."
              )}
            </p>
          )}
        </div>
        <div style={{ marginTop: "auto" }}>
          <p
            style={{
              marginTop: "6pt",
              marginBottom: "4pt",
              fontSize: "8.5pt",
              lineHeight: "1.35",
              color: "#000",
            }}
          >
            В 3-дневен срок след завръщането си ръководителят да представи
            писмен доклад за извършената работа и оригинални разходооправдателни
            документи.
          </p>
          <p
            style={{
              marginTop: "4pt",
              marginBottom: "10pt",
              fontSize: "9.5pt",
              fontWeight: "600",
              color: "#000",
            }}
          >
            Разходите за командировката са за сметка на{" "}
            {formatOrgName(site.shortName)} гр. Гълъбово.
          </p>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: "20pt",
            }}
          >
            <div
              style={{
                flex: 1,
                border: "1px solid #000",
                borderRadius: "8px",
                padding: "8pt",
                textAlign: "center",
                minHeight: "48pt",
              }}
            >
              <p
                style={{
                  fontWeight: "700",
                  fontSize: "8.5pt",
                  margin: 0,
                  color: "#000",
                  textTransform: "uppercase",
                }}
              >
                Подпис на Командирования
              </p>
              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  height: "36pt",
                }}
              >
                {effectiveCoachSig ? (
                  <img
                    src={effectiveCoachSig}
                    alt="signature"
                    style={{ height: "34pt", objectFit: "contain" }}
                  />
                ) : (
                  <span style={{ color: "#000" }}>
                    ..................................
                  </span>
                )}
              </div>
              <p style={{ fontSize: "8pt", margin: 0, color: "#000" }}>
                / {coachName} /
              </p>
            </div>
            <div
              style={{
                flex: 1,
                border: "1px solid #000",
                borderRadius: "8px",
                padding: "8pt",
                textAlign: "center",
                minHeight: "48pt",
                backgroundColor: "#f8fafc",
              }}
            >
              <p
                style={{
                  fontWeight: "700",
                  fontSize: "8.5pt",
                  margin: 0,
                  color: "#000",
                  textTransform: "uppercase",
                }}
              >
                Печат и Подпис на Председателя
              </p>
              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "center",
                  height: "36pt",
                }}
              >
                {effectiveChairmanSig ? (
                  <img
                    src={effectiveChairmanSig}
                    alt="signature"
                    style={{ height: "34pt", objectFit: "contain" }}
                  />
                ) : (
                  <span style={{ color: "#000" }}>
                    ..................................
                  </span>
                )}
              </div>
              <p style={{ fontSize: "8pt", margin: 0, color: "#000" }}>
                / {mol} /
              </p>
            </div>
          </div>
        </div>
      </div>
      {/* ══════════════════════════════════════════════════════
          DOC 2: ВЕДОМОСТ ЗА ИЗПЛАТЕНИ СУМИ (1 или 2 страници А4)
      ══════════════════════════════════════════════════════ */}
      {(["pdf", "word"] as const).map((statementVariant) => {
        const renderDualAmount = (
          eur: number,
          bgn: number,
          isBold: boolean = false
        ) => (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "1pt",
            }}
          >
            <span
              style={{
                fontWeight: isBold ? "700" : "600",
                color: "#000",
                fontSize: "7.5pt",
                lineHeight: "1.15",
                whiteSpace: "nowrap",
              }}
            >
              {eur.toFixed(2)} €
            </span>
            <span
              style={{
                fontSize: "6.5pt",
                color: "#222",
                lineHeight: "1.1",
                whiteSpace: "nowrap",
                fontWeight: "normal",
              }}
            >
              ({bgn.toFixed(2)} лв.)
            </span>
          </div>
        );

        const renderTableHeader = () => (
          <thead>
            <tr>
              <th rowSpan={2} style={{ ...TH, width: "18pt" }}>
                №
              </th>
              <th rowSpan={2} style={{ ...TH, width: "105pt" }}>
                Име
              </th>
              <th rowSpan={2} style={{ ...TH, width: "52pt" }}>
                Длъжност
              </th>
              <th rowSpan={2} style={{ ...TH, width: "95pt" }}>
                Маршрут
              </th>
              <th colSpan={2} style={TH}>
                Пътни пари (EUR / лв.)
              </th>
              <th colSpan={3} style={TH}>
                Дневни пари (EUR / лв.)
              </th>
              <th colSpan={3} style={TH}>
                Кв. пари (EUR / лв.)
              </th>
              <th rowSpan={2} style={{ ...TH, width: "74pt" }}>
                Общо (EUR / лв.)
              </th>
              <th rowSpan={2} style={{ ...TH, width: "48pt" }}>
                Подпис
              </th>
            </tr>
            <tr>
              <th style={{ ...TH, width: "44pt" }}>отиване</th>
              <th style={{ ...TH, width: "44pt" }}>връщане</th>
              <th style={{ ...TH, width: "22pt" }}>дни</th>
              <th style={{ ...TH, width: "46pt" }}>за 1 ден</th>
              <th style={{ ...TH, width: "52pt" }}>сума</th>
              <th style={{ ...TH, width: "22pt" }}>нощ</th>
              <th style={{ ...TH, width: "46pt" }}>за 1 нощ</th>
              <th style={{ ...TH, width: "52pt" }}>сума</th>
            </tr>
          </thead>
        );

        const renderPersonRow = (
          p: (typeof allPeople)[0],
          globalIndex: number
        ) => {
          const isFirstPerson = globalIndex === 0;
          const {
            pDays,
            pNights,
            pPerDiemRateEUR,
            pPerDiemRateBGN,
            pDiemEURpp,
            pDiemBGNpp,
            pAcomEURpp,
            pAcomBGNpp,
            personTotalEUR,
            personTotalBGN,
          } = plannedPersonCalcs[globalIndex];

          let accomRateCell: React.ReactNode = "—";
          let accomTotalCell: React.ReactNode = "—";

          if (hasPlannedAccom) {
            if (pNights > 0 && accomEUR > 0) {
              accomRateCell = renderDualAmount(accomEUR, accomBGN);
              accomTotalCell = renderDualAmount(pAcomEURpp, pAcomBGNpp);
            } else if (pNights === 0) {
              accomRateCell = (
                <span style={{ fontSize: "7.5pt", color: "#000" }}>—</span>
              );
              accomTotalCell = (
                <span style={{ fontSize: "7.5pt", color: "#000" }}>0.00 €</span>
              );
            } else {
              accomRateCell = (
                <span style={{ fontSize: "7pt", color: "#000" }}>
                  (по фактура)
                </span>
              );
              accomTotalCell = (
                <span style={{ fontSize: "7pt", color: "#000" }}>
                  (по фактура)
                </span>
              );
            }
          }

          const personSig =
            p.ovKey === "coach"
              ? effectiveCoachSig
              : trip.signatures?.athletes?.[p.ovKey] ||
                (trip.signatures as Record<string, string> | undefined)?.[
                  p.ovKey
                ];

          const personRouteLabel =
            p.ovKey === "coach" || !coachOriginRoute
              ? routeLabel
              : `${trip.vehicle?.pickupPoint?.trim() || "гр. Гълъбово (Спортна зала „Енергетик“)"} — ${(trip.destination || "").trim() || "___________"} — ${trip.vehicle?.pickupPoint?.trim() || "гр. Гълъбово (Спортна зала „Енергетик“)"}`;

          return (
            <tr key={`${p.name}_${globalIndex}`}>
              <td style={{ ...TD, textAlign: "center" }}>{globalIndex + 1}.</td>
              <td style={TD}>{p.name}</td>
              <td style={{ ...TD, textAlign: "center" }}>{p.role}</td>
              <td
                style={{
                  ...TD,
                  textAlign: "center",
                  wordBreak: "break-word",
                  overflowWrap: "break-word",
                }}
              >
                {personRouteLabel}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {isFirstPerson && plannedTransportTotalEUR > 0
                  ? renderDualAmount(
                      plannedTransportTotalEUR / 2,
                      plannedTransportTotalBGN / 2
                    )
                  : ""}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {isFirstPerson && plannedTransportTotalEUR > 0
                  ? renderDualAmount(
                      plannedTransportTotalEUR / 2,
                      plannedTransportTotalBGN / 2
                    )
                  : ""}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {hasPerDiem ? pDays : "—"}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {hasPerDiem
                  ? renderDualAmount(pPerDiemRateEUR, pPerDiemRateBGN)
                  : "—"}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {hasPerDiem ? renderDualAmount(pDiemEURpp, pDiemBGNpp) : "—"}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {hasPlannedAccom ? pNights : "—"}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>{accomRateCell}</td>
              <td style={{ ...TD, textAlign: "center" }}>{accomTotalCell}</td>
              <td style={{ ...TD, textAlign: "center" }}>
                {renderDualAmount(personTotalEUR, personTotalBGN, true)}
              </td>
              <td
                style={{
                  ...TD,
                  textAlign: "center",
                  verticalAlign: "middle",
                  padding: "1px 2px",
                }}
              >
                {personSig ? (
                  <img
                    src={personSig}
                    alt="Подпис"
                    style={{
                      maxHeight: "19pt",
                      maxWidth: "46pt",
                      objectFit: "contain",
                      margin: "0 auto",
                      display: "block",
                      backgroundColor: "transparent",
                      opacity: 0.82,
                    }}
                  />
                ) : (
                  <span>&nbsp;</span>
                )}
              </td>
            </tr>
          );
        };

        const renderSubtotalRow = (
          label: string,
          slice: typeof allPeople,
          hasTransport: boolean,
          startIndex: number = 0
        ) => {
          const sliceCalcs = slice.map(
            (_, idx) => plannedPersonCalcs[startIndex + idx]
          );
          const sliceTransportEUR = hasTransport ? plannedTransportTotalEUR : 0;
          const sliceTransportBGN = hasTransport ? plannedTransportTotalBGN : 0;
          const sliceDays = sliceCalcs.reduce((s, c) => s + c.pDays, 0);
          const slicePerDiemEUR = sliceCalcs.reduce(
            (s, c) => s + c.pDiemEURpp,
            0
          );
          const slicePerDiemBGN = sliceCalcs.reduce(
            (s, c) => s + c.pDiemBGNpp,
            0
          );
          const sliceNights = sliceCalcs.reduce((s, c) => s + c.pNights, 0);
          const sliceAccomEUR = sliceCalcs.reduce(
            (s, c) => s + c.pAcomEURpp,
            0
          );
          const sliceAccomBGN = sliceCalcs.reduce(
            (s, c) => s + c.pAcomBGNpp,
            0
          );
          const sliceTotalEUR = sliceCalcs.reduce(
            (s, c) => s + c.personTotalEUR,
            0
          );
          const sliceTotalBGN = sliceCalcs.reduce(
            (s, c) => s + c.personTotalBGN,
            0
          );

          return (
            <tr style={{ fontWeight: "bold", backgroundColor: "#f8fafc" }}>
              <td
                colSpan={4}
                style={{ ...TD, textAlign: "right", paddingRight: "8pt" }}
              >
                МЕЖДИНЕН СБОР ({label}):
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {sliceTransportEUR > 0
                  ? renderDualAmount(
                      sliceTransportEUR / 2,
                      sliceTransportBGN / 2,
                      true
                    )
                  : "—"}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {sliceTransportEUR > 0
                  ? renderDualAmount(
                      sliceTransportEUR / 2,
                      sliceTransportBGN / 2,
                      true
                    )
                  : "—"}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {hasPerDiem ? sliceDays : "—"}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>—</td>
              <td style={{ ...TD, textAlign: "center" }}>
                {hasPerDiem
                  ? renderDualAmount(slicePerDiemEUR, slicePerDiemBGN, true)
                  : "—"}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {hasPlannedAccom ? sliceNights : "—"}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>—</td>
              <td style={{ ...TD, textAlign: "center" }}>
                {hasPlannedAccom ? (
                  sliceAccomEUR > 0 ? (
                    renderDualAmount(sliceAccomEUR, sliceAccomBGN, true)
                  ) : (
                    <span style={{ fontSize: "7.5pt", color: "#000" }}>
                      0.00 €
                    </span>
                  )
                ) : (
                  "—"
                )}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {renderDualAmount(sliceTotalEUR, sliceTotalBGN, true)}
              </td>
              <td style={TD}>&nbsp;</td>
            </tr>
          );
        };

        const renderGrandTotalRow = () => {
          const totalDays = plannedPersonCalcs.reduce((s, c) => s + c.pDays, 0);
          const totalDiemEUR = plannedPersonCalcs.reduce(
            (s, c) => s + c.pDiemEURpp,
            0
          );
          const totalDiemBGN = plannedPersonCalcs.reduce(
            (s, c) => s + c.pDiemBGNpp,
            0
          );
          const totalNights = plannedPersonCalcs.reduce(
            (s, c) => s + c.pNights,
            0
          );
          const totalAccomEUR = plannedPersonCalcs.reduce(
            (s, c) => s + c.pAcomEURpp,
            0
          );
          const totalAccomBGN = plannedPersonCalcs.reduce(
            (s, c) => s + c.pAcomBGNpp,
            0
          );

          return (
            <tr style={{ fontWeight: "bold", backgroundColor: "#f8fafc" }}>
              <td
                colSpan={4}
                style={{ ...TD, textAlign: "right", paddingRight: "8pt" }}
              >
                ВСИЧКО:
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {plannedTransportTotalEUR > 0
                  ? renderDualAmount(
                      plannedTransportTotalEUR / 2,
                      plannedTransportTotalBGN / 2,
                      true
                    )
                  : "—"}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {plannedTransportTotalEUR > 0
                  ? renderDualAmount(
                      plannedTransportTotalEUR / 2,
                      plannedTransportTotalBGN / 2,
                      true
                    )
                  : "—"}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {hasPerDiem ? totalDays : "—"}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>—</td>
              <td style={{ ...TD, textAlign: "center" }}>
                {hasPerDiem
                  ? renderDualAmount(totalDiemEUR, totalDiemBGN, true)
                  : "—"}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {hasPlannedAccom ? totalNights : "—"}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>—</td>
              <td style={{ ...TD, textAlign: "center" }}>
                {hasPlannedAccom ? (
                  totalAccomEUR > 0 ? (
                    renderDualAmount(totalAccomEUR, totalAccomBGN, true)
                  ) : (
                    <span style={{ fontSize: "7.5pt", color: "#000" }}>
                      0.00 €
                    </span>
                  )
                ) : (
                  "—"
                )}
              </td>
              <td style={{ ...TD, textAlign: "center" }}>
                {renderDualAmount(plannedGrandEUR, plannedGrandBGN, true)}
              </td>
              <td style={TD}>&nbsp;</td>
            </tr>
          );
        };

        const renderSignaturesAndDocs = () => {
          const nonFuelExpenses = expenses.filter(
            (e) => e.expenseType !== "fuel"
          );

          return (
            <div style={{ marginTop: "4pt" }}>
              <p style={{ fontSize: "7.5pt", margin: "2pt 0" }}>
                <strong>Словом: </strong>
                {plannedGrandEUR > 0
                  ? `${numToWordsBG(plannedGrandEUR, true)} (${numToWordsBG(plannedGrandBGN, false)})`
                  : "...................."}
              </p>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  marginTop: "4pt",
                  gap: "16pt",
                }}
              >
                <div
                  style={{
                    flex: 1,
                    border: "1px solid #000",
                    borderRadius: "6px",
                    padding: "4pt 6pt",
                    textAlign: "center",
                    position: "relative",
                  }}
                >
                  <p
                    style={{
                      fontWeight: "600",
                      fontSize: "7pt",
                      margin: 0,
                      color: "#000",
                      textTransform: "uppercase",
                    }}
                  >
                    Получил (Командирован)
                  </p>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "center",
                      alignItems: "center",
                      height: "26pt",
                    }}
                  >
                    {effectiveCoachSig ? (
                      <img
                        src={effectiveCoachSig}
                        alt="signature"
                        style={{ height: "24pt", objectFit: "contain" }}
                      />
                    ) : (
                      <span style={{ color: "#000", fontSize: "7.5pt" }}>
                        ..................................
                      </span>
                    )}
                  </div>
                  <p
                    style={{
                      fontSize: "7pt",
                      margin: 0,
                      marginTop: "2pt",
                      color: "#000",
                    }}
                  >
                    / {coachName} /
                  </p>
                </div>

                <div
                  style={{
                    flex: 1,
                    border: "1px solid #000",
                    borderRadius: "6px",
                    padding: "4pt 6pt",
                    textAlign: "center",
                    position: "relative",
                    backgroundColor: "#f8fafc",
                  }}
                >
                  <p
                    style={{
                      fontWeight: "600",
                      fontSize: "7pt",
                      margin: 0,
                      color: "#000",
                      textTransform: "uppercase",
                    }}
                  >
                    Изплатил (Председател)
                  </p>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "center",
                      alignItems: "center",
                      height: "26pt",
                    }}
                  >
                    {effectiveChairmanSig ? (
                      <img
                        src={effectiveChairmanSig}
                        alt="signature"
                        style={{ height: "24pt", objectFit: "contain" }}
                      />
                    ) : (
                      <span style={{ color: "#000", fontSize: "7.5pt" }}>
                        ..................................
                      </span>
                    )}
                  </div>
                  <p
                    style={{
                      fontSize: "7pt",
                      margin: 0,
                      marginTop: "2pt",
                      color: "#000",
                    }}
                  >
                    / {mol} /
                  </p>
                </div>
              </div>

              {earlyCorrection.hasCorrection && (
                <div
                  style={{
                    marginTop: "4pt",
                    marginBottom: "4pt",
                    fontSize: "6.8pt",
                    borderTop: "1px dashed #000",
                    paddingTop: "3pt",
                    lineHeight: "1.25",
                    color: "#000",
                  }}
                >
                  <strong>Основание за корекция:</strong> Констативен протокол №{" "}
                  {correctionNum} и Доклад № {reportNum} (отчетени{" "}
                  {earlyCorrection.actualDays} от {earlyCorrection.plannedDays}{" "}
                  дни по Нареждане № {orderNum}
                  {earlyCorrection.perDiemDiffEUR > 0
                    ? `; неусвоен остатък от дневни пари €${earlyCorrection.perDiemDiffEUR.toFixed(2)} (${eurToBgn(earlyCorrection.perDiemDiffEUR).toFixed(2)} лв.) не е изплатен`
                    : ""}
                  ).
                </div>
              )}

              {nonFuelExpenses.length > 0 && (
                <div
                  style={{
                    marginTop: "4pt",
                    fontSize: "7pt",
                    borderTop: "1px dashed #000",
                    paddingTop: "3pt",
                  }}
                >
                  <p style={{ fontWeight: "600", margin: "0 0 2pt 0" }}>
                    Приложени разходооправдателни документи:
                  </p>
                  {nonFuelExpenses.map((exp, idx) => {
                    const docDate = exp.documentDate
                      ? fmtDate(exp.documentDate)
                      : "............";

                    const getExpenseTypeLabel = (t: string) => {
                      if (t === "transport") return "Транспорт";
                      if (t === "accommodation") return "Нощувки";
                      if (t === "entry_fee") return "Входна такса";
                      if (t === "food") return "Храна";
                      return "Друг разход";
                    };

                    const typeLabel = getExpenseTypeLabel(exp.expenseType);
                    let finalExpAmount = exp.amountEUR;
                    if (
                      exp.expenseType === "entry_fee" &&
                      exp.amountEUR === 0
                    ) {
                      finalExpAmount = entryEUR;
                    } else if (
                      exp.expenseType === "accommodation" &&
                      exp.amountEUR === 0
                    ) {
                      finalExpAmount = totalPeople * accomEUR * numNights;
                    }

                    return (
                      <p key={idx} style={{ margin: "1pt 0" }}>
                        {idx + 1}. {typeLabel} —{" "}
                        {exp.documentNumber
                          ? `Фактура/Бон № ${exp.documentNumber}`
                          : "Документ № ...................."}{" "}
                        от {docDate} г. на стойност{" "}
                        {Number(finalExpAmount).toFixed(2)} EUR
                      </p>
                    );
                  })}
                </div>
              )}
            </div>
          );
        };

        const renderHeader = () => (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              borderBottom: "1.5px solid #000",
              paddingBottom: "4pt",
              marginBottom: "5pt",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6pt" }}>
              <img
                src="/icons/LOGO.jpg"
                alt="Logo"
                style={{ height: "30pt", objectFit: "contain" }}
              />
              <div>
                <p
                  style={{
                    fontWeight: "700",
                    fontSize: "10pt",
                    margin: 0,
                    color: "#000",
                  }}
                >
                  {formatOrgName(site.shortName, true)}
                </p>
                {site.bulstat && (
                  <p
                    style={{
                      fontSize: "7.5pt",
                      margin: "1pt 0 0 0",
                      color: "#000",
                    }}
                  >
                    БУЛСТАТ: {site.bulstat} | {site.contact.address}
                  </p>
                )}
              </div>
            </div>
            <div
              style={{ textAlign: "right", fontSize: "7.5pt", color: "#000" }}
            >
              <p style={{ margin: 0 }}>
                Спортна проява:{" "}
                <strong style={{ color: "#000" }}>
                  {event?.title || trip.title}
                </strong>
              </p>
              <p style={{ margin: "1.5pt 0" }}>
                От {fmtDate(trip.startDate)} г. до {fmtDate(trip.endDate)} г. в{" "}
                {destCity}
              </p>
              <p style={{ margin: 0 }}>
                Нареждане № {orderNum} от {orderDate} г.
                {formatDecisionWithDate(decisionNum)
                  ? ` | Решение на УС ${formatDecisionWithDate(decisionNum)}`
                  : ""}
              </p>
            </div>
          </div>
        );

        const renderStatementTitle = (subtitle: string) => (
          <div style={{ marginBottom: "4pt", textAlign: "center" }}>
            <p
              style={{
                fontWeight: "800",
                fontSize: "11.5pt",
                letterSpacing: "3px",
                margin: 0,
                color: "#000",
              }}
            >
              В Е Д О М О С Т № {statementNum}
            </p>
            <p
              style={{
                fontSize: "7.5pt",
                color: "#000",
                margin: "1pt 0 0 0",
                fontWeight: "500",
              }}
            >
              {subtitle}
            </p>
          </div>
        );

        const nonFuelExpensesCount = expenses.filter(
          (e) => e.expenseType !== "fuel"
        ).length;

        // How many people can fit on the last page (with signatures & attached docs):
        const hasExtraFooterBlock =
          nonFuelExpensesCount > 2 || earlyCorrection.hasCorrection;
        const maxOnLastPage =
          statementVariant === "word"
            ? 5
            : nonFuelExpensesCount > 2 && earlyCorrection.hasCorrection
              ? 5
              : hasExtraFooterBlock
                ? 6
                : 7;
        // How many people can fit on earlier pages (table + subtotal only):
        const maxOnNormalPage = 11;

        let pageChunks: { people: typeof allPeople; startIndex: number }[] = [];

        if (totalPeople <= maxOnLastPage) {
          // Fits safely on 1 single page
          pageChunks = [{ people: allPeople, startIndex: 0 }];
        } else if (totalPeople <= maxOnNormalPage + maxOnLastPage) {
          // Exactly 2 pages - balanced distribution
          const p2Count = Math.min(maxOnLastPage, Math.ceil(totalPeople / 2));
          const p1Count = totalPeople - p2Count;
          pageChunks = [
            { people: allPeople.slice(0, p1Count), startIndex: 0 },
            { people: allPeople.slice(p1Count), startIndex: p1Count },
          ];
        } else {
          // 3 or more pages
          let remaining = [...allPeople];
          let currentIndex = 0;
          while (remaining.length > maxOnLastPage) {
            const take = Math.min(
              maxOnNormalPage,
              remaining.length - maxOnLastPage
            );
            pageChunks.push({
              people: remaining.slice(0, take),
              startIndex: currentIndex,
            });
            remaining = remaining.slice(take);
            currentIndex += take;
          }
          if (remaining.length > 0) {
            pageChunks.push({
              people: remaining,
              startIndex: currentIndex,
            });
          }
        }

        const totalSheetCount = pageChunks.length;

        return (
          <div
            key={statementVariant}
            data-word-only={statementVariant === "word" ? "true" : undefined}
            id={`${statementVariant}-statement-template${idSuffix}`}
            style={{
              width: "297mm",
              backgroundColor: "#fff",
            }}
          >
            {pageChunks.map((chunk, pageIndex) => {
              const isLastPage = pageIndex === totalSheetCount - 1;
              const isFirstPage = pageIndex === 0;
              const sheetNum = pageIndex + 1;

              return (
                <div
                  key={`statement_page_${pageIndex}`}
                  className="pdf-page bg-white text-black"
                  style={PAGE_LAND_PAGE}
                >
                  <div>
                    {renderHeader()}
                    {renderStatementTitle(
                      isFirstPage && totalSheetCount === 1
                        ? "за изплатени суми за командировка"
                        : isFirstPage
                          ? "за изплатени суми за командировка — Лист 1"
                          : `Продължение — Лист ${sheetNum}`
                    )}
                    <table
                      style={{
                        width: "100%",
                        borderCollapse: "collapse",
                        marginBottom: "4pt",
                      }}
                    >
                      {renderTableHeader()}
                      <tbody>
                        {chunk.people.map((p, i) =>
                          renderPersonRow(p, chunk.startIndex + i)
                        )}
                        {totalSheetCount > 1 &&
                          renderSubtotalRow(
                            `Лист ${sheetNum}`,
                            chunk.people,
                            isFirstPage,
                            chunk.startIndex
                          )}
                        {isLastPage && renderGrandTotalRow()}
                      </tbody>
                    </table>
                    {isLastPage && renderSignaturesAndDocs()}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      fontSize: "7.5pt",
                      color: "#000",
                      borderTop: "1px solid #000",
                      paddingTop: "3pt",
                      marginTop: "auto",
                      flexShrink: 0,
                    }}
                  >
                    <span>
                      {trip.title} — {site.name}
                    </span>
                    <span>
                      Лист {sheetNum} от {totalSheetCount}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}

      {/* ══════════════════════════════════════════════════════
          DOC 3: ОТЧЕТ ЗА ГОРИВО (само за fuel_only)
      ══════════════════════════════════════════════════════ */}
      {hasFuel && (
        <div
          id={`pdf-fuel-report-template${idSuffix}`}
          className="pdf-page bg-white text-black"
          style={PAGE_LAND_PAGE}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderBottom: "2px solid #000",
              paddingBottom: "10pt",
              marginBottom: "12pt",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10pt" }}>
              <img
                src="/icons/LOGO.jpg"
                alt="Logo"
                style={{ height: "45pt", objectFit: "contain" }}
              />
              <div>
                <p
                  style={{
                    fontWeight: "700",
                    fontSize: "14pt",
                    margin: 0,
                    color: "#000",
                  }}
                >
                  {formatOrgName(site.shortName, true)}
                </p>
                {site.bulstat && (
                  <p
                    style={{
                      fontSize: "9pt",
                      margin: "2pt 0 0 0",
                      color: "#000",
                    }}
                  >
                    БУЛСТАТ: {site.bulstat} | {site.contact.address}
                  </p>
                )}
              </div>
            </div>
            <div
              style={{
                textAlign: "center",
                fontSize: "9pt",
                marginRight: "100pt",
              }}
            >
              <p style={{ fontWeight: "600", margin: 0, color: "#000" }}>
                ОДОБРЯВАМ
              </p>
              <p style={{ margin: "2pt 0 4pt 0", color: "#000" }}>
                Председател:
              </p>
              {effectiveChairmanSig ? (
                <div>
                  <img
                    src={effectiveChairmanSig}
                    alt="signature"
                    style={{ height: "35pt", objectFit: "contain" }}
                  />
                  <p style={{ margin: 0, fontSize: "8pt" }}>/ {mol} /</p>
                </div>
              ) : (
                <p style={{ margin: 0 }}>/ {mol} /</p>
              )}
            </div>
          </div>
          <p
            style={{
              textAlign: "center",
              fontWeight: "800",
              fontSize: "15pt",
              letterSpacing: "3px",
              marginBottom: "4pt",
              color: "#000",
            }}
          >
            ПЪТЕН ЛИСТ № {fuelNum} — ОТЧЕТ ЗА РАЗХОД НА ГОРИВО
          </p>
          <p
            style={{
              textAlign: "center",
              fontSize: "11pt",
              margin: "0 0 10pt 0",
              color: "#000",
            }}
          >
            към Нареждане за командировка № {orderNum} от {orderDate} г.{" "}
            {formatDecisionWithDate(decisionNum)
              ? `(Решение на УС ${formatDecisionWithDate(decisionNum)})`
              : ""}
          </p>
          <p style={{ marginBottom: "4pt" }}>
            От <strong>{coachName}</strong>,&nbsp; длъжност{" "}
            <strong>{coachRole}</strong>
          </p>
          <p style={{ marginBottom: "8pt", lineHeight: "1.4" }}>
            {hasMultipleVehicles ? (
              <>
                За разход на гориво за{" "}
                <strong>
                  {vehiclesBreakdown.length} лични леки автомобила
                </strong>
                :{" "}
                {vehiclesBreakdown.map((v, vIdx) => (
                  <React.Fragment key={v.index}>
                    {vIdx > 0 ? "; " : ""}
                    <strong>
                      {v.index}) {v.brand}
                    </strong>{" "}
                    (рег. № <strong>{v.regNumber}</strong>, {v.fuelType}, водач{" "}
                    <strong>{v.driverName}</strong>)
                  </React.Fragment>
                ))}
                , използвани за служебни цели —{" "}
                <strong>{titleWithLabel}</strong>
              </>
            ) : (
              <>
                За разход на{" "}
                <strong>
                  {trip.vehicle?.fuelType ||
                    "бензин А-.......... / дизелово гориво, газ"}
                </strong>{" "}
                за личен лек автомобил, марка/ модел{" "}
                <strong>{trip.vehicle?.brand || "неопределена"}</strong>
                ,&nbsp; рег. №{" "}
                <strong>{trip.vehicle?.regNumber || "неопределен"}</strong>,
                водач <strong>{coachName}</strong>, използван за служебни цели —{" "}
                <strong>{titleWithLabel}</strong>
              </>
            )}
            {coachOriginRoute ? (
              <>
                {" "}
                (с изходен и краен пункт{" "}
                <strong>
                  {trip.vehicle?.coachOriginCity?.trim() || "гр. Хасково"}
                </strong>{" "}
                през{" "}
                <strong>
                  {trip.vehicle?.pickupPoint?.trim() ||
                    "гр. Гълъбово (Спортна зала „Енергетик“)"}
                </strong>
                )
              </>
            ) : null}
            {formatDecisionWithDate(trip.usDecision || decisionNum) ? (
              <>
                {" "}
                съгласно решение на УС{" "}
                <strong>
                  {formatDecisionWithDate(trip.usDecision || decisionNum)}
                </strong>
              </>
            ) : null}
          </p>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              marginBottom: "10pt",
            }}
          >
            <thead>
              <tr>
                <th style={{ ...TH, width: "22pt" }}>№</th>
                <th style={TH}>Спортни мероприятия</th>
                <th style={{ ...TH, width: "65pt" }}>Общо изминати км.</th>
                <th style={{ ...TH, width: "60pt" }}>Норма за 100 км</th>
                <th style={{ ...TH, width: "65pt" }}>Общо разход литри</th>
                <th style={{ ...TH, width: "105pt" }}>
                  Единична цена за 1 л в EUR (лв.)
                </th>
                <th style={{ ...TH, width: "105pt" }}>
                  За изплащане в EUR (лв.)
                </th>
              </tr>
            </thead>
            <tbody>
              {vehiclesBreakdown.map((v) => (
                <tr key={v.index}>
                  <td style={{ ...TD, textAlign: "center" }}>{v.index}.</td>
                  <td style={TD}>
                    {trip.title.replace(/^[Кк]омандировка:\s*/u, "")}
                    {hasMultipleVehicles && (
                      <>
                        <br />
                        <span
                          style={{
                            fontSize: "8pt",
                            fontWeight: "600",
                            color: "#000",
                          }}
                        >
                          МПС {v.index}: {v.brand} ({v.regNumber}) — водач{" "}
                          {v.driverName}
                        </span>
                      </>
                    )}
                    <br />
                    <span style={{ fontSize: "8pt", color: "#000" }}>
                      {routeLabel}
                      {v.index === 1 &&
                        isDailyCommute &&
                        actualTrips > 0 &&
                        singleKm > 0 && (
                          <>
                            <br />
                            <strong style={{ color: "#000" }}>
                              {actualTrips === 1
                                ? "Еднодневно пътуване:"
                                : "Ежедневно пътуване:"}{" "}
                              {actualTrips}{" "}
                              {actualTrips === 1 ? "курс" : "курса"} (отиване и
                              връщане) по {singleKm} км = {v.distanceKm} км
                            </strong>
                          </>
                        )}
                    </span>
                  </td>
                  <td
                    style={{
                      ...TD,
                      textAlign: "center",
                      fontWeight: isDailyCommute ? "bold" : "normal",
                    }}
                  >
                    {v.distanceKm > 0 ? v.distanceKm : ""}
                  </td>
                  <td style={{ ...TD, textAlign: "center" }}>
                    {v.fuelNorm > 0 ? v.fuelNorm : ""}
                  </td>
                  <td style={{ ...TD, textAlign: "center" }}>
                    {v.calcFuelLiters > 0 ? v.calcFuelLiters.toFixed(2) : ""}
                  </td>
                  <td style={{ ...TD, textAlign: "center" }}>
                    {v.fuelPricePerLiterEUR > 0 ? (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: "1pt",
                        }}
                      >
                        <span
                          style={{
                            fontWeight: "600",
                            color: "#000",
                            fontSize: "7.5pt",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {v.fuelPricePerLiterEUR.toFixed(2)} €
                        </span>
                        <span
                          style={{
                            fontSize: "6.5pt",
                            color: "#222",
                            whiteSpace: "nowrap",
                          }}
                        >
                          ({v.fuelPricePerLiterBGN.toFixed(2)} лв.)
                        </span>
                      </div>
                    ) : (
                      ""
                    )}
                  </td>
                  <td style={{ ...TD, textAlign: "center" }}>
                    {v.calcFuelEUR > 0 ? (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: "1pt",
                        }}
                      >
                        <span
                          style={{
                            fontWeight: "700",
                            color: "#000",
                            fontSize: "7.5pt",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {v.calcFuelEUR.toFixed(2)} €
                        </span>
                        <span
                          style={{
                            fontSize: "6.5pt",
                            color: "#222",
                            whiteSpace: "nowrap",
                          }}
                        >
                          ({v.calcFuelBGN.toFixed(2)} лв.)
                        </span>
                      </div>
                    ) : (
                      ""
                    )}
                  </td>
                </tr>
              ))}
              <tr style={{ fontWeight: "bold", backgroundColor: "#f8fafc" }}>
                <td colSpan={2} style={{ ...TD, textAlign: "center" }}>
                  ВСИЧКО:
                </td>
                <td style={{ ...TD, textAlign: "center" }}>
                  {totalFleetDistKm > 0 ? totalFleetDistKm : ""}
                </td>
                <td style={TD}>&nbsp;</td>
                <td style={{ ...TD, textAlign: "center" }}>
                  {totalLiters > 0 ? totalLiters.toFixed(2) : ""}
                </td>
                <td style={TD}>&nbsp;</td>
                <td style={{ ...TD, textAlign: "center" }}>
                  {finalFuelEUR > 0 ? (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: "1pt",
                      }}
                    >
                      <span
                        style={{
                          fontWeight: "700",
                          color: "#000",
                          fontSize: "7.5pt",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {finalFuelEUR.toFixed(2)} €
                      </span>
                      <span
                        style={{
                          fontSize: "6.5pt",
                          color: "#222",
                          whiteSpace: "nowrap",
                        }}
                      >
                        ({finalFuelBGN.toFixed(2)} лв.)
                      </span>
                    </div>
                  ) : (
                    ""
                  )}
                </td>
              </tr>
            </tbody>
          </table>
          <p
            style={{
              fontSize: "8pt",
              margin: "0 0 6pt 0",
              color: "#000",
              fontStyle: "italic",
            }}
          >
            Разходът е изчислен по официалната разходна норма на автомобила и е
            документално обоснован с приложените първични счетоводни документи.
          </p>
          <div style={{ fontSize: "9pt", marginBottom: "8pt" }}>
            {(() => {
              const fuelExpenses = expenses.filter(
                (e) => e.expenseType === "fuel"
              );
              if (fuelExpenses.length > 0) {
                return fuelExpenses.map((exp, idx) => {
                  const docDate = exp.documentDate
                    ? fmtDate(exp.documentDate)
                    : "............";
                  return (
                    <p
                      key={idx}
                      style={{
                        paddingLeft: idx === 0 ? "0" : "118pt",
                        margin: "1pt 0",
                      }}
                    >
                      {idx === 0 ? "Приложение: фискален бон    № " : "№ "}
                      {exp.documentNumber ||
                        "..........................."} / {docDate} г.
                    </p>
                  );
                });
              }
              // Fallback to 3 empty lines if no fuel expenses found
              return (
                <>
                  <p style={{ margin: "1pt 0" }}>
                    Приложение: фискален бон &nbsp;&nbsp; №
                    ........................... / ............ {yearStr} г.
                  </p>
                  <p style={{ paddingLeft: "118pt", margin: "1pt 0" }}>
                    № ........................... / ............ {yearStr} г.
                  </p>
                  <p style={{ paddingLeft: "118pt", margin: "1pt 0" }}>
                    № ........................... / ............ {yearStr} г.
                  </p>
                </>
              );
            })()}
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginTop: "auto",
              paddingTop: "6pt",
            }}
          >
            <div style={{ flex: 1, fontSize: "10pt", color: "#000" }}>
              <p>
                гр. Гълъбово &nbsp;&nbsp;{" "}
                {fmtDate(trip.endDate || trip.startDate)} г.
              </p>
            </div>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "8pt",
                justifyContent: "flex-end",
              }}
            >
              {vehiclesBreakdown.map((v) => {
                const sig =
                  v.index === 1
                    ? effectiveCoachSig
                    : (v.driverId &&
                        (trip.signatures?.athletes?.[v.driverId] ||
                          membersDict[v.driverId]?.signature)) ||
                      undefined;
                return (
                  <div
                    key={v.index}
                    style={{
                      minWidth: hasMultipleVehicles ? "155pt" : "210pt",
                      maxWidth: "240pt",
                      border: "1px solid #000",
                      borderRadius: "8px",
                      padding: "6pt 10pt",
                      textAlign: "center",
                      backgroundColor: "#f8fafc",
                    }}
                  >
                    <p
                      style={{
                        fontWeight: "700",
                        fontSize: "8.5pt",
                        margin: 0,
                        color: "#000",
                        textTransform: "uppercase",
                      }}
                    >
                      {hasMultipleVehicles
                        ? `Подпис (Водач МПС ${v.index})`
                        : "Подпис (Отчел)"}
                    </p>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "center",
                        alignItems: "center",
                        height: "36pt",
                      }}
                    >
                      {sig ? (
                        <img
                          src={sig}
                          alt="signature"
                          style={{ height: "32pt", objectFit: "contain" }}
                        />
                      ) : (
                        <span style={{ color: "#000" }}>
                          ..................................
                        </span>
                      )}
                    </div>
                    <p style={{ fontSize: "8pt", margin: 0, color: "#000" }}>
                      / {v.driverName} /
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          DOC 4: ПРИСЪСТВЕН ЛИСТ (ATTENDANCE)
      ══════════════════════════════════════════════════════ */}
      {(() => {
        const otherAthletes = allPeople.filter(
          (p) =>
            p.ovKey !== "coach" &&
            !p.role.includes("Треньор") &&
            !p.role.includes("Ръководител")
        );
        const athletes = trip.coachIsAthlete
          ? [
              {
                name: `${coachName} (${coachRole.toLowerCase()})`,
                role: coachRole,
                ovKey: "coach",
                member: coach,
              },
              ...otherAthletes,
            ]
          : otherAthletes;
        const isTwoCols = athletes.length > 7;

        return (
          <div
            id={`pdf-attendance-template${idSuffix}`}
            className="pdf-page bg-white text-black"
            style={PAGE_A4_PAGE}
          >
            <div>
              {/* Хедър с лого и данни за клуба */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  borderBottom: "2px solid #000",
                  paddingBottom: "8pt",
                  marginBottom: "10pt",
                }}
              >
                <div
                  style={{ display: "flex", alignItems: "center", gap: "10pt" }}
                >
                  <img
                    src="/icons/LOGO.jpg"
                    alt="Logo"
                    style={{ height: "40pt", objectFit: "contain" }}
                  />
                  <div>
                    <p
                      style={{
                        fontWeight: "700",
                        fontSize: "13pt",
                        margin: 0,
                        color: "#000",
                      }}
                    >
                      {formatOrgName(site.shortName, true)}
                    </p>
                    {site.bulstat && (
                      <p
                        style={{
                          fontSize: "8.5pt",
                          margin: "2pt 0 0 0",
                          color: "#000",
                        }}
                      >
                        БУЛСТАТ: {site.bulstat} | {site.contact.address}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Заглавие на списъка */}
              <div style={{ textAlign: "center", marginBottom: "8pt" }}>
                <p
                  style={{
                    fontWeight: "800",
                    fontSize: "12.5pt",
                    letterSpacing: "2px",
                    margin: 0,
                    color: "#000",
                  }}
                >
                  С П И С Ъ К № {attendanceNum}
                </p>
                <p
                  style={{
                    fontSize: "10.5pt",
                    marginTop: "2pt",
                    marginBottom: 0,
                    color: "#000",
                    fontWeight: "600",
                  }}
                >
                  на състезателите от {formatOrgName(site.shortName, true)}
                </p>
                <p
                  style={{
                    fontSize: "8.5pt",
                    marginTop: "2pt",
                    marginBottom: 0,
                    color: "#000",
                  }}
                >
                  към Нареждане за командировка № {orderNum} от {orderDate} г.
                </p>
                <p
                  style={{
                    fontSize: "9.5pt",
                    marginTop: "2pt",
                    marginBottom: 0,
                    color: "#000",
                  }}
                >
                  участници на{" "}
                  <strong style={{ color: "#000" }}>
                    {event?.title || trip.title}
                  </strong>
                </p>
                <p
                  style={{
                    fontSize: "9pt",
                    marginTop: "2pt",
                    marginBottom: 0,
                    color: "#000",
                  }}
                >
                  {isSameDay
                    ? `${fmtDate(trip.startDate)} г.`
                    : `${fmtDate(trip.startDate)} г. - ${fmtDate(trip.endDate)} г.`}{" "}
                  — {destCity}
                </p>
              </div>

              {/* Организатор и клуб домакин */}
              <div
                style={{
                  marginBottom: "8pt",
                  fontSize: "9pt",
                  lineHeight: "1.35",
                }}
              >
                <p style={{ margin: "1.5pt 0" }}>
                  <strong>Организатор:</strong>{" "}
                  {trip.organizer ||
                    "..............................................."}
                </p>
                <p style={{ margin: "1.5pt 0" }}>
                  <strong>Клуб домакин:</strong>{" "}
                  {trip.hostClub ||
                    "..............................................."}
                </p>
              </div>

              {/* Подзаглавие Списък на участниците */}
              <p
                style={{
                  fontWeight: "700",
                  fontSize: "9.5pt",
                  margin: "0 0 4pt 0",
                  color: "#000",
                }}
              >
                СПИСЪК НА УЧАСТНИЦИТЕ
              </p>

              {/* Списък със състезатели */}
              {isTwoCols ? (
                <div
                  style={{
                    marginBottom: "8pt",
                    fontSize: athletes.length > 12 ? "8pt" : "9pt",
                    lineHeight: "1.3",
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    columnGap: "24pt",
                    alignItems: "start",
                  }}
                >
                  <div>
                    {athletes
                      .slice(0, Math.ceil(athletes.length / 2))
                      .map((p, i) => (
                        <p
                          key={i}
                          style={{
                            margin: athletes.length > 14 ? "0.5pt 0" : "1pt 0",
                          }}
                        >
                          {i + 1}. {p.name}
                        </p>
                      ))}
                  </div>
                  <div>
                    {athletes
                      .slice(Math.ceil(athletes.length / 2))
                      .map((p, i) => {
                        const num = Math.ceil(athletes.length / 2) + i + 1;
                        return (
                          <p
                            key={num}
                            style={{
                              margin:
                                athletes.length > 14 ? "0.5pt 0" : "1pt 0",
                            }}
                          >
                            {num}. {p.name}
                          </p>
                        );
                      })}
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    marginBottom: "8pt",
                    fontSize: "9pt",
                    lineHeight: "1.3",
                  }}
                >
                  {athletes.map((p, i) => (
                    <p key={i} style={{ margin: "1.5pt 0" }}>
                      {i + 1}. {p.name}
                    </p>
                  ))}
                </div>
              )}

              {/* Удостоверение от ръководителя */}
              <div style={{ marginBottom: "10pt", fontSize: "9.5pt" }}>
                <p
                  style={{
                    fontWeight: "700",
                    fontSize: "9.5pt",
                    margin: "0 0 4pt 0",
                    color: "#000",
                  }}
                >
                  УДОСТОВЕРЕНИЕ ОТ РЪКОВОДИТЕЛЯ НА ГРУПАТА
                </p>
                <p style={{ margin: "2pt 0" }}>
                  Общ брой присъствали лица: <strong>{totalPeople}</strong>
                </p>
                <p style={{ margin: "2pt 0" }}>от които:</p>
                <ul style={{ margin: "2pt 0 2pt 18pt", padding: 0 }}>
                  {(() => {
                    const coachesCount = allPeople.filter(
                      (p) =>
                        p.role.includes("Треньор") ||
                        p.role.includes("Ръководител")
                    ).length;
                    return (
                      <>
                        <li style={{ margin: "1pt 0" }}>
                          Треньорски състав / Ръководители:{" "}
                          <strong>{coachesCount}</strong>
                          {trip.coachIsAthlete
                            ? " (играещ ръководител — включен и като състезател)"
                            : ""}
                        </li>
                        <li style={{ margin: "1pt 0" }}>
                          {trip.coachIsAthlete ? (
                            <>
                              Други състезатели:{" "}
                              <strong>{otherAthletes.length}</strong> (общо{" "}
                              {athletes.length} състезатели вкл. играещия
                              ръководител)
                            </>
                          ) : (
                            <>
                              Състезатели: <strong>{athletes.length}</strong>
                            </>
                          )}
                        </li>
                      </>
                    );
                  })()}
                </ul>
              </div>
            </div>

            {/* Подписи в долната част */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginTop: "auto",
                paddingTop: "8pt",
                fontSize: "9pt",
              }}
            >
              <div>
                <p style={{ margin: "0 0 2pt 0" }}>
                  Дата: {fmtDate(trip.startDate || trip.endDate)} г.
                </p>
                <p style={{ margin: 0 }}>гр. Гълъбово</p>
                <div style={{ marginTop: "6pt" }}>
                  <p style={{ margin: "0 0 2pt 0", fontWeight: "600" }}>
                    Ръководител на групата / Треньор:
                  </p>
                  <p style={{ margin: "0 0 6pt 0" }}>
                    Име и фамилия: {coachName}
                  </p>
                  <div style={{ display: "flex", alignItems: "flex-end" }}>
                    <span style={{ marginRight: "8pt" }}>Подпис:</span>
                    {effectiveCoachSig ? (
                      <img
                        src={effectiveCoachSig}
                        alt="signature"
                        style={{ height: "28pt", objectFit: "contain" }}
                      />
                    ) : (
                      <span style={{ color: "#000" }}>
                        ..................................
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div
                style={{
                  width: "250pt",
                  borderLeft: "2px dashed #000",
                  paddingLeft: "16pt",
                }}
              >
                <p style={{ margin: "0 0 6pt 0", fontWeight: "600" }}>
                  Главен съдия / Клуб Домакин / или Организатор:
                </p>
                <p style={{ margin: "0 0 6pt 0" }}>
                  Дата: {fmtDate(trip.startDate || trip.endDate)} г.
                </p>
                <p style={{ margin: "0 0 12pt 0" }}>
                  Подпис: ............................................
                </p>
                <p style={{ margin: "0 0 3pt 0" }}>
                  Печат: ............................................
                </p>
                <p
                  style={{
                    margin: 0,
                    fontSize: "7.5pt",
                    color: "#000",
                    lineHeight: "1.2",
                  }}
                >
                  (печат се поставя само ако се подписва от{" "}
                  {trip.hostClub || "клуба домакин"} или представител на{" "}
                  {trip.organizer || "организацията"}. При подпис от гл.съдия -
                  печат не се изисква.)
                </p>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ══════════════════════════════════════════════════════
          DOC 5: ДОКЛАД ЗА ИЗВЪРШЕНАТА РАБОТА (REPORT)
      ══════════════════════════════════════════════════════ */}
      {(() => {
        const defaultReportText = generateDefaultReportText(
          trip,
          membersDict,
          Boolean(trip.attachMatchProtocols),
          expenses,
          event
        );

        const displayReportText =
          trip.reportText && trip.reportText.trim().length > 0
            ? trip.reportText.trim()
            : defaultReportText;

        // Оценка на редовете: стандартните доклади се побират чисто на 1 страница А4 (до ~52 реда).
        // Само при изключително дълги текстове (>52 реда) се преминава на 2 листа.
        const estimatedLines = displayReportText
          .split("\n")
          .reduce((sum, l) => sum + Math.max(1, Math.ceil(l.length / 95)), 0);
        const reportSheets = estimatedLines > 52 ? 2 : 1;

        let part1 = displayReportText;
        let part2 = "";

        if (reportSheets === 2) {
          const section3Match = displayReportText.search(
            /\n(?=\s*3\.\s+(?:ТРАНСПОРТ|ПРЕСТОЙ))/i
          );
          if (section3Match > 0) {
            part1 = displayReportText.slice(0, section3Match).trim();
            part2 = displayReportText.slice(section3Match).trim();
          } else {
            const lines = displayReportText.split("\n");
            let splitLine = Math.min(26, Math.ceil(lines.length / 2));
            for (let offset = 0; offset <= 6; offset++) {
              if (
                lines[splitLine + offset] !== undefined &&
                !lines[splitLine + offset].trim()
              ) {
                splitLine = splitLine + offset + 1;
                break;
              }
              if (
                lines[splitLine - offset] !== undefined &&
                !lines[splitLine - offset].trim()
              ) {
                splitLine = splitLine - offset + 1;
                break;
              }
            }
            part1 = lines.slice(0, splitLine).join("\n").trim();
            part2 = lines.slice(splitLine).join("\n").trim();
          }
        }

        const REPORT_PAGE_STYLE: React.CSSProperties = {
          width: "210mm",
          height: "297mm",
          minHeight: "297mm",
          maxHeight: "297mm",
          fontFamily:
            'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
          fontSize: "8pt",
          lineHeight: 1.32,
          color: "#000",
          backgroundColor: "#fff",
          padding: "8mm 12mm",
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          overflow: "hidden",
          position: "relative",
        };

        const renderReportHeader = () => (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderBottom: "1.5px solid #000",
              paddingBottom: "4pt",
              marginBottom: "5pt",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6pt" }}>
              <img
                src="/icons/LOGO.jpg"
                alt="Logo"
                style={{ height: "30pt", objectFit: "contain" }}
              />
              <div>
                <p
                  style={{
                    fontWeight: "700",
                    fontSize: "11pt",
                    margin: 0,
                    color: "#000",
                  }}
                >
                  {formatOrgName(site.shortName, true)}
                </p>
                {site.bulstat && (
                  <p
                    style={{
                      fontSize: "7.5pt",
                      margin: "1pt 0 0 0",
                      color: "#000",
                    }}
                  >
                    БУЛСТАТ: {site.bulstat} | {site.contact.address}
                  </p>
                )}
              </div>
            </div>

            <div style={{ textAlign: "right", fontSize: "7.5pt" }}>
              <p style={{ margin: 0, fontWeight: "700", color: "#000" }}>
                УТВЪРЖДАВАМ:
              </p>
              <p style={{ margin: "1pt 0" }}>Председател на УС:</p>
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  alignItems: "center",
                  height: "24pt",
                }}
              >
                {effectiveChairmanSig ? (
                  <img
                    src={effectiveChairmanSig}
                    alt="signature"
                    style={{ height: "22pt", objectFit: "contain" }}
                  />
                ) : (
                  <span>....................</span>
                )}
              </div>
              <p style={{ margin: "1pt 0", color: "#000" }}>/ {mol} /</p>
              <p style={{ margin: "1pt 0" }}>
                Дата: {fmtDate(trip.endDate || trip.startDate)} г.
              </p>
            </div>
          </div>
        );

        const renderReportTitleAndMeta = () => (
          <>
            <div style={{ textAlign: "center", marginBottom: "4pt" }}>
              <p
                style={{
                  fontWeight: "800",
                  fontSize: "11.5pt",
                  letterSpacing: "1.5px",
                  margin: 0,
                  color: "#000",
                }}
              >
                Д О К Л А Д № {reportNum}
              </p>
              <p
                style={{
                  fontSize: "9pt",
                  marginTop: "1.5pt",
                  marginBottom: 0,
                  color: "#000",
                  fontWeight: "700",
                }}
              >
                ЗА ИЗВЪРШЕНАТА РАБОТА И СПОРТНИ РЕЗУЛТАТИ
              </p>
              <p
                style={{
                  fontSize: "7.5pt",
                  color: "#000",
                  margin: "1.5pt 0 0 0",
                }}
              >
                към Нареждане № {orderNum} от{" "}
                {orderDate.replace(/\s*г\.?$/u, "").trim()} г. (съгласно
                Наредбата за командировките в страната)
              </p>
            </div>

            <div
              style={{
                background: "#f8fafc",
                border: "1px solid #000",
                borderRadius: "3pt",
                padding: "4pt 8pt",
                marginBottom: "5pt",
                fontSize: "7.5pt",
                lineHeight: "1.25",
              }}
            >
              <p style={{ margin: "0.5pt 0" }}>
                <strong>ОТ:</strong> {coachName} — {coachRole}
              </p>
              <p style={{ margin: "0.5pt 0" }}>
                <strong>ОТНОСНО:</strong> Командировка за участие в:{" "}
                <strong>{trip.title}</strong>
              </p>
              <p style={{ margin: "0.5pt 0" }}>
                <strong>НА ОСНОВАНИЕ:</strong> Нареждане №{" "}
                <strong>{orderNum}</strong> от {orderDate} г. и Решение на УС{" "}
                <strong>{getDecisionHeader()}</strong>
              </p>
              <p style={{ margin: "0.5pt 0" }}>
                <strong>МЯСТО И ПЕРИОД:</strong> {destCity} (
                {isSameDay
                  ? `${fmtDate(trip.startDate)} г.`
                  : `${fmtDate(trip.startDate)} г. — ${fmtDate(trip.endDate)} г.`}
                )
              </p>
            </div>
          </>
        );

        const renderReportSignatures = () => (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              marginTop: "auto",
              paddingTop: "6pt",
            }}
          >
            <div style={{ fontSize: "7.5pt" }}>
              <p style={{ margin: "0 0 1.5pt 0" }}>
                Дата: {fmtDate(trip.endDate || trip.startDate)} г.
              </p>
              <p style={{ margin: 0 }}>гр. Гълъбово</p>
            </div>

            <div style={{ textAlign: "right", fontSize: "7.5pt" }}>
              <p style={{ margin: "0 0 1.5pt 0", fontWeight: "600" }}>
                Докладчик (Командировано лице):
              </p>
              <p style={{ margin: "0 0 2pt 0" }}>{coachName}</p>
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-end",
                  justifyContent: "flex-end",
                }}
              >
                <span style={{ marginRight: "6pt" }}>Подпис:</span>
                {effectiveCoachSig ? (
                  <img
                    src={effectiveCoachSig}
                    alt="signature"
                    style={{ height: "26pt", objectFit: "contain" }}
                  />
                ) : (
                  <span style={{ color: "#000" }}>
                    ........................................
                  </span>
                )}
              </div>
            </div>
          </div>
        );

        const renderReportFooter = (sheet: number, total: number) => (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              fontSize: "7pt",
              color: "#000",
              borderTop: "1px solid #000",
              paddingTop: "2.5pt",
              marginTop: "4pt",
            }}
          >
            <span>
              {trip.title} — {site.shortName}
            </span>
            <span>
              Лист {sheet} от {total}
            </span>
          </div>
        );

        return (
          <div
            id={`pdf-report-template${idSuffix}`}
            style={{
              width: "210mm",
              backgroundColor: "#fff",
            }}
          >
            {reportSheets === 1 ? (
              <div
                className="pdf-page bg-white text-black"
                style={REPORT_PAGE_STYLE}
              >
                <div>
                  {renderReportHeader()}
                  {renderReportTitleAndMeta()}
                  <div
                    style={{
                      fontSize: "8pt",
                      lineHeight: "1.32",
                      textAlign: "justify",
                      whiteSpace: "pre-line",
                      color: "#000",
                      marginBottom: "4pt",
                    }}
                  >
                    {displayReportText}
                  </div>
                </div>
                <div>
                  {renderReportSignatures()}
                  {renderReportFooter(1, 1)}
                </div>
              </div>
            ) : (
              <>
                {/* Лист 1 */}
                <div
                  className="pdf-page bg-white text-black"
                  style={REPORT_PAGE_STYLE}
                >
                  <div>
                    {renderReportHeader()}
                    {renderReportTitleAndMeta()}
                    <div
                      style={{
                        fontSize: "8pt",
                        lineHeight: "1.32",
                        textAlign: "justify",
                        whiteSpace: "pre-line",
                        color: "#000",
                        marginBottom: "4pt",
                      }}
                    >
                      {part1}
                    </div>
                  </div>
                  <div>{renderReportFooter(1, 2)}</div>
                </div>

                {/* Лист 2 */}
                <div
                  className="pdf-page bg-white text-black"
                  style={REPORT_PAGE_STYLE}
                >
                  <div>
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
                          gap: "6pt",
                        }}
                      >
                        <img
                          src="/icons/LOGO.jpg"
                          alt="Logo"
                          style={{ height: "24pt", objectFit: "contain" }}
                        />
                        <span
                          style={{
                            fontWeight: "700",
                            fontSize: "10pt",
                            color: "#000",
                          }}
                        >
                          {formatOrgName(site.shortName, true)}
                        </span>
                      </div>
                      <div
                        style={{
                          textAlign: "right",
                          fontSize: "7.5pt",
                          color: "#000",
                        }}
                      >
                        <span style={{ fontWeight: "700" }}>
                          Д О К Л А Д № {reportNum}
                        </span>
                        <span style={{ marginLeft: "6pt", color: "#333" }}>
                          — Продължение
                        </span>
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: "8pt",
                        lineHeight: "1.32",
                        textAlign: "justify",
                        whiteSpace: "pre-line",
                        color: "#000",
                        marginBottom: "4pt",
                      }}
                    >
                      {part2}
                    </div>
                  </div>
                  <div>
                    {renderReportSignatures()}
                    {renderReportFooter(2, 2)}
                  </div>
                </div>
              </>
            )}
          </div>
        );
      })()}

      {/* ═══════════════ 7. КОНСТАТИВЕН ПРОТОКОЛ ЗА ПРЕДСРОЧНО ПРИКЛЮЧВАНЕ И КОРЕКЦИЯ ═══════════════ */}
      {earlyCorrection.hasCorrection && (
        <div
          id={`pdf-correction-protocol-template${idSuffix}`}
          className="pdf-page bg-white text-black"
          style={PAGE_A4_PAGE}
        >
          <div>
            {/* Header */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                borderBottom: "1.5px solid #000",
                paddingBottom: "6pt",
                marginBottom: "8pt",
              }}
            >
              <div
                style={{ display: "flex", alignItems: "center", gap: "8pt" }}
              >
                <img
                  src="/icons/LOGO.jpg"
                  alt="Logo"
                  style={{ height: "34pt", objectFit: "contain" }}
                />
                <div>
                  <p
                    style={{
                      fontWeight: "700",
                      fontSize: "10.5pt",
                      margin: 0,
                      color: "#000",
                    }}
                  >
                    {formatOrgName(site.shortName, true)}
                  </p>
                  {site.bulstat && (
                    <p
                      style={{
                        fontSize: "7.5pt",
                        margin: "1pt 0 0 0",
                        color: "#000",
                      }}
                    >
                      БУЛСТАТ: {site.bulstat} | {site.contact.address}
                    </p>
                  )}
                </div>
              </div>
              <div
                style={{
                  textAlign: "right",
                  fontSize: "7.5pt",
                  color: "#000",
                  lineHeight: 1.35,
                }}
              >
                <p style={{ margin: 0 }}>
                  Нареждане № <strong>{orderNum}</strong> / {orderDate} г.
                </p>
                {formatDecisionWithDate(decisionNum) && (
                  <p style={{ margin: 0 }}>
                    Решение на УС {formatDecisionWithDate(decisionNum)}
                  </p>
                )}
                <p style={{ margin: 0 }}>
                  Доклад № <strong>{reportNum}</strong> | Ведомост №{" "}
                  <strong>{statementNum}</strong>
                </p>
              </div>
            </div>

            {/* Title */}
            <div style={{ textAlign: "center", marginBottom: "8pt" }}>
              <p
                style={{
                  fontWeight: "800",
                  fontSize: "12pt",
                  letterSpacing: "1.5px",
                  margin: 0,
                  color: "#000",
                }}
              >
                КОНСТАТИВЕН ПРОТОКОЛ № {correctionNum}
              </p>
              <p
                style={{
                  fontSize: "8.5pt",
                  fontWeight: "600",
                  margin: "2pt 0 0 0",
                  color: "#000",
                }}
              >
                за предсрочно приключване на командировка и корекция на
                разходите
              </p>
              <p
                style={{
                  fontSize: "8pt",
                  margin: "3pt 0 0 0",
                  color: "#000",
                }}
              >
                гр. Гълъбово, {fmtDate(trip.endDate)} г.
              </p>
            </div>

            {/* Grounds */}
            <p
              style={{
                fontSize: "8.5pt",
                lineHeight: 1.4,
                textAlign: "justify",
                margin: "0 0 8pt 0",
                color: "#000",
              }}
            >
              Днес, {fmtDate(trip.endDate)} г., на основание Нареждане за
              командировка № {orderNum} от {orderDate} г., Протокол №{" "}
              {protocolNum} и Решение на Управителния съвет{" "}
              {formatDecisionWithDate(decisionNum) || `№ ${decisionNum}`}, във
              връзка с представения Доклад за извършената работа № {reportNum} и
              официалните резултати от спортна проява{" "}
              <strong>„{event?.title || trip.title}“</strong> в {destCity}, се
              констатира следната промяна между предварително планираните и
              реално отчетените параметри на командировката:
            </p>

            {/* Summary box */}
            <div
              style={{
                border: "1px solid #000",
                padding: "6pt 8pt",
                marginBottom: "8pt",
                backgroundColor: "#f8fafc",
                fontSize: "8pt",
                lineHeight: 1.4,
              }}
            >
              <p style={{ margin: "0 0 2pt 0" }}>
                • <strong>Продължителност:</strong> Планирани{" "}
                <strong>{earlyCorrection.plannedDays}</strong> дни (от{" "}
                {fmtDate(trip.startDate)} г. до {fmtDate(trip.endDate)} г.) →
                Реално отчетени <strong>{earlyCorrection.actualDays}</strong>{" "}
                {earlyCorrection.actualDays === 1 ? "ден" : "дни"} (причина:
                предсрочно приключване / отпадане от турнира съгласно Доклад №{" "}
                {reportNum}).
              </p>
              {isDailyCommute && earlyCorrection.plannedTripsCount > 0 && (
                <p style={{ margin: "0 0 2pt 0" }}>
                  • <strong>Ежедневно пътуване (курсове и пробег):</strong>{" "}
                  Планирани <strong>{earlyCorrection.plannedTripsCount}</strong>{" "}
                  курса ({earlyCorrection.plannedDistKm} км) → Реално
                  осъществени{" "}
                  <strong>{earlyCorrection.actualTripsCount}</strong>{" "}
                  {earlyCorrection.actualTripsCount === 1 ? "курс" : "курса"} (
                  {earlyCorrection.actualDistKm} км), разлика:{" "}
                  <strong>
                    {earlyCorrection.tripsDiff > 0 ? "-" : ""}
                    {Math.abs(earlyCorrection.tripsDiff)}
                  </strong>{" "}
                  {Math.abs(earlyCorrection.tripsDiff) === 1 ? "курс" : "курса"}{" "}
                  /{" "}
                  <strong>
                    {earlyCorrection.distDiffKm > 0 ? "-" : ""}
                    {Math.abs(earlyCorrection.distDiffKm)} км
                  </strong>
                  .
                </p>
              )}
              {earlyCorrection.plannedNights > 0 && (
                <p style={{ margin: "0 0 2pt 0" }}>
                  • <strong>Нощувки и фактури за настаняване:</strong> Планирани
                  по Решение/Нареждане до{" "}
                  <strong>{earlyCorrection.plannedNights}</strong>{" "}
                  {earlyCorrection.plannedNights === 1 ? "нощувка" : "нощувки"}{" "}
                  → Реално осъществени{" "}
                  <strong>{earlyCorrection.actualNights}</strong>{" "}
                  {earlyCorrection.actualNights === 1 ? "нощувка" : "нощувки"}
                  {accomExpenses.length > 0 && (
                    <>
                      {" "}
                      (отчетени с{" "}
                      {accomExpenses
                        .map(
                          (e) =>
                            `фактура № ${e.documentNumber || "—"}${e.documentDate ? ` / ${fmtDate(e.documentDate)} г.` : ""}${e.stayDate ? ` за ${e.stayDate}` : ""} (€${e.amountEUR.toFixed(2)})`
                        )
                        .join("; ")}
                      )
                    </>
                  )}
                  {earlyCorrection.nightsDiff > 0 &&
                    `; разлика: -${earlyCorrection.nightsDiff} ${earlyCorrection.nightsDiff === 1 ? "нощувка" : "нощувки"} (неизползвана и нефактурирана поради предсрочното приключване)`}
                  .
                </p>
              )}
              <p style={{ margin: 0 }}>
                • <strong>Финансов ефект върху дневните пари:</strong> Начислени
                по Ведомост № {statementNum}: €
                {earlyCorrection.plannedPerDiemTotalEUR.toFixed(2)} (
                {eurToBgn(earlyCorrection.plannedPerDiemTotalEUR).toFixed(2)}{" "}
                лв.) → Окончателно отчетени по Доклад № {reportNum}: €
                {earlyCorrection.actualPerDiemTotalEUR.toFixed(2)} (
                {eurToBgn(earlyCorrection.actualPerDiemTotalEUR).toFixed(2)}{" "}
                лв.).
              </p>
            </div>

            {/* Comparative Table */}
            <p
              style={{
                fontWeight: "700",
                fontSize: "8.5pt",
                margin: "0 0 4pt 0",
                color: "#000",
              }}
            >
              Сравнителна таблица на разходите по лица (План – Отчет – Разлика):
            </p>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "7.5pt",
                marginBottom: "8pt",
              }}
            >
              <thead>
                <tr>
                  <th style={{ ...TH, width: "20pt" }}>№</th>
                  <th style={{ ...TH, textAlign: "left" }}>Име и фамилия</th>
                  <th style={{ ...TH, width: "65pt" }}>Длъжност</th>
                  <th style={{ ...TH, width: "75pt" }}>План (EUR)</th>
                  <th style={{ ...TH, width: "75pt" }}>Отчет (EUR)</th>
                  <th style={{ ...TH, width: "80pt" }}>
                    Разлика / Неизплатено (EUR)
                  </th>
                </tr>
              </thead>
              <tbody>
                {allPeople.map((p, idx) => {
                  const calc = allPersonCalcs[idx];
                  const plannedPersonDiemEUR = hasPerDiem
                    ? roundEUR(
                        calc.pPerDiemRateEUR * earlyCorrection.plannedDays
                      )
                    : 0;
                  const actualPersonDiemEUR = calc.pDiemEURpp;
                  const diffPersonDiemEUR = roundEUR(
                    plannedPersonDiemEUR - actualPersonDiemEUR
                  );
                  return (
                    <tr key={`corr_${p.ovKey}_${idx}`}>
                      <td style={{ ...TD, textAlign: "center" }}>{idx + 1}</td>
                      <td style={TD}>{p.name}</td>
                      <td style={{ ...TD, textAlign: "center" }}>{p.role}</td>
                      <td style={{ ...TD, textAlign: "right" }}>
                        {earlyCorrection.plannedDays} дн. × €
                        {calc.pPerDiemRateEUR.toFixed(2)} = €
                        {plannedPersonDiemEUR.toFixed(2)}
                      </td>
                      <td style={{ ...TD, textAlign: "right" }}>
                        {calc.pDays} дн. × €{calc.pPerDiemRateEUR.toFixed(2)} =
                        €{actualPersonDiemEUR.toFixed(2)}
                      </td>
                      <td
                        style={{
                          ...TD,
                          textAlign: "right",
                          fontWeight: "600",
                        }}
                      >
                        €{diffPersonDiemEUR.toFixed(2)} (
                        {eurToBgn(diffPersonDiemEUR).toFixed(2)} лв.)
                      </td>
                    </tr>
                  );
                })}
                <tr style={{ backgroundColor: "#f1f5f9", fontWeight: "700" }}>
                  <td colSpan={3} style={{ ...TD, textAlign: "right" }}>
                    ОБЩО ДНЕВНИ ПАРИ:
                  </td>
                  <td style={{ ...TD, textAlign: "right" }}>
                    €{earlyCorrection.plannedPerDiemTotalEUR.toFixed(2)}
                  </td>
                  <td style={{ ...TD, textAlign: "right" }}>
                    €{earlyCorrection.actualPerDiemTotalEUR.toFixed(2)}
                  </td>
                  <td style={{ ...TD, textAlign: "right" }}>
                    €{earlyCorrection.perDiemDiffEUR.toFixed(2)} (
                    {eurToBgn(earlyCorrection.perDiemDiffEUR).toFixed(2)} лв.)
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Accounting conclusion */}
            <p
              style={{
                fontSize: "8.2pt",
                lineHeight: 1.4,
                textAlign: "justify",
                margin: "0 0 8pt 0",
                color: "#000",
              }}
            >
              <strong>Счетоводно заключение:</strong> Окончателната Финансова
              ведомост № {statementNum}
              {hasFuel
                ? ` и Пътният лист (отчет за гориво) № ${fuelNum}`
                : ""}{" "}
              са съставени и осчетоводени единствено за реално отчетените{" "}
              {earlyCorrection.actualDays}{" "}
              {earlyCorrection.actualDays === 1 ? "ден" : "дни"}
              {isDailyCommute && earlyCorrection.actualTripsCount > 0
                ? ` (${earlyCorrection.actualTripsCount} ${earlyCorrection.actualTripsCount === 1 ? "курс" : "курса"} / ${earlyCorrection.actualDistKm} км)`
                : ""}
              {earlyCorrection.plannedNights > 0
                ? `. За настаняване се признават единствено реално ползваните ${earlyCorrection.actualNights} ${earlyCorrection.actualNights === 1 ? "нощувка" : "нощувки"} (€${actualAccomTotalEUR.toFixed(2)} / ${eurToBgn(actualAccomTotalEUR).toFixed(2)} лв.) съгласно представените разходооправдателни документи, вместо планираните до ${earlyCorrection.plannedNights} ${earlyCorrection.plannedNights === 1 ? "нощувка" : "нощувки"}`
                : ""}
              . Разликата в дневните пари в размер на{" "}
              <strong>
                €{earlyCorrection.perDiemDiffEUR.toFixed(2)} (
                {eurToBgn(earlyCorrection.perDiemDiffEUR).toFixed(2)} лв.)
              </strong>{" "}
              не е изплатена на командированите лица (или при предоставен
              предварителен аванс е възстановена в касата на клуба). Настоящият
              протокол е неразделна част от отчетната документация към{" "}
              счетоводството.
            </p>
          </div>

          {/* Signatures */}
          <div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-end",
                gap: "12pt",
                marginTop: "12pt",
                paddingTop: "8pt",
                borderTop: "1px solid #000",
              }}
            >
              <div style={{ textAlign: "center", width: "32%" }}>
                <p
                  style={{
                    fontSize: "7.5pt",
                    fontWeight: "700",
                    margin: "0 0 4pt 0",
                  }}
                >
                  Съставил (Треньор / Ръководител):
                </p>
                <div
                  style={{
                    height: "28pt",
                    display: "flex",
                    alignItems: "flex-end",
                    justifyContent: "center",
                  }}
                >
                  {effectiveCoachSig ? (
                    <img
                      src={effectiveCoachSig}
                      alt="signature"
                      style={{
                        height: "24pt",
                        objectFit: "contain",
                        backgroundColor: "transparent",
                        opacity: 0.82,
                      }}
                    />
                  ) : (
                    <span style={{ fontSize: "7.5pt" }}>
                      ..................................
                    </span>
                  )}
                </div>
                <p style={{ fontSize: "7pt", margin: "2pt 0 0 0" }}>
                  / {coachName} /
                </p>
              </div>

              <div style={{ textAlign: "center", width: "32%" }}>
                <p
                  style={{
                    fontSize: "7.5pt",
                    fontWeight: "700",
                    margin: "0 0 4pt 0",
                  }}
                >
                  Утвърдил (Председател на УС):
                </p>
                <div
                  style={{
                    height: "28pt",
                    display: "flex",
                    alignItems: "flex-end",
                    justifyContent: "center",
                  }}
                >
                  {effectiveChairmanSig ? (
                    <img
                      src={effectiveChairmanSig}
                      alt="signature"
                      style={{
                        height: "24pt",
                        objectFit: "contain",
                        backgroundColor: "transparent",
                        opacity: 0.82,
                      }}
                    />
                  ) : (
                    <span style={{ fontSize: "7.5pt" }}>
                      ..................................
                    </span>
                  )}
                </div>
                <p style={{ fontSize: "7pt", margin: "2pt 0 0 0" }}>
                  / {mol} /
                </p>
              </div>

              <div style={{ textAlign: "center", width: "32%" }}>
                <p
                  style={{
                    fontSize: "7.5pt",
                    fontWeight: "700",
                    margin: "0 0 4pt 0",
                  }}
                >
                  Приел (Счетоводител / Касиер):
                </p>
                <div
                  style={{
                    height: "28pt",
                    display: "flex",
                    alignItems: "flex-end",
                    justifyContent: "center",
                  }}
                >
                  <span style={{ fontSize: "7.5pt" }}>
                    ..................................
                  </span>
                </div>
                <p style={{ fontSize: "7pt", margin: "2pt 0 0 0" }}>
                  / .................................. /
                </p>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: "6.5pt",
                color: "#333",
                marginTop: "6pt",
                borderTop: "0.5px solid #ccc",
                paddingTop: "3pt",
              }}
            >
              <span>
                {trip.title} — {site.shortName}
              </span>
              <span>Констативен протокол № {correctionNum}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
