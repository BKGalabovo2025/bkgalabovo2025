import { describe, expect, it } from "vitest";

import {
  inferAgeGroupFromText,
  normalizeStandingsDiscipline,
  parseRtfStandingsForClub,
} from "../standings-parser";

describe("standings-parser", () => {
  it("normalizes all 4 discipline categories accurately", () => {
    expect(normalizeStandingsDiscipline("BS U15")).toBe("singles");
    expect(normalizeStandingsDiscipline("Момичета единично U13")).toBe(
      "singles"
    );
    expect(normalizeStandingsDiscipline("BD U17")).toBe("doubles_men");
    expect(normalizeStandingsDiscipline("Двойки юноши")).toBe("doubles_men");
    expect(normalizeStandingsDiscipline("GD U15")).toBe("doubles_women");
    expect(normalizeStandingsDiscipline("Двойки девойки")).toBe(
      "doubles_women"
    );
    expect(normalizeStandingsDiscipline("XD U19")).toBe("mixed_doubles");
    expect(normalizeStandingsDiscipline("Смесени двойки")).toBe(
      "mixed_doubles"
    );
  });

  it("infers age groups from section headers and tournament titles", () => {
    expect(inferAgeGroupFromText("BS U15")).toBe("Под 15 г.");
    expect(inferAgeGroupFromText("Момичета под 13 г.")).toBe("Под 13 г.");
    expect(inferAgeGroupFromText("Мъже и жени")).toBe("Мъже и жени");
  });

  it("extracts every placement (including 1, 3/4, 5/8, 33) only for club members", () => {
    const sampleRtf = `{\\rtf1\\ansi
BS U15\\par
1. \\u1048?\\u1074?\\u1072?\\u1085? \\u1055?\\u1077?\\u1090?\\u1088?\\u1086?\\u1074?\\par
3/4. \\u1043?\\u1077?\\u1086?\\u1088?\\u1075?\\u1080? \\u1044?\\u1080?\\u1084?\\u1080?\\u1090?\\u1088?\\u1086?\\u1074?\\par
33. \\u1055?\\u1077?\\u1090?\\u1098?\\u1088? \\u1053?\\u1080?\\u1082?\\u1086?\\u1083?\\u1086?\\u1074?\\par
XD U19\\par
5/8. \\u1048?\\u1074?\\u1072?\\u1085? \\u1055?\\u1077?\\u1090?\\u1088?\\u1086?\\u1074?\\par
}`;

    const clubMembers = [
      { id: "m1", firstName: "Иван", lastName: "Петров", gender: "male" },
      { id: "m2", firstName: "Петър", lastName: "Николов", gender: "male" },
    ];

    const parsed = parseRtfStandingsForClub(sampleRtf, clubMembers);
    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toMatchObject({
      memberId: "m1",
      ageGroup: "Под 15 г.",
      discipline: "singles",
      place: "1",
    });
    expect(parsed[1]).toMatchObject({
      memberId: "m2",
      ageGroup: "Под 15 г.",
      discipline: "singles",
      place: "33",
    });
    expect(parsed[2]).toMatchObject({
      memberId: "m1",
      ageGroup: "Под 19 г.",
      discipline: "mixed_doubles",
      place: "5/8",
    });
  });
});
