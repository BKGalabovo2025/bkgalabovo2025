import type {
  MmsClubPassport,
  MmsFacilityContract,
  MmsLiveSystemContext,
  MmsYearProject,
} from "@/types/mms.types";
import type { StandingsRow } from "@/types/standings-report.types";

export interface FacilityExpiryStatus {
  state: "valid" | "expiring" | "expired" | "unknown";
  daysLeft: number | null;
  label: string;
}

export function computeFacilityContractStatus(
  validTo?: string | null,
  now: Date = new Date()
): FacilityExpiryStatus {
  const raw = String(validTo || "").trim();
  if (!raw) {
    return { state: "unknown", daysLeft: null, label: "Без краен срок" };
  }
  const end = new Date(raw);
  if (Number.isNaN(end.getTime())) {
    return { state: "unknown", daysLeft: null, label: "Невалидна дата" };
  }
  const todayMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const endMidnight = new Date(
    end.getFullYear(),
    end.getMonth(),
    end.getDate()
  ).getTime();
  const daysLeft = Math.round((endMidnight - todayMidnight) / 86_400_000);

  if (daysLeft < 0) {
    return {
      state: "expired",
      daysLeft,
      label: `Изтекъл (преди ${Math.abs(daysLeft)} д.)`,
    };
  }
  if (daysLeft <= 30) {
    return {
      state: "expiring",
      daysLeft,
      label: daysLeft === 0 ? "Изтича днес" : `Изтича след ${daysLeft} д.`,
    };
  }
  return {
    state: "valid",
    daysLeft,
    label: `Валиден (${daysLeft} д.)`,
  };
}

export interface MmsReadinessItem {
  id: string;
  label: string;
  ok: boolean;
  tab: "application" | "report" | "passport";
  severity: "error" | "warning";
}

export interface MmsReadinessReport {
  percent: number;
  completed: number;
  total: number;
  items: MmsReadinessItem[];
  missing: MmsReadinessItem[];
}

export function sumPlannedBudgetEur(project: MmsYearProject): number {
  const camps = (project.application.plannedCamps || []).reduce((sum, c) => {
    const people =
      Number(c.athletesCount || 0) +
      Number(c.coachesCount || 0) +
      Number(c.officialsCount || 0);
    return (
      sum +
      people * Number(c.days || 0) * Number(c.boardingPerDayEur || 0) +
      Number(c.transportTotalEur || 0) +
      Number(c.insuranceAbroadEur || 0)
    );
  }, 0);

  const comps = (project.application.plannedCompetitions || []).reduce(
    (sum, c) => {
      const people =
        Number(c.athletesCount || 0) +
        Number(c.coachesCount || 0) +
        Number(c.officialsCount || 0);
      return (
        sum +
        people * Number(c.days || 0) * Number(c.boardingPerDayEur || 0) +
        Number(c.participationFeeEur || 0) +
        Number(c.transportTotalEur || 0) +
        Number(c.insuranceTotalEur || 0)
      );
    },
    0
  );

  const mto = (project.application.plannedMto || []).reduce(
    (sum, m) => sum + Number(m.quantity || 0) * Number(m.unitPriceEur || 0),
    0
  );

  const org = (project.application.plannedOrgExpenses || []).reduce(
    (sum, o) => sum + Number(o.quantity || 0) * Number(o.unitPriceEur || 0),
    0
  );

  return Number(
    (
      camps +
      comps +
      mto +
      org +
      Number(project.application.plannedRecoveryEur || 0) +
      Number(project.application.plannedFacilityRentEur || 0)
    ).toFixed(2)
  );
}

export function sumReportedBudgetEur(project: MmsYearProject): number {
  return Number(
    (project.report.documentRegistry || [])
      .reduce((sum, r) => sum + Number(r.amountEur || 0), 0)
      .toFixed(2)
  );
}

