"use server";

import { isClubMemberProfile } from "@/components/members/list/member-list-sections";
import { getBusinessTripsAction } from "@/lib/actions/business-trips";
import { getInvoicesWarehouseAction } from "@/lib/actions/invoices";
import { getStandingsReportAction } from "@/lib/actions/standings-report";
import { getSubsidyWorkspaceAction } from "@/lib/actions/subsidies";
import { ensureAdminWithSite } from "@/lib/auth-utils";
import { getAdminDb } from "@/lib/firebase-admin";
import { getBackupDb } from "@/lib/firebase-admin-backup";
import { serializeFirestoreData } from "@/lib/serialize-utils";
import { serverCache } from "@/lib/server-cache";
import { getAllMembersServer } from "@/services/member-service.server";
import {
  createDefaultPassport,
  createDefaultRules,
  type MmsApplicationData,
  type MmsClubPassport,
  type MmsLiveSystemContext,
  type MmsReportData,
  type MmsStandingSummaryRow,
  type MmsYearProject,
} from "@/types/mms.types";
import { STANDINGS_DISCIPLINE_LABELS } from "@/types/standings-report.types";

function cleanTournamentTitle(title?: string): string {
  return (title || "")
    .replace(/^(командировка|турнир)\s*:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function formatBgDate(iso?: string): string {
  if (!iso) return "";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso);
  return `${m[3]}.${m[2]}.${m[1]}`;
}

function classifyTournamentCategory(title: string): "dsk" | "msk" | "national" {
  const s = (title || "").replace(/^(командировка|турнир)\s*:\s*/i, "").trim();
  const lower = s.toLowerCase();

  // ДСК: ДЛШ, ДОП, Зони, Купа България
  if (
    /\b(длш|доп)\b/.test(lower) ||
    lower.includes("зона") ||
    lower.includes("зони") ||
    lower.includes("държавен личен") ||
    lower.includes("държавно отборно") ||
    lower.includes("държавното отборно") ||
    lower.includes("държавен шампионат")
  ) {
    return "dsk";
  }

  // МСК: изписани на латиница (след махане на "Командировка:") или съдържащи международен / international
  const hasCyrillic = /[а-яА-ЯёЁ]/.test(s);
  const hasLatinWords = /[a-zA-Z]{3,}/.test(s);
  if (
    lower.includes("международ") ||
    lower.includes("international") ||
    lower.includes("balkan") ||
    lower.includes("european") ||
    lower.includes("world") ||
    lower.includes("open") ||
    (!hasCyrillic && hasLatinWords) ||
    (lower.includes("bulgarian") && hasLatinWords)
  ) {
    return "msk";
  }

  return "national";
}

function inferAgeGroupFromDob(dob?: string | null, refYear = 2026): string {
  if (!dob) return "Неуточнена";
  const y = parseInt(String(dob).slice(0, 4), 10);
  if (!Number.isFinite(y) || y < 1940) return "Неуточнена";
  const age = refYear - y;
  if (age < 11) return "Под 11 г.";
  if (age < 13) return "Под 13 г.";
  if (age < 15) return "Под 15 г.";
  if (age < 17) return "Под 17 г.";
  if (age < 19) return "Под 19 г.";
  return "Мъже и жени";
}

function extractNumericOrder(raw?: string): number {
  if (!raw) return 0;
  const m = String(raw).match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}

async function writeToPrimaryAndBackup(
  collectionName: string,
  docId: string,
  payload: Record<string, unknown>,
  merge = true
) {
  // Strip undefined values so Firestore never rejects the payload
  const cleanPayload = JSON.parse(JSON.stringify(payload)) as Record<
    string,
    unknown
  >;

  let primaryOk = false;
  let backupOk = false;
  let lastError: unknown = null;

  try {
    const adminDb = getAdminDb();
    await adminDb
      .collection(collectionName)
      .doc(docId)
      .set(cleanPayload, { merge });
    primaryOk = true;
  } catch (err) {
    lastError = err;
    console.warn(
      `[MMS] Primary Firestore write warning (${collectionName}/${docId}):`,
      err
    );
  }

  try {
    const bdb = getBackupDb();
    if (bdb) {
      await bdb
        .collection(collectionName)
        .doc(docId)
        .set(cleanPayload, { merge });
      backupOk = true;
    }
  } catch (err) {
    lastError = err;
    console.warn(
      `[MMS] Backup Firestore write warning (${collectionName}/${docId}):`,
      err
    );
  }

  if (!primaryOk && !backupOk && lastError) {
    throw lastError;
  }
}

async function readDocWithBackupFallback(
  collectionName: string,
  docId: string
): Promise<Record<string, unknown> | null> {
  let primaryData: Record<string, unknown> | null = null;
  let backupData: Record<string, unknown> | null = null;

  try {
    const snap = await getAdminDb().collection(collectionName).doc(docId).get();
    if (snap.exists) {
      primaryData = serializeFirestoreData(snap.data()) as Record<
        string,
        unknown
      >;
    }
  } catch {
    // Primary exhausted or unavailable
  }

  try {
    const bdb = getBackupDb();
    if (bdb) {
      const bSnap = await bdb.collection(collectionName).doc(docId).get();
      if (bSnap.exists) {
        backupData = serializeFirestoreData(bSnap.data()) as Record<
          string,
          unknown
        >;
      }
    }
  } catch {
    // ignore backup read warning
  }

  if (primaryData && backupData) {
    const pTime = Date.parse(String(primaryData.updatedAt || "")) || 0;
    const bTime = Date.parse(String(backupData.updatedAt || "")) || 0;
    return bTime > pTime ? backupData : primaryData;
  }
  return primaryData || backupData;
}

async function readCollectionWithBackup(
  collectionName: string,
  siteId: string
): Promise<Array<Record<string, unknown>>> {
  try {
    const snap = await getAdminDb()
      .collection(collectionName)
      .where("siteId", "==", siteId)
      .get();
    if (!snap.empty) {
      return snap.docs.map((d) => ({
        id: d.id,
        ...(serializeFirestoreData(d.data()) as Record<string, unknown>),
      }));
    }
  } catch {
    // Primary exhausted
  }

  try {
    const bdb = getBackupDb();
    if (bdb) {
      const bSnap = await bdb
        .collection(collectionName)
        .where("siteId", "==", siteId)
        .get();
      return bSnap.docs.map((d) => ({
        id: d.id,
        ...(serializeFirestoreData(d.data()) as Record<string, unknown>),
      }));
    }
  } catch {
    // ignore backup warning
  }
  return [];
}

export async function getMmsPassportAction(
  siteId: string = "bkgalabovo"
): Promise<{ success: boolean; passport?: MmsClubPassport; error?: string }> {
  try {
    await ensureAdminWithSite(undefined, siteId);
    const cleanSiteId = siteId || "bkgalabovo";
    const cacheKey = `mms_passport:${cleanSiteId}`;

    const passport = await serverCache.get<MmsClubPassport>(
      cacheKey,
      async () => {
        const data = await readDocWithBackupFallback(
          "mms_passports",
          cleanSiteId
        );
        if (data) {
          return {
            ...createDefaultPassport(cleanSiteId),
            ...(data as Partial<MmsClubPassport>),
            siteId: cleanSiteId,
          };
        }
        return createDefaultPassport(cleanSiteId);
      },
      120_000
    );

    return { success: true, passport };
  } catch (error) {
    console.error("Error in getMmsPassportAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на Паспорта",
    };
  }
}

export async function saveMmsPassportAction(
  siteId: string,
  passport: MmsClubPassport
): Promise<{ success: boolean; passport?: MmsClubPassport; error?: string }> {
  try {
    await ensureAdminWithSite(undefined, siteId);
    const cleanSiteId = siteId || "bkgalabovo";
    const updated: MmsClubPassport = {
      ...passport,
      siteId: cleanSiteId,
      updatedAt: new Date().toISOString(),
    };

    await writeToPrimaryAndBackup(
      "mms_passports",
      cleanSiteId,
      updated as unknown as Record<string, unknown>,
      false
    );
    serverCache.invalidate(`mms_passport:${cleanSiteId}`);
    return { success: true, passport: updated };
  } catch (error) {
    console.error("Error in saveMmsPassportAction:", error);
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Грешка при запис на Паспорта",
    };
  }
}

