import { describe, expect, it } from "vitest";

import {
  findStrategicTripCombinations,
  isNationalChampionshipTrip,
} from "@/lib/subsidy-solver";

describe("isNationalChampionshipTrip", () => {
  it("detects Bulgarian national championship titles", () => {
    expect(
      isNationalChampionshipTrip("Държавен личен шампионат U13 Първомай")
    ).toBe(true);
    expect(
      isNationalChampionshipTrip("ДОП за юноши и девойки под 15 години")
    ).toBe(true);
    expect(isNationalChampionshipTrip("ДЛШ мъже и жени")).toBe(true);
    expect(isNationalChampionshipTrip("Турнир за купа Гълъбово")).toBe(false);
  });
});

describe("findStrategicTripCombinations", () => {
  it("returns distinct variants prioritizing national championships", () => {
    const trips = [
      { id: "n1", totalEUR: 520, title: "Държавно първенство U15" },
      { id: "n2", totalEUR: 480, title: "ДЛШ U13 Първомай" },
      { id: "r1", totalEUR: 1000, title: "Приятелски турнир Хасково" },
      { id: "r2", totalEUR: 350, title: "Открит турнир Стара Загора" },
    ];

    const variants = findStrategicTripCombinations(trips, 1000);
    expect(variants.length).toBeGreaterThanOrEqual(2);
    expect(variants[0].label).toContain("Държавни първенства");
    expect(variants[0].nationalCount).toBe(2);
    expect(variants[0].exactMatch).toBe(true);

    const fewest = variants.find((v) =>
      v.label?.includes("Най-малко командировки")
    );
    expect(fewest?.tripIds).toEqual(["r1"]);
  });
});
