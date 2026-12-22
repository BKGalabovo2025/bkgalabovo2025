"use server";
import "server-only";

import * as admin from "firebase-admin";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { revalidatePath, revalidateTag } from "next/cache";

import { logAuditEvent } from "@/lib/audit-logger";
import {
  ensureAdmin,
  ensureAdminFromSession,
  ensureAdminWithSite,
} from "@/lib/auth-utils";
import { getCachedSalesForBranch } from "@/lib/db/sales";
import { writeWithFallback } from "@/lib/db-failover";
import { getAdminDb } from "@/lib/firebase-admin";
import { serverCache } from "@/lib/server-cache";
import { ClubService, Family, Member, Sale } from "@/types";
import { SaleSchema } from "@/types/sale.types";

export type SaleActionState = {
  errors?: { [key: string]: string[] | undefined };
  message?: string | null;
  success?: boolean;
  data?: unknown;
};

/**
 * Creates a new sale using Server Actions.
 * Handles inventory updates and logging in a transaction.
 */
export async function createSaleAction(
  idToken: string,
  saleData: Record<string, unknown>
): Promise<SaleActionState> {
  try {
    const targetSiteId = (saleData?.siteId as string) || undefined;
    const user = await ensureAdminWithSite(idToken, targetSiteId);

    // Validation
    const validatedFields = SaleSchema.omit({
      id: true,
      createdAt: true,
    }).safeParse(saleData);

    if (!validatedFields.success) {
      return {
        success: false,
        errors: validatedFields.error.flatten().fieldErrors,
        message: "Грешка при валидация на данните на продажбата.",
      };
    }

    const rawData = validatedFields.data;
    const computedTotal =
      rawData.items && rawData.items.length > 0
        ? Math.round(
            rawData.items.reduce(
              (sum, item) =>
                sum + (Number(item.price) || 0) * (Number(item.quantity) || 0),
              0
            ) * 100
          ) / 100
        : Math.round((Number(rawData.totalAmount) || 0) * 100) / 100;
    const data = { ...rawData, totalAmount: computedTotal };

    const newSaleId: string = await writeWithFallback(async (db) => {
      const newSaleRef = db.collection("sales").doc();
      await db.runTransaction(async (transaction) => {
        // 1. Perform all reads first (including receipt counter)
        const saleSiteId = data.siteId || "bkgalabovo";
        const saleYearStr = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Europe/Sofia",
          year: "numeric",
        }).format(new Date(data.saleDate));
        const receiptCounterRef = db
          .collection("document_counters")
          .doc(`receipts__${saleSiteId}__${saleYearStr}`);
        const receiptCounterSnap = await transaction.get(receiptCounterRef);
        const nextReceiptSeq =
          (receiptCounterSnap.exists
            ? Number(receiptCounterSnap.data()?.lastNumber || 0)
            : 0) + 1;
        const receiptPrefix = saleSiteId === "recoveryzone" ? "RZ" : "BKG";
        const receiptNumber = `${receiptPrefix}-${saleYearStr}-${String(nextReceiptSeq).padStart(4, "0")}`;

        const productUpdates = [];
        for (const item of data.items) {
          const productRef = db.collection("products").doc(item.productId);
          const productDoc = await transaction.get(productRef);

          if (productDoc.exists) {
            const productData = productDoc.data()!;
            const currentStock = productData.stock || 0;
            const newStock = currentStock - item.quantity;

            if (newStock < 0) {
              throw new Error(`Недостатъчна наличност за ${item.name}.`);
            }

            productUpdates.push({
              ref: productRef,
              stock: newStock,
              item,
            });
          }
        }

        // 2. Perform all writes next
        transaction.set(
          receiptCounterRef,
          {
            siteId: saleSiteId,
            year: Number(saleYearStr),
            lastNumber: nextReceiptSeq,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );

        // a. Create the Sale record
        transaction.set(newSaleRef, {
          ...data,
          receiptNumber,
          saleDate: Timestamp.fromDate(new Date(data.saleDate)),
          createdAt: FieldValue.serverTimestamp(),
          createdBy: { uid: user.uid, email: user.email },
        });

        // b. Update products stock and create inventory events
        for (const update of productUpdates) {
          transaction.update(update.ref, { stock: update.stock });

          const eventRef = db.collection("inventory_events").doc();
          transaction.set(eventRef, {
            id: eventRef.id,
            siteId: data.siteId || "bkgalabovo",
            productId: update.item.productId,
            productName: update.item.name,
            type: "sale",
            quantityChange: -update.item.quantity,
            createdAt: new Date().toISOString(),
            userId: user.uid,
            userName: user.displayName || user.email,
            relatedSaleId: newSaleRef.id,
            clientName: data.clientName || "Неизвестен клиент",
          });
        }

        // c. Update member's lastPaymentDate if sale is paid and not a guest sale
        if (
          data.isPaid &&
          data.memberId &&
          data.memberId !== "GUEST_EXTERNAL"
        ) {
          const memberRef = db.collection("members").doc(data.memberId);
          transaction.update(memberRef, {
            lastPaymentDate: new Date(data.saleDate).toISOString(),
          });
        }
      });
      return newSaleRef.id; // Възвръщаме ID за да може да се използва навън
    }, "createSaleAction");

    // Audit log
    await logAuditEvent({
      action: "create_sale",
      targetCollection: "sales",
      targetId: newSaleId,
      siteId: (data.siteId as string) || "bkgalabovo",
      details: `Регистрирана продажба № ${newSaleId} за ${data.totalAmount || 0} EUR (${data.paymentMethod || "В брой"})`,
      userId: user.uid,
      userEmail: user.email || undefined,
      metadata: {
        totalAmount: data.totalAmount,
        paymentMethod: data.paymentMethod,
        clientName: data.clientName,
        itemsCount: data.items?.length || 0,
      },
    });

    revalidatePath("/sales");
    revalidatePath("/inventory");
    revalidatePath("/dashboard");
    revalidatePath("/club/parents");
    revalidatePath("/club/catalog");
    revalidateTag("catalog", "max");
    serverCache.invalidate("catalog:products");
    serverCache.invalidatePattern("sales:");
    serverCache.invalidatePattern("dashboard:");
    serverCache.invalidatePattern("parent-dashboard:");

    return {
      success: true,
      message: "Продажбата бе регистрирана успешно.",
      data: { id: newSaleId },
    };
  } catch (error: unknown) {
    console.error("createSaleAction Error:", error);
    return {
      success: false,
      message: `Сървърна грешка: ${error instanceof Error ? error.message : "Неизвестна грешка"}`,
    };
  }
}