function createEmptyApplication(year: number): MmsApplicationData {
  return {
    plannedCamps: [],
    plannedRecoveryEur: 0,
    plannedCompetitions: [],
    plannedMto: [],
    plannedFacilityRentEur: 0,
    plannedOrgExpenses: [],
    plannedOwnFundsEur: 0,
    plannedOwnFundsSource: "Членски внос и собствени приходи",
    textSections: [
      {
        key: "presentation",
        title: "1. Представяне на спортния клуб",
        content: "",
        sourceLabel: "Паспорт на клуба + Досиета + Класирания",
      },
      {
        key: "justification",
        title: "2. Обосновка на необходимостта от проекта",
        content: "",
        sourceLabel: "Досиета + Командировки + Предходни резултати",
      },
      {
        key: "goals",
        title: "3. Цели на проекта",
        content: "",
        sourceLabel: "Програма РСК + Проекто-календар",
      },
      {
        key: "activities",
        title: "4. Дейности и срокове за изпълнение",
        content: "",
        sourceLabel: "Проекто-календар + Таблици № 3–8",
      },
      {
        key: "expected_results",
        title: "5. Очаквани резултати и устойчивост",
        content: "",
        sourceLabel: "Класирания + Методика РСК",
      },
    ],
    protocol: {
      protocolNumber: "",
      protocolDate: `${year - 1}-12-01`,
      decisionNumber: "",
      startTime: "18:30",
      location: "Спортна зала „Енергетик“, гр. Гълъбово",
      chairperson: "Мира Петрова Георгиева",
      secretary: "Невена Георгиева",
      membersPresent: 3,
      membersTotal: 3,
      agendaItem: `Разглеждане и приемане на проект за кандидатстване по Програма за развитие на спортните клубове към ММС за ${year} година`,
      decisionText: `Утвърждава проект на СНЦ „Бадминтон клуб Гълъбово“ по Програма за развитие на спортните клубове към ММС за ${year} година.\nУпълномощава Председателя на УС – Мира Петрова Георгиева да предприеме необходимите последващи действия по внасянето на проект към ММС, като при покана за сключване на договор за финансиране на проект да сключи същия.`,
      purpose: "application",
    },
  };
}

