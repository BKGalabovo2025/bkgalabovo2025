import { NextRequest, NextResponse } from "next/server";

import { ensureAdmin, ensureAdminWithSite } from "@/lib/auth-utils";
import {
  callGeminiWithFallback,
  resolveGeminiApiKey,
  stripMarkdownJsonFences,
} from "@/lib/gemini-mms";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { DocumentKind, InvoiceCategory } from "@/types/invoice.types";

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
    const formData = await request.formData();
    const requestedSiteId = formData.get("siteId");
    const user =
      typeof requestedSiteId === "string" && requestedSiteId.trim()
        ? await ensureAdminWithSite(undefined, requestedSiteId.trim())
        : await ensureAdmin();

    const rateCheck = await checkRateLimit(
      `ai-invoice:${user.uid}:${getClientIp(request)}`,
      20,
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

    const resolvedKey = resolveGeminiApiKey();
    const candidateKeys = resolvedKey ? [resolvedKey] : [];
    if (candidateKeys.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Липсва GEMINI_API_KEY за автоматично разчитане.",
        },
        { status: 500 }
      );
    }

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

    let parsedResult: ParsedInvoiceFields | null = null;
    let lastErrorDetail = "";

    for (const apiKey of candidateKeys) {
      const aiRes = await callGeminiWithFallback({
        apiKey,
        parts: [
          { text: prompt },
          {
            inline_data: {
              mime_type: mimeType,
              data: buffer.toString("base64"),
            },
          },
        ],
        temperature: 0.1,
        responseMimeType: "application/json",
        timeoutMs: 35000,
        retryOnAllErrors: true,
      });

      if (!aiRes.ok) {
        lastErrorDetail = `HTTP ${aiRes.status} (keyLen=${apiKey.length}, prefix=${apiKey.slice(0, 4)}): ${aiRes.errorText.slice(0, 200)}`;
        console.warn("[parse-invoice]", lastErrorDetail);
        continue;
      }

      try {
        const cleanedJson = stripMarkdownJsonFences(aiRes.text);
        const rawParsed = JSON.parse(cleanedJson) as Record<string, unknown>;
        const rawCat = String(rawParsed.category || "other") as InvoiceCategory;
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
        break;
      } catch (err) {
        lastErrorDetail = `${aiRes.model} parse error: ${err instanceof Error ? err.message : String(err)}`;
        console.warn("[parse-invoice]", lastErrorDetail);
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
