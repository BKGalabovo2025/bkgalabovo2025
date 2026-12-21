import { describe, expect, it } from "vitest";

import { matchAthleteWithConfidence } from "@/lib/protocol-athlete-matcher";
import {
  buildVerificationQueue,
  compareSeasons,
  computeMedalTable,
  computeSourceQuality,
  computeStandingsDiff,
  crossCheckTripAttendees,
  detectDuplicateStandings,
  expandDoublesPartnerRows,
  filterAttendeesByTeamGender,
  inferTeamGender,
  isTeamStandingRow,
} from "@/lib/standings-analytics";
import type {
  StandingsRow,
  StandingsSourceFile,
} from "@/types/standings-report.types";

const members = [
  { id: "m1", name: "Александър Калоянов Канев" },
  { id: "m2", name: "Константин Калоянов Канев" },
  { id: "m3", name: "Йоана Петрова" },
];

const baseRow = (overrides: Partial<StandingsRow> = {}): StandingsRow => ({
  id: "r1",
  athleteName: "Александър Канев",
  ageGroup: "Под 13 г.",
  discipline: "singles",
  place: "1",
  tournamentTitle: "ДЛШ Първомай",
  tournamentDate: "2026-05-08",
  extractionMethod: "rtf",
  ...overrides,
});

describe("matchAthleteWithConfidence", () => {
  it("matches exact full Cyrillic name at 100%", () => {
    const res = matchAthleteWithConfidence(
      "Александър Калоянов Канев",
      members,
      85
    );
    expect(res?.member.id).toBe("m1");
    expect(res?.confidence).toBe(100);
  });

  it("matches Latin transliteration from TournamentSoftware", () => {
    const res = matchAthleteWithConfidence("Aleksandar Kanev", members, 85);
    expect(res?.member.id).toBe("m1");
    expect(res?.confidence).toBeGreaterThanOrEqual(95);
  });

  it("matches minor OCR typo with fuzzy score", () => {
    const res = matchAthleteWithConfidence("Иоана Петрова", members, 80);
    expect(res?.member.id).toBe("m3");
    expect(res?.confidence).toBeGreaterThanOrEqual(80);
  });

  it("does not match unrelated athlete", () => {
    const res = matchAthleteWithConfidence("Иван Димитров", members, 85);
    expect(res).toBeNull();
  });
});

describe("detectDuplicateStandings", () => {
  it("groups duplicate entries and keeps the richest row", () => {
    const rows: StandingsRow[] = [
      baseRow({
        id: "r_basic",
        athleteName: "Aleksandar Kanev",
        sourceFileId: "f1",
        extractionMethod: "ai",
      }),
      baseRow({
        id: "r_rich",
        athleteName: "Александър Канев",
        memberId: "m1",
        competitionCount: "16",
        sourceFileId: "f2",
        extractionMethod: "rtf",
      }),
      baseRow({ id: "r_other", athleteName: "Йоана Петрова", place: "2" }),
    ];

    const groups = detectDuplicateStandings(rows);
    expect(groups).toHaveLength(1);
    expect(groups[0].recommendedKeepId).toBe("r_rich");
    expect(groups[0].duplicateIdsToRemove).toEqual(["r_basic"]);
  });
});

describe("buildVerificationQueue", () => {
  it("separates fuzzy matches and unmatched rows while skipping explicit memberId", () => {
    const rows: StandingsRow[] = [
      baseRow({ id: "r_exact", memberId: "m1" }),
      baseRow({ id: "r_unmatched", athleteName: "Непознат Състезател" }),
      baseRow({ id: "r_fuzzy", athleteName: "Иоана Петрова" }),
    ];
    const queue = buildVerificationQueue(rows, members);
    expect(queue.some((q) => q.row.id === "r_exact")).toBe(false);
    expect(queue.some((q) => q.row.id === "r_unmatched")).toBe(true);
    const fuzzy = queue.find((q) => q.row.id === "r_fuzzy");
    if (fuzzy) {
      expect(fuzzy.suggestedMemberId).toBe("m3");
      expect(fuzzy.confidence).toBeLessThan(99);
    }
  });
});

