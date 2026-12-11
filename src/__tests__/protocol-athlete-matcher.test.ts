import { describe, expect, it } from "vitest";

import {
  buildProtocolVerificationReport,
  extractKnownMembersFromText,
  matchExtractedAthleteToMember,
  normalizeNameToLatinTokens,
  type SimpleMemberRef,
} from "@/lib/protocol-athlete-matcher";

const sampleMembers: SimpleMemberRef[] = [
  {
    id: "m1",
    firstName: "Стиван",
    lastName: "Николаев",
  },
  {
    id: "m2",
    firstName: "Мирослав",
    middleName: "Тенев",
    lastName: "Абаджиев",
  },
  {
    id: "m3",
    firstName: "Живко",
    middleName: "Минчев",
    lastName: "Иванов",
  },
  {
    id: "coach1",
    firstName: "Мира",
    lastName: "Георгиева",
    isCoach: true,
  },
];

describe("protocol-athlete-matcher", () => {
  it("normalizes Cyrillic and Latin transliterations consistently", () => {
    expect(normalizeNameToLatinTokens("Живко Иванов")).toEqual([
      "jivko",
      "ivanov",
    ]);
    expect(normalizeNameToLatinTokens("Zhivko Ivanov")).toEqual([
      "jivko",
      "ivanov",
    ]);
  });

  it("matches reversed order, transliterated names, and missing middle names", () => {
    expect(
      matchExtractedAthleteToMember("Николаев Стиван", sampleMembers)?.id
    ).toBe("m1");
    expect(
      matchExtractedAthleteToMember("Miroslav Abadzhiev", sampleMembers)?.id
    ).toBe("m2");
    expect(
      matchExtractedAthleteToMember("Zhivko Ivanov", sampleMembers)?.id
    ).toBe("m3");
  });

  it("extracts known members from plain text / Excel output deterministically", () => {
    const text =
      "1. БК Гълъбово - Стиван Николаев\n2. Мирослав Абаджиев (BK Galabovo)";
    const found = extractKnownMembersFromText(
      text,
      sampleMembers,
      "standings.xlsx"
    );
    expect(found.map((f) => f.name)).toEqual([
      "Стиван Николаев",
      "Мирослав Тенев Абаджиев",
    ]);
  });

  it("identifies missing athletes in trip and/or schedule event", () => {
    const report = buildProtocolVerificationReport({
      extracted: [
        { name: "Стиван Николаев", club: "БК Гълъбово" },
        { name: "Мирослав Абаджиев", club: "БК Гълъбово" },
        { name: "Живко Иванов", club: "БК Гълъбово" },
        { name: "Непознат Състезател", club: "БК Гълъбово" },
      ],
      members: sampleMembers,
      tripParticipantIds: ["m1", "m2"], // m3 missing in trip
      tripCoachId: "coach1",
      tripCoachIsAthlete: false,
      eventAttendeeIds: ["m1", "m3"], // m2 missing in event
      filesAnalyzed: 1,
    });

    expect(report.matchedInBoth.map((m) => m.memberId)).toEqual(["m1"]);
    expect(report.missingInTripOrEvent).toEqual([
      expect.objectContaining({ memberId: "m2", inTrip: true, inEvent: false }),
      expect.objectContaining({ memberId: "m3", inTrip: false, inEvent: true }),
    ]);
    expect(report.unmatchedFromProtocol.map((u) => u.name)).toEqual([
      "Непознат Състезател",
    ]);
  });
});
