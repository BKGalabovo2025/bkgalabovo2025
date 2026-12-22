export interface SolverTripItem {
  id: string;
  totalEUR: number;
  title?: string;
  isNational?: boolean;
}

export interface SubsidyCombinationSuggestion {
  tripIds: string[];
  sumEUR: number;
  differenceEUR: number; // targetEUR - sumEUR (0 = exact match, >0 = remaining, <0 = over)
  exactMatch: boolean;
  label?: string;
  nationalCount?: number;
}

const NATIONAL_CHAMP_RE =
  /държавн|личен шампионат|отборен шампионат|(?:^|[^\p{L}])(длш|доп|дск)(?:$|[^\p{L}])/iu;

export function isNationalChampionshipTrip(title?: string): boolean {
  return NATIONAL_CHAMP_RE.test(String(title || ""));
}

const toCents = (eur: number): number => Math.round(eur * 100);
const toEur = (cents: number): number => Math.round(cents) / 100;

/**
 * Finds up to `maxSuggestions` combinations of trips whose total sum in EUR
 * is closest to `targetEUR` (preferring exact 0.00 EUR matches first, then
 * combinations <= targetEUR or slightly above targetEUR).
 */
export function findBestTripCombinations(
  trips: SolverTripItem[],
  targetEUR: number,
  maxSuggestions: number = 3,
  options?: { preferNational?: boolean; preferFewest?: boolean }
): SubsidyCombinationSuggestion[] {
  const targetCents = toCents(targetEUR);
  if (targetCents <= 0 || trips.length === 0) {
    return [];
  }

  const validTrips = trips
    .map((t) => ({
      id: t.id,
      cents: toCents(t.totalEUR),
      isNational: Boolean(t.isNational ?? isNationalChampionshipTrip(t.title)),
    }))
    .filter((t) => t.cents > 0)
    .sort((a, b) => {
      if (options?.preferNational && a.isNational !== b.isNational) {
        return a.isNational ? -1 : 1;
      }
      return b.cents - a.cents;
    });

  if (validTrips.length === 0) return [];

  // Suffix sums for branch-and-bound pruning
  const n = validTrips.length;
  const suffixSum = new Array<number>(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    suffixSum[i] = suffixSum[i + 1] + validTrips[i].cents;
  }

  const candidates: Array<{
    tripIds: string[];
    sumCents: number;
    absDiff: number;
    nationalCount: number;
  }> = [];
  const seenKeys = new Set<string>();

  let worstAcceptedDiff = Number.MAX_SAFE_INTEGER;
  let nodesVisited = 0;
  const MAX_NODES = 120_000;

  const recordCandidate = (
    chosen: string[],
    sumCents: number,
    nationalCount: number
  ) => {
    const absDiff = Math.abs(targetCents - sumCents);
    if (
      candidates.length >= maxSuggestions * 5 &&
      absDiff > worstAcceptedDiff &&
      !(
        options?.preferNational &&
        nationalCount > 0 &&
        absDiff <= targetCents * 0.08
      )
    ) {
      return;
    }
    const key = chosen.toSorted().join(",");
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    candidates.push({ tripIds: [...chosen], sumCents, absDiff, nationalCount });
    candidates.sort((a, b) => {
      if (options?.preferNational) {
        const aOk = a.absDiff <= toCents(50) || a.absDiff <= targetCents * 0.08;
        const bOk = b.absDiff <= toCents(50) || b.absDiff <= targetCents * 0.08;
        if (aOk && bOk && b.nationalCount !== a.nationalCount) {
          return b.nationalCount - a.nationalCount;
        }
      }
      if (options?.preferFewest) {
        const aOk = a.absDiff <= toCents(20) || a.absDiff <= targetCents * 0.05;
        const bOk = b.absDiff <= toCents(20) || b.absDiff <= targetCents * 0.05;
        if (aOk && bOk && a.tripIds.length !== b.tripIds.length) {
          return a.tripIds.length - b.tripIds.length;
        }
      }
      if (a.absDiff !== b.absDiff) return a.absDiff - b.absDiff;
      // Prefer sums <= targetCents on tie
      const aUnder = a.sumCents <= targetCents ? 0 : 1;
      const bUnder = b.sumCents <= targetCents ? 0 : 1;
      if (aUnder !== bUnder) return aUnder - bUnder;
      if (b.nationalCount !== a.nationalCount) {
        return b.nationalCount - a.nationalCount;
      }
      return a.tripIds.length - b.tripIds.length;
    });
    if (candidates.length > maxSuggestions * 5) {
      candidates.length = maxSuggestions * 5;
    }
    if (candidates.length >= maxSuggestions) {
      worstAcceptedDiff = Math.max(
        ...candidates.slice(0, maxSuggestions).map((c) => c.absDiff)
      );
    }
  };

  const chosen: string[] = [];

  const dfs = (idx: number, currentSum: number, nationalCount: number) => {
    if (nodesVisited++ > MAX_NODES) return;

    if (currentSum > 0) {
      recordCandidate(chosen, currentSum, nationalCount);
    }

    if (idx >= n) return;

    // If we already exceeded target by more than worstAcceptedDiff, prune
    if (
      !options?.preferNational &&
      currentSum > targetCents &&
      currentSum - targetCents > worstAcceptedDiff
    ) {
      return;
    }
    if (
      options?.preferNational &&
      currentSum > targetCents + Math.max(toCents(50), targetCents * 0.08)
    ) {
      return;
    }

    // Even taking all remaining trips cannot get within worstAcceptedDiff
    if (
      !options?.preferNational &&
      currentSum + suffixSum[idx] < targetCents &&
      targetCents - (currentSum + suffixSum[idx]) > worstAcceptedDiff
    ) {
      return;
    }

    // Stop searching if we already have `maxSuggestions` exact 0.00 matches
    const exactCount = candidates.filter((c) => c.absDiff === 0).length;
    if (
      !options?.preferNational &&
      exactCount >= maxSuggestions &&
      currentSum === targetCents
    ) {
      return;
    }

    // Branch 1: include validTrips[idx]
    chosen.push(validTrips[idx].id);
    dfs(
      idx + 1,
      currentSum + validTrips[idx].cents,
      nationalCount + (validTrips[idx].isNational ? 1 : 0)
    );
    chosen.pop();

    // Branch 2: skip validTrips[idx]
    dfs(idx + 1, currentSum, nationalCount);
  };

  dfs(0, 0, 0);

  return candidates.slice(0, maxSuggestions).map((c) => ({
    tripIds: c.tripIds,
    sumEUR: toEur(c.sumCents),
    differenceEUR: toEur(targetCents - c.sumCents),
    exactMatch: c.absDiff === 0,
    nationalCount: c.nationalCount,
  }));
}

