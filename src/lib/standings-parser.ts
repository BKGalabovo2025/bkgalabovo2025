import type { StandingsDiscipline } from "@/types/standings-report.types";

/**
 * Нормализира текст на дисциплина (от RTF/PDF/Word/AI) към една от 4-те официални категории:
 * - Единично
 * - Двойки момчета/юноши/младежи/мъже
 * - Двойки момичета/девойки/жени
 * - Смесени двойки
 */
export function normalizeStandingsDiscipline(
  rawText: string,
  athleteGender?: string
): StandingsDiscipline {
  const s = (rawText || "").toLowerCase().trim();

  if (
    /\b(xd|mx|mixed|смд|смдв)\b/i.test(s) ||
    s.includes("смесен") ||
    s.includes("микс")
  ) {
    return "mixed_doubles";
  }

  const isDoubles =
    /\b(bd|gd|md|wd|doubles|мд|жд)\b/i.test(s) ||
    s.includes("двойк") ||
    s.includes("дв.");

  if (isDoubles) {
    if (
      /\b(gd|wd|ws|жд)\b/i.test(s) ||
      s.includes("момич") ||
      s.includes("девой") ||
      s.includes("жени") ||
      s.includes("дами")
    ) {
      return "doubles_women";
    }
    if (
      /\b(bd|md|ms|мд)\b/i.test(s) ||
      s.includes("момч") ||
      s.includes("юнош") ||
      s.includes("младеж") ||
      s.includes("мъже")
    ) {
      return "doubles_men";
    }
    if (athleteGender === "female") return "doubles_women";
    return "doubles_men";
  }

  if (/\b(ме|же)\b/i.test(s)) {
    return "singles";
  }

  return "singles";
}

/**
 * Извлича възрастова група от заглавие на дисциплина или турнир.
 */
export function inferAgeGroupFromText(
  text: string,
  fallbackTitle?: string
): string {
  const combined = `${text || ""} ${fallbackTitle || ""}`.toLowerCase();

  const uMatch =
    combined.match(/\bu\s*-?\s*(9|11|13|15|17|19|21|23)\b/i) ||
    combined.match(/под\s*(9|11|13|15|17|19|21|23)\b/i) ||
    combined.match(/до\s*(9|11|13|15|17|19|21|23)\s*г/i);

  if (uMatch) {
    return `Под ${uMatch[1]} г.`;
  }
  if (combined.includes("ветеран") || combined.includes("senior")) {
    return "Ветерани";
  }
  if (
    combined.includes("мъже и жени") ||
    combined.includes("мъже") ||
    combined.includes("жени") ||
    combined.includes("група") ||
    /\b(ms|ws|md|wd|xd)\b/.test(combined)
  ) {
    return "Мъже и жени";
  }
  return "Обща / Неуточнена";
}

function stripRtfDestinationGroup(raw: string, keyword: string): string {
  let out = raw;
  const token = `{\\${keyword}`;
  let idx = out.indexOf(token);
  while (idx !== -1) {
    let depth = 0;
    let end = idx;
    for (; end < out.length; end++) {
      if (out[end] === "{") depth++;
      else if (out[end] === "}") {
        depth--;
        if (depth <= 0) {
          end++;
          break;
        }
      }
    }
    out = out.slice(0, idx) + " " + out.slice(end);
    idx = out.indexOf(token);
  }
  return out;
}

/**
 * Декодира RTF текст (вкл. Windows-1251 \'xx и Unicode \uNNNN?) до четим plain text.
 */
