"use server";
import "server-only";

import { ensureAdminWithSite } from "@/lib/auth-utils";
import { getAdminDb } from "@/lib/firebase-admin";
import type {
  AnnualReportData,
  CompetitionMedal,
  DemonstrationEvent,
  MonthTrainingStat,
  OrganizedTournament,
  SportsCampInfo,
  TripRankingStatus,
} from "@/types/annual-report.types";
import type { BusinessTrip } from "@/types/business-trip.types";
import type { Member, ScheduleEvent } from "@/types/index";
import type { StandingsRow } from "@/types/standings-report.types";

type MedalPlaceOrNull = CompetitionMedal["place"] | null;

const BULGARIAN_MONTHS = [
  "Януари",
  "Февруари",
  "Март",
  "Април",
  "Май",
  "Юни",
  "Юли",
  "Август",
  "Септември",
  "Октомври",
  "Ноември",
  "Декември",
];

const RTF_SKIP_DESTINATIONS = new Set([
  "fonttbl",
  "colortbl",
  "stylesheet",
  "info",
  "pict",
  "header",
  "headerl",
  "headerr",
  "headerf",
  "footer",
  "footerl",
  "footerr",
  "footerf",
  "listtable",
  "listoverridetable",
  "rsidtbl",
  "generator",
  "themedata",
  "colorschememapping",
  "latentstyles",
  "datastore",
  "fldinst",
  "object",
  "private",
]);

/**
 * Декодира RTF файл (windows-1251) към чист четим текст за извличане на класирания.
 */
function parseRtfToPlainText(rtf: string): string {
  if (!rtf) return "";
  let cp1251: TextDecoder | null = null;
  try {
    cp1251 = new TextDecoder("windows-1251");
  } catch {
    cp1251 = null;
  }
  const decodeByte = (b: number) =>
    cp1251 ? cp1251.decode(new Uint8Array([b])) : String.fromCharCode(b);

  type State = { uc: number; skip: boolean };
  const stack: State[] = [];
  let state: State = { uc: 1, skip: false };
  let pendingSkip = 0;
  let out = "";
  const emit = (s: string) => {
    if (!state.skip) out += s;
  };

  const n = rtf.length;
  let i = 0;
  let groupStart = false;

  while (i < n) {
    const ch = rtf[i];

    if (ch === "{") {
      stack.push({ ...state });
      groupStart = true;
      i++;
      continue;
    }
    if (ch === "}") {
      state = stack.pop() ?? { uc: 1, skip: false };
      groupStart = false;
      i++;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      i++;
      continue;
    }

    if (ch === "\\") {
      const next = rtf[i + 1];
      const wasGroupStart = groupStart;
      groupStart = false;

      if (next === "\\" || next === "{" || next === "}") {
        if (pendingSkip > 0) pendingSkip--;
        else emit(next);
        i += 2;
        continue;
      }
      if (next === "*") {
        if (wasGroupStart) state.skip = true;
        i += 2;
        continue;
      }
      if (next === "'") {
        const hex = rtf.substr(i + 2, 2);
        const byte = parseInt(hex, 16);
        i += 4;
        if (pendingSkip > 0) {
          pendingSkip--;
        } else if (!Number.isNaN(byte)) {
          emit(decodeByte(byte));
        }
        continue;
      }
      if (next === "~") {
        emit("\u00a0");
        i += 2;
        continue;
      }
      if (next === "-" || next === "_") {
        emit(next === "_" ? "-" : "");
        i += 2;
        continue;
      }
      if (next && /[a-zA-Z]/.test(next)) {
        let j = i + 1;
        while (j < n && /[a-zA-Z]/.test(rtf[j])) j++;
        const word = rtf.slice(i + 1, j);
        let param: number | null = null;
        const m = /^-?\d+/.exec(rtf.slice(j, j + 12));
        if (m) {
          param = parseInt(m[0], 10);
          j += m[0].length;
        }
        if (rtf[j] === " ") j++;
        i = j;

        if (wasGroupStart && RTF_SKIP_DESTINATIONS.has(word)) {
          state.skip = true;
          continue;
        }

        switch (word) {
          case "uc":
            state.uc = param ?? 1;
            break;
          case "u":
            if (param !== null) {
              let code = param;
              if (code < 0) code += 65536;
              emit(String.fromCharCode(code));
              pendingSkip = state.uc;
            }
            break;
          case "par":
          case "line":
          case "sect":
          case "page":
            emit("\n");
            break;
          case "tab":
            emit("    ");
            break;
          case "cell":
          case "nestcell":
            emit(" | ");
            break;
          case "row":
          case "nestrow":
            emit("\n");
            break;
          case "emdash":
            emit("—");
            break;
          case "endash":
            emit("–");
            break;
          case "bullet":
            emit("•");
            break;
        }
        continue;
      }

      i += 2;
      continue;
    }

    groupStart = false;
    if (pendingSkip > 0) {
      pendingSkip--;
    } else {
      emit(ch);
    }
    i++;
  }

  return out
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/g, "").replace(/(?:\s*\|\s*)+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Помощна функция за надеждно парсване на дати от Firestore:
 * поддържа Timestamp objects, { _seconds }, ISO стрингове и числа.
 */
function parseFirestoreDate(val: unknown): Date | null {
  if (!val) return null;
  if (typeof val === "object") {
    // Firestore Timestamp with toDate() method
    if (
      "toDate" in val &&
      typeof (val as { toDate: () => Date }).toDate === "function"
    ) {
      try {
        return (val as { toDate: () => Date }).toDate();
      } catch {
        // ignore
      }
    }
    // Serialized Timestamp object with _seconds or seconds
    const secObj = val as { _seconds?: number; seconds?: number };
    if (typeof secObj._seconds === "number") {
      return new Date(secObj._seconds * 1000);
    }
    if (typeof secObj.seconds === "number") {
      return new Date(secObj.seconds * 1000);
    }
  }
  if (typeof val === "string" || typeof val === "number") {
    const d = new Date(val);
    if (!isNaN(d.getTime())) return d;
  }
  return null;
}

/**
 * Проверява дали дадено събитие или турнир е организиран от БК Гълъбово:
 * Златно правило: когато турнирът е в Гълъбово / спортна зала "Енергетик"
 * или изрично е посочен клубът като организатор/домакин.
 */
function isOrganizedByGalabovo(
  title: string = "",
  location: string = "",
  venue: string = "",
  description: string = "",
  organizer: string = ""
): boolean {
  const corpus =
    `${title} ${location} ${venue} ${description} ${organizer}`.toLowerCase();
  return (
    corpus.includes("гълъбово") ||
    corpus.includes("енергетик") ||
    corpus.includes("зала енергетик") ||
    corpus.includes("бк гълъбово") ||
    corpus.includes("бадминтон клуб гълъбово")
  );
}

/**
 * Извлича бинарното съдържание на качен файл от Firestore chunks или base64.
 */
async function loadUploadedFileBuffer(
  url: string,
  siteId: string
): Promise<Buffer | null> {
  try {
    const fileIdMatch = /fileId=([^&]+)/.exec(url);
    if (!fileIdMatch) return null;
    const fileId = fileIdMatch[1];
    const siteIdMatch = /siteId=([^&]+)/.exec(url);
    const targetSiteId = siteIdMatch ? siteIdMatch[1] : siteId;

    const adminDb = getAdminDb();
    let snap = await adminDb
      .collection("sites")
      .doc(targetSiteId)
      .collection("uploaded_files")
      .doc(fileId)
      .get();

    if (!snap.exists && targetSiteId !== "bkgalabovo") {
      snap = await adminDb
        .collection("sites")
        .doc("bkgalabovo")
        .collection("uploaded_files")
        .doc(fileId)
        .get();
    }
    if (!snap.exists && targetSiteId !== "default") {
      snap = await adminDb
        .collection("sites")
        .doc("default")
        .collection("uploaded_files")
        .doc(fileId)
        .get();
    }
    if (!snap.exists) return null;

    const data = snap.data();
    if (!data) return null;

    if (data.chunksCount && Number(data.chunksCount) > 0) {
      const chunksSnap = await snap.ref
        .collection("chunks")
        .orderBy("index", "asc")
        .get();
      const buffers = chunksSnap.docs.map((d) =>
        Buffer.from(d.data().data || "", "base64")
      );
      return Buffer.concat(buffers);
    }
    if (data.data) {
      return Buffer.from(data.data, "base64");
    }
    return null;
  } catch (err) {
    console.warn("Failed to load uploaded file buffer for ranking:", err);
    return null;
  }
}

type TournamentLevel = "zonal" | "state" | "national" | "international";

/**
 * Парсва текста от протокол и извлича класиранията и медалистите
 * единствено за състезатели с клубна принадлежност „Бадминтон клуб Гълъбово” / „БК Гълъбово” / „Galabovo”.
 */
function extractMedalsFromProtocolText(
  rawText: string,
  trip: {
    id: string;
    eventId?: string;
    title: string;
    startDate?: string;
    tournamentType: TournamentLevel;
  },
  protocolFileName: string,
  protocolFileUrl?: string
): CompetitionMedal[] {
  const medals: CompetitionMedal[] = [];
  const lines = rawText.split("\n");
  let currentCategory = "Общо";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const lineLower = line.toLowerCase();

    // Засичане на заглавие на дисциплина / категория
    if (
      lineLower.includes("единично") ||
      lineLower.includes("двойки") ||
      lineLower.includes("смесени") ||
      line === "МЕ" ||
      line === "ЖЕ" ||
      line === "МД" ||
      line === "ЖД" ||
      line === "СмД" ||
      line.startsWith("Players") ||
      line.startsWith("Master") ||
      line.startsWith("BS") ||
      line.startsWith("GS") ||
      line.startsWith("GD") ||
      line.startsWith("XD") ||
      line.startsWith("Hobby")
    ) {
      currentCategory = line;
      continue;
    }

    // Търсим съвпадение единствено за Бадминтон клуб Гълъбово
    const isGalabovoLine =
      line.includes("Гълъбово") ||
      line.includes("Galabovo") ||
      line.includes("БК Гълъбово");

    if (isGalabovoLine) {
      let placeStr = "";
      let athleteLine = line;
      let partnerLine = "";

      const pMatch = line.match(/^(\d+(?:\/\d+)?)\s+(.*)/);
      if (pMatch) {
        placeStr = pMatch[1];
        athleteLine = pMatch[2];
        // Ако е двойкова дисциплина, следващият ред може да е състезателят партньор
        if (i + 1 < lines.length) {
          const nextLine = lines[i + 1].trim();
          if (nextLine && !nextLine.match(/^(\d+(?:\/\d+)?)\s+/)) {
            partnerLine = nextLine;
          }
        }
      } else {
        // Ако редът с Гълъбово е вторият ред на двойка (партньор)
        if (i > 0) {
          const prevLine = lines[i - 1].trim();
          const prevPMatch = prevLine.match(/^(\d+(?:\/\d+)?)\s+(.*)/);
          if (prevPMatch) {
            placeStr = prevPMatch[1];
            partnerLine = prevPMatch[2];
            athleteLine = line;
          }
        }
      }

      let numericPlace: MedalPlaceOrNull = null;
      if (placeStr === "1") numericPlace = 1;
      else if (placeStr === "2") numericPlace = 2;
      else if (placeStr === "3") numericPlace = 3;
      else if (placeStr === "3/4") numericPlace = 4; // Бронзов медал / полуфинал

      if (numericPlace !== null) {
        // Почистваме името на състезателя от клубната принадлежност
        const cleanAthlete = athleteLine
          .replace(/БК\s*Гълъбово/gi, "")
          .replace(/Бадминтон\s*клуб\s*Гълъбово/gi, "")
          .replace(/Galabovo/gi, "")
          .trim();

        const cleanPartner = partnerLine
          ? partnerLine
              .replace(/БК\s*Гълъбово/gi, "")
              .replace(/Бадминтон\s*клуб\s*Гълъбово/gi, "")
              .replace(/Galabovo/gi, "")
              .trim()
          : undefined;

        let disciplineType: "singles" | "doubles" | "mixed" = "singles";
        const catLower = currentCategory.toLowerCase();
        if (
          catLower.includes("смесени") ||
          catLower.includes("mxd") ||
          catLower === "смд" ||
          catLower.includes("xd")
        ) {
          disciplineType = "mixed";
        } else if (
          catLower.includes("двойки") ||
          catLower.includes("md") ||
          catLower.includes("wd") ||
          catLower === "мд" ||
          catLower === "жд" ||
          catLower.includes("gd")
        ) {
          disciplineType = "doubles";
        }

        // Извличане на възрастова група
        let ageGroup = "Всички";
        if (catLower.includes("под 11") || catLower.includes("u11"))
          ageGroup = "под 11 г.";
        else if (catLower.includes("под 13") || catLower.includes("u13"))
          ageGroup = "под 13 г.";
        else if (catLower.includes("под 15") || catLower.includes("u15"))
          ageGroup = "под 15 г.";
        else if (catLower.includes("под 17") || catLower.includes("u17"))
          ageGroup = "под 17 г.";
        else if (catLower.includes("под 19") || catLower.includes("u19"))
          ageGroup = "под 19 г.";
        else if (
          catLower.includes("мъже") ||
          catLower.includes("жени") ||
          catLower.startsWith("ме") ||
          catLower.startsWith("же") ||
          catLower.startsWith("мд") ||
          catLower.startsWith("жд") ||
          catLower.startsWith("смд")
        )
          ageGroup = "мъже и жени";
        else if (catLower.includes("master")) ageGroup = "ветерани / майстори";

        const medalId = `${trip.id}_${cleanAthlete.replace(/\s+/g, "_")}_${placeStr}_${disciplineType}`;

        const exists = medals.some((m) => m.id === medalId);
        if (!exists && cleanAthlete) {
          medals.push({
            id: medalId,
            tripId: trip.id,
            ...(trip.eventId ? { eventId: trip.eventId } : {}),
            tournamentName: trip.title,
            tournamentType: trip.tournamentType,
            date: (trip.startDate || "").split("T")[0],
            athleteName: cleanAthlete,
            partnerName: cleanPartner,
            category: disciplineType,
            ageGroup,
            place: numericPlace,
            placementText: placeStr,
            sourceAttachmentName: protocolFileName,
            ...(protocolFileUrl
              ? { sourceAttachmentUrl: protocolFileUrl }
              : {}),
            notes: currentCategory,
          });
        }
      }
    }
  }

  return medals;
}

