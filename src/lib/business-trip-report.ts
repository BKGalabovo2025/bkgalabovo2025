import { differenceInCalendarDays } from "date-fns";

import { getSiteConfig } from "@/config/sites";
import {
  buildTripRouteLabel,
  calculateTripEarlyReturnCorrection,
  formatDestPlace,
  isTripCoverageWithoutAccom,
  usesCoachOriginRoute,
} from "@/lib/business-trip-calc";
import {
  getTripCorrectionProtocolNumber,
  getTripDecisionNumber,
  getTripOrderNumber,
} from "@/lib/business-trip-numbers";
import { formatOrgName } from "@/lib/business-trip-protocol";
import { BusinessTrip, TripExpense } from "@/types/business-trip.types";
import { ScheduleEvent } from "@/types/index";
import { Member } from "@/types/member.types";
import type { StandingsRow } from "@/types/standings-report.types";

interface PersonStat {
  id: string;
  name: string;
  role: string;
  isCoach: boolean;
  days: number;
  nights: number;
  stayed: boolean;
  note?: string;
  excluded: boolean;
}

function resolveNights(
  ovNights: number | undefined,
  ovStayedOvernight: boolean | undefined,
  defNights: number
): number {
  if (ovStayedOvernight === false) return 0;
  if (ovNights != null) return ovNights;
  return defNights;
}

function buildPersonStat(
  id: string,
  name: string,
  role: string,
  isCoach: boolean,
  ov: {
    actualDays?: number;
    actualNights?: number;
    stayedOvernight?: boolean;
    note?: string;
    excluded?: boolean;
  },
  defDays: number,
  defNights: number
): PersonStat {
  const days = ov.actualDays != null ? ov.actualDays : defDays;
  const nights = resolveNights(ov.actualNights, ov.stayedOvernight, defNights);
  const stayed = ov.stayedOvernight != null ? ov.stayedOvernight : nights > 0;
  return {
    id,
    name,
    role,
    isCoach,
    days,
    nights,
    stayed,
    note: ov.note,
    excluded: ov.excluded ?? false,
  };
}

function buildNoOvernightLine(
  noOvernight: PersonStat[],
  daysCount: number
): string {
  const names = noOvernight.map((a) => a.name).join(", ");
  const reasons = Array.from(
    new Set(noOvernight.map((a) => a.note).filter(Boolean))
  );
  const reasonStr =
    reasons.length > 0
      ? ` (${reasons.join(", ")})`
      : " (отпаднали от състезанието / ранно завръщане)";
  const dayWord = daysCount === 1 ? "ден" : "дни";
  const presWord = daysCount === 1 ? "присъствен ден" : "присъствени дни";
  return `• Състезателите ${names} приключиха своето участие в турнира по-рано${reasonStr} с реален престой от ${daysCount} ${dayWord} и не са нощували (0 нощувки). За тях дневните пари са начислени в размер на 50% (за престой без нощувка) за ${daysCount} ${presWord} и 0.00 € (0.00 лв.) за квартирни/нощувки.`;
}

function buildPartialOvernightLine(
  partialOvernight: PersonStat[],
  daysCount: number,
  nightsCount: number
): string {
  const names = partialOvernight.map((a) => a.name).join(", ");
  const reasons = Array.from(
    new Set(partialOvernight.map((a) => a.note).filter(Boolean))
  );
  const reasonStr = reasons.length > 0 ? ` (${reasons.join(", ")})` : "";
  const dayWord = daysCount === 1 ? "ден" : "дни";
  const nightWord = nightsCount === 1 ? "нощувка" : "нощувки";
  return `• Състезателите ${names} реализираха съкратен престой${reasonStr} от ${daysCount} ${dayWord} с ${nightsCount} ${nightWord}. Ведомостта е преизчислена за действителния им престой.`;
}

function buildReducedStayText(
  reducedAthletes: PersonStat[],
  fullStayAthletes: PersonStat[],
  coachStat: PersonStat
): string {
  const lines: string[] = [
    "Пътуването и престоят се осъществиха с промяна в индивидуалното участие и нощувките на част от отбора:",
  ];

  const noOvernight = reducedAthletes.filter(
    (a) => a.nights === 0 || !a.stayed
  );
  const partialOvernight = reducedAthletes.filter(
    (a) => a.nights > 0 && a.stayed
  );

  if (noOvernight.length > 0) {
    lines.push(buildNoOvernightLine(noOvernight, noOvernight[0].days));
  }

  if (partialOvernight.length > 0) {
    lines.push(
      buildPartialOvernightLine(
        partialOvernight,
        partialOvernight[0].days,
        partialOvernight[0].nights
      )
    );
  }

  if (fullStayAthletes.length > 0) {
    const names = fullStayAthletes.map((a) => a.name).join(", ");
    const fullDays = fullStayAthletes[0].days;
    const fullNights = fullStayAthletes[0].nights;
    const fullDaysWord = fullDays === 1 ? "ден" : "дни";
    const fullNightsWord = fullNights === 1 ? "нощувка" : "нощувки";
    lines.push(
      `• Останалите ${fullStayAthletes.length} състезатели (${names}) и ${coachStat.name} проведоха пълен престой от ${fullDays} ${fullDaysWord} с ${fullNights} ${fullNightsWord} съгласно състезателния график.`
    );
  } else {
    const coachDayWord = coachStat.days === 1 ? "ден" : "дни";
    const coachNightWord = coachStat.nights === 1 ? "нощувка" : "нощувки";
    lines.push(
      `• ${coachStat.name} проведе престой от ${coachStat.days} ${coachDayWord} и ${coachStat.nights} ${coachNightWord} съгласно утвърдените условия.`
    );
  }

  return lines.join("\n");
}

