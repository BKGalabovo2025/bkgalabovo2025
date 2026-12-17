import fs from "fs";
import path from "path";

const GEMINI_MODEL_CANDIDATES = [
  { model: "gemini-3.5-flash-lite", delayMs: 0 },
  { model: "gemini-3.5-flash-lite", delayMs: 1500 },
  { model: "gemini-2.5-flash", delayMs: 500 },
  { model: "gemini-3.5-flash", delayMs: 500 },
];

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
  return process.env.GEMINI_API_KEY;
}

export async function callGeminiWithFallback(options: {
  apiKey: string;
  parts: Array<Record<string, unknown>>;
  temperature?: number;
  responseMimeType?: string;
}): Promise<
  | { ok: true; text: string; model: string }
  | { ok: false; status: number; errorText: string }
> {
  const { apiKey, parts, temperature = 0.1, responseMimeType } = options;

  let lastStatus = 502;
  let lastErrorText = "Неизвестна AI грешка";

  for (const candidate of GEMINI_MODEL_CANDIDATES) {
    if (candidate.delayMs > 0) {
      await new Promise((r) => setTimeout(r, candidate.delayMs));
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${candidate.model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const generationConfig: Record<string, unknown> = {
      temperature,
      maxOutputTokens: 8192,
    };
    if (responseMimeType) {
      generationConfig.responseMimeType = responseMimeType;
    }

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig,
      }),
    });

    if (res.ok) {
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text || "";
      return { ok: true, text, model: candidate.model };
    }

    lastStatus = res.status;
    lastErrorText = await res.text();

    // Retry with next fallback model only on temporary overload / rate limit / model unavailable
    if (res.status !== 503 && res.status !== 429 && res.status !== 404) {
      break;
    }
  }

  return { ok: false, status: lastStatus, errorText: lastErrorText };
}
