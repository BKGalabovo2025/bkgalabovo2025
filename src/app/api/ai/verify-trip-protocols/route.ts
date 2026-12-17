import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { isClubMemberProfile } from "@/components/members/list/member-list-sections";
import { ensureAdminWithSite } from "@/lib/auth-utils";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  buildProtocolVerificationReport,
  extractKnownMembersFromText,
  type ProtocolExtractedAthlete,
} from "@/lib/protocol-athlete-matcher";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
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

async function loadUploadedFileFromFirestore(
  siteId: string,
  fileId: string,
  fallbackName: string,
  fallbackType?: string
): Promise<LoadedProtocolFile | null> {
  const readFromDb = async (db: FirebaseFirestore.Firestore) => {
    const fileRef = db
      .collection("sites")
      .doc(siteId)
      .collection("uploaded_files")
      .doc(fileId);
    const docSnap = await fileRef.get();
    if (!docSnap.exists) return null;

    const data = docSnap.data() || {};
    if (typeof data.data === "string" && data.data.length > 0) {
      return {
        buffer: Buffer.from(data.data, "base64"),
        mimeType: String(
          data.contentType || fallbackType || "application/octet-stream"
        ),
        name: String(data.name || fallbackName),
      };
    }

    const chunksSnap = await fileRef
      .collection("chunks")
      .orderBy("index", "asc")
      .get();
    const parts: Buffer[] = [];
    chunksSnap.forEach((c) => {
      const b64 = c.data()?.data;
      if (typeof b64 === "string" && b64.length > 0) {
        parts.push(Buffer.from(b64, "base64"));
      }
    });
    if (parts.length === 0) return null;

    return {
      buffer: Buffer.concat(parts),
      mimeType: String(
        data.contentType || fallbackType || "application/octet-stream"
      ),
      name: String(data.name || fallbackName),
    };
  };

  try {
    const adminDb = getAdminDb();
    const primaryFile = await readFromDb(adminDb);
    if (primaryFile) return primaryFile;
  } catch {
    // Fallback to backup DB
  }

  try {
    const { getBackupDb } = await import("@/lib/firebase-admin-backup");
    const backupDb = getBackupDb();
    if (backupDb) {
      return await readFromDb(backupDb);
    }
  } catch {
    // ignore
  }
  return null;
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
    if (!fileId) return null;
    return loadUploadedFileFromFirestore(siteId, fileId, fileName, contentType);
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

  const models = [
    "gemini-flash-latest",
    "gemini-3.5-flash",
    "gemini-2.5-flash-lite",
  ];
  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: "application/json",
            },
          }),
        }
      );
      clearTimeout(timer);
      if (!response.ok) continue;

      const data = await response.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText || typeof rawText !== "string") continue;

      const parsed = JSON.parse(rawText) as {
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
      clearTimeout(timer);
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
