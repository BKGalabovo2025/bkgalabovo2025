import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { ensureAdminWithSite } from "@/lib/auth-utils";
import { callGeminiWithFallback, resolveGeminiApiKey } from "@/lib/gemini-mms";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const maxDuration = 60;

const RequestSchema = z.object({
  siteId: z.string().min(1).max(64).default("bkgalabovo"),
  year: z.number().int().min(2020).max(2035),
  mode: z.enum(["application", "report"]),
  sectionKey: z.string().min(1).max(80),
  sectionTitle: z.string().min(1).max(300),
  factsPayload: z.record(z.string(), z.unknown()),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Невалидни данни за генериране" },
        { status: 400 }
      );
    }

    const { siteId, year, mode, sectionTitle, factsPayload } = parsed.data;
    await ensureAdminWithSite(undefined, siteId);

    const rl = await checkRateLimit(
      `mms:generate:${getClientIp(req)}`,
      15,
      60_000
    );
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Твърде много заявки за генериране. Опитайте след малко." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter) } }
      );
    }

    const apiKey = resolveGeminiApiKey();
    if (!apiKey) {
      return NextResponse.json(
        { error: "Липсва GEMINI_API_KEY за AI генериране." },
        { status: 500 }
      );
    }

    const systemRules = `Ти си официален проектен сътрудник на СНЦ „Бадминтон клуб Гълъбово“.
Пишеш на български език в официален, ясен и стегнат стил за документи към Министерството на младежта и спорта (ММС) за ${year} г. (${mode === "application" ? "Кандидатстване по Програма РСК" : "Отчитане по Договор РСК — Приложение 3"}).

КРИТИЧНИ ПРАВИЛА (ЗАДЪЛЖИТЕЛНИ):
1. Пиши ЕДИНСТВЕНО от името на СНЦ „Бадминтон клуб Гълъбово“.
2. АБСОЛЮТНА ЗАБРАНА ЗА ХАЛЮЦИНАЦИИ И ИЗМИСЛИЦИ: Използвай САМО числата, имената, датите, фактурите, турнирите, класиранията, треньорите и правилата, подадени в JSON фактите по-долу.
3. НЕ измисляй публикации в медии, спонсори, партньори, имена на спортисти, суми, проценти или дати, които ги няма в JSON фактите.
4. Ако за някой елемент от секцията няма данни в JSON фактите (напр. медийни публикации, конкретни уведомления по чл. 10 при промени или антидопингови проверки), сложи точен маркер: [ЛИПСВА В СИСТЕМАТА — ДОПЪЛНЕТЕ РЪЧНО: какво точно липсва].
5. Използвай точната официална терминология („спортно-тренировъчната и състезателна дейност“). Ако за антидопинг или уведомления по чл. 10 няма подадени инциденти/промени в фактите, отбележи ясно, че по наличните данни в системата няма регистрирани нарушения или промени (без да измисляш такива).
6. ЗАДЪЛЖИТЕЛНО завърши всяко изречение и целия текст напълно и прегледно (не прекъсвай текста по средата).
7. В края на текста (в 1–2 реда) посочи кратко „Източници от системата: ...“, изброявайки реалните модули/документи, от които са взети фактите.`;

    const prompt = `${systemRules}

Секция за попълване: ${sectionTitle}

Реални факти от системата bkgalabovo2025 (JSON):
${JSON.stringify(factsPayload, null, 2).slice(0, 90000)}

Напиши точния текст за тази секция (без markdown заглавия с #, само чист, добре подреден текст, готов за копиране във формуляра на ММС):`;

    const aiOutcome = await callGeminiWithFallback({
      apiKey,
      parts: [{ text: prompt }],
      temperature: 0.15,
    });

    if (!aiOutcome.ok) {
      return NextResponse.json(
        {
          error: `AI грешка (${aiOutcome.status}): ${aiOutcome.errorText.slice(0, 200)}`,
        },
        { status: 502 }
      );
    }

    const generatedText = aiOutcome.text.trim();

    return NextResponse.json({
      success: true,
      content: generatedText,
    });
  } catch (error) {
    console.error("Error in mms/generate-section:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Грешка при генериране на секцията",
      },
      { status: 500 }
    );
  }
}
