import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

export const maxDuration = 60;

import { logSystemError } from "@/lib/actions/error-logging";
import { ensureAdmin, ensureAdminWithSite } from "@/lib/auth-utils";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  AthleteGeminiContext,
  getAthleteGeminiContext,
  WorkoutProgram,
  WorkoutTargetGoal,
} from "@/services/ai-workout-context-service";

const RequestSchema = z.object({
  memberId: z.string().min(1, "memberId is required"),
  targetGoal: z
    .enum([
      "explosive_power",
      "aerobic_endurance",
      "agility_footwork",
      "injury_rehab",
      "pre_tournament_taper",
      "general_conditioning",
    ])
    .optional()
    .default("general_conditioning"),
  cycleDurationDays: z.number().int().min(3).max(30).optional().default(7),
  sessionsPerWeek: z.number().int().min(1).max(7).optional().default(4),
  courtAccess: z.boolean().optional().default(true),
  notes: z.string().max(1000).optional(),
  startDate: z.string().optional(),
});

import {
  addDaysToIsoDate,
  buildGeminiPrompt,
  generateFallbackProgram,
  WorkoutProgramOutputSchema,
} from "@/lib/ai/workout-generator-core";

async function verifyAdminTokenFromRequest(
  req: NextRequest
): Promise<string | undefined> {
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.substring(7);
    await ensureAdmin(token);
    return token;
  }
  await ensureAdmin(undefined);
  return undefined;
}

async function tryModelGenerate(
  model: string,
  apiKey: string,
  prompt: string
): Promise<WorkoutProgram | null> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.4,
          maxOutputTokens: 4096,
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    if (res.status === 401 || res.status === 403) {
      console.warn(
        "[Gemini AI] Model authentication failed. Switching to dynamic engine.",
        model,
        res.status
      );
    } else {
      console.warn(
        "[Gemini API] Model returned HTTP error:",
        model,
        res.status,
        errText
      );
    }
    return null;
  }

  const geminiData = await res.json();
  const rawText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) return null;

  try {
    let cleanJson = rawText.trim();
    if (cleanJson.startsWith("```json")) {
      cleanJson = cleanJson.slice(7);
    } else if (cleanJson.startsWith("```")) {
      cleanJson = cleanJson.slice(3);
    }
    if (cleanJson.endsWith("```")) {
      cleanJson = cleanJson.slice(0, -3);
    }
    cleanJson = cleanJson.trim();

    const parsed = JSON.parse(cleanJson);
    const validatedOutput = WorkoutProgramOutputSchema.safeParse(parsed);
    if (validatedOutput.success) {
      return validatedOutput.data as unknown as WorkoutProgram;
    }
    console.warn(
      "[Gemini API] Model output failed schema validation:",
      model,
      validatedOutput.error.flatten()
    );
  } catch (parseErr) {
    console.warn(
      "[Gemini API] Failed to parse JSON from model:",
      model,
      parseErr
    );
  }
  return null;
}

async function requestGeminiProgram(
  apiKey: string,
  context: AthleteGeminiContext
): Promise<WorkoutProgram | null> {
  const prompt = buildGeminiPrompt(context);
  const models = ["gemini-2.0-flash", "gemini-2.5-flash"];

  for (const model of models) {
    try {
      const program = await tryModelGenerate(model, apiKey, prompt);
      if (program) return program;
    } catch (err) {
      console.warn("[Gemini API] Exception during model call:", model, err);
    }
  }
  return null;
}

function resolveGeminiApiKey(): string | undefined {
  return process.env.GEMINI_API_KEY?.trim();
}