describe("computeSourceQuality", () => {
  it("counts exact, review, and unmatched rows per file", () => {
    const sources: StandingsSourceFile[] = [
      {
        fileId: "f1",
        name: "protokol.rtf",
        url: "/f1",
        tournamentTitle: "ДЛШ",
        tournamentDate: "2026-05-08",
        isExtracted: true,
        extractedCount: 2,
        fileKind: "rtf",
      },
    ];
    const rows: StandingsRow[] = [
      baseRow({ id: "1", sourceFileId: "f1", memberId: "m1" }),
      baseRow({
        id: "2",
        sourceFileId: "f1",
        athleteName: "Случаен Играч",
      }),
    ];
    const stats = computeSourceQuality(sources, rows, members);
    expect(stats.f1).toEqual({
      fileId: "f1",
      totalRows: 2,
      exactCount: 1,
      reviewCount: 0,
      unmatchedCount: 1,
    });
  });
});

describe("computeMedalTable & compareSeasons", () => {
  it("ranks athletes by gold, silver, bronze, then total", () => {
    const rows: StandingsRow[] = [
      baseRow({
        id: "1",
        memberId: "m1",
        athleteName: "Александър Канев",
        place: "1",
      }),
      baseRow({
        id: "2",
        memberId: "m1",
        athleteName: "Александър Канев",
        place: "3/4",
      }),
      baseRow({
        id: "3",
        memberId: "m3",
        athleteName: "Йоана Петрова",
        place: "2",
      }),
      baseRow({
        id: "4",
        memberId: "m3",
        athleteName: "Йоана Петрова",
        place: "2",
      }),
    ];
    const table = computeMedalTable(rows);
    expect(table[0].athleteName).toBe("Александър Канев");
    expect(table[0].gold).toBe(1);
    expect(table[0].bronze).toBe(1);
    expect(table[1].silver).toBe(2);

    const prev: StandingsRow[] = [
      baseRow({
        id: "p1",
        memberId: "m1",
        place: "2",
        tournamentDate: "2025-05-01",
      }),
    ];
    const cmp = compareSeasons(rows, prev, 2026, 2025);
    expect(cmp.delta.total).toBe(3);
    expect(cmp.delta.gold).toBe(1);
    expect(cmp.delta.uniqueAthletes).toBe(1);
  });
});

describe("crossCheckTripAttendees", () => {
  it("classifies matched, missingInStandings, and missingInTrip", () => {
    const res = crossCheckTripAttendees({
      tripId: "t1",
      tournamentTitle: "ДЛШ Първомай",
      tournamentDate: "2026-05-08",
      tripAttendees: [
        { memberId: "m1", name: "Александър Калоянов Канев" },
        { memberId: "m2", name: "Константин Калоянов Канев" },
      ],
      rows: [
        baseRow({ id: "1", tripId: "t1", memberId: "m1", place: "1" }),
        baseRow({
          id: "2",
          tripId: "t1",
          memberId: "m3",
          athleteName: "Йоана Петрова",
          place: "3/4",
        }),
      ],
    });
    expect(res.matchedInBoth).toHaveLength(1);
    expect(res.matchedInBoth[0].memberId).toBe("m1");
    expect(res.missingInStandings).toHaveLength(1);
    expect(res.missingInStandings[0].memberId).toBe("m2");
    expect(res.missingInTrip).toHaveLength(1);
    expect(res.missingInTrip[0].memberId).toBe("m3");
  });
});

describe("deterministic alias matching", () => {
  it("matches exact saved alias at 100% without fuzzy guessing", () => {
    const withAliases = [
      {
        id: "m1",
        name: "Александър Калоянов Канев",
        aliases: ["A. Kanev", "Alexander Kaneff"],
      },
    ];
    const exact = matchAthleteWithConfidence(
      "Alexander Kaneff",
      withAliases,
      99
    );
    expect(exact?.member.id).toBe("m1");
    expect(exact?.confidence).toBe(100);
  });
});

