import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { isClubMemberProfile } from "@/components/members/list/member-list-sections";
import { ensureAdminWithSite } from "@/lib/auth-utils";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  callGeminiWithFallback,
  resolveGeminiApiKey as resolveSharedGeminiKey,
} from "@/lib/gemini-mms";
import { matchAthleteWithConfidence } from "@/lib/protocol-athlete-matcher";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { readStoredFileBuffer } from "@/lib/server/stored-file-reader";
import { serverCache } from "@/lib/server-cache";
import {
  formatStandingsMemoryForPrompt,
  learnFromStandingsRows,
  loadStandingsAiMemory,
} from "@/lib/standings-ai-memory";
import {
  computeStandingsDiff,
  expandDoublesPartnerRows,
} from "@/lib/standings-analytics";
import {
  inferAgeGroupFromText,
  normalizeStandingsDiscipline,
  parseRtfStandingsForClub,
} from "@/lib/standings-parser";
import { getAllMembersServer } from "@/services/member-service.server";
import type { StandingsRow } from "@/types/standings-report.types";

export const maxDuration = 60;

const RequestSchema = z.object({
  year: z.number().int().min(2020).max(2035),
  siteId: z.string().min(1).max(64).default("bkgalabovo"),
  fileId: z.string().min(1).max(256),
  name: z.string().min(1).max(300),
  url: z.string().min(1).max(2000),
  tournamentTitle: z.string().min(1).max(300),
  tournamentDate: z.string().max(40).default(""),
  tripId: z.string().optional(),
  eventId: z.string().optional(),
  dryRun: z.boolean().optional().default(false),
});

function resolveGeminiApiKey(): string | undefined {
  return resolveSharedGeminiKey();
}