export function computeMmsReadiness(
  project: MmsYearProject,
  passport: MmsClubPassport,
  now: Date = new Date()
): MmsReadinessReport {
  const facilityStatuses = (passport.facilityContracts || []).map(
    (c: MmsFacilityContract) => computeFacilityContractStatus(c.validTo, now)
  );
  const hasExpiredFacility = facilityStatuses.some(
    (s) => s.state === "expired"
  );
  const hasValidFacility = facilityStatuses.length > 0 && !hasExpiredFacility;

  const comps = project.application.plannedCompetitions || [];
  const compsWithoutPeriod = comps.filter(
    (c) => !String(c.period || "").trim()
  );
  const registry = project.report.documentRegistry || [];
  const docsMissingProof = registry.filter((r) => !r.hasPaymentProof);
  const approvedEur = Number(project.rules.approvedTotalEur || 0);
  const reportedEur = sumReportedBudgetEur(project);

  const items: MmsReadinessItem[] = [
    {
      id: "passport_core",
      label: "Паспорт на клуба (име, ЕИК, IBAN, рег. № ЗФВС)",
      ok: Boolean(
        passport.clubName?.trim() &&
        passport.eik?.trim() &&
        passport.iban?.trim() &&
        passport.zfvsRegNumber?.trim()
      ),
      tab: "passport",
      severity: "error",
    },
    {
      id: "passport_coaches",
      label: "Регистрирани треньори в Паспорта",
      ok: (passport.coaches || []).length > 0,
      tab: "passport",
      severity: "error",
    },
    {
      id: "passport_facility",
      label: hasExpiredFacility
        ? "Изтекъл договор за спортна база в Паспорта"
        : "Валиден договор за спортна база",
      ok: hasValidFacility,
      tab: "passport",
      severity: hasExpiredFacility ? "error" : "warning",
    },
    {
      id: "app_competitions",
      label: "Планирани състезания с попълнен период",
      ok: comps.length > 0 && compsWithoutPeriod.length === 0,
      tab: "application",
      severity: "error",
    },
    {
      id: "contract_rules",
      label: "Одобрен бюджет и № на договор с ММС",
      ok: approvedEur > 0 && Boolean(project.rules.contractNumber?.trim()),
      tab: "application",
      severity: "warning",
    },
    {
      id: "report_docs",
      label: "Опис на разходните документи с платежни доказателства",
      ok: registry.length > 0 && docsMissingProof.length === 0,
      tab: "report",
      severity: "error",
    },
    {
      id: "report_budget_cap",
      label: "Отчетената сума не надвишава одобрения бюджет",
      ok: approvedEur === 0 || reportedEur <= approvedEur + 0.01,
      tab: "report",
      severity: "error",
    },
    {
      id: "report_declaration",
      label: "Потвърдена декларация за липса на двойно финансиране",
      ok: Boolean(project.report.declarationConfirmed),
      tab: "report",
      severity: "warning",
    },
  ];

  const completed = items.filter((i) => i.ok).length;
  const total = items.length;
  return {
    percent: total === 0 ? 0 : Math.round((completed / total) * 100),
    completed,
    total,
    items,
    missing: items.filter((i) => !i.ok),
  };
}

export interface PlanVsActualMetrics {
  plannedBudgetEur: number;
  approvedBudgetEur: number;
  reportedBudgetEur: number;
  utilizationPct: number;
  plannedCompetitions: number;
  actualCompetitions: number;
  plannedCamps: number;
  plannedAthletes: number;
  actualAthletes: number;
  budgetDeltaEur: number;
}

export function computePlanVsActual(
  project: MmsYearProject,
  liveContext: MmsLiveSystemContext
): PlanVsActualMetrics {
  const plannedBudgetEur = sumPlannedBudgetEur(project);
  const approvedBudgetEur = Number(project.rules.approvedTotalEur || 0);
  const reportedBudgetEur = sumReportedBudgetEur(project);
  const baseBudget =
    approvedBudgetEur > 0 ? approvedBudgetEur : plannedBudgetEur;
  const utilizationPct =
    baseBudget > 0 ? Math.round((reportedBudgetEur / baseBudget) * 100) : 0;

  const plannedCompetitions = (project.application.plannedCompetitions || [])
    .length;
  const plannedCamps = (project.application.plannedCamps || []).length;
  const plannedAthletes = Math.max(
    ...(project.application.plannedCompetitions || []).map((c) =>
      Number(c.athletesCount || 0)
    ),
    ...(project.application.plannedCamps || []).map((c) =>
      Number(c.athletesCount || 0)
    ),
    0
  );

  const actualCompetitions = liveContext.trips.length;
  const actualAthletes = liveContext.athletes.length;

  return {
    plannedBudgetEur,
    approvedBudgetEur,
    reportedBudgetEur,
    utilizationPct,
    plannedCompetitions,
    actualCompetitions,
    plannedCamps,
    plannedAthletes,
    actualAthletes,
    budgetDeltaEur: Number((baseBudget - reportedBudgetEur).toFixed(2)),
  };
}