/**
 * Generates up to 3 distinct strategic suggestion variants:
 * 1) Priority: National championships (ДЛШ / ДОП / ДСК)
 * 2) Closest match to 0.00 EUR
 * 3) Fewest trips needed
 */
export function findStrategicTripCombinations(
  trips: SolverTripItem[],
  targetEUR: number
): SubsidyCombinationSuggestion[] {
  const out: SubsidyCombinationSuggestion[] = [];
  const seen = new Set<string>();

  const pushUnique = (
    sug: SubsidyCombinationSuggestion | undefined,
    label: string
  ) => {
    if (!sug) return;
    const key = sug.tripIds.toSorted().join(",");
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ ...sug, label });
  };

  const nat = findBestTripCombinations(trips, targetEUR, 2, {
    preferNational: true,
  });
  if (nat[0] && (nat[0].nationalCount || 0) > 0) {
    pushUnique(nat[0], "Приоритет: Държавни първенства");
  }

  const exact = findBestTripCombinations(trips, targetEUR, 3);
  pushUnique(exact[0], "Най-близко до 0.00 €");

  const fewest = findBestTripCombinations(trips, targetEUR, 2, {
    preferFewest: true,
  });
  pushUnique(fewest[0], "Най-малко командировки");

  // Fill up to 3 slots if duplicates collapsed
  for (const extra of [...exact.slice(1), ...nat.slice(1)]) {
    if (out.length >= 3) break;
    pushUnique(extra, `Алтернатива ${out.length + 1}`);
  }

  return out;
}