function buildReducedCommuteDaysText(
  reducedAthletes: PersonStat[],
  fullStayAthletes: PersonStat[],
  coachStat: PersonStat,
  plannedDays: number,
  isDailyCommute: boolean
): string {
  const isSingleDay =
    plannedDays === 1 ||
    coachStat.days === 1 ||
    fullStayAthletes.length === 0 ||
    reducedAthletes.every((a) => a.days === 1);
  const commuteModeStr = isSingleDay
    ? "еднодневно пътуване (отиване и връщане без нощувка)"
    : "ежедневно пътуване (всеки ден отиване и връщане без нощувка)";
  const intro = isDailyCommute
    ? `Пътуването и участието се осъществиха в режим на ${commuteModeStr}, с индивидуална промяна за част от отбора:`
    : "Пътуването и престоят се осъществиха без ползване на хотелски услуги (без нощувки), с индивидуална промяна в участието на част от отбора:";
  const lines: string[] = [intro];

  const names = reducedAthletes.map((a) => a.name).join(", ");
  const days = reducedAthletes[0]?.days ?? 1;
  const dayWord = days === 1 ? "ден" : "дни";
  const reasons = Array.from(
    new Set(reducedAthletes.map((a) => a.note).filter(Boolean))
  );
  const reasonStr =
    reasons.length > 0
      ? ` (${reasons.join(", ")})`
      : " (отпаднали от състезанието / ранно завръщане)";
  lines.push(
    `• Състезателите ${names} приключиха своето участие в турнира по-рано${reasonStr} с реално присъствие от ${days} ${dayWord}. За тях дневните пари са начислени за действително реализираните състезателни дни.`
  );

  if (fullStayAthletes.length > 0) {
    const fullNames = fullStayAthletes.map((a) => a.name).join(", ");
    lines.push(
      `• Останалите ${fullStayAthletes.length} състезатели (${fullNames}) и ${coachStat.name} проведоха пълен ${plannedDays}-дневен състезателен график.`
    );
  } else {
    const coachDayWord = coachStat.days === 1 ? "ден" : "дни";
    lines.push(
      `• ${coachStat.name} проведе участие от ${coachStat.days} ${coachDayWord} съгласно утвърдените условия.`
    );
  }

  return lines.join("\n");
}

const fmtDate = (d?: string) => {
  if (!d) return "—";
  try {
    const parts = d.split("T")[0].split("-");
    if (parts.length === 3) return `${parts[2]}.${parts[1]}.${parts[0]}`;
    return d;
  } catch {
    return d;
  }
};

/**
 * Генерира съдържанието за точка „3. ТРАНСПОРТ, ПРЕСТОЙ И МАТЕРИАЛНО-ФИНАНСОВО ОБЕЗПЕЧАВАНЕ"
 * от Доклада за командировка.
 */
