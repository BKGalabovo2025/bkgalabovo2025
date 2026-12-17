import { format } from "date-fns";
import { bg } from "date-fns/locale";

import { SiteConfig } from "@/config/sites";
import {
  buildTripRouteDescription,
  formatDestPlace,
} from "@/lib/business-trip-calc";
import {
  getTripDecisionNumber,
  getTripOrderNumber,
  getTripProtocolNumber,
} from "@/lib/business-trip-numbers";
import { BusinessTrip } from "@/types/business-trip.types";
import { Member } from "@/types/member.types";

export interface ProtocolTextOptions {
  meetingDate?: string;
  meetingTime?: string;
  meetingLocation?: string;
  meetingChair?: string;
  meetingSecretary?: string;
  boardMembers?: string;
  protocolNumber?: string;
}

/**
 * Форматира наименованието на юридическото лице/организация съгласно българския правопис.
 * Предотвратява дублирани и неправилно вложени кавички:
 * 'СНЦ "Бадминтон клуб Гълъбово"' -> 'СНЦ „Бадминтон клуб Гълъбово“'
 * 'СНЦ "Бадминтон клуб Гълъбово"', true -> 'СНЦ „БАДМИНТОН КЛУБ ГЪЛЪБОВО“'
 */
export function formatOrgName(name?: string, toUpper = false): string {
  if (!name) return "";
  let clean = name.trim();

  // Премахване на случайни кавички преди СНЦ / Сдружение / СК / БК
  clean = clean.replace(
    /^[„"']+\s*(СНЦ|Сдружение(?:[^„"']*)|СК|БК|ФК)(?=\s|$)/iu,
    "$1"
  );

  // Нормализиране на завършващи двойни/смесени кавички като "" или "“ или “"
  clean = clean.replace(/["“”]{2,}$/, '"');
  clean = clean.replace(/“["“”]+$/g, "“");

  // Замяна на прави кавички "..." с български типографски кавички „...“
  if (clean.includes('"')) {
    clean = clean.replace(/"([^"]+)"/g, "„$1“");
  } else if (!clean.includes("„") && !clean.includes("“")) {
    const match = clean.match(/^(СНЦ|Сдружение(?:[^„"]*)|СК|БК|ФК)\s+(.+)$/i);
    if (match) {
      clean = `${match[1]} „${match[2].trim()}“`;
    } else {
      const inner = clean.replace(/^[„"']+|["'“]+$/g, "").trim();
      clean = `„${inner}“`;
    }
  }

  // Окончателно почистване ако е останала двойна кавичка на края
  clean = clean.replace(/“["“”]+$/g, "“");

  return toUpper ? clean.toUpperCase() : clean;
}

/**
 * Изчиства евентуални дублирани кавички в свободен текст на протокол
 */
/**
 * Определя дали дадено лице е от женски пол въз основа на картотеката или българската граматика.
 * (напр. "Мира Георгиева" -> true, "Невена Георгиева" -> true, "Пламен Михалев" -> false).
 */
export function isFemalePerson(
  name?: string,
  membersDict?: Record<string, Member>
): boolean {
  if (!name) return false;
  const clean = name.trim();

  const parts = clean.split(/\s+/).filter(Boolean);
  const firstName = parts[0]?.toLowerCase() || "";
  const lastName = parts[parts.length - 1]?.toLowerCase() || "";

  // 1. Проверка в картотеката с членове
  if (membersDict) {
    const member = Object.values(membersDict).find(
      (m) =>
        `${m.firstName} ${m.lastName}`.toLowerCase() === clean.toLowerCase() ||
        `${m.lastName} ${m.firstName}`.toLowerCase() === clean.toLowerCase() ||
        firstName === m.firstName.toLowerCase()
    );
    if (member?.gender === "female") return true;
    if (member?.gender === "male") return false;
  }

  // 2. Български ономастични правила:

  // Мъжки имена с традиционно окончание на -а / -я:
  const maleExceptions = new Set([
    "никола",
    "сава",
    "илиа",
    "илия",
    "коста",
    "лука",
    "страхил",
  ]);

  if (maleExceptions.has(firstName)) return false;

  // Фамилии на -ва / -на / -ска са категорично женски
  if (/(?:ва|на|ска|цка)$/iu.test(lastName)) return true;

  // Първи имена на -а или -я (Мира, Мария, Елена, Невена, Десислава...)
  if (/[ая]$/iu.test(firstName)) return true;

  return false;
}

/**
 * Изчиства евентуални дублирани кавички и остарели фрази в свободен текст на протокол
 */
export function cleanProtocolText(
  text?: string,
  isFemale?: boolean,
  clubName?: string
): string {
  if (!text) return "";
  let res = text
    // Оправя „СНЦ "..."“ или „СНЦ „...““ -> СНЦ „...“
    .replace(
      /[„"]\s*(СНЦ|Сдружение(?:[^„"]*)|СК|БК|ФК)\s+[„"]([^"”]+)["”]\s*[“"]/giu,
      "$1 „$2“"
    )
    .replace(
      /[„"]\s*(СНЦ|Сдружение(?:[^„"]*)|СК|БК|ФК)\s+[„"]([^"”]+)["”]/giu,
      "$1 „$2“"
    )
    // Оправя дублирани завършващи кавички като "" или "“ или “"
    .replace(/["“”]{2,}/g, "“");

  // Автоматично коригира стара формулировка за покана, ако е била записана преди
  if (/поканата от БФ Бадминтон/iu.test(res)) {
    const pronoun = isFemale ? "Тя" : "Той";
    res = res
      .replace(
        /(?:Той|Тя)\s+запозна членовете с поканата от БФ Бадминтон,\s*графика на състезанието/giu,
        `${pronoun} запозна присъстващите с провеждането на предстоящото състезание съгласно официалната Наредба (регламент) на БФ Бадминтон`
      )
      .replace(
        /поканата от БФ Бадминтон,\s*графика на състезанието/giu,
        "официалната Наредба (регламент) на БФ Бадминтон"
      );
  }

  // Премахване на цитиране на конкретни членове от ЗЮЛНЦ в кворума
  res = res.replace(
    /съгласно чл\.\s*\d+\s*от ЗЮЛНЦ и разпоредбите на Устава/giu,
    "съгласно Устава на сдружението"
  );

  // Граматическо съгласуване по род за председателя
  if (isFemale) {
    res = res.replace(/\bТой запозна\b/gu, "Тя запозна");
    res = res.replace(
      /бе определен\s+([^\n,]+)(?=,\s*а за протоколчик)/gu,
      "бе определена $1"
    );
  }

  // Замяна на "клубния отбор" с името на клуба при т. 1 от решението
  res = res.replace(
    /Одобрява участието на клубния отбор в/giu,
    `Одобрява участието на ${formatOrgName(clubName || "Бадминтон клуб Гълъбово")} в`
  );

  // Премахване на вписване в протоколна книга от стари/съществуващи записи
  res = res.replace(/\s*и се вписва в протоколната книга на клуба\.?/giu, ".");

  return res;
}

export function formatProtocolDate(dateStr?: string): string {
  if (!dateStr) return "—";
  const clean = dateStr.replace(/\s*г\.?$/u, "").trim();
  const ddmmyyyy = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(clean);
  if (ddmmyyyy) {
    const [, d, m, y] = ddmmyyyy;
    return `${d.padStart(2, "0")}.${m.padStart(2, "0")}.${y}`;
  }
  try {
    return format(new Date(clean), "dd.MM.yyyy", { locale: bg });
  } catch {
    return clean;
  }
}

export const STANDARD_BOARD_MEMBERS = [
  {
    id: "mira",
    name: "Мира Георгиева",
    role: "Председател на Управителния съвет",
    line: "1. Мира Георгиева - Председател на Управителния съвет",
  },
  {
    id: "nevena",
    name: "Невена Георгиева",
    role: "Член на Управителния съвет",
    line: "2. Невена Георгиева - Член на Управителния съвет",
  },
  {
    id: "nasko",
    name: "Наско Маджаров",
    role: "Член на Управителния съвет",
    line: "3. Наско Маджаров - Член на Управителния съвет",
  },
] as const;

export const DEFAULT_BOARD_MEMBERS_TEXT = `1. Мира Георгиева - Председател на Управителния съвет
2. Невена Георгиева - Член на Управителния съвет
3. Наско Маджаров - Член на Управителния съвет`;

export function toggleMemberInText(
  currentText: string,
  member: (typeof STANDARD_BOARD_MEMBERS)[number]
): string {
  const lines = currentText
    ? currentText
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
    : [];

  const exists = lines.some((l) =>
    l.toLowerCase().includes(member.name.toLowerCase())
  );

  let updatedLines: string[];
  if (exists) {
    updatedLines = lines.filter(
      (l) => !l.toLowerCase().includes(member.name.toLowerCase())
    );
  } else {
    updatedLines = [...lines, member.line];
  }

  return updatedLines
    .map((line, idx) => {
      const stripped = line.replace(/^\d+[\.\)]\s*/, "");
      return `${idx + 1}. ${stripped}`;
    })
    .join("\n");
}

/**
 * Генерира стандартния пълен текст на протокола от заседание на УС.
 * Позволява пълно редактиране в диалога за протоколи.
 */
export function generateDefaultProtocolText(
  trip: BusinessTrip,
  site: SiteConfig,
  membersDict: Record<string, Member>,
  options?: ProtocolTextOptions
): string {
  const coach = membersDict[trip.coachId];
  const coachName =
    trip.coachName ||
    (coach ? `${coach.firstName} ${coach.lastName}` : "неопределен");

  const effectiveTripParticipantIds =
    trip.participantsIds && trip.participantsIds.length > 0
      ? trip.participantsIds
      : [];

  const filteredParticipantIds = effectiveTripParticipantIds.filter(
    (id) => id !== trip.coachId && id !== "coach"
  );

  const partMembers = filteredParticipantIds
    .map((id) => membersDict[id])
    .filter(Boolean) as Member[];

  const otherPlayers = partMembers
    .filter((m) => !m.isCoach)
    .map((m) => `${m.firstName} ${m.lastName}`);

  const playersList = trip.coachIsAthlete
    ? [`${coachName} (ръководител и състезател)`, ...otherPlayers].join(", ")
    : otherPlayers.join(", ") || "представителни състезатели на клуба";

  const hasCoach = Boolean(coach || trip.coachName?.trim());
  const totalPeople = (hasCoach ? 1 : 0) + otherPlayers.length;
  const countStr =
    totalPeople > 0
      ? `${totalPeople} ${totalPeople === 1 ? "човек" : "души"}`
      : "клубна делегация";

  const destCity = formatDestPlace(trip.destination);
  const startFmt = formatProtocolDate(trip.startDate);
  const endFmt = formatProtocolDate(trip.endDate);
  const periodStr =
    trip.startDate === trip.endDate || startFmt === endFmt
      ? `${startFmt} г.`
      : `${startFmt} г. — ${endFmt} г.`;

  const orderNum = getTripOrderNumber(trip);
  const decisionNum = getTripDecisionNumber(trip);
  const protocolNum =
    options?.protocolNumber?.trim() || getTripProtocolNumber(trip);

  const decisionDateFmt = formatProtocolDate(
    options?.meetingDate ||
      trip.usDecisionDate ||
      trip.orderDate ||
      trip.startDate
  );
  const meetingTime = options?.meetingTime || trip.usMeetingTime || "18:00 ч.";
  const meetingLocation =
    options?.meetingLocation ||
    trip.usMeetingLocation ||
    "гр. Гълъбово, в седалището на сдружението";

  const mol = site.contact.mol || "М. Георгиева";
  const chair = options?.meetingChair || trip.usMeetingChair || mol;
  const secretary =
    options?.meetingSecretary || trip.usMeetingSecretary || "член на УС";

  const isChairFemale = isFemalePerson(chair, membersDict);
  const chairPronoun = isChairFemale ? "Тя" : "Той";
  const chairDetermined = isChairFemale ? "определена" : "определен";

  const defaultBoardMembers =
    secretary &&
    secretary.toLowerCase() !== "член на ус" &&
    secretary.toLowerCase() !== "невена георгиева"
      ? `1. ${chair} — Председател на Управителния съвет\n2. ${secretary} — Член на Управителния съвет\n3. Наско Маджаров — Член на Управителния съвет`
      : DEFAULT_BOARD_MEMBERS_TEXT;
  const boardMembers =
    options?.boardMembers || trip.usBoardMembers || defaultBoardMembers;

  const notesText = trip.usDecisionNotes?.trim()
    ? `\n5. ${trip.usDecisionNotes.trim()}`
    : "";

  const calendarOrg = trip.organizer?.trim() || "БФ Бадминтон";
  const routeDescription = buildTripRouteDescription(trip, coach);

  const isCoachFemale = isFemalePerson(coachName, membersDict);
  const coachAthleteRoleNote = trip.coachIsAthlete
    ? isCoachFemale
      ? " (в качеството ѝ на състезател)"
      : " (в качеството му на състезател)"
    : "";
  const activeExtras = (trip.additionalVehicles ?? []).filter(
    (av) =>
      Boolean(av.brand?.trim()) ||
      Boolean(av.regNumber?.trim()) ||
      Boolean(av.driverName?.trim())
  );
  const fuelLegalClause =
    trip.transportType === "fuel_only"
      ? activeExtras.length > 0
        ? ` (включително ползване на ${1 + activeExtras.length} лични МПС: ${[
            `1) ${trip.vehicle?.brand || "МПС"} (${trip.vehicle?.regNumber || "—"}, водач ${coachName})`,
            ...activeExtras.map(
              (av, idx) =>
                `${idx + 2}) ${av.brand || "МПС"} (${av.regNumber || "—"}, водач ${av.driverName || "допълнителен водач"})`
            ),
          ].join("; ")}, по официални разходни норми)`
        : " (включително ползване на лично МПС по официални разходни норми)"
      : "";

  const periodSentenceEnd = periodStr.endsWith(".")
    ? periodStr
    : `${periodStr}.`;

  const cov = trip.expensesCoverage;
  const isDailyCommute = trip.vehicle?.commuteMode === "daily_commute";
  const isFreeTransport =
    trip.transportType === "free" ||
    cov === "food_only" ||
    cov === "sleep_only" ||
    cov === "food_and_sleep";
  const coversTransport = !isFreeTransport;
  const coversPerDiem = cov !== "transport_only" && cov !== "sleep_only";
  const coversSleep =
    !isDailyCommute &&
    (cov === "sleep_only" ||
      cov === "food_and_sleep" ||
      cov === "transport_food_sleep" ||
      (!cov && (trip.financials?.accommodationRateEUR ?? 0) > 0));
  const coversEntryFee = Boolean(trip.financials?.hasEntryFee);

  const coveredParts: string[] = [];
  if (coversTransport) coveredParts.push("пътни разходи");
  if (coversPerDiem) coveredParts.push("дневни пари");
  if (coversSleep) coveredParts.push("квартирни пари");
  if (coversEntryFee) coveredParts.push("такса за участие");
  if (coveredParts.length === 0) coveredParts.push("състезателно участие");

  const excludedParts: string[] = [];
  if (!coversTransport) excludedParts.push("транспортът е без разход за клуба");
  if (!coversPerDiem) excludedParts.push("дневни пари не се изплащат");
  if (!coversSleep) {
    excludedParts.push(
      isDailyCommute
        ? "еднодневно пътуване без нощувка"
        : "нощувки не се поемат от клуба"
    );
  }

  const coveredText = coveredParts.join(", ");
  const excludedSuffix =
    excludedParts.length > 0 ? ` (${excludedParts.join("; ")})` : "";

  return cleanProtocolText(
    `Днес, ${decisionDateFmt} г., в ${meetingLocation}, в ${meetingTime} се проведе заседание на Управителния съвет на ${formatOrgName(site.name)}.

ПРИСЪСТВАТ ЧЛЕНОВЕТЕ НА УПРАВИТЕЛНИЯ СЪВЕТ:
${boardMembers}

Председателят констатира, че е налице необходимият съгласно Устава на сдружението кворум. Заседанието е законно конституирано и може да взема валидни решения. За водещ заседанието бе ${chairDetermined} ${chair}, а за протоколчик — ${secretary}.

ДНЕВЕН РЕД:
Точка 1: Обсъждане и вземане на решение за официално участие на представителния клубен отбор в състезание съгласно официалната Наредба (регламент) на ${calendarOrg}: ${trip.title} (${destCity}, период ${periodStr}), утвърждаване на клубна делегация и финансово обезпечаване на разходите.

ПО ТОЧКА 1 ОТ ДНЕВНИЯ РЕД:
Думата бе дадена на Председателя на УС ${chair}. ${chairPronoun} запозна присъстващите с предстоящото участие на клуба в състезанието съгласно официалната Наредба (регламент) на ${calendarOrg} — ${trip.title}, провеждащо се в ${destCity} в периода ${periodSentenceEnd} ${chairPronoun} представи информацията за турнира и предложи клубна делегация в общ брой от ${countStr} (Ръководител/Треньор: ${coachName} и състезатели: ${playersList}). Направена бе финансова план-сметка за ${coveredText} съгласно Наредбата за командировките в страната (НКС).

След проведени обсъждания и разисквания, заседанието пристъпи към гласуване.
Резултат от гласуването: „ЗА“ — единодушно (100%), „ПРОТИВ“ — няма, „ВЪЗДЪРЖАЛИ СЕ“ — няма.

ВЪЗ ОСНОВА НА РЕЗУЛТАТИТЕ ОТ ГЛАСУВАНЕТО, УПРАВИТЕЛНИЯТ СЪВЕТ ПРИЕ СЛЕДНОТО РЕШЕНИЕ № ${decisionNum}:
1. Одобрява участието на ${formatOrgName(site.shortName)} в ${trip.title} (${destCity}) в периода ${periodSentenceEnd}
2. Утвърждава поименния състав на делегацията с ръководител ${coachName}${coachAthleteRoleNote}.
3. Одобрява финансовото обезпечаване (${coveredText}) съгласно НКС${fuelLegalClause} и бюджета на клуба${excludedSuffix}.${routeDescription ? ` ${routeDescription}` : ""}
4. Възлага на Председателя на УС да издаде Заповед за командировка № ${orderNum} и окомплектова счетоводното досие на състезанието.${notesText}

Поради изчерпване на дневния ред заседанието на Управителния съвет бе закрито. Настоящият протокол № ${protocolNum} се съставя в удостоверение на взетите решения.`,
    isChairFemale,
    site.shortName
  );
}

/**
 * Извлича имената на членовете на УС от текста на кворума (usBoardMembers).
 * Премахва номерация (1., 2.), булети (-, •), длъжности (— Член на УС...) и бележки в скоби.
 * Филтрира общи формулировки (напр. "Членове на Управителния съвет...") и председателя,
 * тъй като председателят се подписва отделно в полето "ПРЕДСЕДАТЕЛ НА ЗАСЕДАНИЕТО".
 */
export function extractBoardMembers(
  boardMembersText?: string,
  chairName?: string
): string[] {
  if (!boardMembersText || !boardMembersText.trim()) return [];
  const lines = boardMembersText
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const cleanChair = chairName ? chairName.trim().toLowerCase() : "";
  const members: string[] = [];

  for (const line of lines) {
    // Премахва водеща номерация или булети: "1.", "2)", "•", "-" и т.н.
    const withoutNum = line.replace(/^[\s\d\.\)\-–—•*]+/u, "").trim();
    if (!withoutNum) continue;

    // Игнорираме служебни и общи редове, които не съдържат конкретно лице
    if (/^членове\s+на\s+управителния/iu.test(withoutNum)) continue;
    if (/^управителен\s+съвет/iu.test(withoutNum)) continue;
    if (/^присъстват/iu.test(withoutNum)) continue;

    // Взимаме името преди тире (—, –, -), двоеточие, запетая или отваряща скоба
    const nameMatch = withoutNum.match(/^([^—–\-–:,\(\n]+)/u);
    let rawName = (nameMatch ? nameMatch[1] : withoutNum).trim();

    // Изчистваме обръщения и титли
    rawName = rawName
      .replace(/^(?:г-н|г-жа|инж\.|д-р)\s+/iu, "")
      .replace(/\s+(?:член|председател).*$/iu, "")
      .trim();

    if (!rawName || rawName.length < 3) continue;
    if (/^членове\b/iu.test(rawName)) continue;

    // Ако името съвпада с председателя, го пропускаме (председателят е в отделна колона)
    if (cleanChair && rawName.toLowerCase() === cleanChair) continue;

    if (!members.includes(rawName)) {
      members.push(rawName);
    }
  }

  return members;
}
