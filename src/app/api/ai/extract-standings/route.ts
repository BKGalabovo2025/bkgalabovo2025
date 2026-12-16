import ExcelJS from "exceljs";
import fs from "fs";
import { NextRequest, NextResponse } from "next/server";
import path from "path";
import { z } from "zod";

import { isClubMemberProfile } from "@/components/members/list/member-list-sections";
import { ensureAdminWithSite } from "@/lib/auth-utils";
import { getAdminDb } from "@/lib/firebase-admin";
import { serverCache } from "@/lib/server-cache";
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
});

function resolveGeminiApiKey(): string | undefined {
  try {
    const envPath = path.join(process.cwd(), ".env.local");
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, "utf8");
      const m = content.match(/^GEMINI_API_KEY=(.+)$/m);
      if (m?.[1]) {
        return m[1].trim().replace(/^["']|["']$/g, "");
      }
    }
  } catch {
    // ignore
  }
  return process.env.GEMINI_API_KEY;
}

async function loadFileBuffer(
  siteId: string,
  fileId: string,
  fallbackName: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const readFromDb = async (db: FirebaseFirestore.Firestore) => {
    const ref = db
      .collection("sites")
      .doc(siteId)
      .collection("uploaded_files")
      .doc(fileId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const data = snap.data() || {};
    const mimeType = String(data.contentType || "application/octet-stream");
    if (typeof data.data === "string" && data.data.length > 0) {
      return { buffer: Buffer.from(data.data, "base64"), mimeType };
    }
    const chunks = await ref.collection("chunks").orderBy("index", "asc").get();
    const parts: Buffer[] = [];
    chunks.forEach((c) => {
      const b64 = c.data()?.data;
      if (typeof b64 === "string" && b64.length > 0) {
        parts.push(Buffer.from(b64, "base64"));
      }
    });
    if (parts.length === 0) return null;
    return { buffer: Buffer.concat(parts), mimeType };
  };

  try {
    const res = await readFromDb(getAdminDb());
    if (res) return res;
  } catch {
    // try backup
  }

  try {
    const { getBackupDb } = await import("@/lib/firebase-admin-backup");
    const bdb = getBackupDb();
    if (bdb) {
      const res = await readFromDb(bdb);
      if (res) return res;
    }
  } catch {
    // ignore
  }

  if (process.env.NODE_ENV !== "production") {
    try {
      const dir = path.join(
        process.cwd(),
        "local-cloud-backup",
        "files",
        siteId
      );
      const entries = fs.readdirSync(dir);
      const match = entries.find((e) => e.startsWith(`${fileId}_`));
      if (match) {
        const ext = path.extname(match).toLowerCase();
        const mime =
          ext === ".pdf"
            ? "application/pdf"
            : ext === ".png"
              ? "image/png"
              : ext === ".jpg" || ext === ".jpeg"
                ? "image/jpeg"
                : ext === ".webp"
                  ? "image/webp"
                  : "application/octet-stream";
        return {
          buffer: fs.readFileSync(path.join(dir, match)),
          mimeType: mime,
        };
      }
    } catch {
      // ignore
    }
  }

  void fallbackName;
  return null;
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
    } = parsed.data;

    await ensureAdminWithSite(undefined, siteId);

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

      const promptText = `Ти си спортен администратор на „Бадминтон клуб Гълъбово“ (БК Гълъбово).
Анализирай прикачения файл с класиране/протоколи от състезанието „${tournamentTitle}“.
Извлечи АБСОЛЮТНО ВСИЧКИ класирания и участия на състезатели от БК Гълъбово — БЕЗ ЗНАЧЕНИЕ от заетото място (вкл. 1, 2, 3/4, 5/8, 9/16, 17/32, 33 и т.н.).

Списък с клубните състезатели на БК Гълъбово (търси основно тях, включително изписани на латиница или със сменена фамилия):
${clubRosterList}

Върни САМО валиден JSON масив (без markdown) от обекти със следната структура:
[
  {
    "athleteName": "Име и фамилия на български",
    "ageGroup": "напр. Под 15 г. / Под 19 г. / Мъже и жени",
    "discipline": "един от: singles | doubles_men | doubles_women | mixed_doubles",
    "disciplineLabel": "оригиналното име на дисциплината, напр. Момчета единично U15",
    "place": "точното заето място като текст, напр. 1, 2, 3/4, 5/8, 9/16, 33",
    "partnerName": "име на партньора при двойки (по избор)"
  }
]`;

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

      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
      const aiRes = await fetch(geminiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      });

      if (!aiRes.ok) {
        const errText = await aiRes.text();
        return NextResponse.json(
          { error: `AI грешка (${aiRes.status}): ${errText.slice(0, 200)}` },
          { status: 502 }
        );
      }

      const aiJson = (await aiRes.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const rawText = aiJson.candidates?.[0]?.content?.parts?.[0]?.text || "[]";
      const parsedItems = JSON.parse(rawText) as Array<{
        athleteName?: string;
        ageGroup?: string;
        discipline?: string;
        disciplineLabel?: string;
        place?: string | number;
        partnerName?: string;
      }>;

      const memberByLower = new Map<string, { id: string; gender?: string }>();
      for (const m of clubMembers) {
        memberByLower.set(`${m.firstName} ${m.lastName}`.trim().toLowerCase(), {
          id: m.id,
          gender: m.gender ?? undefined,
        });
      }

      extractedRows = (Array.isArray(parsedItems) ? parsedItems : [])
        .filter((item) => item?.athleteName && item?.place != null)
        .map((item, idx) => {
          const cleanName = String(item.athleteName).trim();
          const matchedMember = memberByLower.get(cleanName.toLowerCase());
          const discipline = normalizeStandingsDiscipline(
            `${item.discipline || ""} ${item.disciplineLabel || ""}`,
            matchedMember?.gender
          );
          const ageGroup = item.ageGroup?.trim()
            ? item.ageGroup.trim()
            : inferAgeGroupFromText(
                item.disciplineLabel || "",
                tournamentTitle
              );

          return {
            id: `ai_${fileId}_${idx}`,
            ...(matchedMember?.id ? { memberId: matchedMember.id } : {}),
            athleteName: cleanName,
            ageGroup,
            discipline,
            ...(item.disciplineLabel
              ? { disciplineLabel: String(item.disciplineLabel) }
              : {}),
            place: String(item.place).trim(),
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
          };
        });
    }

    const adminDb = getAdminDb();
    const docKey = `${siteId}_${year}`;
    const docRef = adminDb.collection("standings_report_docs").doc(docKey);
    const snap = await docRef.get();
    const existingMap =
      (snap.exists ? snap.data()?.extractedByFileId : {}) || {};

    await docRef.set(
      {
        siteId,
        year,
        extractedByFileId: {
          ...existingMap,
          [fileId]: extractedRows,
        },
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    serverCache.invalidate(`standings_report:${siteId}:${year}`);

    return NextResponse.json({
      success: true,
      count: extractedRows.length,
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