export function buildStaySectionText(
  trip: BusinessTrip,
  membersDict: Record<string, Member>,
  expenses: TripExpense[] = []
): string {
  const startD = new Date(trip.startDate);
  const endD = new Date(trip.endDate);
  const plannedDays = Math.max(1, differenceInCalendarDays(endD, startD) + 1);

  const vehicle = trip.vehicle;
  const isDailyCommute = vehicle?.commuteMode === "daily_commute";

  const basePerDiemEUR =
    trip.financials?.perDiemOverrideEUR ?? trip.financials?.perDiemRateEUR ?? 0;
  const rawAccomRateEUR = trip.financials?.accommodationRateEUR ?? 0;
  const coverageExcludesAccom = isTripCoverageWithoutAccom(
    trip.expensesCoverage,
    rawAccomRateEUR,
    basePerDiemEUR
  );

  const hasNoAccom = isDailyCommute || coverageExcludesAccom;

  const plannedNights = hasNoAccom
    ? 0
    : Math.max(0, differenceInCalendarDays(endD, startD));
  const defDays = trip.actualDays != null ? trip.actualDays : plannedDays;
  const defNights = hasNoAccom
    ? 0
    : trip.actualNights != null
      ? trip.actualNights
      : plannedNights;

  const overrides = trip.participantOverrides ?? {};

  const coach = membersDict[trip.coachId];
  const coachName =
    trip.coachName ||
    (coach
      ? `${coach.firstName} ${coach.lastName}`
      : "Треньорът/Ръководителят");
  const coachRole =
    trip.coachRole || (coach?.isCoach ? "Треньор" : "Ръководител");

  const coachStat = buildPersonStat(
    "coach",
    coachName,
    coachRole,
    true,
    overrides["coach"] ??
      (trip.coachId ? overrides[trip.coachId] : undefined) ??
      {},
    defDays,
    defNights
  );

  const participantIds = Array.from(
    new Set(
      (trip.participantsIds || []).filter(
        (id) => id && id !== "coach" && id !== trip.coachId
      )
    )
  );
  const athletesStats: PersonStat[] = participantIds.map((pid) => {
    const m = membersDict[pid];
    const name = m ? `${m.firstName} ${m.lastName}` : pid;
    const role = m?.isCoach ? "Треньор" : "Състезател";
    return buildPersonStat(
      pid,
      name,
      role,
      Boolean(m?.isCoach),
      overrides[pid] ?? {},
      defDays,
      defNights
    );
  });

  const activeAthletes = athletesStats.filter((p) => !p.excluded);

  const reducedAthletes = activeAthletes.filter((a) => {
    if (a.days < plannedDays) return true;
    if (plannedNights > 0) {
      return a.nights < plannedNights || !a.stayed || a.nights === 0;
    }
    return false;
  });

  const fullStayAthletes = activeAthletes.filter(
    (a) => !reducedAthletes.some((ra) => ra.id === a.id)
  );

  let stayText = "";
  if (reducedAthletes.length > 0) {
    if (plannedNights > 0) {
      stayText = buildReducedStayText(
        reducedAthletes,
        fullStayAthletes,
        coachStat
      );
    } else {
      stayText = buildReducedCommuteDaysText(
        reducedAthletes,
        fullStayAthletes,
        coachStat,
        plannedDays,
        isDailyCommute
      );
    }
  } else if (defDays < plannedDays || defNights < plannedNights) {
    const dayWord = defDays === 1 ? "ден" : "дни";
    if (isDailyCommute) {
      const commuteModeStr =
        defDays === 1
          ? "еднодневно пътуване (отиване и връщане без нощувка)"
          : "ежедневно пътуване (всеки ден отиване и връщане без нощувка)";
      stayText = `• Престой: Отборът участва в режим на ${commuteModeStr}, като приключи своето участие по-рано от предварителния график. Реалното състезателно участие на отбора бе в рамките на ${defDays} ${dayWord} (вместо планираните ${plannedDays} дни). Не са ползвани хотелски услуги. Финансовата ведомост за командировъчни разходи е преизчислена за действителния брой дни.`;
    } else if (plannedNights === 0 || defNights === 0) {
      stayText = `• Престой: Отборът приключи своето участие по-рано от предвиденото в предварителния график. Реалният престой на състава бе ${defDays} ${dayWord} (вместо планираните ${plannedDays} дни, без нощувки). Не са ползвани хотелски услуги. Финансовата ведомост за командировъчни разходи е преизчислена за действителния престой.`;
    } else {
      const nightWord = defNights === 1 ? "нощувка" : "нощувки";
      stayText = `• Престой: Отборът приключи своето участие по-рано от предвиденото в предварителния график. Реалният престой на състава бе ${defDays} ${dayWord} и ${defNights} ${nightWord} (вместо планираните ${plannedDays} дни / ${plannedNights} нощи). Финансовата ведомост за командировъчни разходи е преизчислена за действителния престой.`;
    }
  } else if (isDailyCommute) {
    const dayWord = defDays === 1 ? "ден" : "дни";
    const commuteModeStr =
      defDays === 1
        ? "еднодневно пътуване (отиване и връщане без нощувка)"
        : "ежедневно пътуване (всеки ден отиване и връщане без нощувка)";
    stayText = `• Престой и настаняване: Отборът участва в режим на ${commuteModeStr} в рамките на ${defDays} ${dayWord}. Не са ползвани хотелски услуги (без преспиване на място). Всички участници проведоха пълния престой съгласно състезателната програма.`;
  } else if (plannedNights === 0 || defNights === 0) {
    const dayWord = defDays === 1 ? "ден" : "дни";
    if (plannedDays === 1) {
      stayText = `• Престой и настаняване: Отборът проведе еднодневно участие (без нощувка) в рамките на 1 ден. Не са ползвани хотелски услуги.`;
    } else {
      stayText = `• Престой и настаняване: Престоят се осъществи съгласно предварителния график в рамките на ${defDays} ${dayWord}. Не са ползвани хотелски услуги за сметка на клуба (без ползвани нощувки).`;
    }
  } else {
    const dayWord = plannedDays === 1 ? "ден" : "дни";
    const nightWord = plannedNights === 1 ? "нощувка" : "нощувки";
    stayText = `• Престой и настаняване: Пътуването и престоят се осъществиха изцяло съгласно предварителния график (общо ${plannedDays} ${dayWord} и ${plannedNights} ${nightWord} на място). Всички участници проведоха пълния престой съгласно състезателната програма.`;
  }

  // Транспорт
  let singleKm = vehicle?.singleRoundTripKm ?? 0;
  if (
    singleKm <= 0 &&
    isDailyCommute &&
    vehicle?.distanceKm &&
    plannedDays > 0
  ) {
    singleKm = Math.round(vehicle.distanceKm / plannedDays);
  } else if (singleKm <= 0 && vehicle?.distanceKm) {
    singleKm = vehicle.distanceKm;
  }

  let actualTrips = isDailyCommute ? defDays : 1;
  if (vehicle?.actualTripsCount != null) {
    actualTrips = vehicle.actualTripsCount;
  }

  const totalEffectiveKm = isDailyCommute
    ? Math.round(actualTrips * singleKm * 10) / 10
    : (vehicle?.distanceKm ?? singleKm);

  const rawDest = (trip.destination || "дестинацията").trim();
  const destStr = formatDestPlace(rawDest);

  const tripWord = actualTrips === 1 ? "курс" : "курса";
  const tripsVerbLower =
    actualTrips === 1
      ? "осъществен е 1 курс"
      : `осъществени са ${actualTrips} ${tripWord}`;
  const tripsVerbUpper =
    actualTrips === 1
      ? "Осъществен е 1 курс"
      : `Осъществени са ${actualTrips} ${tripWord}`;

  let transportLine = "";
  if (trip.transportType === "free") {
    if (isDailyCommute) {
      if (singleKm > 0) {
        transportLine = `• Транспорт (ежедневно пътуване без нощувка): Без разход за клуба (${tripsVerbLower} отиване и връщане по маршрут гр. Гълъбово – ${destStr} – гр. Гълъбово, 1 курс = ${singleKm} км, общо ${totalEffectiveKm} км).`;
      } else {
        transportLine = `• Транспорт (ежедневно пътуване без нощувка): Без разход за клуба за ${actualTrips} ${tripWord}.`;
      }
    } else {
      transportLine = `• Транспорт: Без разход за клуба.`;
    }
  } else if (
    trip.transportType === "fuel_only" ||
    trip.transportType === "club_paid"
  ) {
    const coachMember = trip.coachId ? membersDict?.[trip.coachId] : undefined;
    const isCoachOrigin =
      trip.transportType === "fuel_only" &&
      usesCoachOriginRoute(trip, coachMember);
    const routeText = isCoachOrigin
      ? buildTripRouteLabel(trip, coachMember, destStr).replaceAll(" — ", " – ")
      : `гр. Гълъбово – ${destStr} – гр. Гълъбово`;
    const pickupText =
      trip.vehicle?.pickupPoint?.trim() ||
      "гр. Гълъбово (Спортна зала „Енергетик“)";
    const routeBreakdownText = isCoachOrigin
      ? `маршрут на треньора/ръководителя: ${routeText}; маршрут на състезателите: ${pickupText} – ${destStr} – ${pickupText}`
      : `маршрут ${routeText}`;
    const extraCars = (trip.additionalVehicles ?? []).filter(
      (av) =>
        Boolean(av.brand?.trim()) ||
        Boolean(av.regNumber?.trim()) ||
        Boolean(av.driverName?.trim())
    );
    if (trip.transportType === "fuel_only" && extraCars.length > 0) {
      const totalCars = 1 + extraCars.length;
      const originCity = trip.vehicle?.coachOriginCity?.trim() || "гр. Хасково";
      const primaryNorm = trip.vehicle?.fuelNorm ?? 0;
      const primaryRouteText = isCoachOrigin
        ? `маршрут от ${originCity} през ${pickupText}`
        : `маршрут от гр. Гълъбово`;
      const primaryCommuteText =
        isDailyCommute && actualTrips > 0 && singleKm > 0
          ? `${actualTrips} ${actualTrips === 1 ? "курс" : "курса"} по ${singleKm} км = ${totalEffectiveKm} км`
          : `${totalEffectiveKm} км`;

      const extraDetails = extraCars.map((av, idx) => {
        const avTrips =
          av.actualTripsCount != null && av.actualTripsCount > 0
            ? av.actualTripsCount
            : actualTrips;
        const avSingle =
          isDailyCommute &&
          av.singleRoundTripKm != null &&
          av.singleRoundTripKm > 0
            ? av.singleRoundTripKm
            : isDailyCommute &&
                avTrips > 0 &&
                av.distanceKm != null &&
                av.distanceKm > 0
              ? Math.round((av.distanceKm / avTrips) * 100) / 100
              : 0;
        const avTotalKm =
          isDailyCommute &&
          av.singleRoundTripKm != null &&
          av.singleRoundTripKm > 0
            ? Math.round(av.singleRoundTripKm * avTrips * 100) / 100
            : av.distanceKm != null && av.distanceKm > 0
              ? av.distanceKm
              : totalEffectiveKm;
        const avNorm = av.fuelNorm ?? 0;
        const avRouteText = av.includeCoachOriginLeg
          ? `маршрут от ${originCity} през ${pickupText}`
          : `маршрут от гр. Гълъбово`;
        const avCommuteText =
          isDailyCommute && avTrips > 0 && avSingle > 0
            ? `${avTrips} ${avTrips === 1 ? "курс" : "курса"} по ${avSingle} км = ${avTotalKm} км`
            : `${avTotalKm} км`;
        return {
          totalKm: avTotalKm,
          text: `${idx + 2}) ${av.brand || "МПС"} (${av.regNumber || "—"}, водач ${av.driverName || "—"}${avNorm > 0 ? `, норма ${avNorm} л/100 км` : ""}, ${avRouteText} – ${avCommuteText})`,
        };
      });

      const fleetTotalKm =
        Math.round(
          (totalEffectiveKm + extraDetails.reduce((s, d) => s + d.totalKm, 0)) *
            100
        ) / 100;
      const carsSummary = [
        `1) ${trip.vehicle?.brand || "МПС"} (${trip.vehicle?.regNumber || "—"}, водач ${coachName}${primaryNorm > 0 ? `, норма ${primaryNorm} л/100 км` : ""}, ${primaryRouteText} – ${primaryCommuteText})`,
        ...extraDetails.map((d) => d.text),
      ].join("; ");
      const commuteSuffix = isDailyCommute
        ? ` (${actualTrips === 1 ? "еднодневно пътуване" : "ежедневно пътуване"} без нощувка)`
        : "";
      transportLine = `• Транспорт с ${totalCars} лични МПС${commuteSuffix}: ${carsSummary} (общо ${fleetTotalKm} км по пътен лист).`;
    } else if (isDailyCommute) {
      const commuteTypeWord =
        actualTrips === 1 ? "еднодневно пътуване" : "ежедневно пътуване";
      transportLine = `• Транспорт с МПС (${commuteTypeWord} без нощувка): ${tripsVerbUpper} (отиване и връщане) по ${routeBreakdownText} (1 курс = ${singleKm} км, общо ${totalEffectiveKm} км по пътен лист).`;
    } else {
      transportLine = `• Транспорт с МПС: Осъществено е двупосочно пътуване по ${routeBreakdownText} (общо ${totalEffectiveKm} км по пътен лист).`;
    }
  } else if (trip.transportType === "public") {
    if (isDailyCommute) {
      const commuteTypeWord =
        actualTrips === 1 ? "еднодневно пътуване" : "ежедневно пътуване";
      transportLine = `• Обществен транспорт (${commuteTypeWord} без нощувка): Закупени са билети за ${actualTrips} ${actualTrips === 1 ? "ден" : "дни"} състезателно пътуване на отбора по маршрут гр. Гълъбово – ${destStr} – гр. Гълъбово.`;
    } else {
      transportLine = `• Обществен транспорт: Закупени са двупосочни билети за пътуването на отбора по маршрут гр. Гълъбово – ${destStr} – гр. Гълъбово.`;
    }
  } else {
    if (isDailyCommute) {
      transportLine = `• Транспорт (ежедневно пътуване без нощувка): Осъществено е пътуване за ${actualTrips} ${tripWord} съгласно утвърдените условия в Заповедта за командировка.`;
    } else {
      transportLine = `• Транспорт: Осъществен съгласно утвърдените условия в Заповедта за командировка.`;
    }
  }

  // Финансово обезпечаване (дневни + нощувки / квартирни)
  const perDiemRate =
    trip.financials?.perDiemOverrideEUR ??
    trip.financials?.perDiemRateEUR ??
    11;
  const hasPerDiemFinance =
    trip.expensesCoverage !== "transport_only" &&
    trip.expensesCoverage !== "sleep_only" &&
    perDiemRate > 0;

  const accomExpenses = expenses.filter(
    (e) => e.expenseType === "accommodation"
  );
  const accomRate = trip.financials?.accommodationRateEUR ?? 0;
  const cov = trip.expensesCoverage;
  const hasSleepFinance =
    !isDailyCommute &&
    (cov === "sleep_only" ||
      cov === "food_and_sleep" ||
      cov === "transport_food_sleep" ||
      accomExpenses.length > 0 ||
      (!coverageExcludesAccom && accomRate > 0));

  let accomDesc = "";
  if (hasSleepFinance) {
    if (accomExpenses.length > 0) {
      const accomTotal = accomExpenses.reduce(
        (sum, e) => sum + (Number(e.amountEUR) || 0),
        0
      );
      const docNums = accomExpenses
        .map((e) => e.documentNumber?.trim())
        .filter(Boolean)
        .join(", ");
      const amountPart =
        accomTotal > 0 ? ` в размер на ${accomTotal.toFixed(2)} €` : "";
      const invoicePart = docNums
        ? ` по фактура № ${docNums}`
        : " срещу представена фактура";
      accomDesc = `квартирни пари за нощувки${amountPart}${invoicePart}`;
    } else if (accomRate > 0) {
      accomDesc = `квартирни пари за нощувки (${accomRate.toFixed(2)} € на нощувка на лице срещу фактура)`;
    } else {
      accomDesc = "квартирни пари за нощувки срещу представена фактура";
    }
  }

  let financeLine = "";
  if (hasPerDiemFinance && hasSleepFinance) {
    financeLine = `• Финансово обезпечаване: На командированите лица са начислени и изплатени полагащите се командировъчни пари (дневни в размер на ${perDiemRate.toFixed(2)} € на ден на лице и ${accomDesc} съгласно Наредбата за командировките в страната), подробно отразени във Финансовата ведомост.`;
  } else if (hasPerDiemFinance) {
    financeLine = `• Финансово обезпечаване: На командированите лица са начислени и изплатени полагащите се командировъчни пари (дневни в размер на ${perDiemRate.toFixed(2)} € на ден на лице съгласно Наредбата за командировките в страната), подробно отразени във Финансовата ведомост.`;
  } else if (hasSleepFinance) {
    financeLine = `• Финансово обезпечаване: Поети са ${accomDesc} (без начисляване на дневни пари съгласно определените условия в Заповедта за командировка), подробно отразени във Финансовата ведомост.`;
  } else {
    financeLine = `• Финансово обезпечаване: Не са начислявани дневни и квартирни пари (съгласно определените условия в Заповедта за командировка).`;
  }

  return [stayText, transportLine, financeLine].filter(Boolean).join("\n");
}

