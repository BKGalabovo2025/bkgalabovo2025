import { describe, expect, it } from "vitest";

import { findBestTripCombinations } from "@/lib/subsidy-solver";

describe("findBestTripCombinations", () => {
  it("finds an exact 0.00 EUR match when one exists", () => {
    const trips = [
      { id: "t1", totalEUR: 500 },
      { id: "t2", totalEUR: 1200.5 },
      { id: "t3", totalEUR: 730.5 },
      { id: "t4", totalEUR: 2000 },
    ];
    // 6580 - 489 - 1260 - 900 = 3931; t2 + t3 + t4 = 3931.00
    const suggestions = findBestTripCombinations(trips, 3931);
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions[0].exactMatch).toBe(true);
    expect(suggestions[0].differenceEUR).toBe(0);
    expect(suggestions[0].sumEUR).toBe(3931);
    expect(new Set(suggestions[0].tripIds)).toEqual(
      new Set(["t2", "t3", "t4"])
    );
  });

  it("finds closest match when exact 0.00 EUR is impossible", () => {
    const trips = [
      { id: "t1", totalEUR: 400 },
      { id: "t2", totalEUR: 600 },
    ];
    const suggestions = findBestTripCombinations(trips, 950);
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions[0].exactMatch).toBe(false);
    expect(suggestions[0].sumEUR).toBe(1000);
    expect(suggestions[0].differenceEUR).toBe(-50);
  });

  it("returns empty array when targetEUR <= 0 or trips are empty", () => {
    expect(findBestTripCombinations([{ id: "t1", totalEUR: 100 }], 0)).toEqual(
      []
    );
    expect(findBestTripCombinations([], 1000)).toEqual([]);
  });
});