function createEmptyReport(year: number): MmsReportData {
  return {
    textSections: [
      {
        key: "rep_activities_goals",
        title: "Отчет на реализираните дейности и постигнатите цели по проекта",
        content: "",
        sourceLabel: "Командировки + Класирания + Склад фактури + Субсидии",
      },
      {
        key: "rep_monitoring",
        title:
          "Наблюдение и контрол на дейностите (антидопинг и уведомления до ММС)",
        content: "",
        sourceLabel: "Договор РСК + Командировки + Система",
      },
      {
        key: "rep_publicity",
        title: "Публичност и разпространение на резултатите",
        content: "",
        sourceLabel: "Система (или [ЛИПСВА В СИСТЕМАТА])",
      },
      {
        key: "rep_club_analysis",
        title: `Кратък анализ на клуба за ${year} г. (ефекти и устойчивост)`,
        content: "",
        sourceLabel: "Класирания (с Конкуренция) + Досиета + Договор РСК",
      },
    ],
    documentRegistry: [],
    declarationConfirmed: false,
    protocol: {
      protocolNumber: "",
      protocolDate: `${year + 1}-01-15`,
      decisionNumber: "",
      startTime: "18:30",
      location: "Спортна зала „Енергетик“, гр. Гълъбово",
      chairperson: "Мира Петрова Георгиева",
      secretary: "Невена Георгиева",
      membersPresent: 3,
      membersTotal: 3,
      agendaItem: `Разглеждане и приемане на съдържателен и финансов отчет по Договор РСК към ММС за ${year} година`,
      decisionText: `Приема съдържателния (Приложение 3) и финансовия отчет (Приложение 4) на СНЦ „Бадминтон клуб Гълъбово“ за ${year} г.\nУпълномощава Председателя на УС – Мира Петрова Георгиева да подпише и подаде отчетите и Декларацията (Приложение 5) в ММС.`,
      purpose: "report",
    },
  };
}