export async function POST(req: NextRequest) {
  try {
    const rate = await checkRateLimit(
      `ai-workout:${getClientIp(req)}`,
      10,
      60_000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error:
            "Too many AI workout generation requests. Please try again later.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfter) },
        }
      );
    }

    let bearerToken: string | undefined;
    try {
      bearerToken = await verifyAdminTokenFromRequest(req);
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    const validated = RequestSchema.safeParse(body);

    if (!validated.success) {
      return NextResponse.json(
        { error: "Invalid parameters", details: validated.error.flatten() },
        { status: 400 }
      );
    }

    const {
      memberId,
      targetGoal,
      cycleDurationDays,
      sessionsPerWeek,
      courtAccess,
      notes,
      startDate,
    } = validated.data;

    const { getAdminDb } = await import("@/lib/firebase-admin");
    const db = getAdminDb();
    const memberDoc = await db.collection("members").doc(memberId).get();
    if (!memberDoc.exists) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    const memberData = memberDoc.data();
    const memberSiteId = memberData?.siteId || "bkgalabovo";
    try {
      await ensureAdminWithSite(bearerToken, memberSiteId);
    } catch {
      return NextResponse.json(
        { error: "Forbidden: No access to this member's branch" },
        { status: 403 }
      );
    }

    const context = await getAthleteGeminiContext(memberId, {
      targetGoal: targetGoal as WorkoutTargetGoal,
      cycleDurationDays,
      sessionsPerWeek,
      courtAccess,
      notes,
      startDate,
    });

    const apiKey = resolveGeminiApiKey();
    let program: WorkoutProgram | null = null;
    let isFallback = false;

    if (apiKey) {
      try {
        program = await requestGeminiProgram(apiKey, context);
      } catch (geminiErr) {
        console.error("Gemini API call failed, falling back:", geminiErr);
        await logSystemError({
          message: "Gemini API call failed in /api/ai/generate-workout",
          stack:
            geminiErr instanceof Error ? geminiErr.stack : String(geminiErr),
          context: `memberId: ${memberId}, goal: ${targetGoal}`,
          path: "/api/ai/generate-workout",
        });
      }
    }

    if (!program) {
      program = generateFallbackProgram(context);
      isFallback = true;
      if (apiKey) {
        await logSystemError({
          message:
            "Gemini model returned null or failed all model tiers, falling back to deterministic template",
          context: `memberId: ${memberId}, goal: ${targetGoal}`,
          path: "/api/ai/generate-workout",
        });
      }
    }

    // Deterministic safety guard: enforce injury, medical certificate & youth age restrictions post-LLM
    const activeInjuries = context.safetyAndMedical?.activeInjuries || [];
    const hasValidMed =
      context.safetyAndMedical?.hasValidMedicalCertificate !== false;
    const isChildUnder12 =
      typeof context.profile?.age === "number" && context.profile.age < 12;

    if (activeInjuries.length > 0 || !hasValidMed || isChildUnder12) {
      const restrictions = new Set<string>(
        program.safetyAudit?.activeRestrictions || []
      );
      if (activeInjuries.length > 0) {
        restrictions.add(`Активни контузии: ${activeInjuries.join(", ")}`);
      }
      if (!hasValidMed) {
        restrictions.add(
          "Липсва валиден медицински преглед — ограничено до ниска/умерена интензивност"
        );
      }
      if (isChildUnder12) {
        restrictions.add(
          "Детска възраст (< 12 г.) — без тежки тежести и максимална плиометрия"
        );
      }

      const hasLowerLimb = activeInjuries.some((i) =>
        ["knee", "ankle", "achilles", "hip"].includes(i)
      );
      const hasShoulder = activeInjuries.includes("shoulder");
      const hasBack = activeInjuries.includes("lower-back");

      if (Array.isArray(program.schedule)) {
        program.schedule.forEach((day) => {
          if (!hasValidMed && day.intensity === "high") {
            day.intensity = "medium";
          }
          if (Array.isArray(day.exercises)) {
            day.exercises = day.exercises.map((ex) => {
              const exText =
                `${ex.name || ""} ${ex.techniqueTip || ""}`.toLowerCase();
              const blockedByLowerLimb =
                (hasLowerLimb || isChildUnder12) &&
                /(плиометр|скок|подско|ножич|клек с тежест|plyo|jump|scissor)/i.test(
                  exText
                );
              const blockedByShoulder =
                hasShoulder &&
                /(смаш|над глава|набирания|преса|overhead|smash|pull-up|press)/i.test(
                  exText
                );
              const blockedByBack =
                (hasBack || isChildUnder12) &&
                /(тяга|хиперекстенз|тежък клек|deadlift|hyperextension|heavy squat)/i.test(
                  exText
                );

              if (blockedByLowerLimb || blockedByShoulder || blockedByBack) {
                return {
                  ...ex,
                  name: "Щадяща мобилност, баланс и техника без ударно натоварване",
                  techniqueTip:
                    "Автоматично заменено от защитния филтър за безопасност (контузия / възрастово ограничение).",
                };
              }
              return ex;
            });
          }
        });
      }

      program.safetyAudit = {
        ...program.safetyAudit,
        activeRestrictions: Array.from(restrictions),
      };
    }

    const effectiveStartDate =
      context.targetOptions.startDate || new Date().toISOString().slice(0, 10);
    const effectiveEndDate = addDaysToIsoDate(
      effectiveStartDate,
      cycleDurationDays - 1
    );

    program.startDate = effectiveStartDate;
    program.endDate = effectiveEndDate;
    program.targetGoal = targetGoal as WorkoutTargetGoal;
    program.cycleDurationDays = cycleDurationDays;
    program.sessionsPerWeek = sessionsPerWeek;

    // Ensure calendar dates and competition flags are set on every schedule day
    if (program.schedule && Array.isArray(program.schedule)) {
      program.schedule.forEach((day, idx) => {
        if (!day.calendarDate) {
          const offset = Math.min(
            cycleDurationDays - 1,
            Math.floor((idx * cycleDurationDays) / program.schedule.length)
          );
          day.calendarDate = addDaysToIsoDate(effectiveStartDate, offset);
        }
        if (day.isCompetitionDay === undefined) {
          const matchedEv = context.scheduleEventsInPeriod?.find(
            (ev) => ev.isCompetition && ev.date.startsWith(day.calendarDate!)
          );
          if (matchedEv) {
            day.isCompetitionDay = true;
            day.competitionTitle = matchedEv.title;
          } else {
            day.isCompetitionDay = false;
          }
        }
      });
    }

    const sanitizedContext = {
      ...context,
      safetyAndMedical: context.safetyAndMedical
        ? {
            ...context.safetyAndMedical,
            healthConditionNotes: undefined,
          }
        : context.safetyAndMedical,
      wellnessSurvey: context.wellnessSurvey
        ? {
            ...context.wellnessSurvey,
            recentFeedbackText: undefined,
          }
        : context.wellnessSurvey,
    };

    return NextResponse.json({
      success: true,
      program,
      context: sanitizedContext,
      isFallback,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Internal Server Error";
    console.error("Error generating workout program:", error);
    await logSystemError({
      message: `Critical error in /api/ai/generate-workout: ${message}`,
      stack: error instanceof Error ? error.stack : undefined,
      path: "/api/ai/generate-workout",
    });
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
