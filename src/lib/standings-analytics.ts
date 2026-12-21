import {
  getMemberDisplayName,
  matchAthleteWithConfidence,
  normalizeNameToLatinTokens,
  type SimpleMemberRef,
} from "@/lib/protocol-athlete-matcher";
import type {
  StandingsRow,
  StandingsSourceFile,
} from "@/types/standings-report.types";

export interface DuplicateStandingGroup {
  key: string;
  label: string;
  rows: StandingsRow[];
  recommendedKeepId: string;
  duplicateIdsToRemove: string[];
}

export interface VerificationQueueItem {
  row: StandingsRow;
  suggestedMemberId?: string;
  suggestedMemberName?: string;
  confidence: number;
  reason: "fuzzy" | "unmatched";
}

export interface MedalTableEntry {
  key: string;
  memberId?: string;
  athleteName: string;
  gold: number;
  silver: number;
  bronze: number;
  podium: number;
  total: number;
  tournaments: number;
}

export interface SeasonComparison {
  currentYear: number;
  previousYear: number;
  current: {
    total: number;
    gold: number;
    silver: number;
    bronze: number;
    podium: number;
    uniqueAthletes: number;
  };
  previous: {
    total: number;
    gold: number;
    silver: number;
    bronze: number;
    podium: number;
    uniqueAthletes: number;
  };
  delta: {
    total: number;
    gold: number;
    silver: number;
    bronze: number;
    podium: number;
    uniqueAthletes: number;
  };
}

export interface SourceQualityStats {
  fileId: string;
  totalRows: number;
  exactCount: number;
  reviewCount: number;
  unmatchedCount: number;
}

export interface TripCrossCheckResult {
  tripId: string;
  tournamentTitle: string;
  tournamentDate: string;
  matchedInBoth: Array<{
    memberId?: string;
    name: string;
    places: string[];
  }>;
  missingInStandings: Array<{
    memberId?: string;
    name: string;
  }>;
  missingInTrip: Array<{
    memberId?: string;
    name: string;
    places: string[];
  }>;
}

function normText(raw?: string): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function normAthleteKey(raw?: string): string {
  const tokens = normalizeNameToLatinTokens(String(raw || ""));
  return tokens.length > 0 ? tokens.toSorted().join(" ") : normText(raw);
}

function parsePlaceCategory(
  place?: string
): "gold" | "silver" | "bronze" | "other" {
  const p = String(place || "").trim();
  if (p === "1" || p === "1." || p === "1-во") return "gold";
  if (p === "2" || p === "2." || p === "2-ро") return "silver";
  if (p === "3" || p === "3/4" || p === "3." || p === "3-то") return "bronze";
  return "other";
}

function rowRichnessScore(r: StandingsRow): number {
  let score = 0;
  if (r.memberId) score += 5;
  if (r.competitionCount) score += 3;
  if (r.partnerName) score += 2;
  if (r.disciplineLabel) score += 2;
  if (r.sourceFileId) score += 2;
  if (r.tripId) score += 1;
  if (r.eventId) score += 1;
  if (r.extractionMethod === "manual") score += 2;
  else if (r.extractionMethod === "rtf") score += 1;
  return score;
}

/**
 * Finds duplicate standings rows (same athlete, date, discipline, place, age group)
 * across multiple uploaded files or manual entries.
 */
export function detectDuplicateStandings(
  rows: StandingsRow[]
): DuplicateStandingGroup[] {
  const groups = new Map<string, StandingsRow[]>();
  for (const r of rows) {
    const key = [
      normAthleteKey(r.athleteName),
      normText(r.tournamentDate),
      r.discipline,
      normText(r.place),
      normText(r.ageGroup),
    ].join("|");
    const list = groups.get(key) || [];
    list.push(r);
    groups.set(key, list);
  }

  const out: DuplicateStandingGroup[] = [];
  for (const [key, list] of groups.entries()) {
    if (list.length < 2) continue;
    const sorted = [...list].toSorted(
      (a, b) => rowRichnessScore(b) - rowRichnessScore(a)
    );
    const keep = sorted[0];
    const removeIds = sorted.slice(1).map((r) => r.id);
    out.push({
      key,
      label: `${keep.athleteName} • ${keep.place} място • ${keep.ageGroup} • ${keep.tournamentTitle}`,
      rows: sorted,
      recommendedKeepId: keep.id,
      duplicateIdsToRemove: removeIds,
    });
  }
  return out;
}

/**
 * Identifies standings rows that are not explicitly linked to a club memberId
 * or only have fuzzy match confidence (80–98%).
 */
