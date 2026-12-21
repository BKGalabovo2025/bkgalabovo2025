import { getAdminDb } from "@/lib/firebase-admin";
import type { StandingsRow } from "@/types/standings-report.types";

export interface StandingsAthleteMemory {
  ageGroups: string[];
  disciplines: string[];
  partners: string[];
  aliases: string[];
}

export interface StandingsAiMemory {
  siteId: string;
  scansCount: number;
  knownAgeGroups: string[];
  knownDisciplineLabels: string[];
  athletes: Record<string, StandingsAthleteMemory>;
  updatedAt: string;
}

const COLLECTION = "standings_ai_memory";
const MAX_LIST = 60;
const MAX_PER_ATHLETE = 12;

function mergeUnique(
  existing: string[] | undefined,
  incoming: Array<string | undefined | null>,
  limit: number
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...(existing || []), ...incoming]) {
    const val = (raw || "").replace(/\s+/g, " ").trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
    if (out.length >= limit) break;
  }
  return out;
}

export async function loadStandingsAiMemory(
  siteId: string
): Promise<StandingsAiMemory | null> {
  try {
    const adminDb = getAdminDb();
    const snap = await adminDb.collection(COLLECTION).doc(siteId).get();
    if (!snap.exists) return null;
    const data = snap.data() as Partial<StandingsAiMemory>;
    return {
      siteId,
      scansCount: Number(data.scansCount) || 0,
      knownAgeGroups: Array.isArray(data.knownAgeGroups)
        ? data.knownAgeGroups
        : [],
      knownDisciplineLabels: Array.isArray(data.knownDisciplineLabels)
        ? data.knownDisciplineLabels
        : [],
      athletes:
        data.athletes && typeof data.athletes === "object" ? data.athletes : {},
      updatedAt: data.updatedAt || "",
    };
  } catch (err) {
    console.warn("[standings-ai-memory] Failed to load memory:", err);
    return null;
  }
}

export function formatStandingsMemoryForPrompt(
  memory: StandingsAiMemory | null
): string {
  if (!memory) return "";
  const lines: string[] = [];
  if (memory.knownAgeGroups.length > 0) {
    lines.push(
      `- Познати възрастови групи: ${memory.knownAgeGroups.slice(0, 20).join(", ")}`
    );
  }
  if (memory.knownDisciplineLabels.length > 0) {
    lines.push(
      `- Познати наименования на дисциплини/категории: ${memory.knownDisciplineLabels.slice(0, 30).join(", ")}`
    );
  }
  const athleteEntries = Object.entries(memory.athletes).slice(0, 45);
  if (athleteEntries.length > 0) {
    lines.push(
      `- Научени профили на клубни състезатели (възрасти, дисциплини, партньори, варианти на името):`
    );
    for (const [name, info] of athleteEntries) {
      const details: string[] = [];
      if (info.ageGroups?.length) details.push(info.ageGroups.join("/"));
      if (info.disciplines?.length) details.push(info.disciplines.join(", "));
      if (info.partners?.length) {
        details.push(`партньори: ${info.partners.join(", ")}`);
      }
      if (info.aliases?.length) {
        details.push(`срещан като: ${info.aliases.join(", ")}`);
      }
      if (details.length > 0) {
        lines.push(`  • ${name}: ${details.join(" | ")}`);
      }
    }
  }
  if (lines.length === 0) return "";
  return `\nПАМЕТ ОТ ПРЕДИШНИ СКАНИРАНИЯ НА КЛУБА (${memory.scansCount} обучителни цикъла):\n${lines.join("\n")}\n`;
}

