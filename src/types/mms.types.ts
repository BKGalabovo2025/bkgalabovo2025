export const BGN_PER_EUR = 1.95583;

export interface MmsCoachRecord {
  id: string;
  name: string;
  role: string; // напр. "Треньор" | "Длъжностно лице"
  zfvsRegNumber: string; // Рег. № по чл. 9, ал. 1, т. 4 от ЗФВС
  qualification: string;
  ageGroups: string;
  contractType: "трудов" | "граждански";
  contractNumber: string;
  contractDate: string;
  monthlyGrossEur: number;
  months: number;
}

export interface MmsFacilityContract {
  id: string;
  facilityName: string;
  location: string;
  ownership: string; // напр. "Общинска" / "Частна"
  contractNumber: string;
  contractDate: string;
  validFrom: string;
  validTo: string;
  landlord: string;
  isAnnex?: boolean;
  notes?: string;
}

export interface MmsPreviousFundingRow {
  id: string;
  year: number;
  mmsAmountEur: number;
  municipalityAmountEur: number;
  federationAmountEur: number;
  sponsorsAmountEur: number;
  sourceNote?: string;
  isManual?: boolean;
}

export interface MmsPublicityChannels {
  websiteUrl: string;
  facebookUrl: string;
  instagramUrl: string;
  youtubeUrl: string;
  mediaAndEventsNotes: string;
}

export interface MmsClubPassport {
  siteId: string;
  clubName: string;
  eik: string;
  address: string;
  representativeName: string;
  representativeRole: string;
  representativePhone: string;
  representativeEmail: string;
  sport: string;
  federation: string;
  unitedClub: string;
  zfvsRegNumber: string;
  bankName: string;
  iban: string;
  bic: string;
  accountHolder: string;
  coordinatorName: string;
  coordinatorRole: string;
  coordinatorPhone: string;
  coordinatorEmail: string;
  coaches: MmsCoachRecord[];
  facilityContracts: MmsFacilityContract[];
  previousFunding: MmsPreviousFundingRow[];
  publicityChannels?: MmsPublicityChannels;
  updatedAt: string;
}

export type MmsDocKind =
  | "program"
  | "methodology"
  | "contract"
  | "draft_calendar"
  | "app_form"
  | "app_tables"
  | "report_content"
  | "report_finance"
  | "declaration"
  | "other";

export interface MmsUploadedDoc {
  id: string;
  kind: MmsDocKind;
  name: string;
  fileId: string;
  url: string;
  uploadedAt: string;
  aiAnalyzed?: boolean;
  extractedSummary?: string;
  extractedRules?: Partial<MmsContractRules>;
}

export interface MmsContractRules {
  approvedTotalEur: number;
  contractNumber: string;
  contractDate: string;
  periodFrom: string;
  periodTo: string;
  reportDeadline: string;
  maxRecoveryPct: number; // напр. 10
  maxMtoPct: number; // напр. 20 (до 25 000 €) / 30 (над 25 000 €)
  maxCoachesPct: number; // напр. 20 / 30
  maxOrgPct: number; // напр. 10
  minLicensedInDp: number; // напр. 10
  minFinalists: number; // напр. 1
  notes: string[];
}

export interface MmsPlannedCampRow {
  id: string;
  name: string;
  location: string;
  period: string;
  athletesCount: number;
  ageGroup: string;
  coachesCount: number;
  officialsCount: number;
  days: number;
  boardingPerDayEur: number;
  transportTotalEur: number;
  insuranceAbroadEur: number;
  sourceLabel?: string;
}

export type MmsCompetitionCategory = "dsk" | "msk" | "national";

export interface MmsPlannedCompetitionRow {
  id: string;
  category: MmsCompetitionCategory;
  title: string;
  period: string;
  location: string;
  ageGroup: string;
  athletesCount: number;
  coachesCount: number;
  officialsCount: number;
  days: number;
  boardingPerDayEur: number;
  participationFeeEur: number;
  transportTotalEur: number;
  insuranceTotalEur: number;
  sourceLabel?: string;
}

