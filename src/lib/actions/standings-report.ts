"use server";
import "server-only";

import { isClubMemberProfile } from "@/components/members/list/member-list-sections";
import { ensureAdminWithSite } from "@/lib/auth-utils";
import { getAdminDb } from "@/lib/firebase-admin";
import { readStoredFileBuffer } from "@/lib/server/stored-file-reader";
import { serverCache } from "@/lib/server-cache";
import {
  type ClubMemberRef,
  parseRtfStandingsForClub,
} from "@/lib/standings-parser";
import type { BusinessTrip } from "@/types/business-trip.types";
import type { ScheduleEvent } from "@/types/index";
import type { Member } from "@/types/member.types";
import type {
  StandingsReportData,
  StandingsRow,
  StandingsSourceFile,
} from "@/types/standings-report.types";

function extractFileIdFromUrl(url: string): string {
  try {
    const u = new URL(url, "http://localhost");
    const fid = u.searchParams.get("fileId");
    if (fid) return fid;
  } catch {
    // ignore
  }
  const m = url.match(/fileId=([^&]+)/);
  return m ? decodeURIComponent(m[1]) : url;
}

function classifyFileKind(name: string): StandingsSourceFile["fileKind"] {
  const lower = (name || "").toLowerCase();
  if (lower.endsWith(".rtf")) return "rtf";
  if (lower.endsWith(".pdf")) return "pdf";
  if (/\.(png|jpe?g|webp|gif)$/i.test(lower)) return "image";
  if (/\.(docx?|odt)$/i.test(lower)) return "word";
  if (/\.(xlsx?|csv)$/i.test(lower)) return "excel";
  return "other";
}

function parseIsoYear(raw?: string): number | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.getFullYear();
}

async function loadRtfBuffer(
  siteId: string,
  fileId: string
): Promise<Buffer | null> {
  const res = await readStoredFileBuffer({
    siteId,
    fileId,
    fallbackType: "application/rtf",
  });
  return res ? res.buffer : null;
}

