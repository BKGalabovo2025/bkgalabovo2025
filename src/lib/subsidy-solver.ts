export interface SolverTripItem {
  id: string;
  totalEUR: number;
}

export interface SubsidyCombinationSuggestion {
  tripIds: string[];
  sumEUR: number;
  differenceEUR: number; // targetEUR - sumEUR (0 = exact match, >0 = remaining, <0 = over)
  exactMatch: boolean;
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
  maxSuggestions: number = 3
): SubsidyCombinationSuggestion[] {
  const targetCents = toCents(targetEUR);
  if (targetCents <= 0 || trips.length === 0) {
    return [];
  }

  const validTrips = trips
    .map((t) => ({ id: t.id, cents: toCents(t.totalEUR) }))
    .filter((t) => t.cents > 0)
    .sort((a, b) => b.cents - a.cents);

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
  }> = [];
  const seenKeys = new Set<string>();

  let worstAcceptedDiff = Number.MAX_SAFE_INTEGER;
  let nodesVisited = 0;
  const MAX_NODES = 120_000;

  const recordCandidate = (chosen: string[], sumCents: number) => {
    const absDiff = Math.abs(targetCents - sumCents);
    if (
      candidates.length >= maxSuggestions * 4 &&
      absDiff > worstAcceptedDiff
    ) {
      return;
    }
    const key = [...chosen].sort().join(",");
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    candidates.push({ tripIds: [...chosen], sumCents, absDiff });
    candidates.sort((a, b) => {
      if (a.absDiff !== b.absDiff) return a.absDiff - b.absDiff;
      // Prefer sums <= targetCents on tie
      const aUnder = a.sumCents <= targetCents ? 0 : 1;
      const bUnder = b.sumCents <= targetCents ? 0 : 1;
      if (aUnder !== bUnder) return aUnder - bUnder;
      return a.tripIds.length - b.tripIds.length;
    });
    if (candidates.length > maxSuggestions * 4) {
      candidates.length = maxSuggestions * 4;
    }
    if (candidates.length >= maxSuggestions) {
      worstAcceptedDiff = candidates[candidates.length - 1].absDiff;
    }
  };

  const chosen: string[] = [];

  const dfs = (idx: number, currentSum: number) => {
    if (nodesVisited++ > MAX_NODES) return;

    if (currentSum > 0) {
      recordCandidate(chosen, currentSum);
    }

    if (idx >= n) return;

    // If we already exceeded target by more than worstAcceptedDiff, prune
    if (
      currentSum > targetCents &&
      currentSum - targetCents > worstAcceptedDiff
    ) {
      return;
    }

    // Even taking all remaining trips cannot get within worstAcceptedDiff
    if (
      currentSum + suffixSum[idx] < targetCents &&
      targetCents - (currentSum + suffixSum[idx]) > worstAcceptedDiff
    ) {
      return;
    }

    // Stop searching if we already have `maxSuggestions` exact 0.00 matches
    const exactCount = candidates.filter((c) => c.absDiff === 0).length;
    if (exactCount >= maxSuggestions && currentSum === targetCents) return;

    // Branch 1: include validTrips[idx]
    chosen.push(validTrips[idx].id);
    dfs(idx + 1, currentSum + validTrips[idx].cents);
    chosen.pop();

    // Branch 2: skip validTrips[idx]
    dfs(idx + 1, currentSum);
  };

  dfs(0, 0);

  return candidates.slice(0, maxSuggestions).map((c) => ({
    tripIds: c.tripIds,
    sumEUR: toEur(c.sumCents),
    differenceEUR: toEur(targetCents - c.sumCents),
    exactMatch: c.absDiff === 0,
  }));
}
