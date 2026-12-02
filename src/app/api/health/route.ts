import { NextResponse } from "next/server";

import { getCronHealthSummary } from "@/lib/cron-telemetry";
import { getAdminDb } from "@/lib/firebase-admin";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const adminDb = getAdminDb();
    await adminDb.collection("sites").limit(1).get();
    const crons = await getCronHealthSummary(adminDb);
    return NextResponse.json(
      {
        status: "ok",
        firestore: "connected",
        crons: crons.jobs,
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Health check failed:", error);
    return NextResponse.json(
      {
        status: "degraded",
        firestore: "error",
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