export async function getStandingsReportAction(
  year: number = 2026,
  siteId: string = "bkgalabovo",
  forceRefresh: boolean = false
): Promise<{
  success: boolean;
  data?: StandingsReportData;
  clubMembers?: Array<{ id: string; fullName: string }>;
  error?: string;
}> {
  try {
    const cleanSiteId = siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const adminDb = getAdminDb();
    const cacheKey = `standings_report:${cleanSiteId}:${year}`;

    if (forceRefresh) {
      serverCache.invalidate(cacheKey);
    }

    const result = await serverCache.get<{
      data: StandingsReportData;
      clubMembers: Array<{ id: string; fullName: string }>;
    }>(
      cacheKey,
      async () => {
        const docKey = `${cleanSiteId}_${year}`;
        const [membersSnap, tripsSnap, eventsSnap, storeDoc] =
          await Promise.all([
            adminDb.collection("members").limit(1500).get(),
            adminDb
              .collection("business_trips")
              .where("siteId", "==", cleanSiteId)
              .limit(1000)
              .get(),
            adminDb
              .collection("events")
              .where("siteId", "==", cleanSiteId)
              .limit(1000)
              .get(),
            adminDb.collection("standings_report_docs").doc(docKey).get(),
          ]);

        const clubMembers: ClubMemberRef[] = [];
        membersSnap.docs.forEach((d) => {
          const m = { id: d.id, ...(d.data() as Omit<Member, "id">) };
          if (isClubMemberProfile(m)) {
            clubMembers.push({
              id: d.id,
              firstName: m.firstName || "",
              lastName: m.lastName || "",
              gender: m.gender,
            });
          }
        });

        const stored = (storeDoc.exists ? storeDoc.data() : {}) as {
          extractedByFileId?: Record<string, StandingsRow[]>;
          manualRows?: StandingsRow[];
          deletedRowIds?: string[];
        };
        const extractedByFileId: Record<string, StandingsRow[]> = {
          ...(stored.extractedByFileId || {}),
        };
        const manualRows: StandingsRow[] = Array.isArray(stored.manualRows)
          ? stored.manualRows
          : [];
        const deletedSet = new Set<string>(stored.deletedRowIds || []);

        const sourcesMap = new Map<string, StandingsSourceFile>();

        // 1. Collect from business_trips.matchProtocols
        const eventsById = new Map<string, ScheduleEvent>();
        eventsSnap.docs.forEach((d) => {
          eventsById.set(d.id, {
            id: d.id,
            ...(d.data() as Omit<ScheduleEvent, "id">),
          });
        });

        for (const d of tripsSnap.docs) {
          const trip = {
            id: d.id,
            ...(d.data() as Omit<BusinessTrip, "id">),
          };
          if (parseIsoYear(trip.startDate) !== year) continue;
          const linkedEvent = trip.eventId
            ? eventsById.get(trip.eventId)
            : undefined;
          const attachments = [
            ...(trip.matchProtocols || []),
            ...(linkedEvent?.standingsAttachments || []),
          ];

          for (const att of attachments) {
            if (!att?.url) continue;
            const fileId = extractFileIdFromUrl(att.url);
            if (!sourcesMap.has(fileId)) {
              sourcesMap.set(fileId, {
                fileId,
                name: att.name || "Документ с класиране",
                url: att.url,
                tournamentTitle: trip.title || "Състезание",
                tournamentDate: (trip.startDate || "").slice(0, 10),
                tripId: d.id,
                ...(trip.eventId ? { eventId: trip.eventId } : {}),
                isExtracted: Boolean(extractedByFileId[fileId]),
                extractedCount: (extractedByFileId[fileId] || []).length,
                fileKind: classifyFileKind(att.name || ""),
              });
            }
          }
        }

        // 2. Collect standalone events.standingsAttachments
        for (const ev of eventsById.values()) {
          if (ev.type !== "competition") continue;
          if (parseIsoYear(ev.startDate) !== year) continue;
          for (const att of ev.standingsAttachments || []) {
            if (!att?.url) continue;
            const fileId = extractFileIdFromUrl(att.url);
            if (!sourcesMap.has(fileId)) {
              sourcesMap.set(fileId, {
                fileId,
                name: att.name || "Документ с класиране",
                url: att.url,
                tournamentTitle: ev.title || "Състезание",
                tournamentDate: (ev.startDate || "").slice(0, 10),
                eventId: ev.id,
                isExtracted: Boolean(extractedByFileId[fileId]),
                extractedCount: (extractedByFileId[fileId] || []).length,
                fileKind: classifyFileKind(att.name || ""),
              });
            }
          }
        }

        // 3. Auto-extract any unextracted RTF files cleanly without AI cost
        let didAutoExtractRtf = false;
        for (const src of sourcesMap.values()) {
          if (src.fileKind === "rtf" && !extractedByFileId[src.fileId]) {
            const buf = await loadRtfBuffer(cleanSiteId, src.fileId);
            if (buf) {
              const parsed = parseRtfStandingsForClub(
                buf.toString("latin1"),
                clubMembers,
                src.tournamentTitle
              );
              const rows: StandingsRow[] = parsed.map((p, idx) => ({
                id: `rtf_${src.fileId}_${idx}`,
                memberId: p.memberId,
                athleteName: p.athleteName,
                ageGroup: p.ageGroup,
                discipline: p.discipline,
                disciplineLabel: p.disciplineLabel,
                place: p.place,
                ...(p.partnerName ? { partnerName: p.partnerName } : {}),
                tournamentTitle: src.tournamentTitle,
                tournamentDate: src.tournamentDate,
                sourceFileId: src.fileId,
                sourceFileName: src.name,
                sourceFileUrl: src.url,
                ...(src.tripId ? { tripId: src.tripId } : {}),
                ...(src.eventId ? { eventId: src.eventId } : {}),
                extractionMethod: "rtf",
              }));
              extractedByFileId[src.fileId] = rows;
              src.isExtracted = true;
              src.extractedCount = rows.length;
              didAutoExtractRtf = true;
            }
          }
        }

        if (didAutoExtractRtf) {
          await adminDb
            .collection("standings_report_docs")
            .doc(docKey)
            .set(
              {
                siteId: cleanSiteId,
                year,
                extractedByFileId,
                updatedAt: new Date().toISOString(),
              },
              { merge: true }
            )
            .catch(() => undefined);
        }

        const allRows: StandingsRow[] = [
          ...Object.values(extractedByFileId).flat(),
          ...manualRows,
        ]
          .filter((r) => !deletedSet.has(r.id))
          .sort((a, b) =>
            String(b.tournamentDate || "").localeCompare(
              String(a.tournamentDate || "")
            )
          );

        const sources = Array.from(sourcesMap.values()).sort((a, b) =>
          String(b.tournamentDate || "").localeCompare(
            String(a.tournamentDate || "")
          )
        );

        return {
          data: {
            year,
            siteId: cleanSiteId,
            updatedAt: new Date().toISOString(),
            rows: allRows,
            sources,
          },
          clubMembers: clubMembers
            .map((m) => ({
              id: m.id,
              fullName: `${m.firstName} ${m.lastName}`.trim(),
            }))
            .sort((a, b) => a.fullName.localeCompare(b.fullName, "bg")),
        };
      },
      20_000
    );

    return {
      success: true,
      data: result.data,
      clubMembers: result.clubMembers,
    };
  } catch (error) {
    console.error("Error in getStandingsReportAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на класиранията",
    };
  }
}

