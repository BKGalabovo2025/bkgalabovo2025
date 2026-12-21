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
  /** Learned aliases from standings_ai_memory (exact deterministic match). */
  aliases?: string[] | null;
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
  const exSorted = extractedTokens.toSorted().join(" ");
  const memSorted = memberTokens.toSorted().join(" ");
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

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = Array.from({ length: n + 1 }, (_, i) => i);
  const curr = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

function stringSimilarityPercent(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 100;
  const maxLen = Math.max(a.length, b.length);
  const dist = levenshteinDistance(a, b);
  return Math.round(((maxLen - dist) / maxLen) * 100);
}

/**
 * Matches an extracted athlete name (Bulgarian Cyrillic, Latin transliteration,
 * 3-name patronymic, reversed order, or minor OCR typos) against club members
 * and returns the best match with confidence (0–100, minimum 85%).
 */
export function matchAthleteWithConfidence(
  extractedName: string,
  members: SimpleMemberRef[],
  minConfidence = 85
): { member: SimpleMemberRef; confidence: number } | null {
  const exTokens = normalizeNameToLatinTokens(extractedName);
  if (exTokens.length < 2) return null;

  const exCleanRaw = extractedName.replace(/\s+/g, " ").trim().toLowerCase();
  const exFirstLast = `${exTokens[0]} ${exTokens[exTokens.length - 1]}`;
  const exLastFirst = `${exTokens[exTokens.length - 1]} ${exTokens[0]}`;
  const exSorted = exTokens.toSorted().join(" ");

  let best: { member: SimpleMemberRef; confidence: number } | null = null;

  for (const member of members) {
    const displayLower = getMemberDisplayName(member).toLowerCase();
    if (displayLower === exCleanRaw) {
      return { member, confidence: 100 };
    }

    if (Array.isArray(member.aliases) && member.aliases.length > 0) {
      for (const rawAlias of member.aliases) {
        const cleanAlias = String(rawAlias || "")
          .replace(/\s+/g, " ")
          .trim();
        if (!cleanAlias) continue;
        if (cleanAlias.toLowerCase() === exCleanRaw) {
          return { member, confidence: 100 };
        }
        const aliasTokens = normalizeNameToLatinTokens(cleanAlias);
        if (
          aliasTokens.length >= 2 &&
          aliasTokens.toSorted().join(" ") === exSorted
        ) {
          const score = 99;
          if (!best || score > best.confidence) {
            best = { member, confidence: score };
          }
        }
      }
    }

    const variants = getMemberTokenVariants(member);
    for (const vt of variants) {
      const memSorted = vt.toSorted().join(" ");
      if (exSorted === memSorted) {
        const score = 99;
        if (!best || score > best.confidence)
          best = { member, confidence: score };
        continue;
      }

      if (tokensMatch(exTokens, vt)) {
        const score = 97;
        if (!best || score > best.confidence)
          best = { member, confidence: score };
        continue;
      }

      const memFirstLast = `${vt[0]} ${vt[vt.length - 1]}`;
      const sim = Math.max(
        stringSimilarityPercent(exFirstLast, memFirstLast),
        stringSimilarityPercent(exLastFirst, memFirstLast),
        stringSimilarityPercent(exSorted, memSorted)
      );
      if (sim >= minConfidence && (!best || sim > best.confidence)) {
        best = { member, confidence: Math.min(sim, 96) };
      }
    }
  }

  return best;
}

export function matchExtractedAthleteToMember(
  extractedName: string,
  members: SimpleMemberRef[]
): SimpleMemberRef | null {
  return matchAthleteWithConfidence(extractedName, members, 97)?.member ?? null;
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
      const reversed = ` ${vt.toReversed().join(" ")} `;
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
