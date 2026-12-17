import fs from "fs";
import path from "path";

export const GEMINI_MODEL_CANDIDATES = [
  { model: "gemini-3.5-flash-lite", delayMs: 0 },
  { model: "gemini-3.5-flash-lite", delayMs: 1500 },
  { model: "gemini-2.5-flash", delayMs: 500 },
  { model: "gemini-3.5-flash", delayMs: 500 },
] as const;

export function stripMarkdownJsonFences(rawText: string): string {
  return rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
}

export function resolveGeminiApiKey(): string | undefined {
  try {
    const envPath = path.join(process.cwd(), ".env.local");
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, "utf8");
      const m = content.match(/^GEMINI_API_KEY=(.+)$/m);
      if (m?.[1]) return m[1].trim().replace(/^["']|["']$/g, "");
    }
  } catch {
    // ignore
  }
  return process.env.GEMINI_API_KEY?.trim() || undefined;
}

export async function callGeminiWithFallback(options: {
  apiKey: string;
  parts: Array<Record<string, unknown>>;
  temperature?: number;
  maxOutputTokens?: number;
  responseMimeType?: string;
  timeoutMs?: number;
  models?: ReadonlyArray<{ model: string; delayMs?: number }>;
  retryOnAllErrors?: boolean;
}): Promise<
  | { ok: true; text: string; model: string }
  | { ok: false; status: number; errorText: string }
> {
  const {
    apiKey,
    parts,
    temperature = 0.1,
    maxOutputTokens = 8192,
    responseMimeType,
    timeoutMs,
    models = GEMINI_MODEL_CANDIDATES,
    retryOnAllErrors = false,
  } = options;

  let lastStatus = 502;
  let lastErrorText = "Неизвестна AI грешка";

  for (const candidate of models) {
    if (candidate.delayMs && candidate.delayMs > 0) {
      await new Promise((r) => setTimeout(r, candidate.delayMs));
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${candidate.model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const generationConfig: Record<string, unknown> = {
      temperature,
      maxOutputTokens,
    };
    if (responseMimeType) {
      generationConfig.responseMimeType = responseMimeType;
    }

    const controller = timeoutMs ? new AbortController() : undefined;
    const timer =
      controller && timeoutMs
        ? setTimeout(() => controller.abort(), timeoutMs)
        : undefined;

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        ...(controller ? { signal: controller.signal } : {}),
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig,
        }),
      });
      if (timer) clearTimeout(timer);

      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text || "";
        if (!text && retryOnAllErrors) {
          lastStatus = 502;
          lastErrorText = `${candidate.model} empty text`;
          continue;
        }
        return { ok: true, text, model: candidate.model };
      }

      lastStatus = res.status;
      lastErrorText = await res.text().catch(() => "");

      // Retry with next fallback model on temporary overload / rate limit / model unavailable,
      // or on any HTTP error when caller explicitly opts in.
      if (
        !retryOnAllErrors &&
        res.status !== 503 &&
        res.status !== 429 &&
        res.status !== 404
      ) {
        break;
      }
    } catch (err) {
      if (timer) clearTimeout(timer);
      const isAbort = err instanceof Error && err.name === "AbortError";
      lastStatus = isAbort ? 504 : 502;
      lastErrorText = err instanceof Error ? err.message : String(err);
      if (!retryOnAllErrors) {
        break;
      }
    }
  }

  return { ok: false, status: lastStatus, errorText: lastErrorText };
}