export async function getMmsYearWorkspaceAction(
  siteId: string = "bkgalabovo",
  year: number = 2026
): Promise<{
  success: boolean;
  project?: MmsYearProject;
  liveContext?: MmsLiveSystemContext;
  passport?: MmsClubPassport;
  error?: string;
}> {
  try {
    await ensureAdminWithSite(undefined, siteId);
    const cleanSiteId = siteId || "bkgalabovo";
    const docId = `${cleanSiteId}_${year}`;

    const [
      passportRes,
      projectData,
      members,
      standingsRes,
      subsidyRes,
      invoicesRes,
      tripsRes,
      scheduleSnap,
    ] = await Promise.all([
      getMmsPassportAction(cleanSiteId),
      readDocWithBackupFallback("mms_projects", docId),
      getAllMembersServer(cleanSiteId),
      getStandingsReportAction(year, cleanSiteId),
      getSubsidyWorkspaceAction(year, cleanSiteId),
      getInvoicesWarehouseAction(year, cleanSiteId),
      getBusinessTripsAction(cleanSiteId),
      readCollectionWithBackup("events", cleanSiteId),
    ]);

    const defaultProject: MmsYearProject = {
      siteId: cleanSiteId,
      year,
      uploadedDocs: [],
      rules: createDefaultRules(year),
      application: createEmptyApplication(year),
      report: createEmptyReport(year),
      updatedAt: new Date().toISOString(),
    };

    const rawProject = (projectData || {}) as Partial<MmsYearProject>;
    const project: MmsYearProject = {
      ...defaultProject,
      ...rawProject,
      siteId: cleanSiteId,
      year,
      uploadedDocs: Array.isArray(rawProject.uploadedDocs)
        ? rawProject.uploadedDocs
        : defaultProject.uploadedDocs,
      rules: {
        ...defaultProject.rules,
        ...(rawProject.rules || {}),
        notes: Array.isArray(rawProject.rules?.notes)
          ? rawProject.rules.notes
          : defaultProject.rules.notes,
      },
      application: {
        ...defaultProject.application,
        ...(rawProject.application || {}),
        plannedCamps: Array.isArray(rawProject.application?.plannedCamps)
          ? rawProject.application.plannedCamps
          : defaultProject.application.plannedCamps,
        plannedCompetitions: Array.isArray(
          rawProject.application?.plannedCompetitions
        )
          ? rawProject.application.plannedCompetitions
          : defaultProject.application.plannedCompetitions,
        plannedMto: Array.isArray(rawProject.application?.plannedMto)
          ? rawProject.application.plannedMto
          : defaultProject.application.plannedMto,
        plannedOrgExpenses: Array.isArray(
          rawProject.application?.plannedOrgExpenses
        )
          ? rawProject.application.plannedOrgExpenses
          : defaultProject.application.plannedOrgExpenses,
        textSections: Array.isArray(rawProject.application?.textSections)
          ? rawProject.application.textSections
          : defaultProject.application.textSections,
        protocol: {
          ...defaultProject.application.protocol,
          ...(rawProject.application?.protocol || {}),
        },
      },
      report: {
        ...defaultProject.report,
        ...(rawProject.report || {}),
        textSections: Array.isArray(rawProject.report?.textSections)
          ? rawProject.report.textSections
          : defaultProject.report.textSections,
        documentRegistry: Array.isArray(rawProject.report?.documentRegistry)
          ? rawProject.report.documentRegistry
          : defaultProject.report.documentRegistry,
        protocol: {
          ...defaultProject.report.protocol,
          ...(rawProject.report?.protocol || {}),
        },
      },
    };

    // Build live context
    const clubMembers = members.filter((m) => isClubMemberProfile(m));
    const athletes = clubMembers.map((m) => {
      const mExt = m as unknown as Record<string, unknown>;
      return {
        id: m.id,
        name: `${m.firstName || ""} ${m.lastName || ""}`.trim(),
        birthDate: String(m.dateOfBirth || ""),
        ageGroup: inferAgeGroupFromDob(m.dateOfBirth, year),
        isLicensed: Boolean(m.isLicensed),
        isNationalTeamAthlete: Boolean(mExt.isNationalTeamAthlete),
        nationalTeamYear: String(mExt.nationalTeamYear || ""),
        enteredSportsSchool: Boolean(mExt.enteredSportsSchool),
        sportsSchoolYear: String(mExt.sportsSchoolYear || ""),
        isCoach: Boolean(m.isCoach),
      };
    });

    const allTrips = (tripsRes.data || []).filter((t) => {
      const y = parseInt(String(t.startDate || "").slice(0, 4), 10);
      return y === year;
    });

    const tripById = new Map<string, { location: string; period: string }>();
    for (const t of allTrips) {
      const startFmt = formatBgDate(t.startDate);
      const endFmt = formatBgDate(t.endDate);
      const period =
        startFmt && endFmt && startFmt !== endFmt
          ? `${startFmt} – ${endFmt} г.`
          : startFmt
            ? `${startFmt} г.`
            : "";
      if (t.id) {
        tripById.set(t.id, { location: t.destination || "", period });
      }
    }

    const scheduleById = new Map<
      string,
      { title: string; location: string; period: string }
    >();
    for (const ev of scheduleSnap) {
      const evTitle = cleanTournamentTitle(String(ev.title || ""));
      const sDate = formatBgDate(String(ev.startDate || ev.date || ""));
      const eDate = formatBgDate(
        String(ev.endDate || ev.startDate || ev.date || "")
      );
      const period =
        sDate && eDate && sDate !== eDate
          ? `${sDate} – ${eDate} г.`
          : sDate
            ? `${sDate} г.`
            : "";
      if (ev.id) {
        scheduleById.set(String(ev.id), {
          title: evTitle,
          location: String(ev.location || ""),
          period,
        });
      }
    }

    const standingsRows = standingsRes.data?.rows || [];
    const standings: MmsStandingSummaryRow[] = standingsRows.map((r) => {
      const linkedTrip = r.tripId ? tripById.get(r.tripId) : undefined;
      const linkedEvent = r.eventId ? scheduleById.get(r.eventId) : undefined;
      const cleanTitle = cleanTournamentTitle(
        linkedEvent?.title || r.tournamentTitle
      );
      const isTeamRow =
        r.athleteName.toLowerCase().includes("гълъбово") ||
        (r.disciplineLabel || "").toLowerCase().includes("отбор");
      return {
        id: r.id,
        athleteName: r.athleteName,
        ageGroup: r.ageGroup,
        discipline: isTeamRow
          ? "Отборно"
          : STANDINGS_DISCIPLINE_LABELS[r.discipline] || r.discipline || "",
        place: r.place,
        competitionCount: r.competitionCount || "",
        partnerName: r.partnerName,
        tournamentTitle: cleanTitle,
        tournamentDate: formatBgDate(r.tournamentDate) || r.tournamentDate,
        location: linkedEvent?.location || linkedTrip?.location || "",
        period:
          linkedEvent?.period ||
          linkedTrip?.period ||
          (r.tournamentDate ? `${formatBgDate(r.tournamentDate)} г.` : ""),
        category: classifyTournamentCategory(cleanTitle),
        sourceLabel: linkedEvent
          ? `График + Класирания (${r.sourceFileName || "документ"})`
          : `Класирания (${r.sourceFileName || "документ"})`,
      };
    });

    const subsidies = (subsidyRes.reports || []).map((rep) => {
      const expensesByCategory: Record<string, number> = {};
      for (const exp of rep.externalExpenses || []) {
        const cat = exp.category || "other";
        expensesByCategory[cat] =
          (expensesByCategory[cat] || 0) + Number(exp.amountEUR || 0);
      }
      return {
        id: rep.id,
        title: rep.title || "Субсидия",
        funder: rep.grantor || "",
        amountEur: Number(rep.totalAmountEUR || 0),
        expensesByCategory,
        linkedTripIds: rep.selectedTripIds || [],
        linkedInvoiceIds: (rep.externalExpenses || [])
          .map((e) => e.invoiceId)
          .filter((x): x is string => Boolean(x)),
      };
    });

    const invoices = (invoicesRes.invoices || []).map((inv) => ({
      id: inv.id,
      category: inv.category || "other",
      description: inv.description || "",
      supplier: inv.supplierName || "",
      amountEur: Number(inv.amountEUR || 0),
      invoiceNumber: inv.documentNumber || "",
      date: inv.documentDate || "",
      hasFile: Boolean(inv.attachmentUrl),
      hasPaymentOrder: inv.documentKind === "payment_order",
      paymentOrderNumber:
        inv.documentKind === "payment_order" ? inv.documentNumber : undefined,
      paymentOrderDate:
        inv.documentKind === "payment_order" ? inv.documentDate : undefined,
      linkedTripId: inv.tripId,
    }));

    const usedProtocolNumbers: string[] = [];
    const usedDecisionNumbers: string[] = [];
    let maxProtoNum = 0;
    let maxDecNum = 0;

    const trips = allTrips.map((t) => {
      const tExt = t as unknown as Record<string, unknown>;
      const proto = String(tExt.protocolNumber || "");
      const dec = String(tExt.decisionNumber || "");
      if (proto) {
        usedProtocolNumbers.push(proto);
        maxProtoNum = Math.max(maxProtoNum, extractNumericOrder(proto));
      }
      if (dec) {
        usedDecisionNumbers.push(dec);
        maxDecNum = Math.max(maxDecNum, extractNumericOrder(dec));
      }
      const orderNo = String(tExt.orderNumber || "");
      const orderNumeric = extractNumericOrder(orderNo);
      if (!proto && orderNumeric > 0)
        maxProtoNum = Math.max(maxProtoNum, orderNumeric);
      if (!dec && orderNumeric > 0)
        maxDecNum = Math.max(maxDecNum, orderNumeric);

      const startD = t.startDate ? new Date(t.startDate) : null;
      const endD = t.endDate ? new Date(t.endDate) : null;
      const daysCount =
        startD && endD
          ? Math.max(
              1,
              Math.round((endD.getTime() - startD.getTime()) / 86_400_000) + 1
            )
          : 1;

      return {
        id: t.id || "",
        orderNumber: orderNo,
        protocolNumber: proto,
        decisionNumber: dec,
        title: cleanTournamentTitle(t.title || ""),
        startDate: t.startDate || "",
        endDate: t.endDate || "",
        location: t.destination || "",
        category: classifyTournamentCategory(t.title || ""),
        daysCount,
        participantsCount: Array.isArray(t.participantsIds)
          ? t.participantsIds.length
          : 0,
        totalEur: Number(tExt.totalAmountEUR || tExt.totalAmount || 0),
        transportEur: Number(tExt.transportTotal || 0),
        dailyEur: Number(tExt.dailyAllowanceTotal || 0),
        accommodationEur: Number(tExt.accommodationTotal || 0),
        feesEur: Number(tExt.feesTotal || 0),
      };
    });

    const liveContext: MmsLiveSystemContext = {
      year,
      athletes,
      standings,
      subsidies,
      invoices,
      trips,
      usedProtocolNumbers,
      usedDecisionNumbers,
      nextProtocolNumberSuggestion: `${maxProtoNum + 1}-ПР`,
      nextDecisionNumberSuggestion: `${maxDecNum + 1}-УС`,
    };

    return {
      success: true,
      project,
      liveContext,
      passport: passportRes.passport,
    };
  } catch (error) {
    console.error("Error in getMmsYearWorkspaceAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на ММС модула",
    };
  }
}