describe("expandDoublesPartnerRows", () => {
  it("adds mirrored row for club partner in doubles and skips duplicates or external partners", () => {
    const input: StandingsRow[] = [
      baseRow({
        id: "d1",
        memberId: "m1",
        athleteName: "Александър Калоянов Канев",
        discipline: "doubles_men",
        partnerName: "Константин Канев",
        place: "2",
      }),
      baseRow({
        id: "d2",
        memberId: "m3",
        athleteName: "Йоана Петрова",
        discipline: "mixed_doubles",
        partnerName: "Външен Състезател",
        place: "3/4",
      }),
    ];
    const res = expandDoublesPartnerRows(input, members);
    expect(res.addedCount).toBe(1);
    expect(res.rows).toHaveLength(3);
    const mirrored = res.rows[2];
    expect(mirrored.memberId).toBe("m2");
    expect(mirrored.partnerName).toBe("Александър Калоянов Канев");
  });
});

describe("computeStandingsDiff", () => {
  it("reports added, changed, removed, and unchanged rows accurately", () => {
    const before: StandingsRow[] = [
      baseRow({
        id: "b1",
        athleteName: "Александър Канев",
        place: "2",
        competitionCount: "10",
      }),
      baseRow({ id: "b2", athleteName: "Йоана Петрова", place: "3/4" }),
      baseRow({ id: "b3", athleteName: "Константин Канев", place: "5/8" }),
    ];
    const after: StandingsRow[] = [
      baseRow({
        id: "a1",
        athleteName: "Александър Канев",
        place: "1",
        competitionCount: "12",
      }),
      baseRow({ id: "a2", athleteName: "Йоана Петрова", place: "3/4" }),
      baseRow({ id: "a4", athleteName: "Никола Иванов", place: "9/16" }),
    ];
    const diff = computeStandingsDiff(before, after);
    expect(diff.added.map((r) => r.athleteName)).toEqual(["Никола Иванов"]);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].before.place).toBe("2");
    expect(diff.changed[0].after.place).toBe("1");
    expect(diff.removed.map((r) => r.athleteName)).toEqual([
      "Константин Канев",
    ]);
    expect(diff.unchangedCount).toBe(1);
  });
});

describe("team standings helpers", () => {
  it("detects team rows and distinguishes male, female, and mixed titles", () => {
    expect(isTeamStandingRow({ athleteName: "БК Гълъбово" })).toBe(true);
    expect(
      isTeamStandingRow({ athleteName: "Александър Канев", memberId: "m1" })
    ).toBe(false);

    expect(
      inferTeamGender({
        athleteName: "БК Гълъбово",
        discipline: "doubles_women",
        disciplineLabel: "Отборно момичета под 15 г.",
        tournamentTitle: "ДОП юноши и девойки под 15 години",
      })
    ).toBe("female");

    expect(
      inferTeamGender({
        athleteName: "БК Гълъбово",
        discipline: "doubles_men",
        disciplineLabel: "Отборно момчета под 15 г.",
        tournamentTitle: "ДОП юноши и девойки под 15 години",
      })
    ).toBe("male");

    expect(
      inferTeamGender({
        athleteName: "БК Гълъбово",
        discipline: "singles",
        tournamentTitle:
          "Държавно отборно първенство по бадминтон за юноши и девойки под 15 години",
      })
    ).toBe("unknown");
  });

  it("filters event/trip attendees strictly by gender", () => {
    const attendees = [
      { memberId: "m1", name: "Александър Канев", gender: "male" },
      { memberId: "m2", name: "Константин Канев", gender: "мъж" },
      { memberId: "f1", name: "Йоана Петрова", gender: "female" },
      { memberId: "f2", name: "Ния Колева", gender: "жена" },
    ];
    expect(
      filterAttendeesByTeamGender(attendees, "male").map((a) => a.memberId)
    ).toEqual(["m1", "m2"]);
    expect(
      filterAttendeesByTeamGender(attendees, "female").map((a) => a.memberId)
    ).toEqual(["f1", "f2"]);
  });
});
