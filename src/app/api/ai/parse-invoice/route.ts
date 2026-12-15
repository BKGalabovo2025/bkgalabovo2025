import fs from "fs";
import { NextRequest, NextResponse } from "next/server";
import path from "path";

import { ensureAdmin } from "@/lib/auth-utils";
import type { DocumentKind, InvoiceCategory } from "@/types/invoice.types";

function getCandidateGeminiApiKeys(): string[] {
  const keys: string[] = [];
  try {
    const envPath = path.join(process.cwd(), ".env.local");
    if (fs.existsSync(envPath)) {
      const line = fs
        .readFileSync(envPath, "utf8")
        .split("\n")
        .find((l) => l.trim().startsWith("GEMINI_API_KEY="));
      if (line) {
        const k = line
          .slice(line.indexOf("=") + 1)
          .trim()
          .replace(/^['"]|['"]$/g, "");
        if (k) keys.push(k);
      }
    }
  } catch {
    // Ignore on serverless / edge if fs is unavailable
  }
  const envKey = (process.env.GEMINI_API_KEY || "")
    .trim()
    .replace(/^['"]|['"]$/g, "");
  if (envKey && !keys.includes(envKey)) {
    keys.push(envKey);
  }
  return keys;
}

export const maxDuration = 60;

const VALID_CATEGORIES = new Set<InvoiceCategory>([
  "shuttlecocks",
  "mto",
  "rent",
  "salary",
  "accommodation",
  "fuel",
  "entry_fee",
  "utility",
  "other",
]);

export interface ParsedInvoiceFields {
  documentKind: DocumentKind;
  category: InvoiceCategory;
  description: string;
  supplierName: string;
  documentNumber: string;
  documentDate: string;
  amountEUR: number;
}

export async function POST(request: NextRequest) {
  try {
    await ensureAdmin();

    const candidateKeys = getCandidateGeminiApiKeys();
    if (candidateKeys.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Липсва GEMINI_API_KEY за автоматично разчитане.",
        },
        { status: 500 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "Не е подаден файл за разчитане." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const lowerName = file.name.toLowerCase();
    const mimeType = lowerName.endsWith(".pdf")
      ? "application/pdf"
      : file.type || "image/jpeg";

    const prompt = `Ти си прецизен счетоводен асистент. Разчети прикачената фактура, касов бон или банково платежно нареждане / авизо (${file.name}) и върни само валиден JSON обект с полетата:
{
  "documentKind": "<'payment_order' ако е преводно нареждане / авизо за кредитен превод / банков превод; иначе 'invoice'>",
  "category": "<една от: shuttlecocks, mto, rent, salary, accommodation, fuel, entry_fee, utility, other>",
  "description": "<кратко точно описание на български (при платежно нареждане вземи 'Основание за превод' + 'Още пояснения', напр. 'Членски внос и картотеки 2026' или 'Капаро спортен лагер 26-31.08.26')>",
  "supplierName": "<име на доставчика / получателя по превода ('Платете на - Име на получателя'), напр. 'БФ Бадминтон', 'ГЕРБА ТРЕЙД ООД', 'ПГА-тур ЕООД'>",
  "documentNumber": "<номер на фактурата/бона или референция на осчетоводяване / ДСК регистрация без водещи символи №>",
  "documentDate": "<дата на документа или 'Дата Осчетоводяване' във формат YYYY-MM-DD>",
  "amountEUR": <крайна сума за плащане в EUR като число с до 2 знака; ако сумата в документа е в лева (BGN / лв.), раздели на 1.95583 и закръгли до 2 знака; ако е в EUR, вземи точната сума>
}

Правила за category:
- пера, волани, консумативи за бадминтон -> "shuttlecocks"
- спортна екипировка, ракети, мрежи, МТО -> "mto"
- наем на зала / спортен обект -> "rent"
- заплата, хонорар, възнаграждение, граждански договор -> "salary"
- нощувка, хотел, пансионат -> "accommodation"
- гориво, дизел, бензин, транспорт -> "fuel"
- такса правоучастие за турнир -> "entry_fee"
- членски внос, картотека, режийни, ток, вода, организационни разходи -> "utility"
- всичко останало -> "other"

Върни само JSON без обяснения.`;

    const models = [
      "gemini-3.5-flash-lite",
      "gemini-flash-latest",
      "gemini-2.5-flash",
    ];
    let parsedResult: ParsedInvoiceFields | null = null;
    let lastErrorDetail = "";

    outer: for (const apiKey of candidateKeys) {
      for (const model of models) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 35000);
        try {
          const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": apiKey,
              },
              signal: controller.signal,
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      { text: prompt },
                      {
                        inline_data: {
                          mime_type: mimeType,
                          data: buffer.toString("base64"),
                        },
                      },
                    ],
                  },
                ],
                generationConfig: {
                  temperature: 0.1,
                  responseMimeType: "application/json",
                },
              }),
            }
          );
          clearTimeout(timer);
          if (!response.ok) {
            const errBody = await response.text().catch(() => "");
            lastErrorDetail = `${model} HTTP ${response.status} (keyLen=${apiKey.length}, prefix=${apiKey.slice(0, 4)}): ${errBody.slice(0, 200)}`;
            console.warn("[parse-invoice]", lastErrorDetail);
            continue;
          }

          const json = await response.json();
          const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (!rawText || typeof rawText !== "string") {
            lastErrorDetail = `${model} empty text`;
            continue;
          }

          const cleanedJson = rawText
            .replace(/^```json\s*/i, "")
            .replace(/^```\s*/i, "")
            .replace(/```\s*$/i, "")
            .trim();
          const rawParsed = JSON.parse(cleanedJson) as Record<string, unknown>;
          const rawCat = String(
            rawParsed.category || "other"
          ) as InvoiceCategory;
          const rawAmount = Number(rawParsed.amountEUR);

          parsedResult = {
            documentKind:
              rawParsed.documentKind === "payment_order"
                ? "payment_order"
                : "invoice",
            category: VALID_CATEGORIES.has(rawCat) ? rawCat : "other",
            description:
              typeof rawParsed.description === "string"
                ? rawParsed.description.trim()
                : "",
            supplierName:
              typeof rawParsed.supplierName === "string"
                ? rawParsed.supplierName.trim()
                : "",
            documentNumber:
              typeof rawParsed.documentNumber === "string"
                ? rawParsed.documentNumber.trim()
                : "",
            documentDate:
              typeof rawParsed.documentDate === "string" &&
              /^\d{4}-\d{2}-\d{2}$/.test(rawParsed.documentDate.trim())
                ? rawParsed.documentDate.trim()
                : "",
            amountEUR:
              Number.isFinite(rawAmount) && rawAmount > 0
                ? Math.round(rawAmount * 100) / 100
                : 0,
          };
          break outer;
        } catch {
          clearTimeout(timer);
        }
      }
    }

    if (!parsedResult) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Неуспешно автоматично разчитане на файла. Моля, попълнете полетата ръчно.",
          detail: lastErrorDetail,
        },
        { status: 422 }
      );
    }

    return NextResponse.json({ success: true, data: parsedResult });
  } catch (error) {
    console.error("Error in parse-invoice:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Грешка при обработка на фактурата.",
      },
      { status: 500 }
    );
  }
}