export interface MmsPlannedMtoRow {
  id: string;
  group: "equipment" | "apparel";
  name: string;
  athletesCount: number;
  coachesCount: number;
  officialsCount: number;
  quantity: number;
  unitPriceEur: number;
  sourceLabel?: string;
}

export interface MmsPlannedOrgRow {
  id: string;
  name: string;
  quantity: number;
  unitPriceEur: number;
  sourceLabel?: string;
}

export interface MmsTextBlock {
  key: string;
  title: string;
  content: string;
  sourceLabel: string;
  updatedAt?: string;
}

export interface MmsProtocolDraft {
  protocolNumber: string;
  protocolDate: string;
  decisionNumber: string;
  startTime: string;
  location: string;
  chairperson: string;
  secretary: string;
  membersPresent: number;
  membersTotal: number;
  agendaItem: string;
  decisionText: string;
  purpose: "application" | "report";
}

export interface MmsApplicationData {
  plannedCamps: MmsPlannedCampRow[];
  plannedRecoveryEur: number;
  plannedCompetitions: MmsPlannedCompetitionRow[];
  plannedMto: MmsPlannedMtoRow[];
  plannedFacilityRentEur: number;
  plannedOrgExpenses: MmsPlannedOrgRow[];
  plannedOwnFundsEur: number;
  plannedOwnFundsSource: string;
  textSections: MmsTextBlock[];
  protocol: MmsProtocolDraft;
}

export interface MmsDocumentRegistryRow {
  id: string;
  orderNo: number;
  activityCode: string; // "1", "1.1", "2", "3", "4", "5", "6", "7"
  activityLabel: string;
  docType: string;
  docNumber: string;
  docDate: string;
  supplier: string;
  description: string;
  amountEur: number;
  hasPaymentProof: boolean;
  paymentDocInfo: string;
  boardingDetailsOk: boolean; // за нощувки по чл. 7, ал. 1.1.2
  sourceLabel: string;
}

export interface MmsReportData {
  subsidyId?: string;
  textSections: MmsTextBlock[];
  documentRegistry: MmsDocumentRegistryRow[];
  declarationConfirmed: boolean;
  protocol: MmsProtocolDraft;
}

export interface MmsYearProject {
  siteId: string;
  year: number;
  uploadedDocs: MmsUploadedDoc[];
  rules: MmsContractRules;
  application: MmsApplicationData;
  report: MmsReportData;
  updatedAt: string;
}

export interface MmsStandingSummaryRow {
  id: string;
  athleteName: string;
  ageGroup: string;
  discipline: string;
  place: string;
  competitionCount: string;
  partnerName?: string;
  tournamentTitle: string;
  tournamentDate: string;
  location?: string;
  period?: string;
  category: MmsCompetitionCategory;
  sourceLabel: string;
}

export interface MmsLiveSystemContext {
  year: number;
  athletes: Array<{
    id: string;
    name: string;
    birthDate: string;
    ageGroup: string;
    isLicensed: boolean;
    isNationalTeamAthlete: boolean;
    nationalTeamYear: string;
    enteredSportsSchool: boolean;
    sportsSchoolYear: string;
    isCoach: boolean;
  }>;
  standings: MmsStandingSummaryRow[];
  subsidies: Array<{
    id: string;
    title: string;
    funder: string;
    amountEur: number;
    expensesByCategory: Record<string, number>;
    linkedTripIds: string[];
    linkedInvoiceIds: string[];
  }>;
  invoices: Array<{
    id: string;
    category: string;
    description: string;
    supplier: string;
    amountEur: number;
    invoiceNumber: string;
    date: string;
    hasFile: boolean;
    hasPaymentOrder: boolean;
    paymentOrderNumber?: string;
    paymentOrderDate?: string;
    linkedTripId?: string;
  }>;
  trips: Array<{
    id: string;
    orderNumber: string;
    protocolNumber: string;
    decisionNumber: string;
    title: string;
    startDate: string;
    endDate: string;
    location: string;
    category: "dsk" | "msk" | "national";
    daysCount: number;
    participantsCount: number;
    totalEur: number;
    transportEur: number;
    dailyEur: number;
    accommodationEur: number;
    feesEur: number;
    boardMembers?: string[];
    protocolSecretary?: string;
  }>;
  usedProtocolNumbers: string[];
  usedDecisionNumbers: string[];
  nextProtocolNumberSuggestion: string;
  nextDecisionNumberSuggestion: string;
}

