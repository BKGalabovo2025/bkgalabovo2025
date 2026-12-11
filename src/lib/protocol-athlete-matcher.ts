export interface ProtocolExtractedAthlete {
  name: string;
  club?: string;
  placement?: string;
  sourceFileName?: string;
}

export interface MatchedProtocolMember {
  memberId: string;
  memberName: string;
  extractedName: string;
  club?: string;
  placement?: string;
  sourceFileName?: string;
  inTrip: boolean;
  inEvent: boolean;
}

export interface ProtocolVerificationReport {
  totalExtracted: number;
  matchedInBoth: MatchedProtocolMember[];
  missingInTripOrEvent: MatchedProtocolMember[];
  unmatchedFromProtocol: ProtocolExtractedAthlete[];
  missingFromProtocolMembers: { memberId: string; memberName: string }[];
  filesAnalyzed: number;
  warnings: string[];
}

export interface SimpleMemberRef {
  id: string;
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  name?: string | null;
  isCoach?: boolean | null;
}

const CYR_DIGRAPHS: [string, string][] = [
  ["щ", "sht"],
  ["ш", "sh"],
  ["ч", "ch"],
  ["ж", "zh"],
  ["ю", "yu"],
  ["я", "ya"],
  ["ц", "ts"],
  ["дж", "dzh"],
];

const CYR_SINGLE: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ъ: "a",
  ь: "y",
};

/**
 * Normalizes a person's name into lowercase Latin tokens so Bulgarian Cyrillic
 * and English transliterations (e.g. from TournamentSoftware) match reliably.
 */