/**
 * Updates an existing sale.
 */
async function recalculateMembersLastPaymentDate(
  adminDb: FirebaseFirestore.Firestore,
  memberIds: string[]
) {
  const uniqueIds = Array.from(
    new Set(memberIds.filter((id) => id && id !== "GUEST_EXTERNAL"))
  );
  for (const mId of uniqueIds) {
    try {
      const latestPaidSnap = await adminDb
        .collection("sales")
        .where("memberId", "==", mId)
        .where("status", "==", "completed")
        .orderBy("saleDate", "desc")
        .limit(10)
        .get();
      const latestPaidDoc = latestPaidSnap.docs.find(
        (d) => d.data().isPaid === true
      );
      const memberRef = adminDb.collection("members").doc(mId);
      if (latestPaidDoc) {
        const rawSaleDate = latestPaidDoc.data().saleDate;
        const isoDate =
          typeof rawSaleDate?.toDate === "function"
            ? rawSaleDate.toDate().toISOString()
            : typeof rawSaleDate === "string"
              ? rawSaleDate
              : new Date().toISOString();
        await memberRef.update({ lastPaymentDate: isoDate });
      } else {
        await memberRef.update({ lastPaymentDate: FieldValue.delete() });
      }
    } catch (err) {
      console.warn(
        `[sales] Failed to recalculate lastPaymentDate for member ${mId}:`,
        err
      );
    }
  }
}