export async function addManualStandingRowAction(
  year: number,
  siteId: string,
  row: Omit<StandingsRow, "id" | "extractionMethod">
): Promise<{ success: boolean; row?: StandingsRow; error?: string }> {
  try {
    const cleanSiteId = siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const adminDb = getAdminDb();
    const docKey = `${cleanSiteId}_${year}`;
    const ref = adminDb.collection("standings_report_docs").doc(docKey);
    const snap = await ref.get();
    const existing = snap.exists
      ? ((snap.data()?.manualRows || []) as StandingsRow[])
      : [];

    const newRow: StandingsRow = {
      ...row,
      id: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      extractionMethod: "manual",
    };

    await ref.set(
      {
        siteId: cleanSiteId,
        year,
        manualRows: [newRow, ...existing],
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    serverCache.invalidate(`standings_report:${cleanSiteId}:${year}`);
    return { success: true, row: newRow };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Грешка при запис на реда",
    };
  }
}

export async function deleteStandingRowAction(
  year: number,
  siteId: string,
  rowId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanSiteId = siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const adminDb = getAdminDb();
    const docKey = `${cleanSiteId}_${year}`;
    const ref = adminDb.collection("standings_report_docs").doc(docKey);
    const snap = await ref.get();
    const data = (snap.exists ? snap.data() : {}) as {
      manualRows?: StandingsRow[];
      deletedRowIds?: string[];
    };

    const manualRows = (data.manualRows || []).filter((r) => r.id !== rowId);
    const deletedRowIds = rowId.startsWith("manual_")
      ? data.deletedRowIds || []
      : Array.from(new Set([...(data.deletedRowIds || []), rowId]));

    await ref.set(
      {
        siteId: cleanSiteId,
        year,
        manualRows,
        deletedRowIds,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    serverCache.invalidate(`standings_report:${cleanSiteId}:${year}`);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Грешка при изтриване на реда",
    };
  }
}

export async function updateStandingRowCompetitionAction(
  year: number,
  siteId: string,
  rowId: string,
  competitionCount: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanSiteId = siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const adminDb = getAdminDb();
    const docKey = `${cleanSiteId}_${year}`;
    const ref = adminDb.collection("standings_report_docs").doc(docKey);
    const snap = await ref.get();
    const data = (snap.exists ? snap.data() : {}) as {
      manualRows?: StandingsRow[];
      extractedByFileId?: Record<string, StandingsRow[]>;
    };

    const cleanCount = competitionCount.trim();
    const manualRows = (data.manualRows || []).map((r) =>
      r.id === rowId ? { ...r, competitionCount: cleanCount } : r
    );
    const extractedByFileId: Record<string, StandingsRow[]> = {
      ...(data.extractedByFileId || {}),
    };
    for (const [fid, list] of Object.entries(extractedByFileId)) {
      if (Array.isArray(list) && list.some((r) => r.id === rowId)) {
        extractedByFileId[fid] = list.map((r) =>
          r.id === rowId ? { ...r, competitionCount: cleanCount } : r
        );
      }
    }

    const payload = {
      siteId: cleanSiteId,
      year,
      manualRows,
      extractedByFileId,
      updatedAt: new Date().toISOString(),
    };
    await ref.set(payload, { merge: true });
    try {
      const { getBackupDb } = await import("@/lib/firebase-admin-backup");
      const bdb = getBackupDb();
      if (bdb) {
        await bdb
          .collection("standings_report_docs")
          .doc(docKey)
          .set(payload, { merge: true });
      }
    } catch {
      // ignore backup warning
    }
    serverCache.invalidate(`standings_report:${cleanSiteId}:${year}`);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Грешка при редакция на реда",
    };
  }
}

