import ExcelJS from "exceljs";
import fs from "fs";
import JSZip from "jszip";
import { NextRequest, NextResponse } from "next/server";
import path from "path";
import { z } from "zod";

import { ensureAdminWithSite } from "@/lib/auth-utils";
import { getAdminDb } from "@/lib/firebase-admin";
import { callGeminiWithFallback, resolveGeminiApiKey } from "@/lib/gemini-mms";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const maxDuration = 60;

const RequestSchema = z.object({
  siteId: z.string().min(1).max(64).default("bkgalabovo"),
  year: z.number().int().min(2020).max(2035),
  fileId: z.string().min(1).max(256),
  fileName: z.string().min(1).max(300),
  docKind: z.string().min(1).max(64),
});

async function loadFileBuffer(
  siteId: string,
  fileId: string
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
    // fallback to backup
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
        return {
          buffer: fs.readFileSync(path.join(dir, match)),
          mimeType: "application/octet-stream",
        };
      }
    } catch {
      // ignore
    }
  }

  return null;
}

async function extractTextFromDocx(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docXml = await zip.file("word/document.xml")?.async("string");
  if (!docXml) return "";
  return docXml
    .replace(/<\/w:tr>/g, "\n")
    .replace(/<\/w:tc>/g, " | ")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function extractTextFromExcel(buffer: Buffer): Promise<string> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  let out = "";
  wb.eachSheet((ws) => {
    out += `\n--- Лист: ${ws.name} ---\n`;
    ws.eachRow((row) => {
      const vals = (row.values as unknown[])
        .slice(1)
        .map((v) => {
          if (v && typeof v === "object" && "result" in v) {
            return String((v as { result: unknown }).result ?? "").trim();
          }
          return String(v ?? "").trim();
        })
        .filter(Boolean);
      if (vals.length > 0) out += vals.join(" | ") + "\n";
    });
  });
  return out;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Невалидни параметри за анализ" },
        { status: 400 }
      );
    }

    const { siteId, year, fileId, fileName, docKind } = parsed.data;
    await ensureAdminWithSite(undefined, siteId);

    const rl = await checkRateLimit(
      `mms:analyze:${getClientIp(req)}`,
      15,
      60_000
    );
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Твърде много заявки за анализ. Опитайте след малко." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter) } }
      );
    }

    const apiKey = resolveGeminiApiKey();
    if (!apiKey) {
      return NextResponse.json(
        { error: "Липсва GEMINI_API_KEY за AI анализ." },
        { status: 500 }
      );
    }

    const loaded = await loadFileBuffer(siteId, fileId);
    if (!loaded) {
      return NextResponse.json(
        { error: "Файлът не беше намерен в хранилището." },
        { status: 404 }
      );
    }

    const lower = fileName.toLowerCase();
    let extractedPlainText = "";
    if (lower.endsWith(".docx")) {
      extractedPlainText = await extractTextFromDocx(loaded.buffer);
    } else if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
      extractedPlainText = await extractTextFromExcel(loaded.buffer);
    } else if (lower.endsWith(".txt")) {
      extractedPlainText = loaded.buffer.toString("utf8");
    }

    let instructionPrompt = "";
    if (docKind === "draft_calendar") {
      instructionPrompt = `Ти си спортен администратор на „Бадминтон клуб Гълъбово“.
Разгледай прикачения Проекто-календар на БФ Бадминтон / ММС за ${year} г. и извлечи ВСИЧКИ състезания.
Върни САМО валиден JSON обект със следната структура:
{
  "summary": "Кратко резюме на броя и вида състезания в календара",
  "competitions": [
    {
      "title": "Точно име на състезанието",
      "period": "Дати (напр. 14-16.03.${year})",
      "days": 3,
      "location": "Град / зала (ако е посочен, иначе празно)",
      "ageGroup": "Възрастова група (напр. Под 15 г. / Мъже и жени)",
      "category": "едно от: dsk (за ДЛШ, ДОП, Зони, Купа) | msk (за международни / на латиница) | national (за НВ и други национални турнири)"
    }
  ]
}`;
    } else if (
      docKind === "contract" ||
      docKind === "program" ||
      docKind === "methodology"
    ) {
      instructionPrompt = `Ти си експерт по финансиране на спортни клубове от ММС.
Анализирай прикачения документ („${fileName}“, тип: ${docKind}) за ${year} г.
Извлечи само реално присъстващите в текста правила, суми, срокове и процентни ограничения — БЕЗ да измисляш нищо.
Върни САМО валиден JSON обект:
{
  "summary": "Ясно структурирано резюме на най-важните правила, формули, срокове и ограничения от документа (до 10-12 изречения)",
  "rules": {
    "approvedTotalEur": 0,
    "contractNumber": "",
    "contractDate": "",
    "periodFrom": "",
    "periodTo": "",
    "reportDeadline": "",
    "maxRecoveryPct": 10,
    "maxMtoPct": 20,
    "maxCoachesPct": 20,
    "maxOrgPct": 10,
    "minLicensedInDp": 10,
    "minFinalists": 1,
    "notes": ["Списък с ключовите изисквания и задължения от документа"]
  }
}`;
    } else {
      instructionPrompt = `Ти си експерт по проекти към ММС.
Анализирай прикачения формуляр/бланка („${fileName}“, тип: ${docKind}) за ${year} г.
Опиши точно какви раздели, таблици и задължителни колони/реквизити съдържа документът, за да знае клубът какво трябва да подготви.
Върни САМО валиден JSON обект:
{
  "summary": "Точен списък на разделите, таблиците и изискуемите колони/полета в документа",
  "rules": {
    "notes": ["Ключови изисквания за попълване на тази бланка"]
  }
}`;
    }

    const parts: Array<Record<string, unknown>> = [{ text: instructionPrompt }];
    if (extractedPlainText) {
      parts.push({
        text: `Съдържание на документа:\n${extractedPlainText.slice(0, 120000)}`,
      });
    } else {
      const mime = loaded.mimeType.includes("pdf")
        ? "application/pdf"
        : loaded.mimeType.startsWith("image/")
          ? loaded.mimeType
          : lower.endsWith(".pdf")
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

    const rawText = aiOutcome.text || "{}";
    const result = JSON.parse(rawText);

    return NextResponse.json({
      success: true,
      result,
    });
  } catch (error) {
    console.error("Error in mms/analyze-document:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Грешка при анализ на документа",
      },
      { status: 500 }
    );
  }
}