/**
 * Извлича 100% реален годишен отчет за избраната година
 * директно от базата данни и качените протоколи.
 */
const ANNUAL_REPORT_SCHEMA_VERSION = 3;

export async function getAnnualReportAction(
  year: number = 2026,
  coachId?: string,
  siteId: string = "bkgalabovo",
  forceRescan: boolean = false
): Promise<{ success: boolean; data?: AnnualReportData; error?: string }> {
  try {
    const cleanSiteId = siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const adminDb = getAdminDb();
    const docKey = `${cleanSiteId}_${year}_${coachId || "default"}`;

    // 1. Проверяваме дали вече има записан отчет в annual_reports
    const savedDoc = await adminDb
      .collection("annual_reports")
      .doc(docKey)
      .get();
    const savedData = savedDoc.exists
      ? (savedDoc.data() as AnnualReportData)
      : null;

    if (
      !forceRescan &&
      savedData &&
      savedData.schemaVersion === ANNUAL_REPORT_SCHEMA_VERSION &&
      savedData.updatedAt
    ) {
      // Лека проверка само по 3 последни документа (3 четения вместо хиляди)
      const [latestEventRes, latestTripRes, latestAttendanceRes] =
        await Promise.allSettled([
          adminDb
            .collection("events")
            .orderBy("updatedAt", "desc")
            .limit(1)
            .get(),
          adminDb
            .collection("business_trips")
            .orderBy("updatedAt", "desc")
            .limit(1)
            .get(),
          adminDb
            .collection("training_attendance")
            .orderBy("createdAt", "desc")
            .limit(1)
            .get(),
        ]);

      const timestamps: string[] = [];
      if (
        latestEventRes.status === "fulfilled" &&
        !latestEventRes.value.empty
      ) {
        const ts = latestEventRes.value.docs[0].data()?.updatedAt;
        if (typeof ts === "string") timestamps.push(ts);
      }
      if (latestTripRes.status === "fulfilled" && !latestTripRes.value.empty) {
        const ts = latestTripRes.value.docs[0].data()?.updatedAt;
        if (typeof ts === "string") timestamps.push(ts);
      }
      if (
        latestAttendanceRes.status === "fulfilled" &&
        !latestAttendanceRes.value.empty
      ) {
        const ts = latestAttendanceRes.value.docs[0].data()?.createdAt;
        if (typeof ts === "string") timestamps.push(ts);
      }

      const latestSourceAt = timestamps.sort().pop();
      if (!latestSourceAt || latestSourceAt <= savedData.updatedAt) {
        return { success: true, data: { ...savedData, id: savedDoc.id } };
      }
    }

    // 2. Извличаме релевантните колекции с лимит и изолация по siteId (ако е зададен)
    const scopeQuery = (colName: string, limitCount: number) => {
      const base = adminDb.collection(colName);
      return cleanSiteId
        ? base.where("siteId", "==", cleanSiteId).limit(limitCount)
        : base.limit(limitCount);
    };

    const [
      eventsSnap,
      tripsSnap,
      tournamentsSnap,
      membersSnap,
      plannerSessionsSnap,
      attendanceSnap,
    ] = await Promise.all([
      scopeQuery("events", 5000).get(),
      scopeQuery("business_trips", 2000).get(),
      scopeQuery("tournaments", 1000).get(),
      scopeQuery("members", 2000).get(),
      scopeQuery("planner_sessions", 2000).get(),
      scopeQuery("training_attendance", 5000).get(),
    ]);

    // Картотека на членовете (състезатели и треньори)
    const membersMap = new Map<string, Member>();
    membersSnap.docs.forEach((doc) => {
      membersMap.set(doc.id, { id: doc.id, ...doc.data() } as Member);
    });

    // -------------------------------------------------------------
    // РАЗДЕЛ 1: ТРЕНИРОВКИ - Динамично броене по месеци от календара
    // Проверява events (type: "training" | "trening"), planner_sessions и training_attendance
    // -------------------------------------------------------------
    const monthlyCounts = new Array(12).fill(0);
    const countedSessionKeys = new Set<string>();
    const countedEventIds = new Set<string>();
    let freeTrainingsCount = 0;

    // 1A. Тренировъчни събития от календарната колекция events
    eventsSnap.docs.forEach((d) => {
      const ev = d.data() as ScheduleEvent;
      if (ev.isCancelled) return;
      const dObj = parseFirestoreDate(ev.startDate);
      if (!dObj || dObj.getFullYear() !== year) return;

      const typeLower = (ev.type || "").toLowerCase();
      const titleLower = (ev.title || "").toLowerCase();
      const descLower = (ev.description || "").toLowerCase();
      const isTraining =
        typeLower === "training" ||
        typeLower === "trening" ||
        titleLower.includes("тренировк") ||
        titleLower.includes("занимание");

      if (isTraining) {
        countedEventIds.add(d.id);
        const dateKey = `${dObj.getFullYear()}-${dObj.getMonth()}-${dObj.getDate()}_${ev.title || d.id}`;
        if (!countedSessionKeys.has(dateKey)) {
          countedSessionKeys.add(dateKey);
          const m = dObj.getMonth();
          if (m >= 0 && m < 12) {
            monthlyCounts[m]++;
          }
          const isFree =
            titleLower.includes("безплатн") ||
            descLower.includes("безплатн") ||
            typeLower.includes("free") ||
            Boolean((ev as { isFree?: boolean }).isFree);
          if (isFree) {
            freeTrainingsCount++;
          }
        }
      }
    });

    // 1B. Тренировъчни сесии от планера (planner_sessions)
    plannerSessionsSnap.docs.forEach((d) => {
      const sess = d.data() as {
        date?: string;
        createdAt?: string;
        mode?: string;
        title?: string;
        scheduleEventId?: string;
      };
      if (sess.scheduleEventId && countedEventIds.has(sess.scheduleEventId)) {
        return;
      }
      const dObj = parseFirestoreDate(sess.date || sess.createdAt);
      if (!dObj || dObj.getFullYear() !== year) return;

      const dateKey = `${dObj.getFullYear()}-${dObj.getMonth()}-${dObj.getDate()}_${sess.title || d.id}`;
      if (!countedSessionKeys.has(dateKey)) {
        countedSessionKeys.add(dateKey);
        const m = dObj.getMonth();
        if (m >= 0 && m < 12) {
          monthlyCounts[m]++;
        }
      }
    });

    // 1C. Присъствени форми (training_attendance) за допълване на месеци без дублиране
    const emptyMonths = new Set<number>(
      monthlyCounts
        .map((count, idx) => (count === 0 ? idx : -1))
        .filter((idx) => idx !== -1)
    );
    attendanceSnap.docs.forEach((d) => {
      const att = d.data() as {
        date?: unknown;
        trainingDate?: unknown;
        createdAt?: unknown;
        sessionId?: string;
      };
      const dObj = parseFirestoreDate(
        att.date || att.trainingDate || att.createdAt
      );
      if (!dObj || dObj.getFullYear() !== year) return;

      const m = dObj.getMonth();
      if (m >= 0 && m < 12 && emptyMonths.has(m)) {
        const dateKey = `${dObj.getFullYear()}-${dObj.getMonth()}-${dObj.getDate()}`;
        if (!countedSessionKeys.has(dateKey)) {
          countedSessionKeys.add(dateKey);
          monthlyCounts[m]++;
        }
      }
    });

    const monthlyStats: MonthTrainingStat[] = BULGARIAN_MONTHS.map(
      (name, idx) => ({
        month: idx + 1,
        monthName: name,
        conductedCount: monthlyCounts[idx],
      })
    );
    const totalTrainings = monthlyStats.reduce(
      (sum, m) => sum + m.conductedCount,
      0
    );

    // -------------------------------------------------------------
    // РАЗДЕЛ 3: СЪСТЕЗАНИЯ, ОРГАНИЗИРАНИ ОТ БК ГЪЛЪБОВО
    // Правило: провеждани в зала "Енергетик" / Гълъбово или с организатор БК Гълъбово
    // -------------------------------------------------------------
    const organizedWithSort: Array<{
      sortMs: number;
      item: OrganizedTournament;
    }> = [];

    const formatCleanBgDate = (dObj: Date): string =>
      dObj
        .toLocaleDateString("bg-BG", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
        })
        .replace(/\s*г\.?\s*$/i, "") + " г.";

    const translateCategoriesBg = (cats?: string[]): string => {
      if (!cats || cats.length === 0) return "";
      const map: Record<string, string> = {
        singles: "Единично",
        doubles: "Двойки",
        mixed: "Смесени двойки",
        mixed_doubles: "Смесени двойки",
        team: "Отборно",
      };
      return cats
        .map((c) => map[c.trim().toLowerCase()] || c.trim())
        .filter(Boolean)
        .join(", ");
    };

    // Търсене в tournaments с коректно парсване на Firestore Timestamp
    tournamentsSnap.docs.forEach((d) => {
      const t = d.data() as {
        title?: string;
        location?: string;
        venue?: string;
        description?: string;
        organizer?: string;
        startDate?: unknown;
        endDate?: unknown;
        date?: unknown;
        createdAt?: unknown;
        ageCategory?: string;
        categories?: string[];
      };
      const dObj = parseFirestoreDate(t.startDate || t.date || t.createdAt);
      if (!dObj || dObj.getFullYear() !== year) return;

      if (
        isOrganizedByGalabovo(
          t.title,
          t.location,
          t.venue,
          t.description,
          t.organizer
        )
      ) {
        const mIdx = dObj.getMonth();
        const monthName = BULGARIAN_MONTHS[mIdx] || "Месец";
        const titleLower = (t.title || "").toLowerCase();
        organizedWithSort.push({
          sortMs: dObj.getTime(),
          item: {
            id: d.id,
            title: (t.title || "Турнир по бадминтон").trim(),
            month: monthName,
            dateRange: formatCleanBgDate(dObj),
            location: t.location || 'Спортна зала "Енергетик" град Гълъбово',
            ageGroups:
              t.ageCategory ||
              translateCategoriesBg(t.categories) ||
              "Всички възрастови групи",
            type: titleLower.includes("национал")
              ? "national"
              : titleLower.includes("колед")
                ? "thematic"
                : "internal",
          },
        });
      }
    });

    // Търсене в events (турнири в календара)
    eventsSnap.docs.forEach((d) => {
      const ev = d.data() as ScheduleEvent;
      const dObj = parseFirestoreDate(ev.startDate);
      if (!dObj || dObj.getFullYear() !== year) return;

      const typeLower = (ev.type || "").toLowerCase();
      const titleLower = (ev.title || "").toLowerCase();
      const isCompetition =
        typeLower === "competition" ||
        titleLower.includes("турнир") ||
        titleLower.includes("първенство") ||
        titleLower.includes("верига");

      if (
        isCompetition &&
        isOrganizedByGalabovo(
          ev.title,
          ev.location,
          "",
          ev.description || "",
          ""
        )
      ) {
        const alreadyAdded = organizedWithSort.some(
          (entry) =>
            entry.item.title.toLowerCase() === ev.title.trim().toLowerCase()
        );
        if (!alreadyAdded) {
          const mIdx = dObj.getMonth();
          const monthName = BULGARIAN_MONTHS[mIdx] || "Месец";
          organizedWithSort.push({
            sortMs: dObj.getTime(),
            item: {
              id: ev.id,
              title: ev.title.trim(),
              month: monthName,
              dateRange: formatCleanBgDate(dObj),
              location: ev.location || 'Спортна зала "Енергетик" град Гълъбово',
              ageGroups: "Деца, подрастващи и любители",
              type: titleLower.includes("национал")
                ? "national"
                : titleLower.includes("колед")
                  ? "thematic"
                  : "internal",
            },
          });
        }
      }
    });

    const dynamicOrganizedTournaments: OrganizedTournament[] = organizedWithSort
      .sort((a, b) => a.sortMs - b.sortMs)
      .map((e) => e.item);

    // -------------------------------------------------------------
    // РАЗДЕЛ 4: ЛЕТЕН СПОРТЕН ЛАГЕР - Динамично от календара и планера
    // -------------------------------------------------------------
    let dynamicCamp: SportsCampInfo | null = null;

    eventsSnap.docs.forEach((d) => {
      const ev = d.data() as ScheduleEvent;
      const dObj = parseFirestoreDate(ev.startDate);
      if (!dObj || dObj.getFullYear() !== year) return;

      const typeLower = (ev.type || "").toLowerCase();
      const titleLower = (ev.title || "").toLowerCase();

      if (typeLower === "camp" || titleLower.includes("лагер")) {
        const startFormatted = dObj.toLocaleDateString("bg-BG", {
          day: "2-digit",
          month: "2-digit",
        });
        const endObj = parseFirestoreDate(ev.endDate);
        const endFormatted = endObj
          ? endObj.toLocaleDateString("bg-BG", {
              day: "2-digit",
              month: "2-digit",
            })
          : "";
        const dateRange = endFormatted
          ? `${startFormatted} – ${endFormatted}.${year} г.`
          : `${startFormatted}.${year} г.`;

        // Извличаме реалните лагерни тренировъчни сесии от планера (campId == ev.id или mode == "camp")
        const campPlannerSessions = plannerSessionsSnap.docs
          .map((sDoc) => ({
            id: sDoc.id,
            ...(sDoc.data() as {
              campId?: string;
              mode?: string;
              date?: string;
              startTime?: string;
              endTime?: string;
              title?: string;
              location?: string;
              totalKids?: number;
              isCancelled?: boolean;
              cancelledReason?: string;
              focus?: string;
              blocks?: Array<{
                phase?: string;
                targetDuration?: number;
                items?: Array<{
                  exercise?: { name?: string; category?: string };
                  rotations?: Array<{
                    exercise?: { name?: string; category?: string };
                  }>;
                }>;
              }>;
            }),
          }))
          .filter((sData) => sData.campId === ev.id || sData.mode === "camp");

        const parseMinutes = (hhmm?: string): number | null => {
          if (!hhmm || !hhmm.includes(":")) return null;
          const [h, m] = hhmm.split(":").map(Number);
          if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
          return h * 60 + m;
        };

        const mapLocationBg = (loc?: string): string => {
          const l = (loc || "").trim().toLowerCase();
          if (l === "stadium") return "стадион";
          if (l === "beach") return "плаж";
          if (l === "hall") return "спортна зала";
          if (l === "base" || l === "база") return "база";
          if (l === "outdoor" || l === "outside") return "открито";
          return loc?.trim() || "база";
        };

        const completedSessions = campPlannerSessions
          .filter((s) => !s.isCancelled)
          .sort((a, b) =>
            `${a.date || ""} ${a.startTime || ""}`.localeCompare(
              `${b.date || ""} ${b.startTime || ""}`
            )
          );
        const cancelledSessions = campPlannerSessions.filter((s) =>
          Boolean(s.isCancelled)
        );

        const realSessionsCount =
          campPlannerSessions.length > 0
            ? completedSessions.length
            : (ev.campSessions || []).filter((cs) => cs.type === "training")
                .length;

        // Брой участници
        const kidsCounts = completedSessions
          .map((s) => Number(s.totalKids) || 0)
          .filter((n) => n > 0);
        let realParticipantsCount =
          kidsCounts.length > 0 ? Math.max(...kidsCounts) : 0;
        if (realParticipantsCount === 0) {
          realParticipantsCount =
            (ev.attendees && ev.attendees.length) ||
            (ev.attendeeMemberIds && ev.attendeeMemberIds.length) ||
            0;
        }

        // Обща продължителност и разпределение по локации
        let totalMinutes = 0;
        const locCounts = new Map<string, number>();
        for (const s of completedSessions) {
          const locBg = mapLocationBg(s.location);
          locCounts.set(locBg, (locCounts.get(locBg) || 0) + 1);
          const sm = parseMinutes(s.startTime);
          const em = parseMinutes(s.endTime);
          if (sm !== null && em !== null && em > sm) {
            totalMinutes += em - sm;
          } else if (Array.isArray(s.blocks)) {
            totalMinutes += s.blocks.reduce(
              (acc, b) => acc + (Number(b.targetDuration) || 0),
              0
            );
          }
        }

        // Анализираме реалните теми, локации и упражнения от планера
        let hasTestSession = false;
        let hasTheoryContent = false;
        let hasCrossOrEndurance = false;
        let hasOfpOrStrength = false;
        let hasBeachTraining = false;
        let hasStadiumTraining = false;
        let hasSpeedOrAgility = false;
        let totalExercisesCount = 0;

        for (const s of completedSessions) {
          const titleStr = (s.title || "").toLowerCase();
          const focusStr = (s.focus || "").toLowerCase();
          const locStr = (s.location || "").toLowerCase();
          if (locStr === "beach") hasBeachTraining = true;
          if (locStr === "stadium") hasStadiumTraining = true;
          if (titleStr.includes("тест") || focusStr.includes("тест")) {
            hasTestSession = true;
          }
          if (titleStr.includes("теор") || focusStr.includes("теор")) {
            hasTheoryContent = true;
          }
          if (
            titleStr.includes("крос") ||
            focusStr.includes("издръж") ||
            titleStr.includes("издръж")
          ) {
            hasCrossOrEndurance = true;
          }
          if (
            titleStr.includes("офп") ||
            focusStr.includes("офп") ||
            focusStr.includes("сил") ||
            titleStr.includes("сил")
          ) {
            hasOfpOrStrength = true;
          }
          if (Array.isArray(s.blocks)) {
            for (const b of s.blocks) {
              for (const item of b.items || []) {
                const exList = [
                  ...(item.exercise ? [item.exercise] : []),
                  ...(item.rotations || [])
                    .map((r) => r.exercise)
                    .filter(Boolean),
                ];
                for (const ex of exList) {
                  totalExercisesCount++;
                  const exText =
                    `${ex?.name || ""} ${ex?.category || ""}`.toLowerCase();
                  if (
                    exText.includes("теор") ||
                    exText.includes("правил") ||
                    exText.includes("такт")
                  ) {
                    hasTheoryContent = true;
                  }
                  if (
                    exText.includes("тест") ||
                    exText.includes("нормат") ||
                    exText.includes("контрол")
                  ) {
                    hasTestSession = true;
                  }
                  if (
                    exText.includes("крос") ||
                    exText.includes("издръж") ||
                    exText.includes("аероб")
                  ) {
                    hasCrossOrEndurance = true;
                  }
                  if (
                    exText.includes("офп") ||
                    exText.includes("сил") ||
                    exText.includes("корем") ||
                    exText.includes("лицев") ||
                    exText.includes("клек") ||
                    exText.includes("скок") ||
                    exText.includes("планк")
                  ) {
                    hasOfpOrStrength = true;
                  }
                  if (
                    exText.includes("бърз") ||
                    exText.includes("коорд") ||
                    exText.includes("ловкост") ||
                    exText.includes("крак") ||
                    exText.includes("спринт") ||
                    exText.includes("реакц")
                  ) {
                    hasSpeedOrAgility = true;
                  }
                }
              }
            }
          }
        }

        // Съдържателен треньорски профил на развитите качества и ефекта от тестовете
        const campFocusAreas: string[] = [];
        if (completedSessions.length > 0) {
          if (hasCrossOrEndurance || hasBeachTraining) {
            campFocusAreas.push(
              `Аеробна и специална издръжливост: ${
                hasBeachTraining
                  ? "кросове и натоварвания на пясъчна настилка за изграждане на дихателен капацитет, устойчивост на долните крайници и издръжливост в дълги разигравания."
                  : "бягания и интервални серии за повишаване на издръжливостта при продължително състезателно натоварване."
              }`
            );
          }
          if (hasOfpOrStrength) {
            campFocusAreas.push(
              "Сила, ОФП и експлозивност: серийни упражнения за развитие на общата физическа основа, стабилността на кор-мускулатурата и стартовата експлозивност, необходими за силови удари и безопасни приземявания."
            );
          }
          if (hasSpeedOrAgility || hasStadiumTraining) {
            campFocusAreas.push(
              "Бързина, координация и ловкост: тренировки на стадион и открита база за подобряване на работата с крака, бързата смяна на посоката, баланса и скоростта на реакция."
            );
          }
          if (hasTestSession || hasTheoryContent) {
            campFocusAreas.push(
              `Диагностика, тестове и спортна грамотност: ${
                hasTestSession
                  ? "провеждане на входящ тест за обективна оценка на стартовото физическо и техническо ниво на всеки състезател, проследяване на индивидуалния напредък и прецизно дозиране на натоварванията"
                  : ""
              }${hasTestSession && hasTheoryContent ? "; " : ""}${
                hasTheoryContent
                  ? "усвояване на базови тактически, правилови и методически познания по бадминтон за по-осъзната състезателна игра."
                  : "."
              }`
            );
          }
          if (totalMinutes > 0) {
            const hrs = Math.floor(totalMinutes / 60);
            const mins = totalMinutes % 60;
            const locStr = Array.from(locCounts.entries())
              .map(([loc, count]) => `${loc}: ${count}`)
              .join(", ");
            campFocusAreas.push(
              `Тренировъчен обем: ${hrs} ч.${mins > 0 ? ` ${mins} мин.` : ""} в ${completedSessions.length} проведени занимания${locStr ? ` (${locStr})` : ""}${totalExercisesCount > 0 ? ` · ${totalExercisesCount} планирани упражнения` : ""}.`
            );
          }
        } else {
          campFocusAreas.push(
            "Бързина и Експлозивност: Чрез специфични упражнения за работа с крака и реакции.",
            "Издръжливост: За повишаване на устойчивостта при продължителни мачове и натоварване.",
            "Ловкост и Координация: За прецизност и бърза смяна на посоката в корта."
          );
        }

        const formatShortDate = (iso?: string): string => {
          if (!iso) return "";
          const day = iso.split("T")[0];
          const parts = day.split("-");
          if (parts.length !== 3) return day;
          return `${parts[2]}.${parts[1]}`;
        };

        const sessionLines = completedSessions.map((s) => {
          const dLabel = formatShortDate(s.date);
          const timeLabel =
            s.startTime && s.endTime
              ? `${s.startTime}–${s.endTime}`
              : s.startTime || "";
          const locBg = mapLocationBg(s.location);
          const kidsLabel =
            Number(s.totalKids) > 0 ? `, ${s.totalKids} съст.` : "";
          const meta = [timeLabel, locBg].filter(Boolean).join(", ");
          return `• ${dLabel}${meta ? ` (${meta})` : ""} — ${(s.title || "Тренировъчно занимание").trim()}${kidsLabel}`;
        });

        const totalHrs = Math.floor(totalMinutes / 60);
        const remMins = totalMinutes % 60;
        const durationText =
          totalMinutes > 0
            ? ` с обща продължителност ${totalHrs} ч.${remMins > 0 ? ` ${remMins} мин.` : ""}`
            : "";

        const locationText =
          locCounts.size > 0
            ? ` (${Array.from(locCounts.entries())
                .map(([l, c]) => `${l}: ${c}`)
                .join(", ")})`
            : "";

        const attractionsCount = (ev.campSessions || []).filter((cs) => {
          const t = String(cs.type || "");
          return t === "attraction" || t === "leisure";
        }).length;

        const cancelledNote =
          cancelledSessions.length > 0
            ? `\nОтменени занимания (${cancelledSessions.length}): ${cancelledSessions
                .map((s) => {
                  const d = formatShortDate(s.date);
                  const r = s.cancelledReason ? ` (${s.cancelledReason})` : "";
                  return `${d} — ${(s.title || "Занимание").trim()}${r}`;
                })
                .join("; ")}.`
            : "";

        // Разширен аналитичен параграф за ефекта от подготовката
        const qualitySentences: string[] = [];
        const developedQualities: string[] = [];
        if (hasCrossOrEndurance || hasBeachTraining) {
          developedQualities.push("аеробната и специалната издръжливост");
        }
        if (hasOfpOrStrength) {
          developedQualities.push(
            "общата физическа подготовка, силовата устойчивост и експлозивността"
          );
        }
        if (hasSpeedOrAgility || hasStadiumTraining) {
          developedQualities.push("бързината, координацията и ловкостта");
        }
        if (developedQualities.length > 0) {
          const joined =
            developedQualities.length === 1
              ? developedQualities[0]
              : `${developedQualities.slice(0, -1).join(", ")} и ${developedQualities[developedQualities.length - 1]}`;
          qualitySentences.push(
            `Чрез целенасоченото редуване на натоварвания${hasBeachTraining && hasStadiumTraining ? " на пясък и стадион" : ""} лагерът разви ${joined}, изграждайки солидна функционална база за предстоящия състезателен сезон.`
          );
        }
        if (hasTestSession || hasTheoryContent) {
          qualitySentences.push(
            `${
              hasTestSession
                ? "Проведените тестове установиха обективното изходно ниво на всеки състезател, дадоха ясна база за сравнение на индивидуалния прогрес и позволиха прецизно дозиране на тренировъчните натоварвания."
                : ""
            }${hasTestSession && hasTheoryContent ? " " : ""}${
              hasTheoryContent
                ? "Теоретичната и методическата подготовка надгради спортната грамотност на децата, тактическото мислене и разбирането на правилата на бадминтона."
                : ""
            }`
          );
        }
        if (attractionsCount > 0) {
          qualitySentences.push(
            `Балансът с ${attractionsCount} възстановителни и екипни занимания подпомогна психическото разтоварване, дисциплината и сплотеността на отбора.`
          );
        }

        // Основни цели, които клубът гони с лагера (съобразени с реалните занимания)
        const campGoals: string[] = [
          "изграждане на устойчива физическа и функционална база за предстоящия състезателен сезон",
        ];
        if (hasTestSession || hasTheoryContent) {
          campGoals.push(
            "обективна диагностика на стартовото ниво на състезателите и надграждане на спортната грамотност чрез тестове и методическа подготовка"
          );
        }
        if (hasOfpOrStrength || hasSpeedOrAgility || hasCrossOrEndurance) {
          campGoals.push(
            "хармонично развитие на водещите двигателни качества, превенция на травмите и повишаване на работоспособността"
          );
        }
        if (attractionsCount > 0) {
          campGoals.push(
            "изграждане на самостоятелност, дисциплина, екипен дух и психологическа готовност за състезания"
          );
        }
        const goalsParagraph = `Основни цели на лагера: ${campGoals.map((g) => `• ${g}`).join("\n")}`;

        const campDescription =
          completedSessions.length > 0
            ? [
                `В рамките на лагера в ${ev.location || "ММЦ Приморско"} (${dateRange}) бяха проведени ${completedSessions.length} тренировъчни занимания${durationText}${locationText}${realParticipantsCount > 0 ? ` с участие на до ${realParticipantsCount} състезатели` : ""}.`,
                goalsParagraph,
                qualitySentences.join(" "),
                `Реализирани занимания по график:\n${sessionLines.join("\n")}${cancelledNote}`,
              ]
                .filter(Boolean)
                .join("\n\n")
            : `В рамките на лагера в ${ev.location || "ММЦ Приморско"} (${dateRange}) се осъществиха ${realSessionsCount} интензивни тренировъчни занимания, посветени на цялостната подготовка на състезателите на „Бадминтон клуб Гълъбово”.`;

        dynamicCamp = {
          title: ev.title || `Летен спортно-подготвителен лагер ${year}`,
          dateRange,
          location: ev.location || "ММЦ Приморско",
          facility: ev.location?.includes("Хелиос")
            ? "ММЦ „Хелиос“"
            : ev.location || "ММЦ Приморско",
          sessionsCount: realSessionsCount,
          participantsCount: realParticipantsCount,
          focusAreas: campFocusAreas,
          description: campDescription,
        };
      }
    });

    const finalCamp: SportsCampInfo = dynamicCamp || {
      title: `Спортен лагер ${year}`,
      dateRange: `Няма проведен лагер през ${year} г.`,
      location: "—",
      facility: "—",
      sessionsCount: 0,
      participantsCount: 0,
      focusAreas: [],
      description: `През ${year} година в базата данни няма регистриран спортен лагер.`,
    };

    // -------------------------------------------------------------
    // РАЗДЕЛ 5: ДЕМОНСТРАЦИИ И ОБЩЕСТВЕНИ СЪБИТИЯ - Динамично от базата
    // -------------------------------------------------------------
    const dynamicDemonstrations: DemonstrationEvent[] = [];

    eventsSnap.docs.forEach((d) => {
      const ev = d.data() as ScheduleEvent;
      const dObj = parseFirestoreDate(ev.startDate);
      if (!dObj || dObj.getFullYear() !== year) return;

      const titleLower = (ev.title || "").toLowerCase();
      const descLower = (ev.description || "").toLowerCase();
      const typeLower = (ev.type || "").toLowerCase();

      const isPublicEvent =
        typeLower === "event" ||
        typeLower === "other" ||
        titleLower.includes("демонстраци") ||
        titleLower.includes("be active") ||
        titleLower.includes("европейски ден") ||
        titleLower.includes("ден на спорта") ||
        titleLower.includes("спорт без отпадъци") ||
        titleLower.includes("бъди смел") ||
        titleLower.includes("открит урок") ||
        descLower.includes("демонстраци") ||
        descLower.includes("училище") ||
        descLower.includes("детска градина");

      if (isPublicEvent) {
        const dateFormatted =
          dObj
            .toLocaleDateString("bg-BG", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            })
            .replace(/\s*г\.?\s*$/i, "") + " г.";

        const rawDesc = (ev.description || "").trim();
        const partnerLabel =
          ev.location || "Община Гълъбово / Партньорско училище";

        const buildDemoNarrative = (
          title: string,
          location: string,
          source: string
        ): string => {
          const lower = source.toLowerCase();
          if (!source) {
            return `„Бадминтон клуб Гълъбово“ проведе открито демонстративно събитие в ${location}, насочено към популяризирането на бадминтона и насърчаването на активния начин на живот сред децата и младежите.`;
          }

          const highlights: string[] = [];
          if (lower.includes("загряв") || lower.includes("открив")) {
            highlights.push(
              "динамично откриване с обща разгрявка и запознаване с основните правила на играта"
            );
          }
          if (
            lower.includes("отборн") ||
            lower.includes("щафет") ||
            lower.includes("снайпер") ||
            lower.includes("ловкост")
          ) {
            highlights.push(
              "отборни състезателни игри за бързина, баланс и ловкост, които въвлякоха учениците в дух на спортсменство"
            );
          }
          if (lower.includes("свободн") && lower.includes("корт")) {
            highlights.push(
              "практически занимания на корта с треньора на клуба и преподавателите"
            );
          }
          if (
            lower.includes("сервиз") ||
            lower.includes("предизвикателств") ||
            lower.includes("шоу")
          ) {
            highlights.push(
              "демонстративен шоу-мач и атрактивни предизвикателства за точен сервиз"
            );
          }
          if (lower.includes("награжд")) {
            highlights.push(
              "тържествено награждаване на най-активните участници"
            );
          }

          if (highlights.length >= 2) {
            const head = highlights.slice(0, -1).join(", ");
            const tail = highlights[highlights.length - 1];
            const prep = /^[вф]/i.test(location.trim()) ? "във" : "в";
            const voucherSentence =
              lower.includes("ваучер") ||
              title.toLowerCase().includes("be active")
                ? " В края на събитието на всички деца бяха раздадени ваучери за безплатни тренировки в спортната зала, с цел да се насърчи редовното им участие в спортния процес."
                : "";
            return `В рамките на инициативата „${title}“ ${prep} ${location} „Бадминтон клуб Гълъбово“ превърна спортния ден в истински празник за учениците. Програмата обедини ${head} и ${tail}, като показа достъпността, динамиката и отборния дух на бадминтона.${voucherSentence}`;
          }

          // Общ интелигентен преразказ, ако описанието има нестандартни елементи
          const clean = source.replace(/\s+/g, " ").trim();
          return `В рамките на „${title}“ (${location}) клубът представи бадминтона пред местната общност и подрастващите чрез практическа и ангажираща програма: ${clean.charAt(0).toLowerCase()}${clean.slice(1)}${clean.endsWith(".") ? "" : "."}`;
        };

        dynamicDemonstrations.push({
          id: ev.id,
          title: ev.title,
          date: dateFormatted,
          partner: partnerLabel,
          participants:
            (ev.attendees &&
              ev.attendees
                .map((a) => a.name)
                .filter(Boolean)
                .join(", ")) ||
            "Ученици и младежи",
          description: buildDemoNarrative(ev.title, partnerLabel, rawDesc),
        });
      }
    });

    // -------------------------------------------------------------
    // РАЗДЕЛ 6: АНАЛИЗ НА РЕЗУЛТАТИТЕ (МЕДАЛИ И СЪСТЕЗАНИЯ)
    // Сканиране на ВСИЧКИ командировки и самостоятелни състезания от графика
    // -------------------------------------------------------------
    const detectedMedals: CompetitionMedal[] = [];
    const tripsStatusList: TripRankingStatus[] = [];
    const linkedEventIds = new Set<string>();

    const eventsById = new Map<string, ScheduleEvent>();
    eventsSnap.docs.forEach((d) => {
      eventsById.set(d.id, {
        id: d.id,
        ...(d.data() as Omit<ScheduleEvent, "id">),
      });
    });

    const classifyTournamentType = (title: string): TournamentLevel => {
      const titleLower = (title || "").toLowerCase();
      const withoutAgeOrGroup = titleLower
        .replace(/\bu\s*-?\s*\d{1,2}\b/gi, " ")
        .replace(/\b[ab]\b/gi, " ");
      const isLatinOnlyTitle =
        !/[а-яё]/i.test(withoutAgeOrGroup) &&
        /[a-z]{3,}/i.test(withoutAgeOrGroup);

      if (
        isLatinOnlyTitle ||
        titleLower.includes("международ") ||
        titleLower.includes("international") ||
        titleLower.includes("kasabyan") ||
        titleLower.includes("open") ||
        titleLower.includes("european") ||
        titleLower.includes("balkan") ||
        titleLower.includes("grand prix")
      ) {
        return "international";
      }
      if (
        titleLower.includes("национална верига") ||
        titleLower.includes("млади таланти") ||
        titleLower.includes("национален турнир") ||
        /(^|[\s:„"'-])нв([\s:„"'-]|$)/i.test(titleLower)
      ) {
        return "national";
      }
      if (
        titleLower.includes("зоналн") ||
        /(^|[\s:„"'-])зона([\s:„"'-]|$)/i.test(titleLower)
      ) {
        return "zonal";
      }
      if (
        titleLower.includes("държавн") ||
        titleLower.includes("държавен") ||
        titleLower.includes("длп") ||
        titleLower.includes("доп") ||
        titleLower.includes("длш")
      ) {
        return "state";
      }
      return "national";
    };

    const extractRtfProtocolMedals = async (
      protocols: { name: string; url: string }[],
      source: {
        id: string;
        eventId?: string;
        title: string;
        startDate?: string;
        tournamentType: TournamentLevel;
      }
    ): Promise<number> => {
      let count = 0;
      for (const proto of protocols) {
        const protoNameLower = (proto.name || "").toLowerCase();
        if (protoNameLower.endsWith(".rtf")) {
          const buffer = await loadUploadedFileBuffer(proto.url, cleanSiteId);
          if (buffer) {
            let rawRtf = "";
            try {
              rawRtf = new TextDecoder("windows-1251").decode(buffer);
            } catch {
              rawRtf = new TextDecoder("utf-8").decode(buffer);
            }
            const plainText = parseRtfToPlainText(rawRtf);
            const extracted = extractMedalsFromProtocolText(
              plainText,
              source,
              proto.name,
              proto.url
            );

            extracted.forEach((m) => {
              if (!detectedMedals.some((dm) => dm.id === m.id)) {
                detectedMedals.push(m);
                count++;
              }
            });
          }
        }
      }
      return count;
    };

    for (const d of tripsSnap.docs) {
      const trip = { id: d.id, ...(d.data() as BusinessTrip) };
      const dObj = parseFirestoreDate(
        trip.startDate || trip.orderDate || trip.createdAt
      );
      if (!dObj || dObj.getFullYear() !== year) continue;
      if ((trip.siteId || "bkgalabovo") !== cleanSiteId) continue;

      if (trip.eventId) {
        linkedEventIds.add(trip.eventId);
      }
      const linkedEvent = trip.eventId
        ? eventsById.get(trip.eventId)
        : undefined;
      const mergedProtocolsMap = new Map<
        string,
        { name: string; url: string }
      >();
      for (const p of trip.matchProtocols || []) {
        if (p?.url) mergedProtocolsMap.set(p.url, { name: p.name, url: p.url });
      }
      for (const s of linkedEvent?.standingsAttachments || []) {
        if (s?.url && !mergedProtocolsMap.has(s.url)) {
          mergedProtocolsMap.set(s.url, { name: s.name, url: s.url });
        }
      }
      const protocols = Array.from(mergedProtocolsMap.values());
      const hasProtocols = protocols.length > 0;
      const protocolNames = protocols.map((p) => p.name);

      // Имената на участниците от БК Гълъбово
      const participantsNames: string[] = [];
      const seenParticipantIds = new Set<string>();
      if (trip.participantsIds && Array.isArray(trip.participantsIds)) {
        trip.participantsIds.forEach((pid) => {
          seenParticipantIds.add(pid);
          const m = membersMap.get(pid);
          if (m) {
            participantsNames.push(`${m.firstName} ${m.lastName}`.trim());
          }
        });
      }
      if (
        trip.coachIsAthlete &&
        trip.coachId &&
        !seenParticipantIds.has(trip.coachId)
      ) {
        const coachMember = membersMap.get(trip.coachId);
        if (coachMember) {
          participantsNames.unshift(
            `${coachMember.firstName} ${coachMember.lastName}`.trim()
          );
        }
      }

      // Ниво на състезанието
      const tType = classifyTournamentType(trip.title || "");

      // Ако има приложени протоколи, зареждаме и парсваме RTF файловете
      let tripMedalsCount = await extractRtfProtocolMedals(protocols, {
        id: trip.id,
        eventId: trip.eventId,
        title: trip.title,
        startDate: trip.startDate,
        tournamentType: tType,
      });

      // Ако класирането е качено в PDF сканове (образен формат) или е описано в reportText,
      // съпоставяме състезателите от командировката с reportText
      if (trip.reportText && trip.reportText.trim().length > 0) {
        const rLower = trip.reportText.toLowerCase();
        participantsNames.forEach((name) => {
          const nameLower = name.toLowerCase();
          if (rLower.includes(nameLower)) {
            const idx = rLower.indexOf(nameLower);
            const context = rLower.slice(
              Math.max(0, idx - 100),
              Math.min(rLower.length, idx + nameLower.length + 100)
            );

            let place: 1 | 2 | 3 | 4 | null = null;
            if (
              context.includes("1 място") ||
              context.includes("1-во") ||
              context.includes("злато")
            )
              place = 1;
            else if (
              context.includes("2 място") ||
              context.includes("2-ро") ||
              context.includes("сребро")
            )
              place = 2;
            else if (
              context.includes("3 място") ||
              context.includes("3-то") ||
              context.includes("бронз") ||
              context.includes("3-4")
            )
              place = 3;

            if (place) {
              const medalId = `${trip.id}_${name.replace(/\s+/g, "_")}_${place}`;
              if (!detectedMedals.some((m) => m.id === medalId)) {
                detectedMedals.push({
                  id: medalId,
                  tripId: trip.id,
                  ...(trip.eventId ? { eventId: trip.eventId } : {}),
                  tournamentName: trip.title,
                  tournamentType: tType,
                  date: (trip.startDate || "").split("T")[0],
                  athleteName: name,
                  category: "singles",
                  ageGroup: "Всички",
                  place,
                  placementText: String(place),
                  sourceAttachmentName:
                    protocols[0]?.name || "Доклад за командировка",
                  ...(protocols[0]?.url
                    ? { sourceAttachmentUrl: protocols[0].url }
                    : {}),
                  notes: "Отчетено от доклада за командировка",
                });
                tripMedalsCount++;
              }
            }
          }
        });
      }

      tripsStatusList.push({
        tripId: trip.id,
        ...(trip.eventId ? { eventId: trip.eventId } : {}),
        isStandaloneEvent: false,
        title: trip.title,
        destination: trip.destination || "—",
        startDate: trip.startDate || "—",
        endDate: trip.endDate || "—",
        hasRankingUploaded: hasProtocols,
        rankingFilesCount: protocols.length,
        rankingFileNames: protocolNames,
        rankingFiles: protocols,
        reportText: trip.reportText,
        participantsCount: participantsNames.length,
        participantsNames,
        medalsCount: tripMedalsCount,
        tournamentType: tType,
      });
    }

    // 6B. Всички активни състезания от графика (без създадена командировка),
    // за да бъдат описани всички състезания от графика в отчета
    for (const d of eventsSnap.docs) {
      if (linkedEventIds.has(d.id)) continue;
      const ev = d.data() as ScheduleEvent;
      if (ev.type !== "competition") continue;
      if (ev.isCancelled || ev.clubNotParticipating) continue;
      const dObj = parseFirestoreDate(ev.startDate);
      if (!dObj || dObj.getFullYear() !== year) continue;

      const attended = (ev.attendees || []).filter((a) => a.attended);
      const standings = ev.standingsAttachments || [];

      const participantsNames = attended.map((a) => {
        const m = membersMap.get(a.memberId);
        return m ? `${m.firstName} ${m.lastName}`.trim() : a.name;
      });
      const tType = classifyTournamentType(ev.title || "");
      const protocols = standings.map((s) => ({ name: s.name, url: s.url }));

      const eventMedalsCount = await extractRtfProtocolMedals(protocols, {
        id: `event_${d.id}`,
        eventId: d.id,
        title: ev.title,
        startDate: ev.startDate,
        tournamentType: tType,
      });

      tripsStatusList.push({
        tripId: `event_${d.id}`,
        eventId: d.id,
        isStandaloneEvent: true,
        title: ev.title,
        destination: ev.location || "гр. Гълъбово",
        startDate: ev.startDate || "—",
        endDate: ev.endDate || "—",
        hasRankingUploaded: protocols.length > 0,
        rankingFilesCount: protocols.length,
        rankingFileNames: protocols.map((p) => p.name),
        rankingFiles: protocols,
        ...(ev.description ? { reportText: ev.description } : {}),
        participantsCount: participantsNames.length,
        participantsNames,
        medalsCount: eventMedalsCount,
        tournamentType: tType,
      });
    }

    tripsStatusList.sort((a, b) =>
      String(a.startDate || "").localeCompare(String(b.startDate || ""))
    );

    // Запазваме ръчно добавените от треньора медали (id започващо с custom_)
    if (savedData?.medalsAnalysis?.medalsList) {
      for (const customMedal of savedData.medalsAnalysis.medalsList) {
        if (
          customMedal.id?.startsWith("custom_") &&
          !detectedMedals.some((m) => m.id === customMedal.id)
        ) {
          detectedMedals.push(customMedal);
        }
      }
    }

    // Включваме и призовите места (1, 2, 3, 3/4) от модула „Класирания“ (PDF/снимки/Excel/RTF)
    try {
      const standingsDocSnap = await adminDb
        .collection("standings_report_docs")
        .doc(`${cleanSiteId}_${year}`)
        .get();
      if (standingsDocSnap.exists) {
        const sData = standingsDocSnap.data() as {
          extractedByFileId?: Record<string, StandingsRow[]>;
          manualRows?: StandingsRow[];
        };
        const allStandingsRows = [
          ...Object.values(sData.extractedByFileId || {}).flat(),
          ...(sData.manualRows || []),
        ];
        for (const sr of allStandingsRows) {
          const p = (sr.place || "").trim();
          let placeNum: MedalPlaceOrNull = null;
          if (p === "1") placeNum = 1;
          else if (p === "2") placeNum = 2;
          else if (p === "3" || p === "3/4") placeNum = 3;
          if (!placeNum) continue;

          const exists = detectedMedals.some(
            (m) =>
              m.athleteName.toLowerCase() === sr.athleteName.toLowerCase() &&
              m.tournamentName.toLowerCase() ===
                sr.tournamentTitle.toLowerCase() &&
              m.place === placeNum
          );
          if (!exists) {
            const cat: "singles" | "doubles" | "mixed" =
              sr.discipline === "mixed_doubles"
                ? "mixed"
                : sr.discipline === "doubles_men" ||
                    sr.discipline === "doubles_women"
                  ? "doubles"
                  : "singles";
            detectedMedals.push({
              id: `standings_${sr.id}`,
              athleteName: sr.athleteName,
              ...(sr.memberId ? { athleteId: sr.memberId } : {}),
              ...(sr.partnerName ? { partnerName: sr.partnerName } : {}),
              tournamentName: sr.tournamentTitle,
              date: sr.tournamentDate || "",
              tournamentType: classifyTournamentType(sr.tournamentTitle),
              category: cat,
              ...(sr.ageGroup ? { ageGroup: sr.ageGroup } : {}),
              place: placeNum,
              placementText: p,
              ...(sr.sourceFileName
                ? { sourceAttachmentName: sr.sourceFileName }
                : {}),
              ...(sr.sourceFileUrl
                ? { sourceAttachmentUrl: sr.sourceFileUrl }
                : {}),
              ...(sr.tripId ? { tripId: sr.tripId } : {}),
              ...(sr.eventId ? { eventId: sr.eventId } : {}),
            });
          }
        }
      }
    } catch (e) {
      console.warn(
        "Failed to merge standings_report_docs into annual medals:",
        e
      );
    }

    // Канонично премахване на дублирани медали (двойки A/B vs B/A и припокриване между RTF и standings_report_docs)
    const normTournamentKey = (raw: string): string =>
      (raw || "")
        .toLowerCase()
        .replace(/^командировка\s*:\s*/i, "")
        .replace(/[„“"'.,–—-]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    const extractNormalizedAthletes = (m: CompetitionMedal): string[] => {
      const parts = [
        ...(m.athleteName || "").split(/\s*\/\s*/),
        ...(m.partnerName ? (m.partnerName || "").split(/\s*\/\s*/) : []),
      ]
        .map((p) => p.toLowerCase().replace(/\s+/g, " ").trim())
        .filter(Boolean);
      return Array.from(new Set(parts)).sort();
    };

    const medalDetailScore = (m: CompetitionMedal): number =>
      (m.ageGroup && m.ageGroup !== "Обща / Неуточнена" ? 2 : 0) +
      (m.category ? 2 : 0) +
      (m.partnerName ? 1 : 0) +
      (m.athleteId ? 1 : 0) +
      (m.sourceAttachmentName ? 1 : 0);

    const dedupedByKey = new Map<string, CompetitionMedal>();
    for (const m of detectedMedals) {
      const tKey = normTournamentKey(m.tournamentName);
      const athletes = extractNormalizedAthletes(m);
      const pairKey = athletes.join("|");
      const key = `${tKey}::${m.place}::${pairKey}`;
      const existing = dedupedByKey.get(key);
      if (!existing || medalDetailScore(m) > medalDetailScore(existing)) {
        dedupedByKey.set(key, m);
      }
    }

    // Ако от един и същи файл има едновременно двойка (A/B) и неясен запис само с A (без уточнена дисциплина сингъл) за същото място, махаме дубликата
    const allDeduped = Array.from(dedupedByKey.values());
    const finalMedals = allDeduped.filter((m) => {
      const athletes = extractNormalizedAthletes(m);
      if (athletes.length !== 1) return true;
      const isGenericStandingsRow =
        m.id.startsWith("standings_") && !m.partnerName;
      if (!isGenericStandingsRow) return true;
      const tKey = normTournamentKey(m.tournamentName);
      const fileKey = (m.sourceAttachmentName || "").toLowerCase().trim();
      const singleName = athletes[0];
      const shadowedByPair = allDeduped.some((other) => {
        if (other === m) return false;
        if (other.place !== m.place) return false;
        if (normTournamentKey(other.tournamentName) !== tKey) return false;
        const otherFile = (other.sourceAttachmentName || "")
          .toLowerCase()
          .trim();
        if (fileKey && otherFile && fileKey !== otherFile) return false;
        const otherAthletes = extractNormalizedAthletes(other);
        return otherAthletes.length > 1 && otherAthletes.includes(singleName);
      });
      return !shadowedByPair;
    });

    detectedMedals.length = 0;
    detectedMedals.push(...finalMedals);

    // Изчисляване на обобщените статистики за медалистите
    const zonalCount = detectedMedals.filter(
      (m) => m.tournamentType === "zonal"
    ).length;
    const stateCount = detectedMedals.filter(
      (m) => m.tournamentType === "state"
    ).length;
    const nationalCount = detectedMedals.filter(
      (m) => m.tournamentType === "national"
    ).length;
    const internationalCount = detectedMedals.filter(
      (m) => m.tournamentType === "international"
    ).length;
    const totalMedals =
      zonalCount + stateCount + nationalCount + internationalCount;

    const withoutRankingsCount = tripsStatusList.filter(
      (t) => !t.hasRankingUploaded
    ).length;
    const withRankingsCount = tripsStatusList.filter(
      (t) => t.hasRankingUploaded
    ).length;

    const reportData: AnnualReportData = {
      siteId: cleanSiteId,
      year,
      coachId: coachId || "mira_georgieva",
      coachName: "МИРА ГЕОРГИЕВА",
      coachRole: "Треньор по бадминтон",
      organizationName: "„Бадминтон клуб Гълъбово”",

      trainings: {
        monthly: monthlyStats,
        totalCount: totalTrainings,
        description:
          freeTrainingsCount > 0
            ? `През ${year} година „Бадминтон клуб Гълъбово” осигури целогодишен тренировъчен процес за всички възрастови групи – от подрастващи състезатели до любители и ветерани, с общо ${totalTrainings} проведени и надлежно регистрирани занимания (${Math.max(0, totalTrainings - freeTrainingsCount)} редовни тренировки за състезатели на клуба и ${freeTrainingsCount} безплатни отворени тренировки за деца, които не са състезатели на клуба).`
            : `През ${year} година „Бадминтон клуб Гълъбово” осигури целогодишен тренировъчен процес за всички възрастови групи – от подрастващи състезатели до любители и ветерани, с общо ${totalTrainings} проведени и надлежно регистрирани тренировъчни занимания (включително редовни тренировки и безплатни отворени занимания за деца, които не са състезатели на клуба).`,
      },

      competitions: {
        description: `През ${year} година отборът на клуба реализира ${tripsStatusList.length} официални състезателни командировки съгласно Държавния спортен календар на БФ Бадминтон.`,
        tripsCount: tripsStatusList.length,
        tripsList: tripsStatusList,
      },

      organizedTournaments: {
        list: dynamicOrganizedTournaments,
        description: `Когато състезанието се провежда в спортна зала „Енергетик” град Гълъбово, „Бадминтон клуб Гълъбово” е домакин и организатор. През ${year} година клубът организира и проведе ${dynamicOrganizedTournaments.length} официални турнира на родна сцена.`,
      },

      sportsCamp: finalCamp,

      demonstrations: {
        list: dynamicDemonstrations,
        description:
          dynamicDemonstrations.length === 1
            ? `През ${year} година „Бадминтон клуб Гълъбово“ организира и проведе 1 обществена спортна инициатива и демонстрация, с която популяризира бадминтона и активния начин на живот сред учениците и младежите в град Гълъбово.`
            : `През ${year} година „Бадминтон клуб Гълъбово“ организира и участва в ${dynamicDemonstrations.length} обществени спортни инициативи и демонстрации за популяризиране на бадминтона и активния начин на живот в град Гълъбово.`,
      },

      medalsAnalysis: {
        zonalCount,
        stateCount,
        nationalCount,
        internationalCount,
        totalMedals,
        medalsList: detectedMedals,
        withoutRankingsCount,
        withRankingsCount,
        description: `На база качените и валидирани официални съдийски протоколи от състезанията, състезателите на „Бадминтон клуб Гълъбово” завоюваха общо ${totalMedals} призови класирания и медали през ${year} година.`,
      },

      schemaVersion: ANNUAL_REPORT_SCHEMA_VERSION,
      updatedAt: new Date().toISOString(),
    };

    // Автоматично кеширане в annual_reports за пестене на Firestore квота при следващо отваряне
    try {
      const cleanPayload = JSON.parse(JSON.stringify(reportData));
      await adminDb
        .collection("annual_reports")
        .doc(docKey)
        .set(cleanPayload, { merge: true });
      reportData.id = docKey;
    } catch (cacheErr) {
      console.warn("Failed to auto-cache annual report:", cacheErr);
    }

    return { success: true, data: reportData };
  } catch (error) {
    console.error("Error in getAnnualReportAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на годишния отчет",
    };
  }
}

/**
 * Запазва попълнения/редактиран годишен отчет в Firestore
 */
export async function saveAnnualReportAction(
  report: AnnualReportData
): Promise<{ success: boolean; error?: string }> {
  try {
    const siteId = report.siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, siteId);
    const adminDb = getAdminDb();
    const docKey = `${siteId}_${report.year}_${report.coachId || "default"}`;

    const cleanPayload = JSON.parse(
      JSON.stringify({
        ...report,
        schemaVersion: ANNUAL_REPORT_SCHEMA_VERSION,
        updatedAt: new Date().toISOString(),
      })
    );

    await adminDb
      .collection("annual_reports")
      .doc(docKey)
      .set(cleanPayload, { merge: true });

    return { success: true };
  } catch (error) {
    console.error("Error in saveAnnualReportAction:", error);
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Грешка при запис на отчета",
    };
  }
}