export async function updateSaleAction(
  id: string,
  idToken: string,
  saleData: Record<string, unknown>
): Promise<SaleActionState> {
  try {
    const user = await ensureAdmin(idToken);
    const adminDb = getAdminDb();

    const saleRef = adminDb.collection("sales").doc(id);
    const existingSaleSnap = await saleRef.get();
    if (!existingSaleSnap.exists) {
      return {
        success: false,
        message: "Продажбата не бе намерена.",
      };
    }

    const existingSale = existingSaleSnap.data();
    const targetSite = (saleData?.siteId as string) || existingSale?.siteId;
    const allowedSites = (user as { allowedSites?: string[] }).allowedSites;
    if (
      targetSite &&
      allowedSites &&
      allowedSites.length > 0 &&
      !allowedSites.includes(targetSite)
    ) {
      return {
        success: false,
        message: "Нямате достъп до този клон.",
      };
    }

    const validatedFields = SaleSchema.omit({
      id: true,
      createdAt: true,
    })
      .partial()
      .safeParse(saleData);

    if (!validatedFields.success) {
      return {
        success: false,
        errors: validatedFields.error.flatten().fieldErrors,
        message: "Грешка при валидация на данните.",
      };
    }

    const rawData = validatedFields.data;
    const data: Record<string, unknown> = { ...rawData };
    if (rawData.items && rawData.items.length > 0) {
      data.totalAmount =
        Math.round(
          rawData.items.reduce(
            (sum, item) =>
              sum + (Number(item.price) || 0) * (Number(item.quantity) || 0),
            0
          ) * 100
        ) / 100;
    } else if (rawData.totalAmount !== undefined) {
      data.totalAmount =
        Math.round((Number(rawData.totalAmount) || 0) * 100) / 100;
    }

    const dataToUpdate: Record<string, unknown> = { ...data };
    if (rawData.saleDate) {
      dataToUpdate.saleDate = Timestamp.fromDate(new Date(rawData.saleDate));
    }
    dataToUpdate.updatedAt = FieldValue.serverTimestamp();

    // Reconcile product stock atomically when sale items are modified
    const hasItemsUpdate = Array.isArray(data.items);
    if (hasItemsUpdate) {
      await adminDb.runTransaction(async (transaction) => {
        const freshSaleSnap = await transaction.get(saleRef);
        if (!freshSaleSnap.exists) {
          throw new Error("Продажбата не бе намерена.");
        }

        const oldItems = (freshSaleSnap.data()?.items || []) as Array<{
          productId?: string;
          name?: string;
          quantity?: number;
        }>;
        const newItems = (data.items || []) as Array<{
          productId?: string;
          name?: string;
          quantity?: number;
        }>;

        const oldQtyByProduct = new Map<
          string,
          { qty: number; name: string }
        >();
        for (const item of oldItems) {
          if (!item.productId) continue;
          const prev = oldQtyByProduct.get(item.productId);
          oldQtyByProduct.set(item.productId, {
            qty: (prev?.qty || 0) + (item.quantity || 0),
            name: item.name || prev?.name || "",
          });
        }

        const newQtyByProduct = new Map<
          string,
          { qty: number; name: string }
        >();
        for (const item of newItems) {
          if (!item.productId) continue;
          const prev = newQtyByProduct.get(item.productId);
          newQtyByProduct.set(item.productId, {
            qty: (prev?.qty || 0) + (item.quantity || 0),
            name: item.name || prev?.name || "",
          });
        }

        const allProductIds = new Set<string>([
          ...oldQtyByProduct.keys(),
          ...newQtyByProduct.keys(),
        ]);

        const stockUpdates: Array<{
          ref: FirebaseFirestore.DocumentReference;
          newStock: number;
          delta: number;
          productId: string;
          productName: string;
        }> = [];

        for (const productId of allProductIds) {
          const oldEntry = oldQtyByProduct.get(productId);
          const newEntry = newQtyByProduct.get(productId);
          const delta = (newEntry?.qty || 0) - (oldEntry?.qty || 0);
          if (delta === 0) continue;

          const productRef = adminDb.collection("products").doc(productId);
          const productDoc = await transaction.get(productRef);
          if (!productDoc.exists) continue;

          const productData = productDoc.data()!;
          const currentStock = Number(productData.stock) || 0;
          const newStock = currentStock - delta;
          const productName =
            newEntry?.name ||
            oldEntry?.name ||
            (productData.name as string) ||
            productId;

          if (newStock < 0) {
            throw new Error(`Недостатъчна наличност за ${productName}.`);
          }

          stockUpdates.push({
            ref: productRef,
            newStock,
            delta,
            productId,
            productName,
          });
        }

        transaction.update(saleRef, dataToUpdate);

        for (const upd of stockUpdates) {
          transaction.update(upd.ref, { stock: upd.newStock });
          const eventRef = adminDb.collection("inventory_events").doc();
          transaction.set(eventRef, {
            id: eventRef.id,
            siteId:
              (freshSaleSnap.data()?.siteId as string | undefined) ||
              "bkgalabovo",
            productId: upd.productId,
            productName: upd.productName,
            type: "correction",
            quantityChange: -upd.delta,
            createdAt: new Date().toISOString(),
            userId: user.uid,
            userName: user.displayName || user.email,
            relatedSaleId: id,
            notes: `Корекция при редакция на продажба № ${id}`,
          });
        }
      });
    } else {
      await saleRef.update(dataToUpdate);
    }

    // If payment status changed to PAID, update attendances
    if (dataToUpdate.isPaid && existingSale && !existingSale.isPaid) {
      const paidEventIds: string[] = existingSale.paidEventIds || [];
      const targetMemberIds: string[] =
        existingSale.memberIdsForAttendance ||
        (existingSale.memberIdForAttendance
          ? [existingSale.memberIdForAttendance]
          : existingSale.memberId
            ? [existingSale.memberId]
            : []);

      const paymentType: "subscription" | "individual" =
        existingSale.paymentMode === "subscription"
          ? "subscription"
          : "individual";

      if (paidEventIds.length > 0 && targetMemberIds.length > 0) {
        const chunkSize = 100;
        for (let i = 0; i < paidEventIds.length; i += chunkSize) {
          const chunk = paidEventIds.slice(i, i + chunkSize);
          const eventRefs = chunk.map((id) =>
            adminDb.collection("events").doc(id)
          );
          const eventSnaps = await adminDb.getAll(...eventRefs);
          const attendanceBatch = adminDb.batch();
          const nowIso = new Date().toISOString();

          for (const eventSnap of eventSnaps) {
            if (!eventSnap.exists) continue;
            const eventData = eventSnap.data();
            const attendees: any[] = eventData?.attendees || [];

            const updatedAttendees = attendees.map((attendee: any) => {
              if (targetMemberIds.includes(attendee.memberId)) {
                return {
                  ...attendee,
                  paymentStatus: "paid",
                  paymentType: paymentType,
                  paymentDate: nowIso,
                  saleId: saleRef.id,
                };
              }
              return attendee;
            });

            attendanceBatch.update(eventSnap.ref, {
              attendees: updatedAttendees,
            });
          }

          await attendanceBatch.commit();
        }
      }

      // Update lastPaymentDate in a single batch
      const validMemberIds = targetMemberIds.filter(
        (tId) => tId !== "GUEST_EXTERNAL"
      );
      if (validMemberIds.length > 0) {
        const mRefs = validMemberIds.map((tId) =>
          adminDb.collection("members").doc(tId)
        );
        const mSnaps = await adminDb.getAll(...mRefs);
        const memberBatch = adminDb.batch();
        const paymentIso = new Date(
          (dataToUpdate.saleDate as any)?.toDate() || new Date()
        ).toISOString();
        let hasUpdates = false;
        for (const mSnap of mSnaps) {
          if (mSnap.exists) {
            memberBatch.update(mSnap.ref, { lastPaymentDate: paymentIso });
            hasUpdates = true;
          }
        }
        if (hasUpdates) {
          await memberBatch.commit();
        }
      }
    } else if (!dataToUpdate.isPaid && existingSale && existingSale.isPaid) {
      // If payment status changed to UNPAID, revert attendances
      const paidEventIds: string[] = existingSale.paidEventIds || [];
      const targetMemberIds: string[] =
        existingSale.memberIdsForAttendance ||
        (existingSale.memberIdForAttendance
          ? [existingSale.memberIdForAttendance]
          : existingSale.memberId
            ? [existingSale.memberId]
            : []);

      if (paidEventIds.length > 0 && targetMemberIds.length > 0) {
        const chunkSize = 100;
        for (let i = 0; i < paidEventIds.length; i += chunkSize) {
          const chunk = paidEventIds.slice(i, i + chunkSize);
          const attendanceBatch = adminDb.batch();

          for (const eventId of chunk) {
            const eventRef = adminDb.collection("events").doc(eventId);
            const eventSnap = await eventRef.get();

            if (!eventSnap.exists) continue;

            const eventData = eventSnap.data();
            const attendees: any[] = eventData?.attendees || [];

            const updatedAttendees = attendees.map((attendee: any) => {
              if (
                targetMemberIds.includes(attendee.memberId) &&
                attendee.saleId === saleRef.id
              ) {
                const rest = { ...attendee };
                delete rest.paymentStatus;
                delete rest.paymentType;
                delete rest.paymentDate;
                delete rest.saleId;
                return rest;
              }
              return attendee;
            });

            attendanceBatch.update(eventRef, { attendees: updatedAttendees });
          }

          await attendanceBatch.commit();
        }
      }

      if (targetMemberIds.length > 0) {
        await recalculateMembersLastPaymentDate(adminDb, targetMemberIds);
      }
    }

    await logAuditEvent({
      action: "update_sale",
      targetCollection: "sales",
      targetId: id,
      siteId: (existingSale?.siteId as string) || "bkgalabovo",
      details: `Редактирана продажба № ${id}: статус ${dataToUpdate.status || existingSale?.status}, платена: ${Boolean(dataToUpdate.isPaid)}, сума: ${dataToUpdate.totalAmount ?? existingSale?.totalAmount ?? 0} EUR`,
      userId: user.uid,
      userEmail: user.email || undefined,
      metadata: {
        previousAmount: existingSale?.totalAmount,
        newAmount: dataToUpdate.totalAmount,
        previousIsPaid: existingSale?.isPaid,
        newIsPaid: dataToUpdate.isPaid,
      },
    });

    revalidatePath("/sales");
    revalidatePath(`/sales/${id}`);
    revalidatePath("/club/parents");
    if (hasItemsUpdate) {
      revalidatePath("/catalogs/shop");
      revalidatePath("/reports");
      revalidatePath("/reports/restock");
      serverCache.invalidatePattern("products:");
      serverCache.invalidatePattern("catalog:products");
    }
    serverCache.invalidatePattern("sales:");
    serverCache.invalidatePattern("dashboard:");
    serverCache.invalidatePattern("parent-dashboard:");

    return {
      success: true,
      message: "Продажбата бе актуализирана успешно.",
    };
  } catch (error: unknown) {
    console.error("updateSaleAction Error:", error);
    return {
      success: false,
      message:
        error instanceof Error &&
        error.message.startsWith("Недостатъчна наличност")
          ? error.message
          : "Грешка при актуализиране на продажбата.",
    };
  }
}

