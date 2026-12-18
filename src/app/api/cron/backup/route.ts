import { NextResponse } from "next/server";

import { getSiteConfig } from "@/config/sites";
import { BACKUP_COLLECTIONS } from "@/lib/backup-constants";
import { recordCronRun } from "@/lib/cron-telemetry";
import { getAdminDb } from "@/lib/firebase-admin";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const BACKUP_CHUNK_SIZE = 200;
const MAX_CHUNK_BYTES = 650_000;
const BACKUP_RETENTION_DAYS = 30;
const ALL_BACKUP_SITES = ["bkgalabovo", "recoveryzone"] as const;

function splitDocsIntoSafeChunks(docs: unknown[]): unknown[][] {
  const chunks: unknown[][] = [];
  let currentChunk: unknown[] = [];
  let currentBytes = 0;

  for (const doc of docs) {
    let docBytes = 1024;
    try {
      docBytes = Buffer.byteLength(JSON.stringify(doc), "utf8");
    } catch {
      docBytes = 1024;
    }

    const wouldExceedCount = currentChunk.length >= BACKUP_CHUNK_SIZE;
    const wouldExceedBytes =
      currentChunk.length > 0 && currentBytes + docBytes > MAX_CHUNK_BYTES;

    if (wouldExceedCount || wouldExceedBytes) {
      chunks.push(currentChunk);
      currentChunk = [];
      currentBytes = 0;
    }

    currentChunk.push(doc);
    currentBytes += docBytes;
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  return chunks;
}

async function checkAuth(request: Request): Promise<boolean> {
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    return true;
  }

  try {
    const token = authHeader?.startsWith("Bearer ")
      ? authHeader.split("Bearer ")[1]
      : null;

    if (token) {
      const { ensureAdmin } = await import("@/lib/auth-utils");
      await ensureAdmin(token);
      return true;
    }

    const { ensureAdminFromSession } = await import("@/lib/auth-utils");
    await ensureAdminFromSession();
    return true;
  } catch {
    return false;
  }
}

