export type StandingsDiscipline =
  "singles" | "doubles_men" | "doubles_women" | "mixed_doubles";

export const STANDINGS_DISCIPLINE_LABELS: Record<StandingsDiscipline, string> =
  {
    singles: "Единично",
    doubles_men: "Двойки момчета / юноши / младежи / мъже",
    doubles_women: "Двойки момичета / девойки / жени",
    mixed_doubles: "Смесени двойки",
  };

export const STANDINGS_DISCIPLINE_SHORT_LABELS: Record<
  StandingsDiscipline,
  string
> = {
  singles: "Единично",
  doubles_men: "Двойки (мъже/момчета)",
  doubles_women: "Двойки (жени/момичета)",
  mixed_doubles: "Смесени двойки",
};

export interface StandingsRow {
  id: string;
  memberId?: string;
  athleteName: string;
  ageGroup: string;
  discipline: StandingsDiscipline;
  disciplineLabel?: string;
  place: string;
  competitionCount?: string;
  partnerName?: string;
  tournamentTitle: string;
  tournamentDate: string;
  sourceFileId?: string;
  sourceFileName?: string;
  sourceFileUrl?: string;
  tripId?: string;
  eventId?: string;
  extractionMethod: "rtf" | "ai" | "manual";
}

export interface StandingsSourceFile {
  fileId: string;
  name: string;
  url: string;
  tournamentTitle: string;
  tournamentDate: string;
  tripId?: string;
  eventId?: string;
  isExtracted: boolean;
  extractedCount: number;
  fileKind: "rtf" | "pdf" | "image" | "word" | "excel" | "other";
}

export interface StandingsReportData {
  year: number;
  siteId: string;
  updatedAt: string;
  rows: StandingsRow[];
  sources: StandingsSourceFile[];
}