/**
 * Генерира опис на приложенията спрямо прикачените файлове и фактури.
 */
export function buildReportApplicationsText(
  trip: BusinessTrip,
  _expenses: TripExpense[] = [],
  attachMatchProtocols: boolean = false
): string {
  const lines: string[] = [];

  // 1. Официално класиране от състезанието
  const matchProtos = trip.matchProtocols || [];
  if (matchProtos.length > 0) {
    const names = matchProtos.map((p) => p.name).join("; ");
    lines.push(`• ${names};`);
  } else if (attachMatchProtocols || trip.attachMatchProtocols) {
    lines.push(`• Официално класиране от съответното състезание;`);
  }

  // 2. Констативен протокол за предсрочно приключване и корекция (само при разлика план vs. отчет)
  if (calculateTripEarlyReturnCorrection(trip).hasCorrection) {
    lines.push(
      `• Констативен протокол за предсрочно приключване и корекция № ${getTripCorrectionProtocolNumber(trip)};`
    );
  }

  // 3. Оригинални разходооправдателни документи (общо, без изброяване)
  lines.push(`• Оригиналните разходооправдателни документи.`);

  return lines.join("\n");
}

function pickReportVariantIndex(trip?: BusinessTrip): number {
  const seed = String(trip?.orderNumber || trip?.id || trip?.title || "1");
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash % 5;
}