export function normalizeNameToLatinTokens(rawName: string): string[] {
  let s = rawName
    .toLowerCase()
    .replace(/[-–—.,/\\()[\]"]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  for (const [cyr, lat] of CYR_DIGRAPHS) {
    s = s.split(cyr).join(lat);
  }

  let out = "";
  for (const ch of s) {
    out += CYR_SINGLE[ch] ?? ch;
  }

  // Normalize common transliteration variations (iu->yu, ia->ya, j->y/zh, ph->f)
  out = out
    .replace(/iu/g, "yu")
    .replace(/ia/g, "ya")
    .replace(/dzh/g, "j")
    .replace(/zh/g, "j")
    .replace(/y+/g, "y")
    .replace(/u/g, "u");

  return out.split(" ").filter((t) => t.length > 0);
}

function getMemberTokenVariants(member: SimpleMemberRef): string[][] {
  const full = [member.firstName, member.middleName, member.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
  const short = [member.firstName, member.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
  const display = (member.name || "").trim();

  const variants: string[][] = [];
  for (const candidate of new Set([full, short, display].filter(Boolean))) {
    const tokens = normalizeNameToLatinTokens(candidate);
    if (tokens.length >= 2) {
      variants.push(tokens);
    }
  }
  return variants;
}

function tokensMatch(
  extractedTokens: string[],
  memberTokens: string[]
): boolean {
  if (extractedTokens.length < 2 || memberTokens.length < 2) return false;
  const exSorted = [...extractedTokens].sort().join(" ");
  const memSorted = [...memberTokens].sort().join(" ");
  if (exSorted === memSorted) return true;

  // Match first + last token (ignoring middle name) in either order (Име Фамилия / Фамилия Име)
  const exFirst = extractedTokens[0];
  const exLast = extractedTokens[extractedTokens.length - 1];
  const memFirst = memberTokens[0];
  const memLast = memberTokens[memberTokens.length - 1];

  return (
    (exFirst === memFirst && exLast === memLast) ||
    (exFirst === memLast && exLast === memFirst)
  );
}

export function matchExtractedAthleteToMember(
  extractedName: string,
  members: SimpleMemberRef[]
): SimpleMemberRef | null {
  const exTokens = normalizeNameToLatinTokens(extractedName);
  if (exTokens.length < 2) return null;

  for (const member of members) {
    const variants = getMemberTokenVariants(member);
    if (variants.some((vt) => tokensMatch(exTokens, vt))) {
      return member;
    }
  }
  return null;
}

export function getMemberDisplayName(member: SimpleMemberRef): string {
  return (
    [member.firstName, member.middleName, member.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    member.name ||
    member.id
  );
}

/**
 * Fallback deterministic extraction from plain text / Excel rows:
 * scans the text for known club members when AI extraction is unavailable.
 */
export function extractKnownMembersFromText(
  text: string,
  members: SimpleMemberRef[],
  sourceFileName?: string
): ProtocolExtractedAthlete[] {
  const lines = text.split(/\r?\n/);
  const hasClubMentions = lines.some((l) => {
    const low = l.toLowerCase();
    return low.includes("гълъб") || low.includes("galabov");
  });
  const relevantText = hasClubMentions
    ? lines
        .filter((l) => {
          const low = l.toLowerCase();
          return low.includes("гълъб") || low.includes("galabov");
        })
        .join("\n")
    : text;

  const textTokens = normalizeNameToLatinTokens(relevantText);
  const textJoined = ` ${textTokens.join(" ")} `;
  const found: ProtocolExtractedAthlete[] = [];
  const seenIds = new Set<string>();

  for (const m of members) {
    const variants = getMemberTokenVariants(m);
    for (const vt of variants) {
      const forward = ` ${vt.join(" ")} `;
      const reversed = ` ${[...vt].reverse().join(" ")} `;
      const shortForward =
        vt.length > 2 ? ` ${vt[0]} ${vt[vt.length - 1]} ` : "";
      const shortReversed =
        vt.length > 2 ? ` ${vt[vt.length - 1]} ${vt[0]} ` : "";

      if (
        textJoined.includes(forward) ||
        textJoined.includes(reversed) ||
        (shortForward && textJoined.includes(shortForward)) ||
        (shortReversed && textJoined.includes(shortReversed))
      ) {
        if (!seenIds.has(m.id)) {
          seenIds.add(m.id);
          found.push({
            name: getMemberDisplayName(m),
            club: "БК Гълъбово",
            sourceFileName,
          });
        }
        break;
      }
    }
  }

  return found;
}

/**
 * Cross-references athletes extracted from tournament protocols/standings against
 * the business trip participants and the schedule event attendees.
 */
export function buildProtocolVerificationReport(params: {
  extracted: ProtocolExtractedAthlete[];
  members: SimpleMemberRef[];
  tripParticipantIds: string[];
  tripCoachId?: string;
  tripCoachIsAthlete?: boolean;
  eventAttendeeIds: string[];
  filesAnalyzed: number;
  warnings?: string[];
}): ProtocolVerificationReport {
  const {
    extracted,
    members,
    tripParticipantIds,
    tripCoachId,
    tripCoachIsAthlete,
    eventAttendeeIds,
    filesAnalyzed,
    warnings = [],
  } = params;

  const tripSet = new Set(tripParticipantIds);
  if (tripCoachIsAthlete && tripCoachId) {
    tripSet.add(tripCoachId);
  }
  const eventSet = new Set(eventAttendeeIds);

  const matchedByMemberId = new Map<string, MatchedProtocolMember>();
  const unmatchedFromProtocol: ProtocolExtractedAthlete[] = [];
  const unmatchedSeen = new Set<string>();

  for (const item of extracted) {
    const cleanName = (item.name || "").trim();
    if (!cleanName) continue;

    const matched = matchExtractedAthleteToMember(cleanName, members);
    if (!matched) {
      const normKey = normalizeNameToLatinTokens(cleanName).sort().join(" ");
      if (normKey && !unmatchedSeen.has(normKey)) {
        unmatchedSeen.add(normKey);
        unmatchedFromProtocol.push(item);
      }
      continue;
    }

    if (!matchedByMemberId.has(matched.id)) {
      matchedByMemberId.set(matched.id, {
        memberId: matched.id,
        memberName: getMemberDisplayName(matched),
        extractedName: cleanName,
        club: item.club,
        placement: item.placement,
        sourceFileName: item.sourceFileName,
        inTrip: tripSet.has(matched.id),
        inEvent: eventSet.has(matched.id),
      });
    }
  }

  const matchedInBoth: MatchedProtocolMember[] = [];
  const missingInTripOrEvent: MatchedProtocolMember[] = [];

  for (const entry of matchedByMemberId.values()) {
    if (entry.inTrip && entry.inEvent) {
      matchedInBoth.push(entry);
    } else {
      missingInTripOrEvent.push(entry);
    }
  }

  const membersById = new Map(members.map((m) => [m.id, m]));
  const missingFromProtocolMembers: { memberId: string; memberName: string }[] =
    [];
  const combinedRegistered = new Set([
    ...tripParticipantIds,
    ...eventAttendeeIds,
  ]);
  for (const id of combinedRegistered) {
    if (id === "coach" || matchedByMemberId.has(id)) continue;
    const m = membersById.get(id);
    if (m?.isCoach && id === tripCoachId && !tripCoachIsAthlete) continue;
    missingFromProtocolMembers.push({
      memberId: id,
      memberName: m ? getMemberDisplayName(m) : id,
    });
  }

  return {
    totalExtracted: matchedByMemberId.size + unmatchedFromProtocol.length,
    matchedInBoth,
    missingInTripOrEvent,
    unmatchedFromProtocol,
    missingFromProtocolMembers,
    filesAnalyzed,
    warnings,
  };
}
