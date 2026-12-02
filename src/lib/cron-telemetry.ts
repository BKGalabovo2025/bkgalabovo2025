import "server-only";

import type { Firestore } from "firebase-admin/firestore";

import { getAdminDb } from "@/lib/firebase-admin";

export type CronJobId =
  "check-statuses" | "sync-backup" | "backup" | "cleanup-uploads" | "reminders";

export interface CronRunRecord {
  jobId: string;
  status: "success" | "error";
  lastRunAt: string;
  details?: Record<string, unknown>;
}

/**
 * Records the latest execution timestamp and status of a cron job in
 * `system_cron_runs/{jobId}` so `/api/health` can monitor freshness.
 */
export async function recordCronRun(
  jobId: CronJobId,
  status: "success" | "error",
  details?: Record<string, unknown>
): Promise<void> {
  try {
    const adminDb = getAdminDb();
    await adminDb
      .collection("system_cron_runs")
      .doc(jobId)
      .set(
        {
          jobId,
          status,
          lastRunAt: new Date().toISOString(),
          ...(details ? { details } : {}),
        },
        { merge: true }
      );
  } catch (err) {
    console.warn(`recordCronRun(${jobId}) failed:`, err);
  }
}

const STALE_THRESHOLD_MS = 36 * 60 * 60 * 1000;

export async function getCronHealthSummary(adminDb: Firestore): Promise<{
  jobs: Record<
    string,
    { status: string; lastRunAt: string | null; stale: boolean }
  >;
}> {
  try {
    const snap = await adminDb.collection("system_cron_runs").get();
    const now = Date.now();
    const jobs: Record<
      string,
      { status: string; lastRunAt: string | null; stale: boolean }
    > = {};

    snap.docs.forEach((doc) => {
      const data = doc.data() as Partial<CronRunRecord>;
      const lastRunAt =
        typeof data.lastRunAt === "string" ? data.lastRunAt : null;
      const runMs = lastRunAt ? new Date(lastRunAt).getTime() : 0;
      const stale = Boolean(
        lastRunAt && !Number.isNaN(runMs) && now - runMs > STALE_THRESHOLD_MS
      );
      jobs[doc.id] = {
        status: data.status || "unknown",
        lastRunAt,
        stale,
      };
    });

    return { jobs };
  } catch {
    return { jobs: {} };
  }
}