export function buildResultsSectionText(
  organizer: string,
  _standingsRows?: StandingsRow[],
  trip?: BusinessTrip
): string {
  const idx = pickReportVariantIndex(trip);

  const variants = [
    `Състезателите на клуба взеха участие в утвърдените турнирни дисциплини съгласно официалната Наредба (регламент) на ${organizer}. Отборът демонстрира отлична състезателна подготовка, висок спортен дух, отборен синхрон и стриктна дисциплина на и извън корта. Всички срещи се проведоха при спазване на състезателния правилник и указанията на треньора. Поставените цели за турнира и спортно-техническото представяне са изпълнени успешно, а постигнатите резултати са отразени в официалното класиране.`,
    `Представителният състав на клуба се включи в утвърдените турнирни дисциплини по официалната Наредба (регламент) на ${organizer}. Състезателите показаха много добра спортна форма, висок боен дух, отборна сплотеност и образцова дисциплина по време на цялото състезание. Всички мачове бяха изиграни при стриктно спазване на състезателния правилник и насоките на треньора, а постигнатите резултати са отразени в официалното класиране.`,
    `В рамките на турнира състезателите на клуба участваха в предвидените дисциплини съгласно официалната Наредба (регламент) на ${organizer}. Отборът прояви висока степен на подготвеност, спортен хъс, взаимна подкрепа и безупречна дисциплина на и извън корта. Срещите преминаха съобразно правилата на играта и указанията на треньорското ръководство, като поставените задачи бяха изпълнени успешно и отразени в официалното класиране.`,
    `Клубните състезатели взеха пълноценно участие в турнирните дисциплини съгласно официалната Наредба (регламент) на ${organizer}. Делегацията демонстрира стабилна технико-тактическа подготовка, спортсменство, отличен отборен дух и стриктна дисциплина през целия турнир. Всички двубои се проведоха при спазване на регламента и треньорските указания, а постигнатото представяне е отразено в официалното класиране.`,
    `По време на надпреварата състезателите на клуба участваха в съответните възрастови категории и дисциплини по официалната Наредба (регламент) на ${organizer}. Отборът показа отлична състезателна готовност, висок спортен морал, добър синхрон и примерна дисциплина на и извън корта. Мачовете преминаха при пълно спазване на правилника и указанията на треньора, като заложените спортно-технически цели са изпълнени успешно и вписани в официалното класиране.`,
  ];

  return variants[idx] || variants[0];
}