export async function learnFromStandingsRows(
  siteId: string,
  rows: StandingsRow[],
  aliasesByCanonicalName?: Record<string, string[]>,
  incrementScanCount = false
): Promise<void> {
  if (rows.length === 0 && !incrementScanCount) return;
  try {
    const existing = (await loadStandingsAiMemory(siteId)) || {
      siteId,
      scansCount: 0,
      knownAgeGroups: [],
      knownDisciplineLabels: [],
      athletes: {},
      updatedAt: "",
    };

    const nextAthletes: Record<string, StandingsAthleteMemory> = {
      ...existing.athletes,
    };
    const ageInputs: string[] = [];
    const discInputs: string[] = [];

    for (const row of rows) {
      const name = (row.athleteName || "").replace(/\s+/g, " ").trim();
      if (!name) continue;
      if (row.ageGroup && row.ageGroup !== "Неуточнена") {
        ageInputs.push(row.ageGroup);
      }
      if (row.disciplineLabel) {
        discInputs.push(row.disciplineLabel);
      }

      const prev = nextAthletes[name] || {
        ageGroups: [],
        disciplines: [],
        partners: [],
        aliases: [],
      };
      const rawAliases = aliasesByCanonicalName?.[name] || [];
      nextAthletes[name] = {
        ageGroups: mergeUnique(
          prev.ageGroups,
          row.ageGroup && row.ageGroup !== "Неуточнена" ? [row.ageGroup] : [],
          MAX_PER_ATHLETE
        ),
        disciplines: mergeUnique(
          prev.disciplines,
          [row.discipline, row.disciplineLabel],
          MAX_PER_ATHLETE
        ),
        partners: mergeUnique(
          prev.partners,
          row.partnerName ? [row.partnerName] : [],
          MAX_PER_ATHLETE
        ),
        aliases: mergeUnique(
          prev.aliases,
          rawAliases.filter((a) => a.toLowerCase() !== name.toLowerCase()),
          MAX_PER_ATHLETE
        ),
      };
    }

    const payload: StandingsAiMemory = {
      siteId,
      scansCount: existing.scansCount + (incrementScanCount ? 1 : 0),
      knownAgeGroups: mergeUnique(existing.knownAgeGroups, ageInputs, MAX_LIST),
      knownDisciplineLabels: mergeUnique(
        existing.knownDisciplineLabels,
        discInputs,
        MAX_LIST
      ),
      athletes: nextAthletes,
      updatedAt: new Date().toISOString(),
    };

    try {
      const adminDb = getAdminDb();
      await adminDb
        .collection(COLLECTION)
        .doc(siteId)
        .set(payload, { merge: true });
    } catch {
      // Primary quota exhausted; backup mirror below
    }

    try {
      const { getBackupDb } = await import("@/lib/firebase-admin-backup");
      const bdb = getBackupDb();
      if (bdb) {
        await bdb
          .collection(COLLECTION)
          .doc(siteId)
          .set(payload, { merge: true });
      }
    } catch {
      // ignore backup warning
    }
  } catch (err) {
    console.warn("[standings-ai-memory] Failed to update memory:", err);
  }
}

export async function saveStandingsAiMemory(
  memory: StandingsAiMemory
): Promise<void> {
  const payload: StandingsAiMemory = {
    ...memory,
    updatedAt: new Date().toISOString(),
  };
  try {
    const adminDb = getAdminDb();
    await adminDb.collection(COLLECTION).doc(memory.siteId).set(payload);
  } catch {
    // Primary quota exhausted; backup mirror below
  }
  try {
    const { getBackupDb } = await import("@/lib/firebase-admin-backup");
    const bdb = getBackupDb();
    if (bdb) {
      await bdb.collection(COLLECTION).doc(memory.siteId).set(payload);
    }
  } catch {
    // ignore backup warning
  }
}

export async function addAthleteAliasToMemory(
  siteId: string,
  canonicalName: string,
  alias: string
): Promise<void> {
  const cleanName = canonicalName.replace(/\s+/g, " ").trim();
  const cleanAlias = alias.replace(/\s+/g, " ").trim();
  if (!cleanName || !cleanAlias) return;
  const existing = (await loadStandingsAiMemory(siteId)) || {
    siteId,
    scansCount: 0,
    knownAgeGroups: [],
    knownDisciplineLabels: [],
    athletes: {},
    updatedAt: "",
  };
  const prev = existing.athletes[cleanName] || {
    ageGroups: [],
    disciplines: [],
    partners: [],
    aliases: [],
  };
  existing.athletes[cleanName] = {
    ...prev,
    aliases: mergeUnique(
      prev.aliases,
      cleanAlias.toLowerCase() !== cleanName.toLowerCase() ? [cleanAlias] : [],
      MAX_PER_ATHLETE
    ),
  };
  await saveStandingsAiMemory(existing);
}
