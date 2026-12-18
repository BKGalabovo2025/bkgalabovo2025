"use server";
import "server-only";

import * as admin from "firebase-admin";
import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";

import { parseActionInput, siteIdSchema } from "@/lib/actions/zod-helpers";
import { logAuditEvent } from "@/lib/audit-logger";
import { ensureAdminFromSession, ensureAdminWithSite } from "@/lib/auth-utils";
import { getAdminDb } from "@/lib/firebase-admin";
import { serverCache } from "@/lib/server-cache";
import { GeneralService, GeneralServiceEvent, Sale } from "@/types";

const CreateGeneralServiceSchema = z
  .object({
    name: z.string().trim().min(1).max(150),
    siteId: siteIdSchema,
    price: z.number().min(0).optional(),
  })
  .passthrough();

function snapToData<T>(
  doc: admin.firestore.DocumentSnapshot | admin.firestore.QueryDocumentSnapshot
): T | null {
  if (!doc.exists) return null;
  const data = doc.data();
  if (!data) return null;

  const convertTimestamps = (val: unknown): unknown => {
    if (!val) return val;
    if (typeof (val as { toDate?: unknown }).toDate === "function") {
      return (val as admin.firestore.Timestamp).toDate().toISOString();
    }
    if (val instanceof admin.firestore.Timestamp) {
      return val.toDate().toISOString();
    }
    if (Array.isArray(val)) {
      return val.map(convertTimestamps);
    }
    if (typeof val === "object") {
      const copy: Record<string, unknown> = {};
      for (const key of Object.keys(val)) {
        copy[key] = convertTimestamps((val as Record<string, unknown>)[key]);
      }
      return copy;
    }
    return val;
  };

  return {
    id: doc.id,
    ...(convertTimestamps(data) as Record<string, unknown>),
  } as T;
}

export async function getGeneralServicesServerAction(activeBranch: string) {
  try {
    const user = await ensureAdminWithSite(
      undefined,
      activeBranch || "bkgalabovo"
    );
    if (!user) {
      throw new Error("Неоторизиран достъп.");
    }

    const adminDb = getAdminDb();
    let query: admin.firestore.Query = adminDb.collection(
      "clubGeneralServices"
    );

    if (activeBranch && activeBranch !== "bkgalabovo") {
      query = query.where("siteId", "==", activeBranch);
    }

    const snapshot = await query.get();
    let services = snapshot.docs
      .map((doc) => snapToData<GeneralService>(doc))
      .filter((s): s is GeneralService => s !== null);

    if (activeBranch === "bkgalabovo") {
      services = services.filter((s) => !s.siteId || s.siteId === "bkgalabovo");
    }

    services.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return { success: true, data: services };
  } catch (error: unknown) {
    console.error("Error getGeneralServicesServerAction:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Грешка при зареждане.",
    };
  }
}

export async function createGeneralServiceAction(
  data: Omit<GeneralService, "id" | "createdAt" | "updatedAt" | "createdBy">
) {
  try {
    const user = await ensureAdminWithSite(
      undefined,
      data.siteId || "bkgalabovo"
    );
    const parsed = parseActionInput(CreateGeneralServiceSchema, data);
    if (!parsed.ok) {
      return { success: false, error: parsed.error };
    }

    const adminDb = getAdminDb();
    const now = new Date().toISOString();

    const serviceData = {
      ...data,
      createdAt: now,
      updatedAt: now,
      createdBy: { userId: user.uid, userName: user.email || "Unknown" },
    };

    const docRef = await adminDb
      .collection("clubGeneralServices")
      .add(serviceData);

    const event: Omit<GeneralServiceEvent, "id"> = {
      siteId: data.siteId,
      serviceId: docRef.id,
      serviceName: data.name,
      createdAt: now,
      type: "create",
      userId: user.uid,
      userName: user.email || "Unknown",
    };
    await adminDb.collection("generalServiceHistory").add(event);

    await logAuditEvent({
      action: "create_general_service",
      targetCollection: "clubGeneralServices",
      targetId: docRef.id,
      siteId: data.siteId,
      details: `Създадена обща услуга "${data.name}"`,
      userId: user.uid,
      userEmail: user.email || undefined,
    }).catch(() => {});

    serverCache.invalidate("catalog:clubGeneralServices");
    revalidatePath("/club/catalog");
    revalidateTag("catalog", "max");

    return { success: true, data: { id: docRef.id, ...serviceData } };
  } catch (error: unknown) {
    console.error("Error createGeneralServiceAction:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Грешка при създаване.",
    };
  }
}