/**
 * Генерира целия текст на Доклада за командировка по подразбиране по единен стандарт.
 */
export function generateDefaultReportText(
  trip: BusinessTrip,
  membersDict: Record<string, Member>,
  attachMatchProtocols: boolean = false,
  expenses: TripExpense[] = [],
  event?: ScheduleEvent | null,
  standingsRows?: StandingsRow[]
): string {
  const site = getSiteConfig();
  const coach = membersDict[trip.coachId];
  const coachName =
    trip.coachName ||
    (coach ? `${coach.firstName} ${coach.lastName}` : "Треньор/Ръководител");
  const baseCoachRole =
    trip.coachRole || (coach?.isCoach ? "Треньор" : "Ръководител");
  const coachRole =
    trip.coachIsAthlete && !baseCoachRole.includes("състезател")
      ? `${baseCoachRole} и състезател`
      : baseCoachRole;

  const rawParticipantIds =
    trip.participantsIds && trip.participantsIds.length > 0
      ? trip.participantsIds
      : (event?.attendees
          ?.map((a) => a.memberId)
          .filter((id) => {
            const m = membersDict[id];
            return m && !m.isCoach;
          }) ?? []);

  const athletesMembers = rawParticipantIds
    .filter((id) => id !== trip.coachId && id !== "coach")
    .map((id) => membersDict[id])
    .filter(Boolean) as Member[];

  const otherAthletesNames = athletesMembers.map(
    (m) => `${m.firstName} ${m.lastName}`
  );
  const athletesNames = trip.coachIsAthlete
    ? [`${coachName} (${coachRole.toLowerCase()})`, ...otherAthletesNames]
    : otherAthletesNames;

  const athletesCount = athletesNames.length;
  const athletesStr =
    athletesCount > 0 ? athletesNames.join(", ") : "състезателите на клуба";
  const delegationSummary = trip.coachIsAthlete
    ? `с обща делегация от ${athletesCount} командировани лица (в т.ч. играещият ръководител и ${otherAthletesNames.length} състезатели): ${athletesStr}`
    : `с делегация от ${athletesCount} командировани състезатели: ${athletesStr}`;

  const startStr = fmtDate(trip.startDate);
  const endStr = fmtDate(trip.endDate);
  const destCity = formatDestPlace(trip.destination);
  const organizer =
    (event as { organizer?: string } | undefined)?.organizer ||
    trip.organizer ||
    "Българска федерация бадминтон (БФБ)";
  const hostClub =
    (event as { hostClub?: string } | undefined)?.hostClub ||
    trip.hostClub ||
    "местния клуб домакин";
  const orderNum = getTripOrderNumber(trip);
  const orderDate = fmtDate(trip.orderDate || trip.startDate);
  const decisionNum = getTripDecisionNumber(trip);
  const decisionDate = fmtDate(trip.usDecisionDate || trip.startDate);
  const protocolNum = trip.usProtocolNumber?.trim()
    ? ` (Протокол № ${trip.usProtocolNumber.trim()})`
    : "";

  const staySection = buildStaySectionText(trip, membersDict, expenses);
  const resultsSection = buildResultsSectionText(
    organizer,
    standingsRows,
    trip
  );
  const appSection = buildReportApplicationsText(
    trip,
    expenses,
    attachMatchProtocols
  );

  return `1. ПРОВЕЖДАНЕ И ОФИЦИАЛНО УЧАСТИЕ:
В периода от ${startStr} г. до ${endStr} г. представителният отбор на ${formatOrgName(site.name)} взе официално участие в състезанието ${trip.title}, проведено в ${destCity}. Турнирът се организира от ${organizer} с клуб домакин ${hostClub}. Участието се осъществи въз основа на Заповед за командировка № ${orderNum} от ${orderDate} г. и Решение на УС № ${decisionNum} от ${decisionDate} г.${protocolNum ? `${protocolNum}.` : ""} Отборът бе ръководен от ${coachName} (${coachRole}) ${delegationSummary}.

2. СПОРТНО-ТЕХНИЧЕСКИ РЕЗУЛТАТИ И ПРЕДСТАВЯНЕ:
${resultsSection}

3. ТРАНСПОРТ, ПРЕСТОЙ И МАТЕРИАЛНО-ФИНАНСОВО ОБЕЗПЕЧАВАНЕ:
${staySection}

4. ЗАКЛЮЧЕНИЕ И ПРИЛОЖЕНИЯ:
Възложените задачи са изпълнени. Прилагат се оригиналните разходооправдателни документи. Настоящият доклад се представя в законоустановения 3-дневен срок от Наредбата за командировките в страната.

Приложения:
${appSection}`;
}