export function buildVerificationQueue(
  rows: StandingsRow[],
  members: SimpleMemberRef[]
): VerificationQueueItem[] {
  const out: VerificationQueueItem[] = [];
  for (const r of rows) {
    if (r.memberId) continue;
    const match = matchAthleteWithConfidence(r.athleteName, members, 80);
    if (!match) {
      out.push({
        row: r,
        confidence: 0,
        reason: "unmatched",
      });
    } else if (match.confidence < 99) {
      out.push({
        row: r,
        suggestedMemberId: match.member.id,
        suggestedMemberName: getMemberDisplayName(match.member),
        confidence: match.confidence,
        reason: "fuzzy",
      });
    }
  }
  return out.toSorted((a, b) => b.confidence - a.confidence);
}

/**
 * Computes per-source quality breakdown (exact 99–100%, review 80–98%, unmatched).
 */
export function computeSourceQuality(
  sources: StandingsSourceFile[],
  rows: StandingsRow[],
  members: SimpleMemberRef[]
): Record<string, SourceQualityStats> {
  const byFile = new Map<string, StandingsRow[]>();
  for (const r of rows) {
    if (!r.sourceFileId) continue;
    const list = byFile.get(r.sourceFileId) || [];
    list.push(r);
    byFile.set(r.sourceFileId, list);
  }

  const out: Record<string, SourceQualityStats> = {};
  for (const src of sources) {
    const fileRows = byFile.get(src.fileId) || [];
    let exactCount = 0;
    let reviewCount = 0;
    let unmatchedCount = 0;
    for (const r of fileRows) {
      if (r.memberId) {
        exactCount++;
        continue;
      }
      const match = matchAthleteWithConfidence(r.athleteName, members, 80);
      if (!match) unmatchedCount++;
      else if (match.confidence >= 99) exactCount++;
      else reviewCount++;
    }
    out[src.fileId] = {
      fileId: src.fileId,
      totalRows: fileRows.length,
      exactCount,
      reviewCount,
      unmatchedCount,
    };
  }
  return out;
}

/**
 * Builds the club Medal Table / Hall of Fame sorted by gold, silver, bronze, total.
 */
export function computeMedalTable(rows: StandingsRow[]): MedalTableEntry[] {
  const map = new Map<
    string,
    {
      memberId?: string;
      athleteName: string;
      gold: number;
      silver: number;
      bronze: number;
      total: number;
      tournamentKeys: Set<string>;
    }
  >();

  for (const r of rows) {
    const key = r.memberId || normAthleteKey(r.athleteName);
    if (!key) continue;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        memberId: r.memberId,
        athleteName: r.athleteName,
        gold: 0,
        silver: 0,
        bronze: 0,
        total: 0,
        tournamentKeys: new Set(),
      };
      map.set(key, entry);
    }
    if (!entry.memberId && r.memberId) {
      entry.memberId = r.memberId;
    }
    const cat = parsePlaceCategory(r.place);
    if (cat === "gold") entry.gold++;
    else if (cat === "silver") entry.silver++;
    else if (cat === "bronze") entry.bronze++;
    entry.total++;
    const tKey = `${normText(r.tournamentDate)}|${normText(r.tournamentTitle)}`;
    if (tKey !== "|") entry.tournamentKeys.add(tKey);
  }

  return Array.from(map.entries())
    .map(([key, e]) => ({
      key,
      memberId: e.memberId,
      athleteName: e.athleteName,
      gold: e.gold,
      silver: e.silver,
      bronze: e.bronze,
      podium: e.gold + e.silver + e.bronze,
      total: e.total,
      tournaments: e.tournamentKeys.size,
    }))
    .toSorted((a, b) => {
      if (b.gold !== a.gold) return b.gold - a.gold;
      if (b.silver !== a.silver) return b.silver - a.silver;
      if (b.bronze !== a.bronze) return b.bronze - a.bronze;
      if (b.total !== a.total) return b.total - a.total;
      return a.athleteName.localeCompare(b.athleteName, "bg");
    });
}

function summarizeSeason(rows: StandingsRow[]) {
  let gold = 0;
  let silver = 0;
  let bronze = 0;
  const athletes = new Set<string>();
  for (const r of rows) {
    const cat = parsePlaceCategory(r.place);
    if (cat === "gold") gold++;
    else if (cat === "silver") silver++;
    else if (cat === "bronze") bronze++;
    const k = r.memberId || normAthleteKey(r.athleteName);
    if (k) athletes.add(k);
  }
  return {
    total: rows.length,
    gold,
    silver,
    bronze,
    podium: gold + silver + bronze,
    uniqueAthletes: athletes.size,
  };
}

/**
 * Compares standings metrics between currentYear and previousYear.
 */
export function compareSeasons(
  currentRows: StandingsRow[],
  previousRows: StandingsRow[],
  currentYear: number,
  previousYear: number
): SeasonComparison {
  const current = summarizeSeason(currentRows);
  const previous = summarizeSeason(previousRows);
  return {
    currentYear,
    previousYear,
    current,
    previous,
    delta: {
      total: current.total - previous.total,
      gold: current.gold - previous.gold,
      silver: current.silver - previous.silver,
      bronze: current.bronze - previous.bronze,
      podium: current.podium - previous.podium,
      uniqueAthletes: current.uniqueAthletes - previous.uniqueAthletes,
    },
  };
}