export async function updateStandingRowAction(
  year: number,
  siteId: string,
  rowId: string,
  patch: Partial<
    Pick<
      StandingsRow,
      | "athleteName"
      | "ageGroup"
      | "discipline"
      | "place"
      | "competitionCount"
      | "partnerName"
      | "tournamentTitle"
      | "tournamentDate"
      | "memberId"
    >
  >
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanSiteId = siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const adminDb = getAdminDb();
    const docKey = `${cleanSiteId}_${year}`;
    const ref = adminDb.collection("standings_report_docs").doc(docKey);
    const snap = await ref.get();
    const data = (snap.exists ? snap.data() : {}) as {
      manualRows?: StandingsRow[];
      extractedByFileId?: Record<string, StandingsRow[]>;
    };

    const applyPatch = (r: StandingsRow): StandingsRow =>
      r.id === rowId ? { ...r, ...patch } : r;

    const manualRows = (data.manualRows || []).map(applyPatch);
    const extractedByFileId: Record<string, StandingsRow[]> = {
      ...(data.extractedByFileId || {}),
    };
    for (const [fid, list] of Object.entries(extractedByFileId)) {
      if (Array.isArray(list) && list.some((r) => r.id === rowId)) {
        extractedByFileId[fid] = list.map(applyPatch);
      }
    }

    const payload = {
      siteId: cleanSiteId,
      year,
      manualRows,
      extractedByFileId,
      updatedAt: new Date().toISOString(),
    };
    try {
      await ref.set(payload, { merge: true });
    } catch {
      // Fallback to backup write below
    }
    try {
      const { getBackupDb } = await import("@/lib/firebase-admin-backup");
      const bdb = getBackupDb();
      if (bdb) {
        await bdb
          .collection("standings_report_docs")
          .doc(docKey)
          .set(payload, { merge: true });
      }
    } catch {
      // ignore backup warning
    }
    serverCache.invalidate(`standings_report:${cleanSiteId}:${year}`);
    const updatedRow =
      manualRows.find((r) => r.id === rowId) ||
      Object.values(extractedByFileId)
        .flat()
        .find((r) => r.id === rowId);
    if (updatedRow) {
      const { learnFromStandingsRows } =
        await import("@/lib/standings-ai-memory");
      await learnFromStandingsRows(cleanSiteId, [updatedRow]);
    }
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Грешка при редакция на реда",
    };
  }
}

export async function getMemberStandingsAction(params: {
  memberId: string;
  memberName: string;
  siteId?: string;
}): Promise<{
  success: boolean;
  rows: Array<StandingsRow & { matchConfidence: number }>;
  error?: string;
}> {
  try {
    const cleanSiteId = params.siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const adminDb = getAdminDb();
    const { matchAthleteWithConfidence } =
      await import("@/lib/protocol-athlete-matcher");
    const { loadStandingsAiMemory } = await import("@/lib/standings-ai-memory");
    const aiMemory = await loadStandingsAiMemory(cleanSiteId);
    const cleanMemberName = params.memberName.replace(/\s+/g, " ").trim();
    const memberRef = [
      {
        id: params.memberId,
        name: params.memberName,
        aliases: aiMemory?.athletes?.[cleanMemberName]?.aliases || [],
      },
    ];

    const snap = await adminDb
      .collection("standings_report_docs")
      .where("siteId", "==", cleanSiteId)
      .get();

    const matched: Array<StandingsRow & { matchConfidence: number }> = [];
    for (const doc of snap.docs) {
      const data = doc.data() as {
        manualRows?: StandingsRow[];
        extractedByFileId?: Record<string, StandingsRow[]>;
      };
      const allRows: StandingsRow[] = [
        ...(data.manualRows || []),
        ...Object.values(data.extractedByFileId || {}).flat(),
      ];
      for (const r of allRows) {
        if (!r?.athleteName) continue;
        if (r.memberId && r.memberId === params.memberId) {
          matched.push({ ...r, matchConfidence: 100 });
          continue;
        }
        const fuzzy = matchAthleteWithConfidence(r.athleteName, memberRef, 85);
        if (fuzzy) {
          matched.push({ ...r, matchConfidence: fuzzy.confidence });
        }
      }
    }

    matched.sort((a, b) =>
      (b.tournamentDate || "").localeCompare(a.tournamentDate || "")
    );
    return { success: true, rows: matched };
  } catch (error) {
    return {
      success: false,
      rows: [],
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на класиранията",
    };
  }
}