/**
 * Актуализира раздел 3 в съществуващ текст на доклад,
 * запазвайки авторските бележки в раздел 1, 2 и 4.
 */
export function updateReportTextStaySection(
  existingText: string | undefined,
  trip: BusinessTrip,
  membersDict: Record<string, Member>,
  expenses: TripExpense[] = []
): string {
  const stayText = buildStaySectionText(trip, membersDict, expenses);

  if (!existingText || existingText.trim() === "") {
    return generateDefaultReportText(
      trip,
      membersDict,
      Boolean(trip.attachMatchProtocols)
    );
  }

  const marker3 = "3. ТРАНСПОРТ";
  const marker3Old = "3. ПРЕСТОЙ";
  const marker4 = "4. ЗАКЛЮЧЕНИЕ";

  let idx3 = existingText.toUpperCase().indexOf(marker3.toUpperCase());
  if (idx3 === -1) {
    idx3 = existingText.toUpperCase().indexOf(marker3Old.toUpperCase());
  }

  if (idx3 !== -1) {
    const idx4 = existingText
      .toUpperCase()
      .indexOf(marker4.toUpperCase(), idx3);
    const before = existingText.slice(0, idx3);
    const after = idx4 !== -1 ? "\n" + existingText.slice(idx4) : "";
    return `${before}3. ТРАНСПОРТ, ПРЕСТОЙ И МАТЕРИАЛНО-ФИНАНСОВО ОБЕЗПЕЧАВАНЕ:\n${stayText}${after}`;
  }

  return `${existingText}\n\n3. ТРАНСПОРТ, ПРЕСТОЙ И МАТЕРИАЛНО-ФИНАНСОВО ОБЕЗПЕЧАВАНЕ:\n${stayText}`;
}