/**
 * Cross-checks athletes listed in a business trip against extracted standings rows.
 */
export function crossCheckTripAttendees(params: {
  tripId: string;
  tournamentTitle: string;
  tournamentDate: string;
  tripAttendees: Array<{ memberId?: string; name: string }>;
  rows: StandingsRow[];
}): TripCrossCheckResult {
  const { tripId, tournamentTitle, tournamentDate, tripAttendees, rows } =
    params;
  const matchingRows = rows.filter(
    (r) =>
      r.tripId === tripId ||
      (normText(tournamentTitle) &&
        normText(r.tournamentTitle) === normText(tournamentTitle))
  );

  const memberRefs: SimpleMemberRef[] = tripAttendees.map((a, idx) => ({
    id: a.memberId || `__trip_${idx}_${a.name}`,
    name: a.name,
  }));

  const attendeeHits = new Map<string, string[]>();
  const unmatchedStandingsMap = new Map<
    string,
    { memberId?: string; name: string; places: string[] }
  >();

  for (const r of matchingRows) {
    let matchedRefId: string | null = null;
    if (r.memberId) {
      const direct = memberRefs.find((m) => m.id === r.memberId);
      if (direct) matchedRefId = direct.id;
    }
    if (!matchedRefId) {
      const fuzzy = matchAthleteWithConfidence(r.athleteName, memberRefs, 85);
      if (fuzzy) matchedRefId = fuzzy.member.id;
    }

    if (matchedRefId) {
      const list = attendeeHits.get(matchedRefId) || [];
      if (r.place) list.push(String(r.place));
      attendeeHits.set(matchedRefId, list);
    } else {
      const key = r.memberId || normAthleteKey(r.athleteName);
      const entry = unmatchedStandingsMap.get(key) || {
        memberId: r.memberId,
        name: r.athleteName,
        places: [],
      };
      if (r.place) entry.places.push(String(r.place));
      unmatchedStandingsMap.set(key, entry);
    }
  }

  const matchedInBoth: TripCrossCheckResult["matchedInBoth"] = [];
  const missingInStandings: TripCrossCheckResult["missingInStandings"] = [];

  for (let i = 0; i < tripAttendees.length; i++) {
    const a = tripAttendees[i];
    const refId = a.memberId || `__trip_${i}_${a.name}`;
    const places = attendeeHits.get(refId);
    if (places && places.length > 0) {
      matchedInBoth.push({
        memberId: a.memberId,
        name: a.name,
        places,
      });
    } else {
      missingInStandings.push({
        memberId: a.memberId,
        name: a.name,
      });
    }
  }

  return {
    tripId,
    tournamentTitle,
    tournamentDate,
    matchedInBoth,
    missingInStandings,
    missingInTrip: Array.from(unmatchedStandingsMap.values()),
  };
}

const DOUBLES_DISCIPLINES = new Set([
  "doubles_men",
  "doubles_women",
  "mixed_doubles",
]);

/**
 * Ensures that when a doubles row has a partner who is also a club member,
 * both athletes get their own linked standing row so neither loses the medal.
 */
export function expandDoublesPartnerRows(
  rows: StandingsRow[],
  members: SimpleMemberRef[]
): { rows: StandingsRow[]; addedCount: number } {
  const seenKeys = new Set<string>();
  const makeKey = (r: StandingsRow) =>
    [
      r.memberId || normAthleteKey(r.athleteName),
      normText(r.tournamentDate),
      normText(r.ageGroup),
      r.discipline,
      normText(r.place),
    ].join("|");

  for (const r of rows) {
    seenKeys.add(makeKey(r));
  }

  const out: StandingsRow[] = [...rows];
  let addedCount = 0;

  for (const r of rows) {
    if (!DOUBLES_DISCIPLINES.has(r.discipline) || !r.partnerName?.trim()) {
      continue;
    }
    const partnerMatch = matchAthleteWithConfidence(r.partnerName, members, 90);
    if (!partnerMatch) continue;
    const partnerId = partnerMatch.member.id;
    if (r.memberId && partnerId === r.memberId) continue;

    const partnerFullName = getMemberDisplayName(partnerMatch.member);
    const mirrored: StandingsRow = {
      ...r,
      id: `${r.id}_partner_${partnerId}`,
      memberId: partnerId,
      athleteName: partnerFullName,
      partnerName: r.athleteName,
    };

    const key = makeKey(mirrored);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    out.push(mirrored);
    addedCount++;
  }

  return { rows: out, addedCount };
}