function normalizeTripTitleForMatch(raw?: string): string {
  return String(raw || "")
    .replace(/^командировка:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export async function getTripStandingsRowsAction(params: {
  siteId?: string;
  year: number;
  tripId: string;
  eventId?: string;
  tournamentTitle?: string;
}): Promise<{ success: boolean; rows: StandingsRow[]; error?: string }> {
  try {
    const cleanSiteId = params.siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const adminDb = getAdminDb();
    const docKey = `${cleanSiteId}_${params.year}`;
    const snap = await adminDb
      .collection("standings_report_docs")
      .doc(docKey)
      .get();

    if (!snap.exists) {
      return { success: true, rows: [] };
    }

    const data = snap.data() as {
      manualRows?: StandingsRow[];
      extractedByFileId?: Record<string, StandingsRow[]>;
    };

    const allRows: StandingsRow[] = [
      ...Object.values(data.extractedByFileId || {}).flat(),
      ...(data.manualRows || []),
    ];

    const targetTitleNorm = normalizeTripTitleForMatch(params.tournamentTitle);
    const matched = allRows.filter((r) => {
      if (params.tripId && r.tripId === params.tripId) return true;
      if (params.eventId && r.eventId === params.eventId) return true;
      if (
        targetTitleNorm &&
        normalizeTripTitleForMatch(r.tournamentTitle) === targetTitleNorm
      ) {
        return true;
      }
      return false;
    });

    const seen = new Set<string>();
    const unique: StandingsRow[] = [];
    for (const r of matched) {
      const key = `${(r.athleteName || "").trim().toLowerCase()}|${(r.partnerName || "").trim().toLowerCase()}|${(r.ageGroup || "").trim().toLowerCase()}|${r.discipline}|${String(r.place).trim()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(r);
    }

    return { success: true, rows: unique };
  } catch (error) {
    return {
      success: false,
      rows: [],
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на класиранията",
    };
  }
}

export async function getStandingsAiMemoryAction(
  siteId: string = "bkgalabovo"
) {
  try {
    const cleanSiteId = siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const { loadStandingsAiMemory } = await import("@/lib/standings-ai-memory");
    const memory = await loadStandingsAiMemory(cleanSiteId);
    return {
      success: true,
      memory: memory || {
        siteId: cleanSiteId,
        scansCount: 0,
        knownAgeGroups: [],
        knownDisciplineLabels: [],
        athletes: {},
        updatedAt: "",
      },
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на AI паметта",
    };
  }
}

export async function saveStandingsAiMemoryAction(
  memory: import("@/lib/standings-ai-memory").StandingsAiMemory
) {
  try {
    const cleanSiteId = memory.siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const { saveStandingsAiMemory } = await import("@/lib/standings-ai-memory");
    await saveStandingsAiMemory({ ...memory, siteId: cleanSiteId });
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при запис на AI паметта",
    };
  }
}

export async function confirmStandingMemberMatchAction(params: {
  year: number;
  siteId: string;
  rowId: string;
  memberId: string;
  canonicalName: string;
  rawAlias: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanSiteId = params.siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const updateRes = await updateStandingRowAction(
      params.year,
      cleanSiteId,
      params.rowId,
      {
        memberId: params.memberId,
        athleteName: params.canonicalName,
      }
    );
    if (!updateRes.success) return updateRes;
    const { addAthleteAliasToMemory } =
      await import("@/lib/standings-ai-memory");
    await addAthleteAliasToMemory(
      cleanSiteId,
      params.canonicalName,
      params.rawAlias
    );
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при потвърждаване на връзката",
    };
  }
}

export async function deleteDuplicateStandingRowsAction(params: {
  year: number;
  siteId: string;
  rowIds: string[];
}): Promise<{ success: boolean; removedCount: number; error?: string }> {
  try {
    const cleanSiteId = params.siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    if (params.rowIds.length === 0) return { success: true, removedCount: 0 };

    const toRemove = new Set(params.rowIds);
    const adminDb = getAdminDb();
    const docKey = `${cleanSiteId}_${params.year}`;
    const ref = adminDb.collection("standings_report_docs").doc(docKey);
    const snap = await ref.get();
    const data = (snap.exists ? snap.data() : {}) as {
      manualRows?: StandingsRow[];
      extractedByFileId?: Record<string, StandingsRow[]>;
    };

    let removedCount = 0;
    const manualRows = (data.manualRows || []).filter((r) => {
      if (toRemove.has(r.id)) {
        removedCount++;
        return false;
      }
      return true;
    });
    const extractedByFileId: Record<string, StandingsRow[]> = {};
    for (const [fid, list] of Object.entries(data.extractedByFileId || {})) {
      if (!Array.isArray(list)) continue;
      extractedByFileId[fid] = list.filter((r) => {
        if (toRemove.has(r.id)) {
          removedCount++;
          return false;
        }
        return true;
      });
    }

    const payload = {
      siteId: cleanSiteId,
      year: params.year,
      manualRows,
      extractedByFileId,
      updatedAt: new Date().toISOString(),
    };
    try {
      await ref.set(payload, { merge: true });
    } catch {
      // fallback to backup
    }
    try {
      const { getBackupDb } = await import("@/lib/firebase-admin-backup");
      const bdb = getBackupDb();
      if (bdb) {
        await bdb
          .collection("standings_report_docs")
          .doc(docKey)
          .set(payload, { merge: true });
      }
    } catch {
      // ignore backup warning
    }
    serverCache.invalidate(`standings_report:${cleanSiteId}:${params.year}`);
    return { success: true, removedCount };
  } catch (error) {
    return {
      success: false,
      removedCount: 0,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при премахване на дубликатите",
    };
  }
}

export async function getStandingsInsightsAction(
  year: number,
  siteId: string = "bkgalabovo"
): Promise<{
  success: boolean;
  previousYearRows: StandingsRow[];
  trips: Array<{
    tripId: string;
    tournamentTitle: string;
    tournamentDate: string;
    attendees: Array<{ memberId?: string; name: string }>;
  }>;
  error?: string;
}> {
  try {
    const cleanSiteId = siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const cacheKey = `standings_insights:${cleanSiteId}:${year}`;

    const cached = await serverCache.get(
      cacheKey,
      async () => {
        const adminDb = getAdminDb();
        const prevKey = `${cleanSiteId}_${year - 1}`;

        const [prevSnap, tripsSnap] = await Promise.all([
          adminDb.collection("standings_report_docs").doc(prevKey).get(),
          adminDb
            .collection("business_trips")
            .where("siteId", "==", cleanSiteId)
            .limit(1000)
            .get(),
        ]);

        const prevData = (prevSnap.exists ? prevSnap.data() : {}) as {
          manualRows?: StandingsRow[];
          extractedByFileId?: Record<string, StandingsRow[]>;
        };
        const previousYearRows: StandingsRow[] = [
          ...Object.values(prevData.extractedByFileId || {}).flat(),
          ...(prevData.manualRows || []),
        ];

        const trips: Array<{
          tripId: string;
          tournamentTitle: string;
          tournamentDate: string;
          attendees: Array<{ memberId?: string; name: string }>;
        }> = [];

        for (const d of tripsSnap.docs) {
          const trip = d.data() as BusinessTrip & {
            startDate?: string;
            departureDate?: string;
            participants?: Array<{
              memberId?: string;
              id?: string;
              name?: string;
              fullName?: string;
            }>;
          };
          const rawDate = trip.departureDate || trip.startDate || "";
          const y = parseIsoYear(rawDate);
          if (y !== year) continue;
          const attendees = (trip.participants || [])
            .map((p) => ({
              memberId: p.memberId || p.id,
              name: (p.name || p.fullName || "").trim(),
            }))
            .filter((a) => Boolean(a.name));
          if (attendees.length === 0) continue;
          trips.push({
            tripId: d.id,
            tournamentTitle: trip.title || "Командировка",
            tournamentDate: rawDate.slice(0, 10),
            attendees,
          });
        }

        trips.sort((a, b) => b.tournamentDate.localeCompare(a.tournamentDate));
        return { previousYearRows, trips };
      },
      15 * 60_000
    );

    return {
      success: true,
      previousYearRows: cached.previousYearRows,
      trips: cached.trips,
    };
  } catch (error) {
    return {
      success: false,
      previousYearRows: [],
      trips: [],
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на анализите",
    };
  }
}

export async function applyExtractedFileRowsAction(params: {
  year: number;
  siteId: string;
  fileId: string;
  rows: StandingsRow[];
}): Promise<{ success: boolean; count: number; error?: string }> {
  try {
    const cleanSiteId = params.siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const adminDb = getAdminDb();
    const docKey = `${cleanSiteId}_${params.year}`;
    const ref = adminDb.collection("standings_report_docs").doc(docKey);
    const snap = await ref.get();
    const existingMap =
      (snap.exists ? snap.data()?.extractedByFileId : {}) || {};

    const payload = {
      siteId: cleanSiteId,
      year: params.year,
      extractedByFileId: {
        ...existingMap,
        [params.fileId]: params.rows,
      },
      updatedAt: new Date().toISOString(),
    };
    try {
      await ref.set(payload, { merge: true });
    } catch {
      // fallback to backup below
    }
    try {
      const { getBackupDb } = await import("@/lib/firebase-admin-backup");
      const bdb = getBackupDb();
      if (bdb) {
        await bdb
          .collection("standings_report_docs")
          .doc(docKey)
          .set(payload, { merge: true });
      }
    } catch {
      // ignore backup warning
    }
    serverCache.invalidate(`standings_report:${cleanSiteId}:${params.year}`);
    const { learnFromStandingsRows } =
      await import("@/lib/standings-ai-memory");
    await learnFromStandingsRows(cleanSiteId, params.rows, undefined, true);
    return { success: true, count: params.rows.length };
  } catch (error) {
    return {
      success: false,
      count: 0,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при запис на новите класирания",
    };
  }
}

export async function linkTeamStandingToAttendeesAction(params: {
  year: number;
  siteId: string;
  rowId: string;
  teamGender?: "male" | "female";
}): Promise<{
  success: boolean;
  linkedCount?: number;
  linkedNames?: string[];
  needsGenderChoice?: boolean;
  maleCount?: number;
  femaleCount?: number;
  error?: string;
}> {
  try {
    const cleanSiteId = params.siteId || "bkgalabovo";
    await ensureAdminWithSite(undefined, cleanSiteId);
    const adminDb = getAdminDb();
    const docKey = `${cleanSiteId}_${params.year}`;
    const ref = adminDb.collection("standings_report_docs").doc(docKey);
    const snap = await ref.get();
    if (!snap.exists) {
      return { success: false, error: "Няма данни за тази година." };
    }

    const data = snap.data() as {
      manualRows?: StandingsRow[];
      extractedByFileId?: Record<string, StandingsRow[]>;
    };

    const allManual = Array.isArray(data.manualRows) ? data.manualRows : [];
    const extractedMap: Record<string, StandingsRow[]> = {
      ...(data.extractedByFileId || {}),
    };

    let targetRow: StandingsRow | undefined;
    let targetSource: "manual" | string = "manual";
    targetRow = allManual.find((r) => r.id === params.rowId);
    if (!targetRow) {
      for (const [fid, list] of Object.entries(extractedMap)) {
        const found = (list || []).find((r) => r.id === params.rowId);
        if (found) {
          targetRow = found;
          targetSource = fid;
          break;
        }
      }
    }
    if (!targetRow) {
      return { success: false, error: "Редът не беше намерен." };
    }

    const { filterAttendeesByTeamGender, inferTeamGender } =
      await import("@/lib/standings-analytics");
    const chosenGender = params.teamGender || inferTeamGender(targetRow);

    const [eventsSnap, tripsSnap, membersSnap] = await Promise.all([
      adminDb
        .collection("events")
        .where("siteId", "==", cleanSiteId)
        .limit(1000)
        .get(),
      adminDb
        .collection("business_trips")
        .where("siteId", "==", cleanSiteId)
        .limit(1000)
        .get(),
      adminDb.collection("members").limit(1500).get(),
    ]);

    const membersById = new Map<
      string,
      { fullName: string; gender?: string }
    >();
    for (const d of membersSnap.docs) {
      const m = d.data() as Member;
      const fullName = [m.firstName, m.lastName]
        .filter(Boolean)
        .join(" ")
        .trim();
      membersById.set(d.id, {
        fullName: fullName || d.id,
        gender: m.gender ?? undefined,
      });
    }

    const titleNorm = normalizeTripTitleForMatch(targetRow.tournamentTitle);
    const matchingEventIds = new Set<string>();
    if (targetRow.eventId) matchingEventIds.add(targetRow.eventId);

    const attendeeMap = new Map<
      string,
      { memberId: string; name: string; gender?: string }
    >();

    // Collect from linked trips
    for (const d of tripsSnap.docs) {
      const trip = d.data() as BusinessTrip & {
        eventId?: string;
        participants?: Array<{ memberId?: string; id?: string; name?: string }>;
      };
      const isMatch =
        (targetRow.tripId && d.id === targetRow.tripId) ||
        (titleNorm && normalizeTripTitleForMatch(trip.title) === titleNorm);
      if (!isMatch) continue;
      if (trip.eventId) matchingEventIds.add(trip.eventId);
      for (const p of trip.participants || []) {
        const mid = p.memberId || p.id;
        if (!mid || mid === "coach") continue;
        const mem = membersById.get(mid);
        if (!mem) continue;
        attendeeMap.set(mid, {
          memberId: mid,
          name: mem.fullName,
          gender: mem.gender,
        });
      }
    }

    // Collect from matching schedule events (attended === true)
    for (const d of eventsSnap.docs) {
      const ev = d.data() as ScheduleEvent;
      const isMatch =
        matchingEventIds.has(d.id) ||
        (titleNorm && normalizeTripTitleForMatch(ev.title) === titleNorm);
      if (!isMatch) continue;
      for (const a of ev.attendees || []) {
        if (!a?.attended || !a.memberId) continue;
        const mem = membersById.get(a.memberId);
        if (!mem) continue;
        attendeeMap.set(a.memberId, {
          memberId: a.memberId,
          name: mem.fullName,
          gender: mem.gender,
        });
      }
    }

    const attendees = Array.from(attendeeMap.values());
    const maleAttendees = filterAttendeesByTeamGender(attendees, "male");
    const femaleAttendees = filterAttendeesByTeamGender(attendees, "female");

    if (chosenGender === "unknown") {
      return {
        success: false,
        needsGenderChoice: true,
        maleCount: maleAttendees.length,
        femaleCount: femaleAttendees.length,
        error:
          "Турнирът е за двата пола — моля изберете дали класирането е за момчета/юноши или момичета/девойки.",
      };
    }

    const filtered = chosenGender === "male" ? maleAttendees : femaleAttendees;
    if (filtered.length === 0) {
      const label =
        chosenGender === "male"
          ? "момчета/юноши/мъже"
          : "момичета/девойки/жени";
      return {
        success: false,
        error: `Не са намерени отбелязани присъстващи (${label}) за това състезание в Графика или Командировката.`,
      };
    }

    const genderLabel =
      chosenGender === "male"
        ? "Отборно (момчета/юноши/мъже)"
        : "Отборно (момичета/девойки/жени)";

    const expandedRows: StandingsRow[] = filtered.map((a) => ({
      ...targetRow!,
      id: `${targetRow!.id}_team_${chosenGender}_${a.memberId}`,
      memberId: a.memberId,
      athleteName: a.name,
      disciplineLabel: genderLabel,
    }));

    const replaceInList = (list: StandingsRow[]): StandingsRow[] => {
      const out: StandingsRow[] = [];
      for (const r of list) {
        if (r.id === params.rowId) {
          out.push(...expandedRows);
        } else {
          out.push(r);
        }
      }
      return out;
    };

    const nextManual =
      targetSource === "manual" ? replaceInList(allManual) : allManual;
    if (targetSource !== "manual") {
      extractedMap[targetSource] = replaceInList(
        extractedMap[targetSource] || []
      );
    }

    const payload = {
      siteId: cleanSiteId,
      year: params.year,
      manualRows: nextManual,
      extractedByFileId: extractedMap,
      updatedAt: new Date().toISOString(),
    };

    try {
      await ref.set(payload, { merge: true });
    } catch {
      // fallback to backup
    }
    try {
      const { getBackupDb } = await import("@/lib/firebase-admin-backup");
      const bdb = getBackupDb();
      if (bdb) {
        await bdb
          .collection("standings_report_docs")
          .doc(docKey)
          .set(payload, { merge: true });
      }
    } catch {
      // ignore backup warning
    }

    serverCache.invalidate(`standings_report:${cleanSiteId}:${params.year}`);
    return {
      success: true,
      linkedCount: expandedRows.length,
      linkedNames: expandedRows.map((r) => r.athleteName),
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при свързване на отборното класиране",
    };
  }
}
