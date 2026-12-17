import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { isClubMemberProfile } from "@/components/members/list/member-list-sections";
import { ensureAdminWithSite } from "@/lib/auth-utils";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  callGeminiWithFallback,
  stripMarkdownJsonFences,
} from "@/lib/gemini-mms";
import {
  buildProtocolVerificationReport,
  extractKnownMembersFromText,
  type ProtocolExtractedAthlete,
} from "@/lib/protocol-athlete-matcher";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { readStoredFileBuffer } from "@/lib/server/stored-file-reader";
import { getAllMembersServer } from "@/services/member-service.server";
import type { BusinessTrip } from "@/types/business-trip.types";

export const maxDuration = 60;

const RequestSchema = z.object({
  tripId: z.string().min(1).max(128),
});

interface LoadedProtocolFile {
  buffer: Buffer;
  mimeType: string;
  name: string;
}

async function loadProtocolBytes(
  url: string,
  defaultSiteId: string,
  fileName: string,
  contentType?: string
): Promise<LoadedProtocolFile | null> {
  if (url.startsWith("/api/upload")) {
    const parsed = new URL(url, "http://localhost");
    const fileId = parsed.searchParams.get("fileId");
    const siteId = parsed.searchParams.get("siteId") || defaultSiteId;
    if (!fileId || siteId !== defaultSiteId) return null;
    return readStoredFileBuffer({
      siteId,
      fileId,
      fallbackName: fileName,
      fallbackType: contentType,
      includeLocalBackup: false,
    });
  }

  if (url.startsWith("https://") || url.startsWith("http://")) {
    const res = await fetch(url);
    if (!res.ok) return null;
    const arrayBuffer = await res.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      mimeType:
        res.headers.get("content-type") ||
        contentType ||
        "application/octet-stream",
      name: fileName,
    };
  }

  return null;
}

async function extractTextFromExcel(buffer: Buffer): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  const ab = buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength
  );
  await workbook.xlsx.load(ab as ArrayBuffer);
  const lines: string[] = [];
  workbook.eachSheet((sheet) => {
    lines.push(`=== ${sheet.name} ===`);
    sheet.eachRow((row) => {
      const cells: string[] = [];
      row.eachCell((cell) => {
        const text = cell.text?.trim();
        if (text) cells.push(text);
      });
      if (cells.length > 0) lines.push(cells.join(" | "));
    });
  });
  return lines.join("\n");
}

const CP1251_EXTRA: Record<number, string> = {
  0xa8: "Ё",
  0xb8: "ё",
  0x96: "–",
  0x97: "—",
  0x84: "„",
  0x93: "“",
  0x94: "”",
  0xb9: "№",
};

function decodeCp1251Byte(b: number): string {
  if (b >= 0xc0 && b <= 0xff) return String.fromCharCode(0x0410 + (b - 0xc0));
  if (CP1251_EXTRA[b]) return CP1251_EXTRA[b];
  if (b >= 0x20 && b <= 0x7e) return String.fromCharCode(b);
  return " ";
}