async function executeBackup(siteId = getSiteConfig().id) {
  const adminDb = getAdminDb();
  const now = new Date();
  const backupId = `backup_${siteId}_${now.toISOString().replace(/[:.]/g, "-")}`;
  const sofiaTime = now.toLocaleString("bg-BG", { timeZone: "Europe/Sofia" });

  const stats: Record<string, number> = {};
  const collectionsData: Record<string, unknown[]> = {};

  // 1. Динамично откриване на всички колекции в базата данни
  const discoveredCollections = new Set<string>(BACKUP_COLLECTIONS);
  try {
    const cols = await adminDb.listCollections();
    cols.forEach((c) => discoveredCollections.add(c.id));
  } catch (err) {
    console.warn("[backup] listCollections fallback to baseline list:", err);
  }

  const EXCLUDED_FROM_BACKUP = new Set(["system_backups", "system_sync_logs"]);
  const collectionsToExport = Array.from(discoveredCollections).filter(
    (c) => !EXCLUDED_FROM_BACKUP.has(c)
  );

  const CHUNK_CONCURRENCY = 5;
  for (let i = 0; i < collectionsToExport.length; i += CHUNK_CONCURRENCY) {
    const slice = collectionsToExport.slice(i, i + CHUNK_CONCURRENCY);
    await Promise.all(
      slice.map(async (colName) => {
        try {
          let snapshot = await adminDb
            .collection(colName)
            .where("siteId", "==", siteId)
            .get();

          if (
            snapshot.empty &&
            (colName === "club_settings" || colName === "settings")
          ) {
            snapshot = await adminDb.collection(colName).get();
          }

          const docs = snapshot.docs.map((doc) => ({
            _id: doc.id,
            ...doc.data(),
          }));

          stats[colName] = docs.length;
          collectionsData[colName] = docs;
        } catch {
          try {
            const fallbackSnap = await adminDb.collection(colName).get();
            const docs = fallbackSnap.docs
              .filter((doc) => {
                const rawSiteId = doc.data()?.siteId;
                const docSiteId =
                  typeof rawSiteId === "string" && rawSiteId.trim() !== ""
                    ? rawSiteId
                    : "bkgalabovo";
                return docSiteId === siteId;
              })
              .map((doc) => ({
                _id: doc.id,
                ...doc.data(),
              }));
            stats[colName] = docs.length;
            collectionsData[colName] = docs;
          } catch (err) {
            console.error("Error backing up collection %s:", colName, err);
            stats[colName] = 0;
            collectionsData[colName] = [];
          }
        }
      })
    );
  }

  // 2. Export uploaded_files metadata
  try {
    const filesSnap = await adminDb
      .collection("sites")
      .doc(siteId)
      .collection("uploaded_files")
      .get();

    const fileDocs = filesSnap.docs.map((doc) => {
      const d = doc.data();
      return {
        _id: doc.id,
        id: d.id,
        name: d.name,
        contentType: d.contentType,
        size: d.size,
        path: d.path,
        createdAt: d.createdAt,
      };
    });
    stats.uploaded_files = fileDocs.length;
    collectionsData.uploaded_files = fileDocs;
  } catch (err) {
    console.error("Error backing up uploaded_files:", err);
    stats.uploaded_files = 0;
    collectionsData.uploaded_files = [];
  }

  // 3. Save backup metadata
  const backupRef = adminDb.collection("system_backups").doc(backupId);
  await backupRef.set({
    backupId,
    siteId,
    timestamp: now.toISOString(),
    sofiaTime,
    stats,
    createdAt: now.toISOString(),
  });

  // 4. Save collections segmented in safe size/count chunks to avoid Firestore 1MB document limit
  for (const [colName, docs] of Object.entries(collectionsData)) {
    if (docs.length === 0) continue;
    const chunks = splitDocsIntoSafeChunks(docs);
    if (chunks.length === 1) {
      await backupRef.collection("collections").doc(colName).set({
        collection: colName,
        chunkIndex: 0,
        count: chunks[0].length,
        data: chunks[0],
        updatedAt: now.toISOString(),
      });
    } else {
      for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex++) {
        const chunk = chunks[chunkIndex];
        await backupRef
          .collection("collections")
          .doc(`${colName}__chunk_${chunkIndex}`)
          .set({
            collection: colName,
            chunkIndex,
            count: chunk.length,
            data: chunk,
            updatedAt: now.toISOString(),
          });
      }
    }
  }

  // 5. Retention: delete backups older than BACKUP_RETENTION_DAYS for this site
  try {
    const cutoff = new Date(
      now.getTime() - BACKUP_RETENTION_DAYS * 24 * 60 * 60 * 1000
    ).toISOString();
    const oldBackupsSnap = await adminDb
      .collection("system_backups")
      .where("siteId", "==", siteId)
      .where("createdAt", "<", cutoff)
      .limit(20)
      .get();

    for (const oldDoc of oldBackupsSnap.docs) {
      const subCols = await oldDoc.ref.collection("collections").get();
      if (!subCols.empty) {
        for (let i = 0; i < subCols.docs.length; i += 400) {
          const chunk = subCols.docs.slice(i, i + 400);
          const batch = adminDb.batch();
          chunk.forEach((c) => batch.delete(c.ref));
          await batch.commit();
        }
      }
      await oldDoc.ref.delete();
    }
  } catch (retErr) {
    console.warn("[backup] Retention cleanup warning:", retErr);
  }

  return {
    success: true,
    siteId,
    backupId,
    timestamp: now.toISOString(),
    sofiaTime,
    stats,
    totalRecords: Object.values(stats).reduce((acc, c) => acc + c, 0),
  };
}

export async function GET(request: Request) {
  const isAuthorized = await checkAuth(request);
  if (!isAuthorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const requestedSite = searchParams.get("siteId");
    const sitesToBackup =
      requestedSite === "bkgalabovo" || requestedSite === "recoveryzone"
        ? [requestedSite]
        : [...ALL_BACKUP_SITES];

    const results = [];
    for (const siteId of sitesToBackup) {
      results.push(await executeBackup(siteId));
    }

    await recordCronRun("backup", "success", {
      sites: sitesToBackup,
      backupsCount: results.length,
    });

    return NextResponse.json({
      message: "Автоматичният бекъп завърши успешно.",
      backups: results,
      ...(results[0] || {}),
    });
  } catch (error: unknown) {
    console.error("Backup Cron Error:", error);
    try {
      await recordCronRun("backup", "error");
    } catch {
      // ignore telemetry write failure when DB quota is exhausted
    }
    const rawMsg = error instanceof Error ? error.message : String(error);
    const isQuota =
      rawMsg.includes("RESOURCE_EXHAUSTED") ||
      rawMsg.includes("Quota exceeded");
    return NextResponse.json(
      {
        error: isQuota
          ? "Квотата на Firestore е временно изчерпана. Опитайте по-късно."
          : `Backup execution failed: ${rawMsg}`,
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  return GET(request);
}