export interface StandingsDiffResult {
  added: StandingsRow[];
  changed: Array<{ before: StandingsRow; after: StandingsRow }>;
  removed: StandingsRow[];
  unchangedCount: number;
}

/**
 * Computes a human-readable diff between existing extracted rows for a file
 * and newly rescanned rows before overwriting Firestore.
 */
export function computeStandingsDiff(
  existingRows: StandingsRow[],
  nextRows: StandingsRow[]
): StandingsDiffResult {
  const rowIdentity = (r: StandingsRow) =>
    [normAthleteKey(r.athleteName), normText(r.ageGroup), r.discipline].join(
      "|"
    );

  const existingByKey = new Map<string, StandingsRow>();
  for (const r of existingRows) {
    existingByKey.set(rowIdentity(r), r);
  }

  const nextByKey = new Map<string, StandingsRow>();
  for (const r of nextRows) {
    nextByKey.set(rowIdentity(r), r);
  }

  const added: StandingsRow[] = [];
  const changed: Array<{ before: StandingsRow; after: StandingsRow }> = [];
  const removed: StandingsRow[] = [];
  let unchangedCount = 0;

  for (const [key, nextRow] of nextByKey.entries()) {
    const prevRow = existingByKey.get(key);
    if (!prevRow) {
      added.push(nextRow);
      continue;
    }
    const isDifferent =
      normText(prevRow.place) !== normText(nextRow.place) ||
      normText(prevRow.competitionCount) !==
        normText(nextRow.competitionCount) ||
      normText(prevRow.partnerName) !== normText(nextRow.partnerName) ||
      (prevRow.memberId || "") !== (nextRow.memberId || "");
    if (isDifferent) {
      changed.push({ before: prevRow, after: nextRow });
    } else {
      unchangedCount++;
    }
  }

  for (const [key, prevRow] of existingByKey.entries()) {
    if (!nextByKey.has(key)) {
      removed.push(prevRow);
    }
  }

  return { added, changed, removed, unchangedCount };
}

export type TeamGender = "male" | "female" | "unknown";

const MALE_TEAM_RE =
  /\b(момчета|юноши|младежи|мъже|мъжки|boys|men|ms|md|б\.?\s*отб)/i;
const FEMALE_TEAM_RE =
  /\b(момичета|девойки|жени|женски|girls|women|ws|wd|д\.?\s*отб)/i;

/**
 * Returns true if the standing row represents a club team result (e.g. "БК Гълъбово")
 * rather than an individual athlete.
 */
export function isTeamStandingRow(
  row: Pick<StandingsRow, "athleteName" | "memberId">
): boolean {
  if (row.memberId) return false;
  const lower = String(row.athleteName || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return (
    lower.includes("гълъбово") ||
    lower.includes("galabovo") ||
    lower === "отбор" ||
    lower.startsWith("бк ")
  );
}

/**
 * Detects whether a team standing row belongs to the boys/men or girls/women team.
 * Returns "unknown" when the label/title mentions both genders (e.g. "юноши и девойки").
 */
export function inferTeamGender(
  row: Pick<
    StandingsRow,
    "discipline" | "disciplineLabel" | "tournamentTitle" | "athleteName"
  >
): TeamGender {
  const checkText = (text: string): TeamGender => {
    const t = String(text || "").toLowerCase();
    const hasMale = MALE_TEAM_RE.test(t);
    const hasFemale = FEMALE_TEAM_RE.test(t);
    if (hasMale && !hasFemale) return "male";
    if (hasFemale && !hasMale) return "female";
    return "unknown";
  };

  // 1. Most specific: athleteName / disciplineLabel
  const byLabel = checkText(
    `${row.athleteName || ""} ${row.disciplineLabel || ""}`
  );
  if (byLabel !== "unknown") return byLabel;

  // 2. Discipline enum
  if (row.discipline === "doubles_men") return "male";
  if (row.discipline === "doubles_women") return "female";

  // 3. Fallback: tournamentTitle (only if unambiguous)
  return checkText(row.tournamentTitle || "");
}

export function normalizeMemberGender(raw?: string | null): TeamGender {
  const g = String(raw || "")
    .trim()
    .toLowerCase();
  if (
    g === "male" ||
    g === "m" ||
    g === "м" ||
    g.startsWith("мъж") ||
    g.startsWith("момч")
  ) {
    return "male";
  }
  if (
    g === "female" ||
    g === "f" ||
    g === "ж" ||
    g.startsWith("жен") ||
    g.startsWith("момич") ||
    g.startsWith("девой")
  ) {
    return "female";
  }
  return "unknown";
}

export function filterAttendeesByTeamGender<
  T extends { memberId: string; name: string; gender?: string | null },
>(attendees: T[], targetGender: "male" | "female"): T[] {
  return attendees.filter(
    (a) => normalizeMemberGender(a.gender) === targetGender
  );
}