export function decodeRtfToPlainText(rtfRaw: string): string {
  if (!rtfRaw) return "";
  let cleaned = rtfRaw;
  for (const grp of [
    "fonttbl",
    "colortbl",
    "stylesheet",
    "info",
    "pict",
    "object",
    "header",
    "footer",
  ]) {
    cleaned = stripRtfDestinationGroup(cleaned, grp);
  }

  // Decode \'hh hex escapes (Windows-1251 Cyrillic -> Unicode)
  const win1251Decoder = new TextDecoder("windows-1251");
  let out = cleaned.replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => {
    const byte = parseInt(hex, 16);
    return win1251Decoder.decode(new Uint8Array([byte]));
  });

  // Decode \uNNNN? Unicode escapes
  out = out.replace(/\\u(-?\d+)\??/g, (_, codeStr) => {
    let code = parseInt(codeStr, 10);
    if (code < 0) code += 65536;
    return String.fromCharCode(code);
  });

  // Replace paragraph/row/tab control words with newlines/tabs
  out = out
    .replace(/\\par\b|\\line\b|\\row\b/g, "\n")
    .replace(/\\tab\b|\\cell\b/g, "\t")
    .replace(/\{\\[*][^}]*\}/g, " ")
    .replace(/\\[a-zA-Z]+-?\d*\s?/g, "")
    .replace(/[{}]/g, "");

  return out
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function normalizeNameForMatch(name: string): string {
  return (name || "")
    .toLowerCase()
    .replace(/[^a-zа-яё\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface ClubMemberRef {
  id: string;
  firstName: string;
  lastName: string;
  gender?: string | null;
}

export interface ParsedRtfStandingItem {
  memberId: string;
  athleteName: string;
  ageGroup: string;
  discipline: StandingsDiscipline;
  disciplineLabel: string;
  place: string;
  competitionCount?: string;
  partnerName?: string;
}

function isRtfSectionHeader(line: string): boolean {
  if (!line || line.length >= 90) return false;
  if (/^\d+([/-]\d+)?\.?\s/.test(line)) return false;
  if (/(arial|times new roman|calibri|tahoma|font|charset)/i.test(line)) {
    return false;
  }
  return (
    /\b(bs|gs|bd|gd|xd|ms|ws|md|wd|mx|u\d{1,2}|ме|же|мд|жд|смд|смдв)\b/i.test(
      line
    ) ||
    /(единично|двойки|смесени|момчета|момичета|юноши|девойки|младежи|мъже|жени|под\s+\d+|ниво|ветерани)/i.test(
      line
    )
  );
}

const OTHER_CLUB_KEYWORDS = [
  "стара загора",
  "хасково",
  "първомай",
  "севлиево",
  "димитровград",
  "русе",
  "варна",
  "софия",
  "бургас",
  "пазарджик",
  "кърджали",
  "търново",
  "козлодуй",
  "враца",
  "свиленград",
  "нова загора",
  "костинброд",
  "раднево",
  "академик",
  "скг",
  "скб",
  "кфвс",
  "скр",
  "виктори",
  "сряда",
  "арда",
  "боляри",
  "ракетлон",
  "атлет",
  "цска",
  "левски",
  "виас",
  "bucharest",
  "komotini",
  "romania",
  "greece",
];

function isLineExplicitlyOtherClub(line: string): boolean {
  const lower = (line || "").toLowerCase();
  if (
    lower.includes("гълъбов") ||
    lower.includes("galabovo") ||
    lower.includes("бк гъл")
  ) {
    return false;
  }
  return (
    OTHER_CLUB_KEYWORDS.some((kw) => lower.includes(kw)) ||
    /\bбк\s+/i.test(lower)
  );
}

/**
 * Извлича ВСИЧКИ класирания на клубни състезатели от RTF файл с класиране,
 * независимо от заетото място (1, 2, 3/4, 5/8, 9/16, 17/32, 33 и т.н.).
 */
export function parseRtfStandingsForClub(
  rtfRaw: string,
  clubMembers: ClubMemberRef[],
  tournamentTitle?: string
): ParsedRtfStandingItem[] {
  const plain = decodeRtfToPlainText(rtfRaw);
  const lines = plain.split("\n");

  const preparedMembers = clubMembers
    .map((m) => {
      const fullName = `${m.firstName} ${m.lastName}`
        .replace(/\s+/g, " ")
        .trim();
      const norm = normalizeNameForMatch(fullName);
      const parts = norm.split(" ").filter(Boolean);
      const reversed =
        parts.length >= 2 ? `${parts[parts.length - 1]} ${parts[0]}` : norm;
      return {
        ...m,
        fullName,
        norm,
        reversed,
      };
    })
    .filter((m) => m.norm.length >= 4);

  const results: ParsedRtfStandingItem[] = [];
  const seenKeys = new Set<string>();
  const sectionCounts = new Map<string, number>();

  // First pass: count ranked entries (players or pairs) per discipline section for "Конкуренция"
  let passSection = "";
  for (const line of lines) {
    if (isRtfSectionHeader(line)) {
      passSection = line;
      continue;
    }
    const pm = line.match(/^(\d{1,3}(?:[/-]\d{1,3})?)\s*[.)-]?\s*(.+)$/);
    if (pm && pm[2] && pm[2].trim().length >= 3) {
      const secKey = passSection || "Общо класиране";
      sectionCounts.set(secKey, (sectionCounts.get(secKey) || 0) + 1);
    }
  }

  let currentSection = "";
  let currentPlace = "";

  for (const line of lines) {
    if (isRtfSectionHeader(line)) {
      currentSection = line;
      currentPlace = "";
      continue;
    }

    // Detect placement at start of line: "1.", "3/4", "5-8", "17/32.", "33", "33-"
    const placeMatch = line.match(
      /^(\d{1,3}(?:[/-]\d{1,3})?)\s*[.)-]?\s*(.*)$/
    );
    let lineTextToScan = line;
    if (placeMatch) {
      currentPlace = placeMatch[1].replace("-", "/");
      lineTextToScan = placeMatch[2] || line;
    }

    // Skip if line explicitly belongs to another club (not Galabovo)
    if (isLineExplicitlyOtherClub(line)) continue;

    const normLine = normalizeNameForMatch(lineTextToScan);
    if (!normLine) continue;

    for (const member of preparedMembers) {
      if (
        normLine.includes(member.norm) ||
        (member.reversed && normLine.includes(member.reversed))
      ) {
        const discipline = normalizeStandingsDiscipline(
          currentSection,
          member.gender ?? undefined
        );
        const ageGroup = inferAgeGroupFromText(currentSection, tournamentTitle);
        const place = currentPlace || "Участие";
        const secLabel = currentSection || "Общо класиране";
        const compCount = sectionCounts.get(secLabel);
        const key = `${member.id}|${secLabel}|${ageGroup}|${discipline}|${place}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          results.push({
            memberId: member.id,
            athleteName: member.fullName,
            ageGroup,
            discipline,
            disciplineLabel: secLabel,
            place,
            ...(compCount ? { competitionCount: String(compCount) } : {}),
          });
        }
      }
    }
  }

  return results;
}