export async function saveMmsYearProjectAction(
  siteId: string,
  year: number,
  project: MmsYearProject
): Promise<{ success: boolean; project?: MmsYearProject; error?: string }> {
  try {
    await ensureAdminWithSite(undefined, siteId);
    const cleanSiteId = siteId || "bkgalabovo";
    const docId = `${cleanSiteId}_${year}`;
    const updated: MmsYearProject = {
      ...project,
      siteId: cleanSiteId,
      year,
      updatedAt: new Date().toISOString(),
    };

    await writeToPrimaryAndBackup(
      "mms_projects",
      docId,
      updated as unknown as Record<string, unknown>,
      false
    );
    return { success: true, project: updated };
  } catch (error) {
    console.error("Error in saveMmsYearProjectAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при запис на ММС проекта",
    };
  }
}

export async function deleteMmsYearProjectAction(
  siteId: string,
  year: number
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanSiteId = siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const docId = `${cleanSiteId}_${year}`;
    await getAdminDb().collection("mms_projects").doc(docId).delete();
    try {
      const bdb = getBackupDb();
      if (bdb) await bdb.collection("mms_projects").doc(docId).delete();
    } catch {
      // ignore backup delete warning
    }
    return { success: true };
  } catch (error) {
    console.error("Error in deleteMmsYearProjectAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при изтриване на проекта",
    };
  }
}
