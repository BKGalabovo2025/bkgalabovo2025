"use server";
import "server-only";

import * as admin from "firebase-admin";

import { logAuditEvent } from "@/lib/audit-logger";
import { ensureAdminFromSession } from "@/lib/auth-utils";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { getAdminDb } from "@/lib/firebase-admin";

export async function getRecoveryServiceHistoryAction(_activeBranch: string) {
  try {
    const user = await ensureAdminFromSession();
    if (!user) throw new Error("Неоторизиран достъп.");

    const adminDb = getAdminDb();

    // Fetch all recovery service IDs so we can filter the shared serviceHistory collection
    const branchId =
      _activeBranch && _activeBranch !== "all" ? _activeBranch : "recoveryzone";
    const recoverySnapshot = await adminDb
      .collection("sessions")
      .where("siteId", "==", branchId)
      .limit(200)
      .get();
    const validIds = new Set(recoverySnapshot.docs.map((d) => d.id));

    // serviceHistory does not currently use siteId consistently, but we can query by it if needed in the future.
    const query: admin.firestore.Query = adminDb.collection("serviceHistory");

    const snapshot = await query.orderBy("timestamp", "desc").limit(500).get();
    // Since serviceHistory uses 'timestamp' instead of 'createdAt' for old records, we map it properly
    const history = snapshot.docs
      .filter((doc) => validIds.has(doc.data().serviceId))
      .map((doc) => {
        const data = doc.data();
        const createdAt = data.timestamp
          ? data.timestamp.toDate().toISOString()
          : new Date().toISOString();
        delete data.timestamp; // Completely remove the Timestamp object from the payload
        return {
          id: doc.id,
          ...data,
          createdAt,
          type: data.action || "other",
          serviceName: data.changes || "Тренировка",
        } as any;
      });

    return { success: true, data: history };
  } catch (error: unknown) {
    console.error("Error getRecoveryServiceHistoryAction:", error);
    return {
      success: false,
      error:
        (error instanceof Error ? error.message : "Unknown error") ||
        "Грешка при зареждане на история.",
    };
  }
}

// Convert any timestamps to ISO strings (reusable helper)
const convertTimestamps = (val: any): any => {
  if (!val) return val;
  if (typeof val.toDate === "function") {
    return val.toDate().toISOString();
  }
  if (val instanceof admin.firestore.Timestamp) {
    return val.toDate().toISOString();
  }
  if (Array.isArray(val)) {
    return val.map((v: any) => convertTimestamps(v));
  }
  if (typeof val === "object" && val !== null) {
    const newObj: any = {};
    for (const key of Object.keys(val)) {
      newObj[key] = convertTimestamps(val[key]);
    }
    return newObj;
  }
  return val;
};

export async function getRecoveryReservationsAction(activeBranch: string) {
  try {
    const user = await ensureAdminFromSession();
    if (!user) throw new Error("Неоторизиран достъп.");

    const adminDb = getAdminDb();
    let query: admin.firestore.Query = adminDb.collection("reservations");

    if (activeBranch && activeBranch !== "bkgalabovo") {
      query = query.where("siteId", "==", activeBranch);
    }

    const snapshot = await query.limit(500).get();
    const items = snapshot.docs
      .map((doc) => {
        const data = doc.data();
        return { id: doc.id, ...convertTimestamps(data) };
      })
      .filter((r) => r.sessionId) // Filter out court reservations (they have courtId instead of sessionId)
      .sort((a, b) => {
        const timeA = new Date(a.startTime).getTime();
        const timeB = new Date(b.startTime).getTime();
        return timeB - timeA; // Descending
      });

    return { success: true, data: items };
  } catch (error: unknown) {
    console.error("Error getRecoveryReservationsAction:", error);
    return {
      success: false,
      error:
        (error instanceof Error ? error.message : "Unknown error") ||
        "Грешка при зареждане на резервации.",
    };
  }
}

export async function getRecoveryClientPackagesAction(activeBranch: string) {
  try {
    const user = await ensureAdminFromSession();
    if (!user) throw new Error("Неоторизиран достъп.");

    const adminDb = getAdminDb();
    let query: admin.firestore.Query = adminDb.collection("client_packages");

    if (activeBranch && activeBranch !== "bkgalabovo") {
      query = query.where("siteId", "==", activeBranch);
    }

    const snapshot = await query.limit(500).get();
    const items = snapshot.docs.map((doc) => {
      const data = doc.data();
      return { id: doc.id, ...convertTimestamps(data) };
    });

    return { success: true, data: items };
  } catch (error: unknown) {
    console.error("Error getRecoveryClientPackagesAction:", error);
    return {
      success: false,
      error:
        (error instanceof Error ? error.message : "Unknown error") ||
        "Грешка при зареждане на пакети.",
    };
  }
}

export async function getRecoveryClientsAction(activeBranch: string) {
  try {
    const user = await ensureAdminFromSession();
    if (!user) throw new Error("Неоторизиран достъп.");

    const adminDb = getAdminDb();
    let query: admin.firestore.Query = adminDb.collection("clients");

    if (activeBranch && activeBranch !== "bkgalabovo") {
      query = query.where("siteId", "==", activeBranch);
    }

    const snapshot = await query.limit(500).get();
    const items = snapshot.docs
      .map((doc) => {
        const data = doc.data();
        return { id: doc.id, ...convertTimestamps(data) };
      })
      .sort((a, b) => {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return timeB - timeA;
      });

    return { success: true, data: items };
  } catch (error: unknown) {
    console.error("Error getRecoveryClientsAction:", error);
    return {
      success: false,
      error:
        (error instanceof Error ? error.message : "Unknown error") ||
        "Грешка при зареждане на клиенти.",
    };
  }
}

export async function deleteRecoveryPackageAction(
  _idToken: string,
  packageId: string
) {
  try {
    const user = await ensureAdminFromSession();
    const adminDb = getAdminDb();
    await adminDb.collection("client_packages").doc(packageId).delete();

    await logAuditEvent({
      action: "delete_recovery_package",
      targetCollection: "client_packages",
      targetId: packageId,
      siteId: "recoveryzone",
      details: `Изтрит клиентски пакет (${packageId})`,
      userId: user.uid,
      userEmail: user.email || undefined,
    }).catch(() => {});

    return { success: true };
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

export async function updateRecoveryClientCommunicationAction(
  clientId: string,
  data: {
    communicationStatus: string;
    notes?: string;
    lastContactAt?: string;
    lastContactType?: "phone" | "email";
  }
) {
  try {
    const user = await ensureAdminFromSession();
    const adminDb = getAdminDb();
    await adminDb
      .collection("clients")
      .doc(clientId)
      .update({
        ...data,
        updatedAt: new Date().toISOString(),
      });

    await logAuditEvent({
      action: "update_recovery_client_communication",
      targetCollection: "clients",
      targetId: clientId,
      siteId: "recoveryzone",
      details: `Обновен комуникационен статус на клиент (${data.communicationStatus})`,
      userId: user.uid,
      userEmail: user.email || undefined,
    }).catch(() => {});

    return { success: true };
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}