/**
 * Clones an existing MMS year project into targetYear, keeping the application
 * structure and protocol templates while resetting annual report items.
 */
export function cloneMmsProjectForNextYear(
  source: MmsYearProject,
  targetYear: number
): MmsYearProject {
  const prevYearStr = String(source.year);
  const nextYearStr = String(targetYear);
  const swapYear = (s: string) => s.split(prevYearStr).join(nextYearStr);

  return {
    siteId: source.siteId,
    year: targetYear,
    uploadedDocs: [],
    rules: {
      ...source.rules,
      contractNumber: "",
      contractDate: "",
      periodFrom: `${targetYear}-01-01`,
      periodTo: `${targetYear}-12-31`,
      reportDeadline: `${targetYear + 1}-01-31`,
    },
    application: {
      ...source.application,
      plannedCamps: (source.application.plannedCamps || []).map((c) => ({
        ...c,
        id: `${c.id}_${targetYear}`,
        period: swapYear(c.period || ""),
      })),
      plannedCompetitions: (source.application.plannedCompetitions || []).map(
        (c) => ({
          ...c,
          id: `${c.id}_${targetYear}`,
          period: swapYear(c.period || ""),
        })
      ),
      plannedMto: (source.application.plannedMto || []).map((m) => ({
        ...m,
        id: `${m.id}_${targetYear}`,
      })),
      plannedOrgExpenses: (source.application.plannedOrgExpenses || []).map(
        (o) => ({
          ...o,
          id: `${o.id}_${targetYear}`,
        })
      ),
      textSections: (source.application.textSections || []).map((s) => ({
        ...s,
        content: swapYear(s.content || ""),
        updatedAt: new Date().toISOString(),
      })),
      protocol: {
        ...source.application.protocol,
        protocolNumber: "",
        protocolDate: "",
        decisionNumber: "",
        agendaItem: swapYear(source.application.protocol.agendaItem || ""),
        decisionText: swapYear(source.application.protocol.decisionText || ""),
      },
    },
    report: {
      textSections: (source.report.textSections || []).map((s) => ({
        ...s,
        content: "",
        updatedAt: undefined,
      })),
      documentRegistry: [],
      declarationConfirmed: false,
      protocol: {
        ...source.report.protocol,
        protocolNumber: "",
        protocolDate: "",
        decisionNumber: "",
        agendaItem: swapYear(source.report.protocol.agendaItem || ""),
        decisionText: swapYear(source.report.protocol.decisionText || ""),
      },
    },
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Formats verified standings rows from /reports/standings into clean Bulgarian
 * summary text ready to paste into the MMS narrative report.
 */
export function buildStandingsSummaryText(
  rows: StandingsRow[],
  year: number
): string {
  if (rows.length === 0) {
    return `За ${year} г. няма въведени класирания в модул „Класирания“.`;
  }
  let gold = 0;
  let silver = 0;
  let bronze = 0;
  const athletes = new Set<string>();
  const tournaments = new Set<string>();
  for (const r of rows) {
    const p = String(r.place || "").trim();
    if (p === "1" || p === "1.") gold++;
    else if (p === "2" || p === "2.") silver++;
    else if (p === "3" || p === "3/4" || p === "3.") bronze++;
    if (r.athleteName) athletes.add(r.athleteName.trim());
    if (r.tournamentTitle) tournaments.add(r.tournamentTitle.trim());
  }

  const lines = [
    `ПОСТИГНАТИ СПОРТНИ РЕЗУЛТАТИ ЗА ${year} Г. (от официални протоколи):`,
    `• Общ брой класирания: ${rows.length} (от ${tournaments.size} състезания)`,
    `• Брой класирани клубни състезатели: ${athletes.size}`,
    `• Медали: ${gold} златни, ${silver} сребърни, ${bronze} бронзови (общо ${gold + silver + bronze} призови места)`,
    "",
    "Призови класирания:",
  ];

  const podium = rows
    .filter((r) =>
      ["1", "1.", "2", "2.", "3", "3/4", "3."].includes(String(r.place).trim())
    )
    .slice(0, 40);

  for (const r of podium) {
    const partner = r.partnerName ? ` (с ${r.partnerName})` : "";
    const comp = r.competitionCount ? `, конк.: ${r.competitionCount}` : "";
    lines.push(
      `- ${r.place} място: ${r.athleteName}${partner} — ${r.ageGroup} (${r.tournamentTitle}${comp})`
    );
  }

  return lines.join("\n");
}
