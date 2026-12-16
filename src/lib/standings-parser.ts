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
    /\b(xd|mx|mixed)\b/.test(s) ||
    s.includes("смесен") ||
    s.includes("микс")
  ) {
    return "mixed_doubles";
  }

  const isDoubles =
    /\b(bd|gd|md|wd|doubles)\b/.test(s) ||
    s.includes("двойк") ||
    s.includes("дв.");

  if (isDoubles) {
    if (
      /\b(gd|wd|ws)\b/.test(s) ||
      s.includes("момич") ||
      s.includes("девой") ||
      s.includes("жени") ||
      s.includes("дами")
    ) {
      return "doubles_women";
    }
    if (
      /\b(bd|md|ms)\b/.test(s) ||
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

/**
 * Декодира RTF текст (вкл. Windows-1251 \'xx и Unicode \uNNNN?) до четим plain text.
 */
export function decodeRtfToPlainText(rtfRaw: string): string {
  if (!rtfRaw) return "";
  // Decode \'hh hex escapes (Windows-1251 Cyrillic -> Unicode)
  const win1251Decoder = new TextDecoder("windows-1251");
  let out = rtfRaw.replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => {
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
  partnerName?: string;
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
      const fullName = `${m.firstName} ${m.lastName}`.trim();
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

  let currentSection = "";
  let currentPlace = "";

  for (const line of lines) {
    // Detect discipline/age header lines (e.g. "BS U15", "Момичета единично под 15 г.", "XD U19", "Event: ...")
    const isHeaderCandidate =
      line.length < 90 &&
      !/^\d+([/-]\d+)?\.?\s/.test(line) &&
      (/\b(bs|gs|bd|gd|xd|ms|ws|md|wd|mx|u\d{1,2})\b/i.test(line) ||
        /(единично|двойки|смесени|момчета|момичета|юноши|девойки|младежи|мъже|жени|под\s+\d+)/i.test(
          line
        ));

    if (isHeaderCandidate) {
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
        const key = `${member.id}|${ageGroup}|${discipline}|${place}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          results.push({
            memberId: member.id,
            athleteName: member.fullName,
            ageGroup,
            discipline,
            disciplineLabel: currentSection || "Общо класиране",
            place,
          });
        }
      }
    }
  }

  return results;
}