async function loadFileBuffer(
  siteId: string,
  fileId: string,
  fallbackName: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const res = await readStoredFileBuffer({
    siteId,
    fileId,
    fallbackName,
  });
  return res ? { buffer: res.buffer, mimeType: res.mimeType } : null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Невалидни данни за извличане" },
        { status: 400 }
      );
    }

    const {
      year,
      siteId,
      fileId,
      name,
      url,
      tournamentTitle,
      tournamentDate,
      tripId,
      eventId,
      dryRun,
    } = parsed.data;

    const user = await ensureAdminWithSite(undefined, siteId);
    const rateCheck = await checkRateLimit(
      `ai-standings:${user.uid}:${getClientIp(req)}`,
      20,
      60_000
    );
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Твърде много заявки. Опитайте след минута." },
        { status: 429 }
      );
    }

    const allMembers = await getAllMembersServer(siteId);
    const clubMembers = allMembers
      .filter((m) => isClubMemberProfile(m))
      .map((m) => ({
        id: m.id,
        firstName: m.firstName || "",
        lastName: m.lastName || "",
        gender: m.gender,
      }));

    const loaded = await loadFileBuffer(siteId, fileId, name);
    if (!loaded) {
      return NextResponse.json(
        { error: "Файлът не беше намерен в хранилището." },
        { status: 404 }
      );
    }

    const lowerName = name.toLowerCase();
    let extractedRows: StandingsRow[] = [];
    const aliasesByCanonicalName: Record<string, string[]> = {};
    const aiMemory = await loadStandingsAiMemory(siteId);
    const partnerRoster = clubMembers.map((m) => {
      const fullName = `${m.firstName} ${m.lastName}`
        .replace(/\s+/g, " ")
        .trim();
      return {
        id: m.id,
        firstName: m.firstName,
        lastName: m.lastName,
        name: fullName,
        aliases: aiMemory?.athletes?.[fullName]?.aliases || [],
      };
    });

    if (lowerName.endsWith(".rtf")) {
      const rtfParsed = parseRtfStandingsForClub(
        loaded.buffer.toString("latin1"),
        clubMembers,
        tournamentTitle
      );
      extractedRows = rtfParsed.map((p, idx) => ({
        id: `rtf_${fileId}_${idx}`,
        memberId: p.memberId,
        athleteName: p.athleteName,
        ageGroup: p.ageGroup,
        discipline: p.discipline,
        disciplineLabel: p.disciplineLabel,
        place: p.place,
        ...(p.competitionCount ? { competitionCount: p.competitionCount } : {}),
        ...(p.partnerName ? { partnerName: p.partnerName } : {}),
        tournamentTitle,
        tournamentDate,
        sourceFileId: fileId,
        sourceFileName: name,
        sourceFileUrl: url,
        ...(tripId ? { tripId } : {}),
        ...(eventId ? { eventId } : {}),
        extractionMethod: "rtf",
      }));
    } else {
      const apiKey = resolveGeminiApiKey();
      if (!apiKey) {
        return NextResponse.json(
          { error: "Липсва GEMINI_API_KEY за AI разчитане." },
          { status: 500 }
        );
      }

      let excelText = "";
      if (lowerName.endsWith(".xlsx") || lowerName.endsWith(".xls")) {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(loaded.buffer as unknown as ArrayBuffer);
        wb.eachSheet((ws) => {
          excelText += `\n--- Sheet: ${ws.name} ---\n`;
          ws.eachRow((row) => {
            const vals = (row.values as unknown[])
              .slice(1)
              .map((v) => String(v ?? "").trim())
              .filter(Boolean);
            if (vals.length > 0) excelText += vals.join(" | ") + "\n";
          });
        });
      }

      const clubRosterList = clubMembers
        .map((m) => `${m.firstName} ${m.lastName}`.trim())
        .join(", ");

      const memoryBlock = formatStandingsMemoryForPrompt(aiMemory);

      const promptText = `Ти си спортен администратор на „Бадминтон клуб Гълъбово“ (БК Гълъбово).
Анализирай прикачения файл с класиране/протоколи от състезанието „${tournamentTitle}“.
КРИТИЧНО ПРАВИЛО ЗА КЛУБНА ПРИНАДЛЕЖНОСТ:
Извлечи ЕДИНСТВЕНО състезателите (или отборите), за които в протокола пише, че са от нашия клуб:
„БАДМИНТОН КЛУБ ГЪЛЪБОВО“, „БК ГЪЛЪБОВО“, „ГЪЛЪБОВО“, „BADMINTON CLUB GALABOVO“, „BADMINTON KLUB GALABOVO“, „BK GALABOVO“ (или „BUL Galabovo“).
НИКОГА не включвай състезатели от други клубове (Хасково, Стара Загора, Първомай, София, Варна, Свиленград, Пазарджик и др.), дори и да имат сходни имена.
КРЪСТОСАНО ТЪРСЕНЕ МЕЖДУ ВСИЧКИ КАТЕГОРИИ И ДИСЦИПЛИНИ (МНОГО ВАЖНО!):
- Щом откриеш даден състезател от БК Гълъбово в ЕДНА категория/дисциплина (напр. Единично U13), ЗАДЪЛЖИТЕЛНО провери за същия състезател във ВСИЧКИ ОСТАНАЛИ таблици, възрастови групи и дисциплини в целия документ (напр. Двойки момчета/момичета, Смесени двойки, както и по-горна възраст U15/U17/U19 и др.).
- Често в двойките или в други категории името на клуба може да е съкратено или да липсва до името на втория играч — ако състезателят вече е потвърден като наш в същия турнир (или е в паметта на клуба по-долу), задължително включи и този негов резултат!
Извлечи АБСОЛЮТНО ВСИЧКИ заети места на нашите състезатели — БЕЗ ЗНАЧЕНИЕ от мястото (вкл. 1, 2, 3/4, 5/8, 9/16, 17/32, 33 и т.н.).
За ОТБОРНИ ПЪРВЕНСТВА (ДОП): ако в протокола е посочено класирането на отбора „БК Гълъбово“ / „Бадминтон клуб Гълъбово“ / „Гълъбово“, ЗАДЪЛЖИТЕЛНО го извлечи с "athleteName": "БК Гълъбово" (и отделно извлечи имената на състезателите, ако са изписани в състава на отбора в документа).
ЗАДЪЛЖИТЕЛНО за всяка дисциплина преброй РЕАЛНИЯ брой редове с участници / двойки / отбори в таблицата на тази дисциплина (колона „competitionCount“).
ВАЖНО: НЕ взимай автоматично горната граница на последния диапазон (например НЕ пиши "24" само защото пише "17/24", ако реалните редове в таблицата са 22 → запиши "22"; и при двойки НЕ пиши "12" от "9/12" и НЕ пиши 22, ако реалните двойки са 11 → запиши "11", като броиш реалните двойки по 1, не поотделно играчите; при отборно първенство — реалния брой участващи отбори).
Съкращения на дисциплини: МЕ = Мъже единично (singles), ЖЕ = Жени единично (singles), МД = Мъже двойки (doubles_men), ЖД = Жени двойки (doubles_women), СмД / СМДВ = Смесени двойки (mixed_doubles).
${memoryBlock}
Списък с клубните състезатели на БК Гълъбово:
${clubRosterList}

Върни САМО валиден JSON масив (без markdown) от обекти със следната структура:
[
  {
    "athleteName": "Име и фамилия на български (използвай точния запис от списъка по-горе, дори в протокола да е на латиница, с бащино име или в обратен ред Фамилия Име)",
    "ageGroup": "стандартизирано на български: Под 9 г. / Под 11 г. / Под 13 г. / Под 15 г. / Под 17 г. / Под 19 г. / Под 21 г. / Мъже и жени / Ветерани",
    "discipline": "един от: singles | doubles_men | doubles_women | mixed_doubles",
    "disciplineLabel": "оригиналното име на дисциплината, напр. Момчета единично U15",
    "place": "точното заето място като текст, напр. 1, 2, 3/4, 5/8, 9/16, 33",
    "competitionCount": "общ брой участници/двойки/отбори в тази дисциплина (конкуренция), напр. 16",
    "partnerName": "име на партньора при двойки (по избор, на български)"
  }
]
ВАЖНО ПРИ ДВОЙКИ И МНОГОСТРАНИЧНИ ПРОТОКОЛИ:
- Ако документът съдържа и схема (draw/bracket), и крайно класиране (standings), НЕ дублирай един и същи резултат два пъти — вземи окончателното класиране.
- При двойки запиши нашия състезател в "athleteName", а партньора му в "partnerName" (ако и двамата са от БК Гълъбово, може да ги запишеш като отделни записи със съответния партньор).
- Ако в протокола пише само 2 имена на латиница (напр. "Ivan Petrov") или 3 имена ("Иван Георгиев Петров"), съпостави ги със списъка на клуба по-горе.`;

      const parts: Array<Record<string, unknown>> = [{ text: promptText }];
      if (excelText) {
        parts.push({ text: `Съдържание на таблицата:\n${excelText}` });
      } else {
        const mime = loaded.mimeType.includes("pdf")
          ? "application/pdf"
          : loaded.mimeType.startsWith("image/")
            ? loaded.mimeType
            : lowerName.endsWith(".pdf")
              ? "application/pdf"
              : "image/jpeg";
        parts.push({
          inlineData: {
            mimeType: mime,
            data: loaded.buffer.toString("base64"),
          },
        });
      }

      const aiOutcome = await callGeminiWithFallback({
        apiKey,
        parts,
        temperature: 0.1,
        responseMimeType: "application/json",
      });

      if (!aiOutcome.ok) {
        return NextResponse.json(
          {
            error: `AI грешка (${aiOutcome.status}): ${aiOutcome.errorText.slice(0, 200)}`,
          },
          { status: 502 }
        );
      }

      const rawText = aiOutcome.text || "[]";
      const parsedItems = JSON.parse(rawText) as Array<{
        athleteName?: string;
        ageGroup?: string;
        discipline?: string;
        disciplineLabel?: string;
        place?: string | number;
        competitionCount?: string | number;
        partnerName?: string;
      }>;

      const memberRefById = new Map<
        string,
        { id: string; fullName: string; gender?: string }
      >();
      const simpleRoster = clubMembers.map((m) => {
        const fullName = `${m.firstName} ${m.lastName}`
          .replace(/\s+/g, " ")
          .trim();
        memberRefById.set(m.id, {
          id: m.id,
          fullName,
          gender: m.gender ?? undefined,
        });
        return {
          id: m.id,
          firstName: m.firstName,
          lastName: m.lastName,
          name: fullName,
          aliases: aiMemory?.athletes?.[fullName]?.aliases || [],
        };
      });

      const seenRowKeys = new Set<string>();
      let deduplicatedCount = 0;
      const mappedRows: StandingsRow[] = [];

      for (const item of Array.isArray(parsedItems) ? parsedItems : []) {
        if (!item?.athleteName || item?.place == null) continue;
        const rawClean = String(item.athleteName).replace(/\s+/g, " ").trim();
        const lowerClean = rawClean.toLowerCase();
        const isClubTeam =
          lowerClean.includes("гълъбово") || lowerClean.includes("galabovo");
        const fuzzy = matchAthleteWithConfidence(rawClean, simpleRoster, 85);
        const matchedMember = fuzzy
          ? memberRefById.get(fuzzy.member.id)
          : undefined;
        if (!isClubTeam && !matchedMember) continue;

        const canonicalName = matchedMember ? matchedMember.fullName : rawClean;
        if (
          matchedMember &&
          rawClean.toLowerCase() !== canonicalName.toLowerCase()
        ) {
          aliasesByCanonicalName[canonicalName] = [
            ...(aliasesByCanonicalName[canonicalName] || []),
            rawClean,
          ];
        }
        const discipline = normalizeStandingsDiscipline(
          `${item.discipline || ""} ${item.disciplineLabel || ""}`,
          matchedMember?.gender
        );
        const inferredAge = inferAgeGroupFromText(
          `${item.ageGroup || ""} ${item.disciplineLabel || ""}`,
          tournamentTitle
        );
        const ageGroup =
          inferredAge && inferredAge !== "Неуточнена"
            ? inferredAge
            : item.ageGroup?.trim() || inferredAge;
        const place = String(item.place).trim();
        const dedupKey = `${canonicalName.toLowerCase()}|${ageGroup.toLowerCase()}|${discipline}|${place.toLowerCase()}`;
        if (seenRowKeys.has(dedupKey)) {
          deduplicatedCount++;
          continue;
        }
        seenRowKeys.add(dedupKey);

        mappedRows.push({
          id: `ai_${fileId}_${mappedRows.length}`,
          ...(matchedMember?.id ? { memberId: matchedMember.id } : {}),
          athleteName: canonicalName,
          ageGroup,
          discipline,
          ...(item.disciplineLabel
            ? { disciplineLabel: String(item.disciplineLabel) }
            : {}),
          place,
          ...(item.competitionCount !== undefined &&
          String(item.competitionCount).trim()
            ? { competitionCount: String(item.competitionCount).trim() }
            : {}),
          ...(item.partnerName
            ? { partnerName: String(item.partnerName).trim() }
            : {}),
          tournamentTitle,
          tournamentDate,
          sourceFileId: fileId,
          sourceFileName: name,
          sourceFileUrl: url,
          ...(tripId ? { tripId } : {}),
          ...(eventId ? { eventId } : {}),
          extractionMethod: "ai" as const,
        });
      }

      extractedRows = mappedRows;
      if (deduplicatedCount > 0) {
        console.log(
          `[extract-standings] Deduplicated ${deduplicatedCount} duplicate row(s) in ${name}`
        );
      }
    }

    // Proposal 2: auto-link both club partners in doubles disciplines
    const expanded = expandDoublesPartnerRows(extractedRows, partnerRoster);
    extractedRows = expanded.rows;
    const partnersAdded = expanded.addedCount;

    const adminDb = getAdminDb();
    const docKey = `${siteId}_${year}`;
    const docRef = adminDb.collection("standings_report_docs").doc(docKey);
    const snap = await docRef.get();
    const existingMap =
      (snap.exists ? snap.data()?.extractedByFileId : {}) || {};

    if (dryRun) {
      const existingFileRows = Array.isArray(existingMap[fileId])
        ? (existingMap[fileId] as StandingsRow[])
        : [];
      const diff = computeStandingsDiff(existingFileRows, extractedRows);
      return NextResponse.json({
        success: true,
        dryRun: true,
        count: extractedRows.length,
        partnersAdded,
        rows: extractedRows,
        diff,
      });
    }

    const nextPayload = {
      siteId,
      year,
      extractedByFileId: {
        ...existingMap,
        [fileId]: extractedRows,
      },
      updatedAt: new Date().toISOString(),
    };

    try {
      await docRef.set(nextPayload, { merge: true });
    } catch {
      // Primary quota exhausted; backup write below
    }

    try {
      const { getBackupDb } = await import("@/lib/firebase-admin-backup");
      const bdb = getBackupDb();
      if (bdb) {
        await bdb
          .collection("standings_report_docs")
          .doc(docKey)
          .set(nextPayload, { merge: true });
      }
    } catch {
      // ignore backup warning
    }

    serverCache.invalidate(`standings_report:${siteId}:${year}`);

    // Self-learning: update club standings memory with discovered categories, ages, disciplines, partners, and aliases
    await learnFromStandingsRows(
      siteId,
      extractedRows,
      aliasesByCanonicalName,
      true
    );

    return NextResponse.json({
      success: true,
      count: extractedRows.length,
      partnersAdded,
      rows: extractedRows,
    });
  } catch (error) {
    console.error("Error in extract-standings:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Грешка при извличане на класирания",
      },
      { status: 500 }
    );
  }
}