export async function updateGeneralServiceAction(
  id: string,
  data: Partial<GeneralService>
) {
  try {
    await ensureAdminFromSession();
    const adminDb = getAdminDb();
    const now = new Date().toISOString();

    const docRef = adminDb.collection("clubGeneralServices").doc(id);
    const docSnap = await docRef.get();

    if (!docSnap.exists) {
      throw new Error("Услугата не е намерена.");
    }

    const oldData = docSnap.data() as GeneralService;
    const user = await ensureAdminWithSite(
      undefined,
      oldData.siteId || "bkgalabovo"
    );

    const updateData = {
      ...data,
      description: data.description || "",
      updatedAt: now,
      updatedBy: { userId: user.uid, userName: user.email || "Unknown" },
    };

    await docRef.update(updateData);

    const event: Omit<GeneralServiceEvent, "id"> = {
      siteId: oldData.siteId || "bkgalabovo",
      serviceId: id,
      serviceName: data.name || oldData.name,
      createdAt: now,
      type: "update",
      userId: user.uid,
      userName: user.email || "Unknown",
      oldPrice: oldData.price,
      newPrice: data.price !== undefined ? data.price : oldData.price,
    };
    await adminDb.collection("generalServiceHistory").add(event);

    await logAuditEvent({
      action: "update_general_service",
      targetCollection: "clubGeneralServices",
      targetId: id,
      siteId: oldData.siteId || "bkgalabovo",
      details: `Обновена обща услуга "${data.name || oldData.name}"`,
      userId: user.uid,
      userEmail: user.email || undefined,
    }).catch(() => {});

    serverCache.invalidate("catalog:clubGeneralServices");
    revalidatePath("/club/catalog");
    revalidateTag("catalog", "max");

    return { success: true };
  } catch (error: unknown) {
    console.error("Error updateGeneralServiceAction:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Грешка при редакция.",
    };
  }
}

export async function deleteGeneralServiceAction(id: string) {
  try {
    await ensureAdminFromSession();
    const adminDb = getAdminDb();
    const now = new Date().toISOString();

    const docRef = adminDb.collection("clubGeneralServices").doc(id);
    const docSnap = await docRef.get();

    if (!docSnap.exists) {
      throw new Error("Услугата не е намерена.");
    }

    const oldData = docSnap.data() as GeneralService;
    const user = await ensureAdminWithSite(
      undefined,
      oldData.siteId || "bkgalabovo"
    );

    await docRef.delete();

    const event: Omit<GeneralServiceEvent, "id"> = {
      siteId: oldData.siteId || "bkgalabovo",
      serviceId: id,
      serviceName: oldData.name,
      createdAt: now,
      type: "delete",
      userId: user.uid,
      userName: user.email || "Unknown",
    };
    await adminDb.collection("generalServiceHistory").add(event);

    await logAuditEvent({
      action: "delete_general_service",
      targetCollection: "clubGeneralServices",
      targetId: id,
      siteId: oldData.siteId || "bkgalabovo",
      details: `Изтрита обща услуга "${oldData.name}"`,
      userId: user.uid,
      userEmail: user.email || undefined,
    }).catch(() => {});

    serverCache.invalidate("catalog:clubGeneralServices");
    revalidatePath("/club/catalog");
    revalidateTag("catalog", "max");

    return { success: true };
  } catch (error: unknown) {
    console.error("Error deleteGeneralServiceAction:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Грешка при изтриване.",
    };
  }
}

export async function getGeneralServiceHistoryAction(activeBranch: string) {
  try {
    const user = await ensureAdminWithSite(
      undefined,
      activeBranch || "bkgalabovo"
    );
    if (!user) throw new Error("Неоторизиран достъп.");

    const adminDb = getAdminDb();
    let query: admin.firestore.Query = adminDb.collection(
      "generalServiceHistory"
    );

    if (activeBranch && activeBranch !== "bkgalabovo") {
      query = query.where("siteId", "==", activeBranch);
    }

    const snapshot = await query.orderBy("createdAt", "desc").get();
    let history = snapshot.docs
      .map((doc) => snapToData<GeneralServiceEvent>(doc))
      .filter((item): item is GeneralServiceEvent => item !== null);

    if (activeBranch === "bkgalabovo") {
      history = history.filter(
        (item) => !item.siteId || item.siteId === "bkgalabovo"
      );
    }

    return { success: true, data: history };
  } catch (error: unknown) {
    console.error("Error getGeneralServiceHistoryAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при зареждане на история.",
    };
  }
}

