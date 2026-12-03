import { NextResponse } from "next/server";

import { recordCronRun } from "@/lib/cron-telemetry";
import { getAdminDb } from "@/lib/firebase-admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  const isAuthorized =
    Boolean(process.env.CRON_SECRET) &&
    authHeader === `Bearer ${process.env.CRON_SECRET}`;

  if (!isAuthorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const adminDb = getAdminDb();
    const now = new Date();

    // Process each site separately for proper tenant isolation
    const sites = ["bkgalabovo", "recoveryzone"];
    let totalEmailsSent = 0;

    for (const siteId of sites) {
      console.log(`Processing trip reminders for site: ${siteId}`);

      // Get all trips that are not completed, filtered by siteId
      const tripsSnapshot = await adminDb
        .collection("business_trips")
        .where("status", "in", ["draft", "approved"])
        .where("siteId", "==", siteId)
        .limit(200)
        .get();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const tripsToRemind: any[] = [];

      // Check if the 3-day NKS reporting deadline after endDate has passed and no reminder was sent in the last 6 days
      const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
      const sixDaysAgo = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
      for (const doc of tripsSnapshot.docs) {
        const data = doc.data();
        const lastSent = data.lastReminderSentAt
          ? new Date(data.lastReminderSentAt)
          : null;
        if (lastSent && lastSent > sixDaysAgo) {
          continue;
        }
        if (data.endDate && new Date(data.endDate) < threeDaysAgo) {
          tripsToRemind.push({ id: doc.id, ...data });
        }
      }

      if (tripsToRemind.length === 0) {
        console.log(`No trip reminders needed for site: ${siteId}`);
        continue;
      }

      const { getAppBaseUrl } = await import("@/lib/app-url");
      const baseUrl = getAppBaseUrl();

      const coachIds = Array.from(
        new Set(tripsToRemind.map((t) => t.coachId).filter(Boolean) as string[])
      );
      const coachMap = new Map<string, FirebaseFirestore.DocumentData>();
      if (coachIds.length > 0) {
        const coachRefs = coachIds.map((id) =>
          adminDb.collection("members").doc(id)
        );
        const coachDocs = await adminDb.getAll(...coachRefs);
        coachDocs.forEach((d) => {
          if (d.exists && d.data()) coachMap.set(d.id, d.data()!);
        });
      }

      let emailsSent = 0;

      for (const trip of tripsToRemind) {
        if (!trip.coachId) continue;
        const coachData = coachMap.get(trip.coachId);
        if (!coachData) continue;

        const email = coachData.email;
        if (!email) continue;

        const tripRef = adminDb.collection("business_trips").doc(trip.id);

        // Idempotent lock inside a transaction so concurrent cron triggers cannot send duplicate emails
        const lockAcquired = await adminDb.runTransaction(async (tx) => {
          const freshSnap = await tx.get(tripRef);
          if (!freshSnap.exists) return false;
          const freshData = freshSnap.data() || {};
          const freshLastSent = freshData.lastReminderSentAt
            ? new Date(freshData.lastReminderSentAt)
            : null;
          if (freshLastSent && freshLastSent > sixDaysAgo) {
            return false;
          }
          tx.update(tripRef, {
            lastReminderSentAt: now.toISOString(),
          });
          return true;
        });

        if (!lockAcquired) {
          continue;
        }

        // Call our own /api/send-email endpoint using CRON_SECRET
        const response = await fetch(`${baseUrl}/api/send-email`, {
          method: "POST",
          signal: AbortSignal.timeout(15_000),
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${process.env.CRON_SECRET}`,
          },
          body: JSON.stringify({
            to: email,
            subject: `Напомняне: Неотчетена командировка "${trip.title}"`,
            template: "marketing", // Re-using marketing template for custom message
            data: {
              siteId,
              memberName: trip.coachName || coachData.name,
              messageText: `Здравейте, ${trip.coachName || coachData.name}.\n\nНапомняме Ви, че командировката "${trip.title}" до ${trip.destination} е приключила на ${new Date(trip.endDate).toLocaleDateString("bg-BG", { timeZone: "Europe/Sofia" })}, но все още не е отчетена.\n\nМоля, влезте в системата и качете необходимите документи и разходи, за да приключите командировката.`,
            },
          }),
        });

        if (response.ok) {
          emailsSent++;
        } else {
          await tripRef
            .update({ lastReminderSentAt: trip.lastReminderSentAt || null })
            .catch(() => {});
          console.error(
            "Failed to send reminder email for trip",
            trip.id,
            await response.text()
          );
        }
      }

      totalEmailsSent += emailsSent;
      console.log(`Site ${siteId}: ${emailsSent} trip reminder emails sent`);
    }

    await recordCronRun("reminders", "success", { totalEmailsSent });
    return NextResponse.json({ message: `Reminders sent: ${totalEmailsSent}` });
  } catch (error) {
    console.error("Cron reminders error:", error);
    await recordCronRun("reminders", "error");
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