function extractTextFromRtf(buffer: Buffer): string {
  const raw = buffer.toString("latin1");
  // Strip header/metadata groups that contain no document body text
  const cleaned = raw.replace(
    /\{\\(?:fonttbl|colortbl|stylesheet|info|pict|object)[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gi,
    " "
  );
  // Decode \uN? Unicode escapes and \'hh Windows-1251 hex escapes
  const decoded = cleaned
    .replace(/\\u(-?\d+)\??/g, (_, numStr) => {
      const code = Number(numStr);
      const u = code < 0 ? code + 65536 : code;
      return String.fromCharCode(u);
    })
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) =>
      decodeCp1251Byte(parseInt(hex, 16))
    )
    .replace(/\\(?:par|line|tab)\b/g, "\n")
    .replace(/\\[a-zA-Z]+-?\d* ?/g, " ")
    .replace(/[{}]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n");
  return decoded.trim();
}

async function extractAthletesWithGemini(params: {
  apiKey: string;
  fileName: string;
  mimeType: string;
  buffer?: Buffer;
  textContent?: string;
}): Promise<ProtocolExtractedAthlete[]> {
  const { apiKey, fileName, mimeType, buffer, textContent } = params;

  const prompt = `Ти си спортен администратор на бадминтон турнири в България.
Анализирай прикачения турнирен протокол / класиране ("${fileName}").
Извлечи ВСИЧКИ имена на състезатели, които се състезават за клуба „Бадминтон клуб Гълъбово“, „БК Гълъбово“, „Гълъбово“ или на латиница „BK Galabovo“, „Galabovo“, „SCB Galabovo“ (или с инициали като БКГ / ГЛБ).
ВАЖНО:
- Включвай само състезатели, за които клубът е Гълъбово (или ако документът е отборен/клубен протокол изцяло на БК Гълъбово).
- Ако един състезател играе в няколко дисциплини (единично, двойки, смесени двойки), включи го поне веднъж (с точното му име както е изписано в документа).
- Не измисляй имена, които ги няма в документа.
- Върни САМО валиден JSON без markdown блокове:
{
  "athletes": [
    { "name": "Име и фамилия", "club": "БК Гълъбово", "placement": "място/резултат ако има" }
  ]
}`;

  const parts: Record<string, unknown>[] = [{ text: prompt }];
  if (textContent) {
    parts.push({
      text: `\nСъдържание на файла:\n${textContent.slice(0, 80000)}`,
    });
  } else if (buffer) {
    parts.push({
      inlineData: {
        mimeType,
        data: buffer.toString("base64"),
      },
    });
  }

  const aiRes = await callGeminiWithFallback({
    apiKey,
    parts,
    temperature: 0.1,
    responseMimeType: "application/json",
    timeoutMs: 30000,
    retryOnAllErrors: true,
  });

  if (aiRes.ok && aiRes.text) {
    try {
      const parsed = JSON.parse(stripMarkdownJsonFences(aiRes.text)) as {
        athletes?: Array<{ name?: string; club?: string; placement?: string }>;
      };
      if (Array.isArray(parsed.athletes)) {
        return parsed.athletes
          .filter(
            (a) => typeof a?.name === "string" && a.name.trim().length > 1
          )
          .map((a) => ({
            name: a.name!.trim(),
            club: a.club?.trim(),
            placement: a.placement?.trim(),
            sourceFileName: fileName,
          }));
      }
    } catch {
      // ignore invalid JSON
    }
  }

  return [];
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Невалиден идентификатор на командировка." },
        { status: 400 }
      );
    }

    const { tripId } = parsed.data;
    const db = getAdminDb();
    const tripSnap = await db.collection("business_trips").doc(tripId).get();
    if (!tripSnap.exists) {
      return NextResponse.json(
        { success: false, error: "Командировката не е намерена." },
        { status: 404 }
      );
    }

    const trip = { id: tripSnap.id, ...tripSnap.data() } as BusinessTrip;
    const siteId = trip.siteId || "bkgalabovo";
    const authHeader = req.headers.get("authorization");
    const bearerToken = authHeader?.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : undefined;
    const user = await ensureAdminWithSite(bearerToken, siteId);
    const rateCheck = await checkRateLimit(
      `ai-protocols:${user.uid}:${getClientIp(req)}`,
      15,
      60_000
    );
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: "Твърде много заявки. Опитайте след минута.",
        },
        { status: 429 }
      );
    }

    const protocols = trip.matchProtocols || [];
    if (protocols.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Няма качени протоколи или класирания към тази командировка.",
        },
        { status: 400 }
      );
    }

    const [allMembers, eventSnap] = await Promise.all([
      getAllMembersServer(siteId),
      trip.eventId
        ? db.collection("events").doc(trip.eventId).get()
        : Promise.resolve(null),
    ]);
    // Only consider club members for protocol matching (exclude recovery-only & external guests)
    const members = allMembers.filter(isClubMemberProfile);

    const eventData = eventSnap?.exists ? eventSnap.data() : null;
    const eventAttendeeIds: string[] = Array.isArray(eventData?.attendees)
      ? (
          eventData.attendees as Array<{
            memberId?: string;
            attended?: boolean;
          }>
        )
          .filter((a) => a.attended && a.memberId)
          .map((a) => a.memberId!)
      : [];

    const apiKey = process.env.GEMINI_API_KEY?.trim() || "";
    const extracted: ProtocolExtractedAthlete[] = [];
    const warnings: string[] = [];
    let filesAnalyzed = 0;

    for (const proto of protocols) {
      const loaded = await loadProtocolBytes(
        proto.url,
        siteId,
        proto.name,
        proto.contentType
      );
      if (!loaded) {
        warnings.push(`Файлът „${proto.name}“ не можа да бъде прочетен.`);
        continue;
      }

      filesAnalyzed++;
      const lowerName = loaded.name.toLowerCase();
      const lowerMime = loaded.mimeType.toLowerCase();

      const isExcel =
        lowerName.endsWith(".xlsx") ||
        lowerName.endsWith(".xls") ||
        lowerMime.includes("spreadsheet") ||
        lowerMime.includes("excel");
      const isRtf = lowerName.endsWith(".rtf") || lowerMime.includes("rtf");
      const isPlainText =
        lowerName.endsWith(".txt") ||
        lowerName.endsWith(".csv") ||
        lowerMime.startsWith("text/");
      const isPdfOrImage =
        lowerName.endsWith(".pdf") ||
        lowerMime === "application/pdf" ||
        lowerMime.startsWith("image/");

      if (isRtf) {
        const text = extractTextFromRtf(loaded.buffer);
        let found: ProtocolExtractedAthlete[] = [];
        if (apiKey && text.trim().length > 0) {
          found = await extractAthletesWithGemini({
            apiKey,
            fileName: loaded.name,
            mimeType: "text/plain",
            textContent: text,
          });
        }
        if (found.length === 0 && text.trim().length > 0) {
          found = extractKnownMembersFromText(text, members, loaded.name);
        }
        extracted.push(...found);
      } else if (isExcel) {
        try {
          const text = await extractTextFromExcel(loaded.buffer);
          let found: ProtocolExtractedAthlete[] = [];
          if (apiKey && text.trim().length > 0) {
            found = await extractAthletesWithGemini({
              apiKey,
              fileName: loaded.name,
              mimeType: "text/plain",
              textContent: text,
            });
          }
          if (found.length === 0 && text.trim().length > 0) {
            found = extractKnownMembersFromText(text, members, loaded.name);
          }
          extracted.push(...found);
        } catch {
          warnings.push(`Грешка при четене на Excel файла „${loaded.name}“.`);
        }
      } else if (isPlainText) {
        const text = loaded.buffer.toString("utf8");
        let found: ProtocolExtractedAthlete[] = [];
        if (apiKey && text.trim().length > 0) {
          found = await extractAthletesWithGemini({
            apiKey,
            fileName: loaded.name,
            mimeType: "text/plain",
            textContent: text,
          });
        }
        if (found.length === 0 && text.trim().length > 0) {
          found = extractKnownMembersFromText(text, members, loaded.name);
        }
        extracted.push(...found);
      } else if (isPdfOrImage) {
        if (!apiKey) {
          warnings.push(
            `Липсва GEMINI_API_KEY за разчитане на PDF/снимка („${loaded.name}“).`
          );
          continue;
        }
        const geminiMime = lowerName.endsWith(".pdf")
          ? "application/pdf"
          : loaded.mimeType;
        const found = await extractAthletesWithGemini({
          apiKey,
          fileName: loaded.name,
          mimeType: geminiMime,
          buffer: loaded.buffer,
        });
        extracted.push(...found);
      } else {
        warnings.push(
          `Неподдържан формат за автоматичен анализ: „${loaded.name}“.`
        );
      }
    }

    const report = buildProtocolVerificationReport({
      extracted,
      members,
      tripParticipantIds: trip.participantsIds || [],
      tripCoachId: trip.coachId,
      tripCoachIsAthlete: trip.coachIsAthlete,
      eventAttendeeIds,
      filesAnalyzed,
      warnings,
    });

    return NextResponse.json({ success: true, report });
  } catch (err) {
    console.error("verify-trip-protocols error:", err);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Грешка при проверка на протоколите.",
      },
      { status: 500 }
    );
  }
}