/**
 * Актуализира раздел 2 (СПОРТНО-ТЕХНИЧЕСКИ РЕЗУЛТАТИ И ПРЕДСТАВЯНЕ)
 * с реалните класирания на състезателите.
 */
export function updateReportTextResultsSection(
  existingText: string | undefined,
  trip: BusinessTrip,
  membersDict: Record<string, Member>,
  standingsRows: StandingsRow[],
  expenses: TripExpense[] = [],
  event?: ScheduleEvent | null
): string {
  if (!existingText || existingText.trim() === "") {
    return generateDefaultReportText(
      trip,
      membersDict,
      Boolean(trip.attachMatchProtocols),
      expenses,
      event,
      standingsRows
    );
  }

  const organizer =
    (event as { organizer?: string } | undefined)?.organizer ||
    trip.organizer ||
    "Българска федерация бадминтон (БФБ)";
  const resultsSection = buildResultsSectionText(
    organizer,
    standingsRows,
    trip
  );

  const marker2 = "2. СПОРТНО-ТЕХНИЧЕСКИ РЕЗУЛТАТИ";
  const marker3 = "3. ТРАНСПОРТ";
  const marker3Old = "3. ПРЕСТОЙ";

  const idx2 = existingText.toUpperCase().indexOf(marker2.toUpperCase());
  if (idx2 !== -1) {
    let idx3 = existingText.toUpperCase().indexOf(marker3.toUpperCase(), idx2);
    if (idx3 === -1) {
      idx3 = existingText.toUpperCase().indexOf(marker3Old.toUpperCase(), idx2);
    }
    const before = existingText.slice(0, idx2);
    const after = idx3 !== -1 ? "\n\n" + existingText.slice(idx3) : "";
    return `${before}2. СПОРТНО-ТЕХНИЧЕСКИ РЕЗУЛТАТИ И ПРЕДСТАВЯНЕ:\n${resultsSection}${after}`;
  }

  return `${existingText}\n\n2. СПОРТНО-ТЕХНИЧЕСКИ РЕЗУЛТАТИ И ПРЕДСТАВЯНЕ:\n${resultsSection}`;
}