/**
 * Deletes a sale record.
 */
export async function deleteSaleAction(
  id: string,
  idToken: string
): Promise<SaleActionState> {
  try {
    const user = await ensureAdmin(idToken);
    const adminDb = getAdminDb();
    const saleRef = adminDb.collection("sales").doc(id);

    const preSnap = await saleRef.get();
    if (!preSnap.exists) {
      throw new Error("Продажбата не бе намерена.");
    }
    const preSaleData = preSnap.data()!;
    const targetSiteId =
      typeof preSaleData.siteId === "string" && preSaleData.siteId
        ? preSaleData.siteId
        : "bkgalabovo";
    try {
      await ensureAdminWithSite(idToken, targetSiteId);
    } catch {
      return {
        success: false,
        message: "Нямате достъп до този клон.",
      };
    }

    let deletedSaleData: Record<string, any> = {};

    await adminDb.runTransaction(async (transaction) => {
      // 1. Fetch the sale first (Read phase)
      const saleDoc = await transaction.get(saleRef);
      if (!saleDoc.exists) {
        throw new Error("Продажбата не бе намерена.");
      }
      const saleData = saleDoc.data()!;
      if (saleData.status === "cancelled") {
        throw new Error(
          "Продажбата вече е анулирана и не може да бъде изтрита повторно."
        );
      }
      deletedSaleData = saleData;
      const items = saleData.items || [];

      // 2. Fetch all products to restore their stock (Read phase)
      const productUpdates = [];
      for (const item of items) {
        if (!item.productId) continue;
        const productRef = adminDb.collection("products").doc(item.productId);
        const productDoc = await transaction.get(productRef);

        if (productDoc.exists) {
          const productData = productDoc.data()!;
          const currentStock = productData.stock || 0;
          const newStock = currentStock + (item.quantity || 0);

          productUpdates.push({
            ref: productRef,
            stock: newStock,
            item,
          });
        }
      }

      // 3. Perform writes (Write phase)
      // a. Soft-void paid sales (preserving receiptNumber & financial trail) or delete unpaid drafts
      if (saleData.isPaid === true) {
        transaction.update(saleRef, {
          status: "cancelled",
          isPaid: false,
          voidedAt: new Date().toISOString(),
          voidedBy: {
            uid: user.uid,
            email: user.email || null,
          },
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        transaction.delete(saleRef);
      }

      // b. Update stock and write inventory correction events
      for (const update of productUpdates) {
        transaction.update(update.ref, { stock: update.stock });

        const eventRef = adminDb.collection("inventory_events").doc();
        transaction.set(eventRef, {
          id: eventRef.id,
          siteId: saleData?.siteId || "bkgalabovo",
          productId: update.item.productId,
          productName: update.item.name,
          type: "correction",
          quantityChange: update.item.quantity || 0,
          createdAt: new Date().toISOString(),
          userId: user.uid,
          userName: user.displayName || user.email,
          notes: `Анулирана продажба № ${id}`,
        });
      }
    });

    // 4. Revert attendance payment status if any events were linked to this sale
    // We do this outside the main transaction to avoid transaction limits if there are many events
    const paidEventIds: string[] = deletedSaleData.paidEventIds || [];
    const targetMemberIds: string[] =
      deletedSaleData.memberIdsForAttendance ||
      (deletedSaleData.memberIdForAttendance
        ? [deletedSaleData.memberIdForAttendance]
        : deletedSaleData.memberId
          ? [deletedSaleData.memberId]
          : []);

    if (paidEventIds.length > 0 && targetMemberIds.length > 0) {
      const chunkSize = 100;
      for (let i = 0; i < paidEventIds.length; i += chunkSize) {
        const chunk = paidEventIds.slice(i, i + chunkSize);
        const attendanceBatch = adminDb.batch();

        for (const eventId of chunk) {
          const eventRef = adminDb.collection("events").doc(eventId);
          const eventSnap = await eventRef.get();

          if (!eventSnap.exists) continue;

          const eventData = eventSnap.data();
          const attendees: any[] = eventData?.attendees || [];

          const updatedAttendees = attendees.map((att: any) => {
            if (targetMemberIds.includes(att.memberId) && att.saleId === id) {
              return {
                ...att,
                paymentStatus: "unpaid",
                paymentType: null,
                paymentDate: null,
                saleId: null,
              };
            }
            return att;
          });

          attendanceBatch.update(eventRef, { attendees: updatedAttendees });
        }

        await attendanceBatch.commit();
      }
    }

    // 5. If this is a general or recovery service sale, unlink associated reservations and packages (do not delete them)
    if (
      deletedSaleData.type === "general_service" ||
      deletedSaleData.type === "recovery_service" ||
      deletedSaleData.reservationId
    ) {
      const reservationId = deletedSaleData.reservationId;

      const reservationsSnapshot = await adminDb
        .collection("reservations")
        .where("saleId", "==", id)
        .get();

      const packagesSnapshot = await adminDb
        .collection("client_packages")
        .where("saleId", "==", id)
        .get();

      const generalBatch = adminDb.batch();
      const resIds: string[] = [];

      reservationsSnapshot.docs.forEach((doc: any) => {
        generalBatch.update(doc.ref, {
          status: "unpaid",
          paymentStatus: "unpaid",
          saleId: null,
        });
        resIds.push(doc.id);
      });

      if (reservationId && !resIds.includes(reservationId)) {
        const directResRef = adminDb
          .collection("reservations")
          .doc(reservationId);
        const directResSnap = await directResRef.get();
        if (directResSnap.exists) {
          generalBatch.update(directResRef, {
            status: "unpaid",
            paymentStatus: "unpaid",
            saleId: null,
          });
        }
      }

      packagesSnapshot.docs.forEach((doc: any) => {
        generalBatch.update(doc.ref, { saleId: null });
      });

      await generalBatch.commit();
    }

    // 6. Delete associated service history events
    const historyBatch = adminDb.batch();

    const serviceHistorySnapshot = await adminDb
      .collection("serviceHistory")
      .where("relatedSaleId", "==", id)
      .get();
    serviceHistorySnapshot.docs.forEach((doc: any) => {
      historyBatch.delete(doc.ref);
    });

    const generalServiceHistorySnapshot = await adminDb
      .collection("generalServiceHistory")
      .where("relatedSaleId", "==", id)
      .get();
    generalServiceHistorySnapshot.docs.forEach((doc: any) => {
      historyBatch.delete(doc.ref);
    });

    await historyBatch.commit();

    // 7. Recalculate lastPaymentDate for affected member(s) if deleted sale was paid
    if (deletedSaleData.isPaid) {
      const affectedMemberIds: string[] = [
        ...(Array.isArray(deletedSaleData.memberIdsForAttendance)
          ? deletedSaleData.memberIdsForAttendance
          : []),
        ...(deletedSaleData.memberId ? [deletedSaleData.memberId] : []),
        ...(deletedSaleData.memberIdForAttendance
          ? [deletedSaleData.memberIdForAttendance]
          : []),
      ];
      await recalculateMembersLastPaymentDate(adminDb, affectedMemberIds);
    }

    // Audit log
    await logAuditEvent({
      action: "delete_sale",
      targetCollection: "sales",
      targetId: id,
      siteId: (deletedSaleData?.siteId as string) || "bkgalabovo",
      details: `Анулирана/изтрита продажба № ${id} за ${deletedSaleData?.totalAmount || 0} EUR`,
      userId: user.uid,
      userEmail: user.email || undefined,
      metadata: {
        totalAmount: deletedSaleData?.totalAmount,
        clientName: deletedSaleData?.clientName,
      },
    });

    revalidatePath("/sales");
    revalidatePath("/inventory");
    revalidatePath("/dashboard");
    revalidatePath("/club/parents");
    revalidatePath("/club/catalog");
    revalidateTag("catalog", "max");
    serverCache.invalidate("catalog:products");
    serverCache.invalidatePattern("sales:");
    serverCache.invalidatePattern("dashboard:");
    serverCache.invalidatePattern("parent-dashboard:");

    return {
      success: true,
      message:
        "Продажбата бе изтрита успешно, а наличностите в магазина бяха възстановени.",
    };
  } catch (error: unknown) {
    console.error("deleteSaleAction Error:", error);
    return {
      success: false,
      message: `Грешка при изтриване на продажбата: ${error instanceof Error ? error.message : "Неизвестна грешка"}`,
    };
  }
}

// Помощна функция за преобразуване на Firestore документи с конвертиране на Timestamps в ISO низове
function snapToData<T>(
  doc: admin.firestore.DocumentSnapshot | admin.firestore.QueryDocumentSnapshot
): T | null {
  if (!doc.exists) return null;
  const data = doc.data();
  if (!data) return null;

  const convertTimestamps = (val: any): any => {
    if (!val) return val;
    if (typeof val.toDate === "function") {
      return val.toDate().toISOString();
    }
    if (val instanceof admin.firestore.Timestamp) {
      return val.toDate().toISOString();
    }
    if (Array.isArray(val)) {
      return val.map(convertTimestamps);
    }
    if (typeof val === "object") {
      const copy: any = {};
      for (const key of Object.keys(val)) {
        copy[key] = convertTimestamps(val[key]);
      }
      return copy;
    }
    return val;
  };

  return {
    id: doc.id,
    ...convertTimestamps(data),
  } as T;
}

/**
 * Извлича всички продажби на сървъра.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function getInventorySalesServerAction(activeBranch: string) {
  try {
    const user = await ensureAdminFromSession();
    if (!user) {
      throw new Error("Неоторизиран достъп.");
    }

    const sales = await getCachedSalesForBranch(activeBranch);

    return {
      success: true,
      data: sales,
    };
  } catch (error: unknown) {
    console.error("Error getInventorySalesServerAction:", error);
    return {
      success: false,
      error:
        (error instanceof Error ? error.message : "Unknown error") ||
        "Грешка при извличане на продажбите.",
    };
  }
}

/**
 * Извлича пълните детайли по разписка на сървъра.
 */

export async function getReceiptDetailsServerAction(saleId: string) {
  try {
    const user = await ensureAdminFromSession();
    if (!user) {
      throw new Error("Неоторизиран достъп.");
    }

    const adminDb = getAdminDb();
    const saleSnap = await adminDb.collection("sales").doc(saleId).get();

    if (!saleSnap.exists) {
      return {
        success: false,
        error: "Продажбата не е намерена.",
      };
    }

    const sale = snapToData<Sale>(saleSnap);
    if (!sale) {
      console.error("Sale data is incomplete:", sale);
      return {
        success: false,
        error: "Непълни данни за продажбата.",
      };
    }

    await ensureAdminWithSite(undefined, sale.siteId || "bkgalabovo");

    const isGuest = sale.memberId === "GUEST_EXTERNAL";
    const isWalkIn = !sale.memberId || sale.memberId === "Walk-in Customer";
    const shouldFetchMember = !isGuest && !isWalkIn && sale.memberId;

    // Паралелно извличане на основните свързани документи
    const memberSnap = shouldFetchMember
      ? await adminDb.collection("members").doc(sale.memberId).get()
      : null;

    let member =
      memberSnap && memberSnap.exists ? snapToData<Member>(memberSnap) : null;

    if (!member) {
      if (sale.memberId === "GUEST_EXTERNAL") {
        member = {
          id: "GUEST_EXTERNAL",
          firstName: "Външен",
          lastName: "гост",
          email: "",
          phone: "",
          status: "active",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          siteId: sale.siteId || "bkgalabovo",
        } as unknown as Member;
      } else {
        member = {
          id: sale.memberId || "Walk-in Customer",
          firstName: "Външен",
          lastName: "клиент",
          email: "",
          phone: "",
          status: "active",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          siteId: sale.siteId || "bkgalabovo",
        } as unknown as Member;
      }
    }

    // Извличане на свързана услуга (ако е необходимо)
    const service: ClubService | null = null;

    // Извличане на свързано лице (родител/дете)
    let relatedMember: Member | null = null;
    if (member.relatedMemberId) {
      const relatedSnap = await adminDb
        .collection("members")
        .doc(member.relatedMemberId)
        .get();
      relatedMember = snapToData<Member>(relatedSnap);
    }

    // Извличане на семейство и други членове на семейството
    let family: Family | null = null;
    const familyMembers: Member[] = [];

    const familyQuerySnapshot = await adminDb
      .collection("families")
      .where("memberIds", "array-contains", sale.memberId)
      .limit(1)
      .get();

    if (!familyQuerySnapshot.empty) {
      const familyDoc = familyQuerySnapshot.docs[0];
      family = snapToData<Family>(familyDoc);

      if (family && family.memberIds && family.memberIds.length > 0) {
        const otherMemberIds = family.memberIds.filter(
          (id) => id !== sale.memberId
        );
        if (otherMemberIds.length > 0) {
          // Взимаме останалите членове на семейството с 1 batch getAll заявка
          const otherMemberRefs = otherMemberIds.map((id) =>
            adminDb.collection("members").doc(id)
          );
          const otherMembersSnaps = await adminDb.getAll(...otherMemberRefs);
          otherMembersSnaps.forEach((mSnap) => {
            const m = snapToData<Member>(mSnap);
            if (m) familyMembers.push(m);
          });
        }
      }
    }

    return {
      success: true,
      data: {
        sale,
        member,
        relatedMember,
        service,
        family,
        familyMembers,
      },
    };
  } catch (error: unknown) {
    console.error("Error getReceiptDetailsServerAction:", error);
    return {
      success: false,
      error:
        (error instanceof Error ? error.message : "Unknown error") ||
        "Грешка при извличане на детайлите за разписката.",
    };
  }
}

/**
 * Извлича продажбите за конкретен тип услуга.
 * Обединява getTrainingServiceSalesAction, getRecoveryServiceSalesAction и getGeneralServiceSalesAction.
 */
export async function getServiceSalesAction(
  serviceType: "training_service" | "recovery_service" | "general_service",
  activeBranch: string
) {
  try {
    const targetBranch = activeBranch || "bkgalabovo";
    const user = await ensureAdminWithSite(undefined, targetBranch);
    if (!user) throw new Error("Неоторизиран достъп.");

    const adminDb = getAdminDb();
    let query: admin.firestore.Query = adminDb
      .collection("sales")
      .where("type", "==", serviceType);

    if (targetBranch !== "bkgalabovo") {
      query = query.where("siteId", "==", targetBranch);
    }

    const snapshot = await query.get();
    const sales = snapshot.docs
      .map((doc) => snapToData<Sale>(doc))
      .filter(
        (s): s is Sale =>
          s !== null &&
          (targetBranch === "recoveryzone"
            ? s.siteId === "recoveryzone"
            : s.siteId !== "recoveryzone")
      )
      .sort(
        (a, b) =>
          new Date(b.saleDate).getTime() - new Date(a.saleDate).getTime()
      );

    return { success: true, data: sales };
  } catch (error: unknown) {
    console.error("Error getServiceSalesAction [%s]:", serviceType, error);
    return {
      success: false,
      error:
        (error instanceof Error ? error.message : "Unknown error") ||
        "Грешка при зареждане на продажби.",
    };
  }
}

export async function createCampFeeSaleAction(
  eventId: string,
  eventTitle: string,
  memberId: string,
  memberName: string,
  amount: number,
  feeTypeLabel: string
) {
  try {
    const user = await ensureAdminWithSite(undefined, "bkgalabovo");

    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        success: false,
        message: "Невалидна сума за лагерна такса.",
      };
    }
    const safeAmount = Math.round(amount * 100) / 100;

    const adminDb = getAdminDb();
    const now = new Date().toISOString();
    const saleYearStr = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Sofia",
      year: "numeric",
    }).format(new Date(now));

    const saleRef = adminDb.collection("sales").doc();
    const receiptCounterRef = adminDb
      .collection("document_counters")
      .doc(`receipts__bkgalabovo__${saleYearStr}`);

    let allocatedReceiptNumber = "";
    const newSale = {
      siteId: "bkgalabovo",
      memberId: memberId,
      clientName: memberName,
      saleDate: now,
      createdAt: now,
      type: "camp_fee",
      currency: "EUR",
      isPaid: true,
      paymentMethod: "В брой",
      status: "completed",
      totalAmount: safeAmount,
      items: [
        {
          id: `item-${Date.now()}`,
          productId: eventId,
          name: `${eventTitle} - ${feeTypeLabel}`,
          price: safeAmount,
          quantity: 1,
          total: safeAmount,
        },
      ],
      createdBy: { uid: user.uid, email: user.email },
    };

    await adminDb.runTransaction(async (transaction) => {
      const counterSnap = await transaction.get(receiptCounterRef);
      const nextReceiptSeq =
        (counterSnap.exists ? Number(counterSnap.data()?.lastNumber || 0) : 0) +
        1;
      allocatedReceiptNumber = `BKG-${saleYearStr}-${String(nextReceiptSeq).padStart(4, "0")}`;

      transaction.set(
        receiptCounterRef,
        {
          lastNumber: nextReceiptSeq,
          siteId: "bkgalabovo",
          year: Number(saleYearStr),
          updatedAt: now,
        },
        { merge: true }
      );
      transaction.set(saleRef, {
        ...newSale,
        receiptNumber: allocatedReceiptNumber,
      });
    });

    await logAuditEvent({
      action: "create_sale",
      targetCollection: "sales",
      targetId: saleRef.id,
      siteId: newSale.siteId || "bkgalabovo",
      details: `Регистрирана лагерна такса (продажба № ${allocatedReceiptNumber || saleRef.id}) за ${amount} EUR`,
      userId: user.uid,
      userEmail: user.email || undefined,
      metadata: {
        amount,
        type: "camp_fee",
        receiptNumber: allocatedReceiptNumber,
      },
    });

    revalidatePath("/sales");
    revalidatePath("/club/team");
    revalidatePath("/members");
    revalidatePath("/club/parents");
    serverCache.invalidatePattern("sales:");
    serverCache.invalidatePattern("parent-dashboard:");

    return { success: true, saleId: saleRef.id };
  } catch (error: unknown) {
    console.error("Error createCampFeeSaleAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при създаване на документ за лагер.",
    };
  }
}

/**
 * Извлича единична продажба по ID чрез сървърния Admin SDK с автоматичен failover към backup базата.
 */
export async function getSaleByIdAction(saleId: string): Promise<{
  success: boolean;
  data: Sale | null;
  error?: string;
}> {
  if (!saleId) {
    return { success: false, data: null, error: "Липсва ID на продажбата." };
  }

  try {
    await ensureAdminFromSession();
    const adminDb = getAdminDb();
    const saleSnap = await adminDb.collection("sales").doc(saleId).get();

    if (!saleSnap.exists) {
      return { success: false, data: null, error: "Продажбата не е намерена." };
    }

    const sale = snapToData<Sale>(saleSnap);
    if (sale) {
      await ensureAdminWithSite(undefined, sale.siteId || "bkgalabovo");
    }
    return { success: true, data: sale };
  } catch (err: unknown) {
    console.error("Error in getSaleByIdAction:", err);
    return {
      success: false,
      data: null,
      error:
        err instanceof Error
          ? err.message
          : "Грешка при извличане на продажбата.",
    };
  }
}