export async function executeGeneralServiceSaleAction(
  saleData: Omit<Sale, "id">,
  serviceName: string,
  clientName?: string
) {
  try {
    const user = await ensureAdminWithSite(
      undefined,
      saleData.siteId || "bkgalabovo"
    );

    const adminDb = getAdminDb();
    const now = new Date().toISOString();

    const batch = adminDb.batch();

    // 1. Създаване на записа за продажба
    const saleRef = adminDb.collection("sales").doc();
    const newSale = {
      ...saleData,
      createdAt: now,
    };
    batch.set(saleRef, newSale);

    // 2. Създаване на събитие в историята на услугите
    const serviceId = saleData.items[0]?.productId;
    if (serviceId) {
      const eventRef = adminDb.collection("generalServiceHistory").doc();
      const historyEvent: Omit<GeneralServiceEvent, "id"> = {
        siteId: saleData.siteId || "bkgalabovo",
        serviceId: serviceId,
        serviceName: serviceName,
        createdAt: now,
        type: "sale",
        relatedSaleId: saleRef.id,
        userId: user.uid,
        userName: user.email || "Unknown",
        clientName: clientName || "Неизвестен клиент",
      };
      batch.set(eventRef, historyEvent);
    }

    await batch.commit();

    await logAuditEvent({
      action: "create_general_service_sale",
      targetCollection: "sales",
      targetId: saleRef.id,
      siteId: saleData.siteId || "bkgalabovo",
      details: `Продажба на услуга "${serviceName}" (${saleData.totalAmount ?? 0} EUR) за ${clientName || "клиент"}`,
      userId: user.uid,
      userEmail: user.email || undefined,
    }).catch(() => {});

    serverCache.invalidatePattern("sales:");
    serverCache.invalidatePattern("dashboard:");
    serverCache.invalidatePattern("parent-dashboard:");
    revalidatePath("/sales");
    revalidatePath("/dashboard");
    revalidatePath("/club/parents");
    revalidatePath("/accounting");

    return { success: true, saleId: saleRef.id };
  } catch (error: unknown) {
    console.error("Error executeGeneralServiceSaleAction:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Грешка при продажба.",
    };
  }
}

export async function deleteGeneralServiceSaleAction(saleId: string) {
  try {
    const adminDb = getAdminDb();
    const batch = adminDb.batch();

    // Изтриваме продажбата
    const saleRef = adminDb.collection("sales").doc(saleId);
    const saleSnap = await saleRef.get();
    const saleSiteId = (saleSnap.data()?.siteId as string) || "bkgalabovo";
    const user = await ensureAdminWithSite(undefined, saleSiteId);
    batch.delete(saleRef);

    // Изтриваме свързаното събитие в историята
    const historySnapshot = await adminDb
      .collection("generalServiceHistory")
      .where("relatedSaleId", "==", saleId)
      .get();

    historySnapshot.docs.forEach((doc) => {
      batch.delete(doc.ref);
    });

    await batch.commit();

    await logAuditEvent({
      action: "delete_general_service_sale",
      targetCollection: "sales",
      targetId: saleId,
      siteId: saleSiteId,
      details: `Изтрита продажба на обща услуга (${saleId})`,
      userId: user.uid,
      userEmail: user.email || undefined,
    }).catch(() => {});

    serverCache.invalidatePattern("sales:");
    serverCache.invalidatePattern("dashboard:");
    serverCache.invalidatePattern("parent-dashboard:");
    revalidatePath("/sales");
    revalidatePath("/dashboard");
    revalidatePath("/club/parents");
    revalidatePath("/accounting");

    return { success: true };
  } catch (error: unknown) {
    console.error("Error deleteGeneralServiceSaleAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при изтриване на продажба.",
    };
  }
}
