import { describe, expect, it } from "vitest";

import {
  buildStandingsSummaryText,
  cloneMmsProjectForNextYear,
  computeFacilityContractStatus,
  computeMmsReadiness,
  computePlanVsActual,
} from "@/lib/mms-analytics";
import type {
  MmsClubPassport,
  MmsLiveSystemContext,
  MmsYearProject,
} from "@/types/mms.types";

const samplePassport = (
  overrides: Partial<MmsClubPassport> = {}
): MmsClubPassport => ({
  siteId: "bkgalabovo",
  clubName: "СНЦ Бадминтон клуб Гълъбово",
  eik: "123456789",
  address: "гр. Гълъбово",
  representativeName: "Мира Георгиева",
  representativeRole: "Председател",
  representativePhone: "0899829923",
  representativeEmail: "bk_galabovo@abv.bg",
  sport: "Бадминтон",
  federation: "БФБ",
  unitedClub: "",
  zfvsRegNumber: "1234",
  bankName: "ОББ",
  iban: "BG00UBBS00000000000000",
  bic: "UBBSBGSF",
  accountHolder: "БК Гълъбово",
  coordinatorName: "Мира Георгиева",
  coordinatorRole: "Председател",
  coordinatorPhone: "0899829923",
  coordinatorEmail: "bk_galabovo@abv.bg",
  coaches: [
    {
      id: "c1",
      name: "Мира Георгиева",
      role: "Треньор",
      zfvsRegNumber: "99",
      qualification: "Треньор",
      ageGroups: "U13-U19",
      contractType: "граждански",
      contractNumber: "1",
      contractDate: "2026-01-01",
      monthlyGrossEur: 500,
      months: 12,
    },
  ],
  facilityContracts: [
    {
      id: "f1",
      facilityName: "Зала Енергетик",
      location: "Гълъбово",
      ownership: "Общинска",
      contractNumber: "10",
      contractDate: "2025-01-01",
      validFrom: "2025-01-01",
      validTo: "2027-01-05",
      landlord: "Община Гълъбово",
    },
  ],
  previousFunding: [],
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

const sampleProject = (
  overrides: Partial<MmsYearProject> = {}
): MmsYearProject => ({
  siteId: "bkgalabovo",
  year: 2026,
  uploadedDocs: [],
  rules: {
    approvedTotalEur: 5000,
    contractNumber: "ММС-2026-01",
    contractDate: "2026-02-01",
    periodFrom: "2026-01-01",
    periodTo: "2026-12-31",
    reportDeadline: "2027-01-31",
    maxRecoveryPct: 10,
    maxMtoPct: 20,
    maxCoachesPct: 20,
    maxOrgPct: 10,
    minLicensedInDp: 10,
    minFinalists: 1,
    notes: [],
  },
  application: {
    plannedCamps: [],
    plannedRecoveryEur: 200,
    plannedCompetitions: [
      {
        id: "comp1",
        category: "dsk",
        title: "ДЛШ U13 2026",
        period: "08.05.2026 - 10.05.2026",
        location: "Първомай",
        ageGroup: "Под 13 г.",
        athletesCount: 8,
        coachesCount: 1,
        officialsCount: 0,
        days: 3,
        boardingPerDayEur: 30,
        participationFeeEur: 100,
        transportTotalEur: 200,
        insuranceTotalEur: 20,
      },
    ],
    plannedMto: [],
    plannedFacilityRentEur: 0,
    plannedOrgExpenses: [],
    plannedOwnFundsEur: 0,
    plannedOwnFundsSource: "",
    textSections: [
      {
        key: "intro",
        title: "Въведение",
        content: "План за 2026 година",
        sourceLabel: "ръчно",
      },
    ],
    protocol: {
      protocolNumber: "1",
      protocolDate: "2026-01-10",
      decisionNumber: "1",
      startTime: "10:00",
      location: "Гълъбово",
      chairperson: "Мира Георгиева",
      secretary: "Секретар",
      membersPresent: 3,
      membersTotal: 3,
      agendaItem: "Приемане на проект за 2026",
      decisionText: "Одобрява се за 2026",
      purpose: "application",
    },
  },
  report: {
    textSections: [],
    documentRegistry: [
      {
        id: "d1",
        orderNo: 1,
        activityCode: "1",
        activityLabel: "ДСК",
        docType: "Фактура",
        docNumber: "1001",
        docDate: "2026-05-10",
        supplier: "Хотел",
        description: "Нощувки",
        amountEur: 1000,
        hasPaymentProof: true,
        paymentDocInfo: "Плат. нареждане",
        boardingDetailsOk: true,
        sourceLabel: "Командировка",
      },
    ],
    declarationConfirmed: true,
    protocol: {
      protocolNumber: "2",
      protocolDate: "2026-12-20",
      decisionNumber: "2",
      startTime: "10:00",
      location: "Гълъбово",
      chairperson: "Мира Георгиева",
      secretary: "Секретар",
      membersPresent: 3,
      membersTotal: 3,
      agendaItem: "Отчет 2026",
      decisionText: "Приема се отчет 2026",
      purpose: "report",
    },
  },
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

describe("computeFacilityContractStatus", () => {
  const now = new Date(2026, 11, 21); // 2026-12-21
  it("classifies expired, expiring within 30 days, and valid contracts", () => {
    expect(computeFacilityContractStatus("2026-12-20", now).state).toBe(
      "expired"
    );
    expect(computeFacilityContractStatus("2027-01-05", now).state).toBe(
      "expiring"
    );
    expect(computeFacilityContractStatus("2027-06-01", now).state).toBe(
      "valid"
    );
    expect(computeFacilityContractStatus("", now).state).toBe("unknown");
  });
});

describe("computeMmsReadiness", () => {
  const now = new Date(2026, 11, 21);
  it("returns 100% when all checks pass", () => {
    const r = computeMmsReadiness(sampleProject(), samplePassport(), now);
    expect(r.percent).toBe(100);
    expect(r.missing).toHaveLength(0);
  });

  it("flags missing declaration and expired facility contract", () => {
    const proj = sampleProject({
      report: {
        ...sampleProject().report,
        declarationConfirmed: false,
      },
    });
    const pass = samplePassport({
      facilityContracts: [
        {
          ...samplePassport().facilityContracts[0],
          validTo: "2026-01-01",
        },
      ],
    });
    const r = computeMmsReadiness(proj, pass, now);
    expect(r.percent).toBeLessThan(100);
    expect(r.missing.some((m) => m.id === "passport_facility")).toBe(true);
    expect(r.missing.some((m) => m.id === "report_declaration")).toBe(true);
  });
});

describe("computePlanVsActual", () => {
  it("calculates utilization percentage and budget delta accurately", () => {
    const live = {
      trips: Array.from({ length: 5 }, (_, i) => ({ id: `t${i}` })),
      athletes: Array.from({ length: 42 }, (_, i) => ({ id: `a${i}` })),
    } as unknown as MmsLiveSystemContext;
    const m = computePlanVsActual(sampleProject(), live);
    expect(m.approvedBudgetEur).toBe(5000);
    expect(m.reportedBudgetEur).toBe(1000);
    expect(m.utilizationPct).toBe(20);
    expect(m.budgetDeltaEur).toBe(4000);
    expect(m.actualCompetitions).toBe(5);
    expect(m.actualAthletes).toBe(42);
  });
});

describe("cloneMmsProjectForNextYear", () => {
  it("swaps year references and resets report registry", () => {
    const cloned = cloneMmsProjectForNextYear(sampleProject(), 2027);
    expect(cloned.year).toBe(2027);
    expect(cloned.rules.contractNumber).toBe("");
    expect(cloned.application.plannedCompetitions[0].period).toContain("2027");
    expect(cloned.application.textSections[0].content).toContain("2027");
    expect(cloned.report.documentRegistry).toHaveLength(0);
    expect(cloned.report.declarationConfirmed).toBe(false);
  });
});

describe("buildStandingsSummaryText", () => {
  it("formats medals and podium lines for narrative MMS report", () => {
    const txt = buildStandingsSummaryText(
      [
        {
          id: "1",
          athleteName: "Александър Канев",
          ageGroup: "Под 13 г.",
          discipline: "singles",
          place: "1",
          competitionCount: "16",
          tournamentTitle: "ДЛШ Първомай",
          tournamentDate: "2026-05-08",
          extractionMethod: "rtf",
        },
        {
          id: "2",
          athleteName: "Йоана Петрова",
          ageGroup: "Под 15 г.",
          discipline: "singles",
          place: "3/4",
          tournamentTitle: "ДЛШ Първомай",
          tournamentDate: "2026-05-08",
          extractionMethod: "rtf",
        },
      ],
      2026
    );
    expect(txt).toContain("1 златни, 0 сребърни, 1 бронзови");
    expect(txt).toContain("Александър Канев");
    expect(txt).toContain("конк.: 16");
  });
});