export function createDefaultPassport(siteId: string): MmsClubPassport {
  return {
    siteId,
    clubName: "СНЦ „Бадминтон клуб Гълъбово”",
    eik: "176641351",
    address: "гр. Гълъбово, обл. Стара Загора, пк 6280, ул. Иван Вазов 22",
    representativeName: "Мира Петрова Георгиева",
    representativeRole: "Председател",
    representativePhone: "+359899829923",
    representativeEmail: "bk_galabovo@abv.bg",
    sport: "Бадминтон",
    federation: "БФ Бадминтон",
    unitedClub: "",
    zfvsRegNumber: "Рег. № 148-022 / 10.01.2020 година",
    bankName: "БАНКА ДСК – ЕАД",
    iban: "BG96STSA93000021507239",
    bic: "STSABGSF",
    accountHolder: "СНЦ „Бадминтон клуб Гълъбово”",
    coordinatorName: "Мира Петрова Георгиева",
    coordinatorRole: "Председател",
    coordinatorPhone: "0899829923",
    coordinatorEmail: "georgieva.mira@abv.bg",
    coaches: [],
    facilityContracts: [
      {
        id: "default-energetik",
        facilityName: "Спортна зала „Енергетик“",
        location: "гр. Гълъбово",
        ownership: "Общинска",
        contractNumber: "",
        contractDate: "",
        validFrom: "",
        validTo: "",
        landlord: "Община Гълъбово",
        isAnnex: false,
      },
    ],
    previousFunding: [
      {
        id: "prev-2024",
        year: 2024,
        mmsAmountEur: 0,
        municipalityAmountEur: 0,
        federationAmountEur: 0,
        sponsorsAmountEur: 0,
        isManual: true,
      },
      {
        id: "prev-2025",
        year: 2025,
        mmsAmountEur: 0,
        municipalityAmountEur: 0,
        federationAmountEur: 0,
        sponsorsAmountEur: 0,
        isManual: true,
      },
    ],
    publicityChannels: {
      websiteUrl: "https://bkgalabovo.alle.bg/",
      facebookUrl: "https://www.facebook.com/badmintongalabovo/",
      instagramUrl: "https://www.instagram.com/badminton.galabovo/",
      youtubeUrl: "https://www.youtube.com/@BKGalabovo",
      mediaAndEventsNotes: "",
    },
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultRules(year: number): MmsContractRules {
  return {
    approvedTotalEur: year === 2026 ? 6430 : 0,
    contractNumber: "",
    contractDate: "",
    periodFrom: `${year}-01-01`,
    periodTo: `${year}-12-31`,
    reportDeadline: `${year + 1}-01-31`,
    maxRecoveryPct: 10,
    maxMtoPct: 20,
    maxCoachesPct: 20,
    maxOrgPct: 10,
    minLicensedInDp: 10,
    minFinalists: 1,
    notes: [
      "Разходите се признават само за лица и дейности от одобрения проект (или след уведомление до ММС поне 7 дни преди промяната).",
      "Едно лице може да получава средства по Програмата само за една длъжност (спортист, треньор или длъжностно лице).",
      "Документите за пансионат трябва да съдържат: брой нощувки, брой лица, поименен списък и вид изхранване.",
    ],
  };
}
