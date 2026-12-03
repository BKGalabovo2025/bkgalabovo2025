"use server";
import "server-only";

import { render } from "@react-email/render";
import { format } from "date-fns";
import { bg } from "date-fns/locale";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import nodemailer from "nodemailer";
import * as React from "react";
import { z } from "zod";

import { DonationReceiptEmail } from "@/components/emails/donation-receipt-email";
import { clubInfo } from "@/config/club";
import { logAuditEvent } from "@/lib/audit-logger";
import {
  ensureAdmin,
  ensureAdminWithSite,
  getAuthUser,
} from "@/lib/auth-utils";
import { formatPrice } from "@/lib/currency";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { getAdminDb } from "@/lib/firebase-admin";
import { serverCache } from "@/lib/server-cache";

const reservationSchema = z
  .object({
    clientName: z.string().min(2),
    clientPhone: z.string().min(9),
    clientEmail: z.string().email().optional().or(z.literal("")),
    courtId: z.number().min(1).max(6).optional(),
    startTime: z.string(), // ISO string
    endTime: z.string(), // ISO string
    totalPrice: z.number().min(0, "Цената не може да бъде отрицателна."),
    currency: z.string().default("EUR"),
    status: z.string().default("unpaid"),
    siteId: z.string(),
    memberId: z.string().optional(),
    paymentMethod: z.string().optional(),
    serviceId: z.string().optional(),
    serviceName: z.string().optional(),
    selectedZone: z.string().optional(),
    usedResources: z.any().optional(),
    isExclusive: z.boolean().optional(),
    bufferAfter: z.number().min(0).optional(),
    price: z.number().min(0).optional(),
    finalPrice: z.number().min(0).optional(),
    client2Name: z.string().optional(),
    client2Phone: z.string().optional(),
    client2Zone: z.string().optional(),
    client2Id: z.string().optional(),
  })
  .refine(
    (d) => new Date(d.startTime).getTime() < new Date(d.endTime).getTime(),
    { message: "Крайният час трябва да е след началния час." }
  );

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof (val as { toMillis?: () => number }).toMillis === "function") {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof (val as { toDate?: () => Date }).toDate === "function") {
    return (val as { toDate: () => Date }).toDate().getTime();
  }
  const t = new Date(val as string | number | Date).getTime();
  return Number.isNaN(t) ? 0 : t;
}

const blockedSlotSchema = z.object({
  title: z.string().min(3),
  startTime: z.string(), // ISO string
  endTime: z.string(), // ISO string
  courtIds: z.array(z.number()),
  siteId: z.string(),
});

function getProductNameForReservation(
  courtId: number | undefined,
  reservation: any
): string {
  let productName = courtId
    ? `Наем на Корт № ${courtId}`
    : `Възстановяване: ${reservation.serviceName || "Услуга"}`;

  if (!courtId && (reservation.selectedZone || reservation.client2Zone)) {
    const parts = [];
    if (reservation.clientName && reservation.selectedZone) {
      parts.push(`${reservation.clientName} - ${reservation.selectedZone}`);
    } else if (reservation.selectedZone) {
      parts.push(reservation.selectedZone);
    }

    if (reservation.client2Name && reservation.client2Zone) {
      parts.push(`${reservation.client2Name} - ${reservation.client2Zone}`);
    } else if (reservation.client2Zone) {
      parts.push(reservation.client2Zone);
    }

    if (parts.length > 0) {
      productName += ` (${parts.join(" / ")})`;
    }
  }

  return productName;
}

async function createSaleForReservation(
  db: any,
  user: any,
  reservationId: string,
  reservation: any,
  paymentMethod?: string,
  tx?: FirebaseFirestore.Transaction
) {
  const saleRef = db.collection("sales").doc();
  const totalPrice = reservation.totalPrice ?? reservation.price ?? 0;

  const startTime =
    reservation.startTime instanceof Timestamp
      ? reservation.startTime.toDate()
      : new Date(reservation.startTime);
  const endTime =
    reservation.endTime instanceof Timestamp
      ? reservation.endTime.toDate()
      : new Date(reservation.endTime);

  const durationHours =
    (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60);
  const quantity = Math.max(1, Math.round(durationHours));
  const roundedTotal = Math.round((Number(totalPrice) || 0) * 100) / 100;
  const unitPrice = Math.round((roundedTotal / quantity) * 100) / 100;

  const courtId = reservation.courtId;
  const productName = getProductNameForReservation(courtId, reservation);

  const saleSiteId = reservation.siteId || "bkgalabovo";
  const saleYearStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Sofia",
    year: "numeric",
  }).format(startTime);
  const receiptCounterRef = db
    .collection("document_counters")
    .doc(`receipts__${saleSiteId}__${saleYearStr}`);
  const receiptPrefix = saleSiteId === "recoveryzone" ? "RZ" : "BKG";

  const hasMember =
    Boolean(reservation.memberId) && reservation.memberId !== "GUEST_EXTERNAL";
  const memberRef = hasMember
    ? db.collection("members").doc(reservation.memberId!)
    : null;

  const baseSaleData = {
    siteId: saleSiteId,
    memberId: reservation.memberId || "GUEST_EXTERNAL",
    saleDate: Timestamp.fromDate(startTime),
    items: [
      {
        productId: courtId
          ? `court_rental_${courtId}`
          : `recovery_session_${reservation.serviceId || "generic"}`,
        name: productName,
        quantity: quantity,
        price: unitPrice,
      },
    ],
    status: "completed",
    isPaid: true,
    totalAmount: roundedTotal,
    currency: "EUR",
    paymentMethod: paymentMethod || reservation.paymentMethod || "Cash",
    clientName: reservation.clientName || "Външен клиент",
    clientPhone: reservation.clientPhone || "",
    client2Name: reservation.client2Name || "",
    client2Phone: reservation.client2Phone || "",
    type:
      reservation.siteId === "recoveryzone"
        ? "recovery_service"
        : "general_service",
    reservationId: reservationId,
    memberIdsForAttendance: reservation.client2Id
      ? [reservation.memberId || "GUEST_EXTERNAL", reservation.client2Id]
      : [reservation.memberId || "GUEST_EXTERNAL"],
    createdAt: FieldValue.serverTimestamp(),
    createdBy: { uid: user.uid, email: user.email },
  };

  const applyWithTx = async (activeTx: FirebaseFirestore.Transaction) => {
    const counterSnap = (await activeTx.get(
      receiptCounterRef
    )) as unknown as FirebaseFirestore.DocumentSnapshot;
    const memberSnap = memberRef
      ? ((await activeTx.get(
          memberRef
        )) as unknown as FirebaseFirestore.DocumentSnapshot)
      : null;
    const nextSeq =
      (counterSnap.exists ? Number(counterSnap.data()?.lastNumber || 0) : 0) +
      1;
    const receiptNumber = `${receiptPrefix}-${saleYearStr}-${String(nextSeq).padStart(4, "0")}`;

    activeTx.set(
      receiptCounterRef,
      {
        siteId: saleSiteId,
        year: Number(saleYearStr),
        lastNumber: nextSeq,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    activeTx.set(saleRef, {
      ...baseSaleData,
      receiptNumber,
    });

    if (memberRef && memberSnap && memberSnap.exists) {
      const existingLast = memberSnap.data()?.lastPaymentDate;
      const existingMs = existingLast ? new Date(existingLast).getTime() : 0;
      if (!existingMs || startTime.getTime() >= existingMs) {
        activeTx.update(memberRef, {
          lastPaymentDate: startTime.toISOString(),
        });
      }
    }
  };

  if (tx) {
    await applyWithTx(tx);
  } else {
    await db.runTransaction(applyWithTx);
  }

  return saleRef.id;
}

async function voidOrDeleteSaleDoc(
  writer: {
    update: (ref: any, data: Record<string, any>) => unknown;
    delete: (ref: any) => unknown;
  },
  doc: { ref: any; data: () => Record<string, any> | undefined },
  user?: { uid?: string; email?: string | null }
) {
  const data = doc.data() || {};
  if (data.isPaid === true || Boolean(data.receiptNumber)) {
    if (data.status !== "cancelled") {
      writer.update(doc.ref, {
        status: "cancelled",
        isPaid: false,
        voidedAt: new Date().toISOString(),
        ...(user?.uid
          ? {
              voidedBy: {
                uid: user.uid,
                email: user.email || null,
              },
            }
          : {}),
      });
    }
  } else {
    writer.delete(doc.ref);
  }
}

async function deleteSaleForReservation(
  db: any,
  reservationId: string,
  user?: { uid?: string; email?: string | null }
) {
  const salesRef = db.collection("sales");
  const salesSnapshot = await salesRef
    .where("reservationId", "==", reservationId)
    .get();

  if (!salesSnapshot.empty) {
    const batch = db.batch();
    salesSnapshot.docs.forEach((doc: any) => {
      voidOrDeleteSaleDoc(batch, doc, user);
    });
    await batch.commit();
  }
}

function belongsToBranch(data: Record<string, any>, branchId: string): boolean {
  if (branchId === "recoveryzone") {
    return data.siteId === "recoveryzone" || Boolean(data.isRecoveryMember);
  }
  return (
    (data.siteId || "bkgalabovo") !== "recoveryzone" ||
    Boolean(data.isClubMember)
  );
}

async function findOrCreateGuestProfile(
  db: any,
  user: any,
  clientName: string,
  clientPhone: string,
  clientEmail?: string,
  siteId?: string
): Promise<string> {
  const phone = clientPhone?.trim() || "";
  const email = clientEmail?.trim() || "";
  const nameParts = clientName.trim().split(/\s+/);
  const firstName = nameParts[0] || "Външен";
  const lastName = nameParts.slice(1).join(" ") || "Клиент";
  const branchId = siteId || "bkgalabovo";

  // 1. Try searching by exact first and last name within the target branch
  const nameSnapshot = await db
    .collection("members")
    .where("firstName", "==", firstName)
    .where("lastName", "==", lastName)
    .limit(10)
    .get();
  const branchNameDocs = nameSnapshot.docs.filter((d: any) =>
    belongsToBranch(d.data(), branchId)
  );
  if (branchNameDocs.length > 0) {
    const matchingDoc =
      branchNameDocs.find(
        (d: any) => d.data().phone === phone || d.data().siteId === branchId
      ) || branchNameDocs[0];
    return matchingDoc.id;
  }

  // 2. Try searching by phone number within the target branch, ONLY if name matches
  if (phone) {
    const phoneSnapshot = await db
      .collection("members")
      .where("phone", "==", phone)
      .limit(10)
      .get();
    const match = phoneSnapshot.docs.find((d: any) => {
      const data = d.data();
      if (!belongsToBranch(data, branchId)) return false;
      const fn = (data.firstName || "").trim().toLowerCase();
      const ln = (data.lastName || "").trim().toLowerCase();
      return (
        fn === firstName.toLowerCase() &&
        (lastName === "Клиент" || ln === lastName.toLowerCase())
      );
    });
    if (match) {
      return match.id;
    }
  }

  // 3. Try searching by email within the target branch, ONLY if name matches
  if (email) {
    const emailSnapshot = await db
      .collection("members")
      .where("email", "==", email)
      .limit(10)
      .get();
    const match = emailSnapshot.docs.find((d: any) => {
      const data = d.data();
      if (!belongsToBranch(data, branchId)) return false;
      const fn = (data.firstName || "").trim().toLowerCase();
      const ln = (data.lastName || "").trim().toLowerCase();
      return (
        fn === firstName.toLowerCase() &&
        (lastName === "Клиент" || ln === lastName.toLowerCase())
      );
    });
    if (match) {
      return match.id;
    }
  }

  // 4. Create a new guest profile (properly classified for recoveryzone vs bkgalabovo)
  const newMemberRef = db.collection("members").doc();
  const fullName = [firstName, lastName].filter(Boolean).join(" ");
  const isRecovery = branchId === "recoveryzone";
  const guestData = {
    firstName,
    lastName,
    name: fullName,
    phone,
    email,
    isGuest: true,
    isRecoveryMember: isRecovery,
    isClubMember: !isRecovery,
    memberType: isRecovery ? "recovery" : "guest",
    siteId: branchId,
    branchId,
    status: "active",
    hasSignedDeclaration: false,
    hasMedicalCertificate: false,
    isLicensed: false,
    registrationDate: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    createdBy: { uid: user.uid, email: user.email },
  };

  await newMemberRef.set(guestData);
  return newMemberRef.id;
}

async function checkReservationConflicts(
  db: any,
  validated: any,
  startTime: any,
  endTime: any,
  ignoreReservationId?: string,
  tx?: FirebaseFirestore.Transaction
): Promise<string | null> {
  if (!validated.courtId) return null;
  const q = db
    .collection("reservations")
    .where("siteId", "==", validated.siteId)
    .where("courtId", "==", validated.courtId)
    .where("startTime", "<", endTime);
  const conflictingRes = tx ? await tx.get(q) : await q.get();
  const startMs = toMillis(startTime);

  const hasConflict = conflictingRes.docs.some((doc: any) => {
    if (ignoreReservationId && doc.id === ignoreReservationId) return false;
    const res = doc.data();
    if (res.status === "cancelled") return false;
    return toMillis(res.endTime) > startMs;
  });

  if (hasConflict) {
    return "Избраният период се застъпва със съществуваща резервация.";
  }

  // Also check club trainings/competitions in `events` for bkgalabovo courts
  if (validated.siteId === "bkgalabovo") {
    const endIso = new Date(toMillis(endTime)).toISOString();
    const eventsQ = db
      .collection("events")
      .where("siteId", "==", "bkgalabovo")
      .where("startDate", "<", endIso);
    const eventsSnap = tx ? await tx.get(eventsQ) : await eventsQ.get();

    const hasEventConflict = eventsSnap.docs.some((doc: any) => {
      const ev = doc.data();
      if (ev.isCancelled) return false;
      if (ev.type !== "training" && ev.type !== "competition") return false;
      const evEndMs = toMillis(ev.endDate || ev.startDate);
      if (evEndMs <= startMs) return false;
      if (Array.isArray(ev.courtIds) && ev.courtIds.length > 0) {
        return ev.courtIds.includes(validated.courtId);
      }
      return true;
    });

    if (hasEventConflict) {
      return "Избраният период се застъпва с планирана тренировка или турнир в залата.";
    }
  }

  return null;
}

async function checkRecoveryInventory(
  db: any,
  validated: any,
  startTime: any,
  endTime: any,
  ignoreReservationId?: string,
  tx?: FirebaseFirestore.Transaction
): Promise<string | null> {
  if (validated.siteId !== "recoveryzone" || !validated.usedResources)
    return null;
  const siteRef = db.collection("sites").doc("recoveryzone");
  const siteDoc = tx ? await tx.get(siteRef) : await siteRef.get();
  if (!siteDoc.exists) return null;
  const siteInfo = siteDoc.data() || {};
  if (!siteInfo.inventory) return null;

  const maxComp = siteInfo.inventory.compressors || 0;
  const maxLegs = siteInfo.inventory.attachments?.legs || 0;
  const maxArms = siteInfo.inventory.attachments?.arms || 0;
  const maxHips = siteInfo.inventory.attachments?.hips || 0;

  const bufferMs = (Number(validated.bufferAfter) || 0) * 60_000;
  const effectiveEndTime = Timestamp.fromMillis(toMillis(endTime) + bufferMs);

  const q = db
    .collection("reservations")
    .where("siteId", "==", "recoveryzone")
    .where("startTime", "<", effectiveEndTime);
  const overlappingRes = tx ? await tx.get(q) : await q.get();

  const startMs = toMillis(startTime);
  let usedComp = 0,
    usedLegs = 0,
    usedArms = 0,
    usedHips = 0;
  let exclusiveConflict = false;

  overlappingRes.docs.forEach((doc: any) => {
    if (ignoreReservationId && doc.id === ignoreReservationId) return;
    const res = doc.data();
    if (res.status === "cancelled") return;
    const resBufferMs = (Number(res.bufferAfter) || 0) * 60_000;
    const resEndMs = toMillis(res.endTime) + resBufferMs;
    if (resEndMs > startMs) {
      if (res.isExclusive === true || validated.isExclusive === true) {
        exclusiveConflict = true;
      }
      if (res.usedResources) {
        usedComp += res.usedResources.compressors || 0;
        usedLegs += res.usedResources.attachments?.legs || 0;
        usedArms += res.usedResources.attachments?.arms || 0;
        usedHips += res.usedResources.attachments?.hips || 0;
      }
    }
  });

  if (exclusiveConflict) {
    return "Избраният час се застъпва с ексклузивна резервация в Recovery Zone.";
  }

  const reqComp = validated.usedResources.compressors || 0;
  const reqLegs = validated.usedResources.attachments?.legs || 0;
  const reqArms = validated.usedResources.attachments?.arms || 0;
  const reqHips = validated.usedResources.attachments?.hips || 0;

  if (usedComp + reqComp > maxComp)
    return `Няма достатъчно компресори (търсени ${reqComp}, свободни ${Math.max(0, maxComp - usedComp)}).`;
  if (usedLegs + reqLegs > maxLegs)
    return `Няма достатъчно приставки КРАКА (свободни ${Math.max(0, maxLegs - usedLegs)}).`;
  if (usedArms + reqArms > maxArms)
    return `Няма достатъчно приставки РЪЦЕ (свободни ${Math.max(0, maxArms - usedArms)}).`;
  if (usedHips + reqHips > maxHips)
    return `Няма достатъчно приставки ТАЗ (свободни ${Math.max(0, maxHips - usedHips)}).`;

  return null;
}

async function checkBlockedSlots(
  db: any,
  validated: any,
  startTime: any,
  endTime: any,
  tx?: FirebaseFirestore.Transaction
): Promise<string | null> {
  const q = db
    .collection("blockedSlots")
    .where("siteId", "==", validated.siteId)
    .where("startTime", "<", endTime);
  const blockedSlots = tx ? await tx.get(q) : await q.get();
  const startMs = toMillis(startTime);

  const hasBlocked = blockedSlots.docs.some((doc: any) => {
    const slot = doc.data();
    const overlapsTime = toMillis(slot.endTime) > startMs;
    const courtIds: number[] = Array.isArray(slot.courtIds)
      ? slot.courtIds
      : [];
    const appliesToResource = validated.courtId
      ? courtIds.length === 0 || courtIds.includes(validated.courtId)
      : courtIds.length === 0;
    return overlapsTime && appliesToResource;
  });

  return hasBlocked ? "Избраният период е блокиран от администратор." : null;
}

export async function createReservationAction(
  idToken: string,
  data: Record<string, unknown>
) {
  try {
    const user = await getAuthUser(idToken);
    const isAdmin =
      user.admin === true ||
      user.email === "bkgalabovo2014@gmail.com" ||
      user.email === "recoveryzonebyzm@gmail.com";

    if (data?.status === "paid" && !isAdmin) {
      return {
        success: false,
        message:
          "Само администратори могат да създават предварително платени резервации.",
      };
    }

    const validated = reservationSchema.parse(data);

    const db = getAdminDb();

    // За не-админи: при наличие на serviceId проверяваме каталожната цена на сървъра
    if (!isAdmin && validated.serviceId) {
      const serviceCol =
        validated.siteId === "recoveryzone"
          ? "recoveryServices"
          : "clubGeneralServices";
      const svcSnap = await db
        .collection(serviceCol)
        .doc(validated.serviceId)
        .get();
      if (svcSnap.exists) {
        const svcData = svcSnap.data() || {};
        const catalogPrice =
          typeof svcData.priceEUR === "number"
            ? svcData.priceEUR
            : typeof svcData.price === "number"
              ? svcData.price
              : null;
        if (catalogPrice !== null && catalogPrice > 0) {
          validated.totalPrice = Math.round(catalogPrice * 100) / 100;
          validated.price = validated.totalPrice;
        }
      }
    }
    const startTime = Timestamp.fromDate(new Date(validated.startTime));
    const endTime = Timestamp.fromDate(new Date(validated.endTime));

    const reservationsRef = db.collection("reservations");
    let finalMemberId = validated.memberId;
    if (!finalMemberId || finalMemberId === "GUEST_EXTERNAL") {
      finalMemberId = await findOrCreateGuestProfile(
        db,
        user,
        validated.clientName,
        validated.clientPhone,
        validated.clientEmail,
        validated.siteId
      );
    }

    if (validated.client2Name) {
      await findOrCreateGuestProfile(
        db,
        user,
        validated.client2Name,
        validated.client2Phone || "",
        "",
        validated.siteId
      );
    }

    const reservationId = await db.runTransaction(
      async (tx: FirebaseFirestore.Transaction) => {
        const conflictError = await checkReservationConflicts(
          db,
          validated,
          startTime,
          endTime,
          undefined,
          tx
        );
        if (conflictError) throw new Error(conflictError);

        const inventoryError = await checkRecoveryInventory(
          db,
          validated,
          startTime,
          endTime,
          undefined,
          tx
        );
        if (inventoryError) throw new Error(inventoryError);

        const blockedError = await checkBlockedSlots(
          db,
          validated,
          startTime,
          endTime,
          tx
        );
        if (blockedError) throw new Error(blockedError);

        const newResRef = reservationsRef.doc();
        let saleId = "";
        if (validated.status === "paid") {
          saleId = await createSaleForReservation(
            db,
            user,
            newResRef.id,
            {
              ...validated,
              memberId: finalMemberId,
            },
            validated.paymentMethod,
            tx
          );
        }

        tx.set(newResRef, {
          ...validated,
          memberId: finalMemberId,
          saleId,
          startTime,
          endTime,
          createdAt: Timestamp.now(),
        });

        return newResRef.id;
      }
    );

    revalidatePath("/schedule/courts");
    revalidatePath("/schedule/recovery");
    // cache imported at top
    serverCache.invalidatePattern("sales:");
    serverCache.invalidatePattern("dashboard:");

    await logAuditEvent({
      action: "create_reservation",
      targetCollection: "reservations",
      targetId: reservationId,
      siteId: validated.siteId,
      details: `Създадена резервация за ${validated.clientName} (${validated.totalPrice} EUR, статус: ${validated.status})`,
      userId: user.uid,
      userEmail: user.email || undefined,
    }).catch(() => {});

    return {
      success: true,
      message: "Резервацията е създадена успешно.",
      id: reservationId,
    };
  } catch (error: unknown) {
    console.error("Create Reservation Error:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Грешка при създаване на резервация.",
    };
  }
}

export async function updateReservationAction(
  idToken: string,
  reservationId: string,
  data: Record<string, unknown>
) {
  try {
    const user = await getAuthUser(idToken);
    const isAdmin =
      user.admin === true ||
      user.email === "bkgalabovo2014@gmail.com" ||
      user.email === "recoveryzonebyzm@gmail.com";

    const validated = reservationSchema.parse(data);

    const db = getAdminDb();

    // За не-админи: при наличие на serviceId проверяваме каталожната цена на сървъра
    if (!isAdmin && validated.serviceId) {
      const serviceCol =
        validated.siteId === "recoveryzone"
          ? "recoveryServices"
          : "clubGeneralServices";
      const svcSnap = await db
        .collection(serviceCol)
        .doc(validated.serviceId)
        .get();
      if (svcSnap.exists) {
        const svcData = svcSnap.data() || {};
        const catalogPrice =
          typeof svcData.priceEUR === "number"
            ? svcData.priceEUR
            : typeof svcData.price === "number"
              ? svcData.price
              : null;
        if (catalogPrice !== null && catalogPrice > 0) {
          validated.totalPrice = Math.round(catalogPrice * 100) / 100;
          validated.price = validated.totalPrice;
        }
      }
    }
    const startTime = Timestamp.fromDate(new Date(validated.startTime));
    const endTime = Timestamp.fromDate(new Date(validated.endTime));

    const reservationsRef = db.collection("reservations");
    const reservationDoc = await reservationsRef.doc(reservationId).get();
    if (!reservationDoc.exists) {
      throw new Error("Резервацията не е намерена.");
    }
    const oldReservation = reservationDoc.data()!;

    const isOwner =
      oldReservation.memberId === user.uid ||
      oldReservation.createdBy?.uid === user.uid ||
      (oldReservation.clientEmail && oldReservation.clientEmail === user.email);

    if (!isAdmin && !isOwner) {
      return {
        success: false,
        message: "Нямате права за редакция на тази резервация.",
      };
    }

    if (
      !isAdmin &&
      validated.status === "paid" &&
      oldReservation.status !== "paid"
    ) {
      return {
        success: false,
        message:
          "Само администратор може да маркира резервацията като платена.",
      };
    }

    let finalMemberId = validated.memberId;
    if (!finalMemberId || finalMemberId === "GUEST_EXTERNAL") {
      finalMemberId = await findOrCreateGuestProfile(
        db,
        user,
        validated.clientName,
        validated.clientPhone,
        validated.clientEmail,
        validated.siteId
      );
    }

    await db.runTransaction(async (tx: FirebaseFirestore.Transaction) => {
      const resRef = reservationsRef.doc(reservationId);
      const freshSnap = await tx.get(resRef);
      if (!freshSnap.exists) {
        throw new Error("Резервацията не е намерена.");
      }
      const freshOld = freshSnap.data()!;

      const conflictError = await checkReservationConflicts(
        db,
        validated,
        startTime,
        endTime,
        reservationId,
        tx
      );
      if (conflictError) throw new Error(conflictError);

      const blockedError = await checkBlockedSlots(
        db,
        validated,
        startTime,
        endTime,
        tx
      );
      if (blockedError) throw new Error(blockedError);

      const inventoryError = await checkRecoveryInventory(
        db,
        validated,
        startTime,
        endTime,
        reservationId,
        tx
      );
      if (inventoryError) throw new Error(inventoryError);

      const needsSaleDelete =
        validated.status === "paid" ||
        (validated.status !== "paid" && freshOld.status === "paid");
      const existingSalesSnap = needsSaleDelete
        ? await tx.get(
            db.collection("sales").where("reservationId", "==", reservationId)
          )
        : null;

      // All reads complete — perform writes atomically
      if (existingSalesSnap && !existingSalesSnap.empty) {
        existingSalesSnap.docs.forEach((doc: any) =>
          voidOrDeleteSaleDoc(tx, doc, user)
        );
      }

      let saleId = freshOld.saleId || "";
      if (validated.status === "paid") {
        saleId = await createSaleForReservation(
          db,
          user,
          reservationId,
          {
            ...validated,
            memberId: finalMemberId,
          },
          validated.paymentMethod,
          tx
        );
      } else if (freshOld.status === "paid") {
        saleId = "";
      }

      tx.update(resRef, {
        ...validated,
        memberId: finalMemberId,
        startTime,
        endTime,
        saleId,
        updatedAt: Timestamp.now(),
      });
    });

    revalidatePath("/schedule/courts");
    revalidatePath("/schedule/recovery");
    // cache imported at top
    serverCache.invalidatePattern("sales:");
    serverCache.invalidatePattern("dashboard:");

    await logAuditEvent({
      action: "update_reservation",
      targetCollection: "reservations",
      targetId: reservationId,
      siteId: validated.siteId,
      details: `Редактирана резервация ID: ${reservationId} за ${validated.clientName} (${validated.totalPrice} EUR, статус: ${validated.status})`,
      userId: user.uid,
      userEmail: user.email || undefined,
    }).catch(() => {});

    return { success: true, message: "Резервацията е актуализирана успешно." };
  } catch (error: unknown) {
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Грешка при актуализиране на резервация.",
    };
  }
}

export async function deleteReservationAction(
  idToken: string,
  reservationId: string,
  options?: { deletePackage?: boolean }
) {
  try {
    const user = await getAuthUser(idToken);
    const isAdmin =
      user.admin === true ||
      user.email === "bkgalabovo2014@gmail.com" ||
      user.email === "recoveryzonebyzm@gmail.com";

    const db = getAdminDb();

    // First fetch the reservation to see if it belongs to a package
    const resDoc = await db.collection("reservations").doc(reservationId).get();
    if (!resDoc.exists) {
      return { success: false, message: "Резервацията не е намерена." };
    }

    const resData = resDoc.data();
    const isOwner =
      resData?.memberId === user.uid ||
      resData?.createdBy?.uid === user.uid ||
      (resData?.clientEmail && resData.clientEmail === user.email);

    if (!isAdmin && !isOwner) {
      return {
        success: false,
        message: "Нямате права да изтриете тази резервация.",
      };
    }
    if (isAdmin) {
      const resSiteId =
        typeof resData?.siteId === "string" && resData.siteId
          ? resData.siteId
          : "bkgalabovo";
      try {
        await ensureAdminWithSite(idToken, resSiteId);
      } catch {
        return {
          success: false,
          message: "Нямате права да изтриете резервация от този клон.",
        };
      }
    }
    if (!isAdmin && resData?.status === "paid") {
      return {
        success: false,
        message:
          "Не можете да изтриете вече платена резервация. Свържете се с администратор.",
      };
    }

    const packageGroupId = resData?.packageGroupId;
    const deleteWholePackage = Boolean(options?.deletePackage);

    let reservationIdsToDelete = [reservationId];
    let shouldDeletePackageSale = true;
    let packageSaleIdToDelete: string | undefined;
    const atomicBatch = db.batch();
    let hasBatchOps = false;

    if (packageGroupId) {
      const packageRes = await db
        .collection("reservations")
        .where("packageGroupId", "==", packageGroupId)
        .get();

      if (deleteWholePackage || packageRes.size <= 1) {
        reservationIdsToDelete = packageRes.docs.map((doc: any) => doc.id);
        const pkgRef = db.collection("client_packages").doc(packageGroupId);
        const pkgSnap = await pkgRef.get();
        packageSaleIdToDelete = pkgSnap.exists
          ? (pkgSnap.data()?.saleId as string | undefined)
          : undefined;
        atomicBatch.delete(pkgRef);
        hasBatchOps = true;
        // Пакетната продажба е записана с reservationId === packageGroupId
        const pkgSalesSnap = await db
          .collection("sales")
          .where("reservationId", "==", packageGroupId)
          .get();
        pkgSalesSnap.docs.forEach((doc: any) => {
          voidOrDeleteSaleDoc(atomicBatch, doc, user);
        });
        if (packageSaleIdToDelete) {
          const saleRef = db.collection("sales").doc(packageSaleIdToDelete);
          const saleSnap = await saleRef.get();
          if (saleSnap.exists) {
            voidOrDeleteSaleDoc(atomicBatch, saleSnap, user);
          }
        }
      } else {
        // Delete only the single reservation and decrement package session counts
        shouldDeletePackageSale = false;
        const pkgRef = db.collection("client_packages").doc(packageGroupId);
        await db.runTransaction(async (tx) => {
          const pkgSnap = await tx.get(pkgRef);
          if (!pkgSnap.exists) return;
          const pkgData = pkgSnap.data() || {};
          const remainingCount = Math.max(
            0,
            (typeof pkgData.sessionsRemaining === "number"
              ? pkgData.sessionsRemaining
              : packageRes.size) - 1
          );
          const totalCount = Math.max(
            remainingCount,
            (typeof pkgData.sessionsTotal === "number"
              ? pkgData.sessionsTotal
              : packageRes.size) - 1
          );
          tx.update(pkgRef, {
            sessionsTotal: totalCount,
            sessionsRemaining: remainingCount,
            ...(remainingCount === 0 ? { status: "completed" } : {}),
          });
        });
      }
    }

    // Process deletions for all affected reservations atomically in one batch
    for (const resId of reservationIdsToDelete) {
      if (shouldDeletePackageSale) {
        const resSalesSnap = await db
          .collection("sales")
          .where("reservationId", "==", resId)
          .get();
        resSalesSnap.docs.forEach((doc: any) => {
          voidOrDeleteSaleDoc(atomicBatch, doc, user);
          hasBatchOps = true;
        });
      }

      // Delete any associated declarations
      const declarationsSnapshot = await db
        .collection("member_declarations")
        .where("reservationId", "==", resId)
        .get();

      if (!declarationsSnapshot.empty) {
        declarationsSnapshot.docs.forEach((doc: any) => {
          atomicBatch.delete(doc.ref);
        });
      }

      atomicBatch.delete(db.collection("reservations").doc(resId));
      hasBatchOps = true;
    }

    if (hasBatchOps) {
      await atomicBatch.commit();
    }

    revalidatePath("/schedule/courts");
    revalidatePath("/schedule/recovery");

    // cache imported at top
    serverCache.invalidatePattern("sales:");
    serverCache.invalidatePattern("dashboard:");

    await logAuditEvent({
      action: "delete_reservation",
      targetCollection: "reservations",
      targetId: reservationId,
      siteId: resData?.siteId || "bkgalabovo",
      details: `Изтрита резервация (${reservationIdsToDelete.length} бр.) за ${resData?.clientName || "клиент"}`,
      userId: user.uid,
      userEmail: user.email || undefined,
    }).catch(() => {});

    return {
      success: true,
      message:
        reservationIdsToDelete.length > 1
          ? "Целият пакет резервации беше изтрит."
          : "Резервацията е изтрита.",
    };
  } catch (error: unknown) {
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Грешка при изтриване на резервация.",
    };
  }
}

export async function createBlockedSlotAction(
  idToken: string,
  data: Record<string, unknown>
) {
  try {
    await ensureAdmin(idToken);
    const validated = blockedSlotSchema.parse(data);
    const db = getAdminDb();

    const startTime = Timestamp.fromDate(new Date(validated.startTime));
    const endTime = Timestamp.fromDate(new Date(validated.endTime));

    await db.collection("blockedSlots").add({
      ...validated,
      startTime,
      endTime,
      createdAt: Timestamp.now(),
    });

    revalidatePath("/schedule/courts");
    revalidatePath("/schedule/recovery");
    return { success: true, message: "Периодът е блокиран успешно." };
  } catch (error: unknown) {
    console.error("Create Blocked Slot Error:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Грешка при блокиране на период.",
    };
  }
}

export async function updateBlockedSlotAction(
  idToken: string,
  slotId: string,
  data: Record<string, unknown>
) {
  try {
    await ensureAdmin(idToken);
    const validated = blockedSlotSchema.parse(data);
    const db = getAdminDb();

    const startTime = Timestamp.fromDate(new Date(validated.startTime));
    const endTime = Timestamp.fromDate(new Date(validated.endTime));

    await db
      .collection("blockedSlots")
      .doc(slotId)
      .update({
        ...validated,
        startTime,
        endTime,
        updatedAt: Timestamp.now(),
      });

    revalidatePath("/schedule/courts");
    revalidatePath("/schedule/recovery");
    return {
      success: true,
      message: "Блокираният период е актуализиран успешно.",
    };
  } catch (error: unknown) {
    console.error("Update Blocked Slot Error:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Грешка при актуализиране на блокиран период.",
    };
  }
}

export async function deleteBlockedSlotAction(idToken: string, slotId: string) {
  try {
    await ensureAdmin(idToken);
    const db = getAdminDb();
    await db.collection("blockedSlots").doc(slotId).delete();
    revalidatePath("/schedule/courts");
    revalidatePath("/schedule/recovery");
    return { success: true, message: "Блокираният период е изтрит." };
  } catch (error: unknown) {
    console.error("Delete Blocked Slot Error:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Грешка при изтриване на блокиран период.",
    };
  }
}

export async function markReservationAsPaidAction(
  idToken: string,
  reservationId: string
) {
  try {
    const user = await ensureAdmin(idToken);
    const db = getAdminDb();

    const reservationDoc = await db
      .collection("reservations")
      .doc(reservationId)
      .get();
    if (!reservationDoc.exists) {
      throw new Error("Резервацията не е намерена.");
    }
    const initialReservation = reservationDoc.data()!;

    if (
      initialReservation.status === "paid" ||
      Boolean(initialReservation.saleId)
    ) {
      return {
        success: false,
        message: "Резервацията вече е маркирана като платена.",
      };
    }

    if (initialReservation.packageGroupId) {
      return await updatePackageReservationsAction(
        idToken,
        initialReservation.packageGroupId,
        {
          status: "paid",
          paymentMethod: "Cash",
        }
      );
    }

    let finalMemberId = initialReservation.memberId;
    if (!finalMemberId || finalMemberId === "GUEST_EXTERNAL") {
      finalMemberId = await findOrCreateGuestProfile(
        db,
        user,
        initialReservation.clientName,
        initialReservation.clientPhone,
        initialReservation.clientEmail,
        initialReservation.siteId
      );
    }

    const resRef = db.collection("reservations").doc(reservationId);
    await db.runTransaction(async (tx: FirebaseFirestore.Transaction) => {
      const freshSnap = await tx.get(resRef);
      if (!freshSnap.exists) {
        throw new Error("Резервацията не е намерена.");
      }
      const freshRes = freshSnap.data()!;
      if (freshRes.status === "paid" || Boolean(freshRes.saleId)) {
        throw new Error("Резервацията вече е маркирана като платена.");
      }

      const saleId = await createSaleForReservation(
        db,
        user,
        reservationId,
        {
          ...freshRes,
          memberId: finalMemberId,
        },
        "Cash",
        tx
      );

      tx.update(resRef, {
        status: "paid",
        memberId: finalMemberId,
        saleId,
        updatedAt: Timestamp.now(),
        updatedBy: {
          userId: user.uid,
          userName: user.name || user.email || "Администратор",
        },
      });
    });

    revalidatePath("/schedule/courts");
    revalidatePath("/schedule/recovery");
    // cache imported at top
    serverCache.invalidatePattern("sales:");
    serverCache.invalidatePattern("dashboard:");

    await logAuditEvent({
      action: "mark_reservation_paid",
      targetCollection: "reservations",
      targetId: reservationId,
      siteId: initialReservation.siteId || "bkgalabovo",
      details: `Маркирана платена резервация за ${initialReservation.clientName || "клиент"} (${initialReservation.totalPrice ?? 0} EUR)`,
      userId: user.uid,
      userEmail: user.email || undefined,
    }).catch(() => {});

    return { success: true, message: "Резервацията е маркирана като платена." };
  } catch (error: unknown) {
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Грешка при маркиране на резервация.",
    };
  }
}

export async function sendDonationReceiptEmailAction(
  idToken: string,
  reservationId: string
) {
  try {
    await ensureAdmin(idToken);
    const db = getAdminDb();

    const reservationDoc = await db
      .collection("reservations")
      .doc(reservationId)
      .get();
    if (!reservationDoc.exists) {
      return { success: false, message: "Резервацията не беше намерена." };
    }

    const reservation = reservationDoc.data();
    if (!reservation || !reservation.clientEmail) {
      return { success: false, message: "Клиентът няма посочен имейл адрес." };
    }

    const transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

    const startTime = reservation.startTime.toDate();
    const endTime = reservation.endTime.toDate();

    const formattedDate = format(startTime, "dd.MM.yyyy", { locale: bg });
    const timeRange =
      format(startTime, "HH:mm") + " - " + format(endTime, "HH:mm");

    const isRecovery = reservation.siteId === "recoveryzone";
    const donationText = isRecovery
      ? "Целево дарение в полза на СНЦ „Бадминтон клуб Гълъбово“ от възстановителни процедури (от Recovery zone by ZM)"
      : "Целево дарение за ползване на бадминтон корт";
    const serviceName = isRecovery ? reservation.serviceName || "Услуга" : "";
    const courtIdText = reservation.courtId
      ? `Корт ${reservation.courtId}`
      : "-";
    const priceText = formatPrice(reservation.totalPrice || reservation.price);

    const htmlContent = await render(
      React.createElement(DonationReceiptEmail, {
        clientName: reservation.clientName,
        clientPhone: reservation.clientPhone || "непосочен",
        donationText: donationText,
        serviceOrCourtLabel: isRecovery ? "Услуга" : "Корт",
        serviceOrCourtValue: isRecovery ? serviceName : courtIdText,
        dateRange: `${formattedDate} ${timeRange}`,
        totalPrice: priceText,
        isRecoveryZone: isRecovery,
      })
    );

    await transporter.sendMail({
      from: clubInfo.name + " <" + process.env.EMAIL_USER + ">",
      replyTo: process.env.EMAIL_USER,
      to: reservation.clientEmail,
      subject: "Документ за дарение - " + clubInfo.name,
      html: htmlContent,
      text: [
        `Документ за дарение - ${clubInfo.name}`,
        `Клиент: ${reservation.clientName}`,
        `${isRecovery ? "Услуга" : "Корт"}: ${isRecovery ? serviceName : courtIdText}`,
        `Дата и час: ${formattedDate} ${timeRange}`,
        `Сума: ${priceText}`,
        donationText,
      ].join("\n"),
    });

    return { success: true, message: "Имейлът е изпратен успешно." };
  } catch (error) {
    console.error("Send Email Error:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Грешка при изпращане на имейл.",
    };
  }
}

export async function createPackageReservationsAction(
  idToken: string,
  reservationsData: Record<string, unknown>[],
  paymentMethod?: string
) {
  try {
    const user = await getAuthUser(idToken);
    const isAdmin =
      user.admin === true ||
      user.email === "bkgalabovo2014@gmail.com" ||
      user.email === "recoveryzonebyzm@gmail.com";
    const db = getAdminDb();

    if (!reservationsData || reservationsData.length === 0) {
      throw new Error("Няма данни за резервации.");
    }

    const packageGroupId = db.collection("reservations").doc().id;
    let saleId = "";

    const parsedReservations = reservationsData.map((r) =>
      reservationSchema.parse(r)
    );
    const firstRes = parsedReservations[0];

    if (!isAdmin && parsedReservations.some((r) => r.status === "paid")) {
      return {
        success: false,
        message:
          "Само администратори могат да създават предварително платени резервации.",
      };
    }

    // Проверка за вътрешно припокриване между часовете в самия пакет
    for (let i = 0; i < parsedReservations.length; i++) {
      const a = parsedReservations[i];
      const aStart = new Date(a.startTime).getTime();
      const aEnd = new Date(a.endTime).getTime();
      for (let j = i + 1; j < parsedReservations.length; j++) {
        const b = parsedReservations[j];
        const bStart = new Date(b.startTime).getTime();
        const bEnd = new Date(b.endTime).getTime();
        if (aStart < bEnd && aEnd > bStart) {
          if (a.siteId !== "recoveryzone" && a.courtId === b.courtId) {
            throw new Error(
              `Ден ${i + 1} и Ден ${j + 1} се застъпват за един и същ корт.`
            );
          }
          if (a.siteId === "recoveryzone" && (a.isExclusive || b.isExclusive)) {
            throw new Error(
              `Ден ${i + 1} и Ден ${j + 1} се застъпват за ексклузивна процедура.`
            );
          }
        }
      }
    }

    // Inventory cache for Recovery Zone
    const hasInventoryCheck = firstRes.siteId === "recoveryzone";

    let finalMemberId = firstRes.memberId;
    if (!finalMemberId || finalMemberId === "GUEST_EXTERNAL") {
      finalMemberId = await findOrCreateGuestProfile(
        db,
        user,
        firstRes.clientName,
        firstRes.clientPhone,
        firstRes.clientEmail,
        firstRes.siteId
      );
    }

    if (firstRes.client2Name) {
      await findOrCreateGuestProfile(
        db,
        user,
        firstRes.client2Name,
        firstRes.client2Phone || "",
        "",
        firstRes.siteId
      );
    }

    await db.runTransaction(async (tx: FirebaseFirestore.Transaction) => {
      // Transactional validation pass for all days before creating anything
      for (let i = 0; i < parsedReservations.length; i++) {
        const r = parsedReservations[i];
        const rStartTime = Timestamp.fromDate(new Date(r.startTime));
        const rEndTime = Timestamp.fromDate(new Date(r.endTime));

        const conflictError = await checkReservationConflicts(
          db,
          r,
          rStartTime,
          rEndTime,
          undefined,
          tx
        );
        if (conflictError) {
          throw new Error(
            `Ден ${i + 1} се застъпва със съществуваща резервация.`
          );
        }

        const blockedError = await checkBlockedSlots(
          db,
          r,
          rStartTime,
          rEndTime,
          tx
        );
        if (blockedError) {
          throw new Error(`Ден ${i + 1} е блокиран от администратор.`);
        }

        if (hasInventoryCheck && r.usedResources) {
          const invErr = await checkRecoveryInventory(
            db,
            r,
            rStartTime,
            rEndTime,
            undefined,
            tx
          );
          if (invErr) {
            throw new Error(`Ден ${i + 1}: ${invErr}`);
          }
        }
      }

      // All reads complete — perform writes atomically
      if (firstRes.status === "paid") {
        saleId = await createSaleForReservation(
          db,
          user,
          packageGroupId,
          {
            ...firstRes,
            memberId: finalMemberId,
          },
          paymentMethod || "Cash",
          tx
        );
      }

      const clientPackageRef = db
        .collection("client_packages")
        .doc(packageGroupId);
      tx.set(clientPackageRef, {
        siteId: firstRes.siteId || "recoveryzone",
        memberId: finalMemberId,
        clientName: firstRes.clientName,
        clientPhone: firstRes.clientPhone || "",
        client2Name: firstRes.client2Name || "",
        client2Phone: firstRes.client2Phone || "",
        serviceId: firstRes.serviceId || "",
        packageName: firstRes.serviceName || "Пакет",
        sessionsTotal: parsedReservations.length,
        sessionsRemaining: parsedReservations.length,
        purchaseDate: Timestamp.now(),
        status: "active",
        pricePaid: firstRes.totalPrice ?? firstRes.price ?? 0,
        currency: "EUR",
        saleId: saleId,
      });

      for (const r of parsedReservations) {
        const resRef = db.collection("reservations").doc();
        const startTime = Timestamp.fromDate(new Date(r.startTime));
        const endTime = Timestamp.fromDate(new Date(r.endTime));

        tx.set(resRef, {
          ...r,
          memberId: finalMemberId,
          packageGroupId,
          saleId,
          startTime,
          endTime,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
          createdBy: {
            userId: user.uid,
            userName: user.name || user.email || "Администратор",
          },
        });
      }
    });

    revalidatePath("/schedule/courts");
    revalidatePath("/schedule/recovery");
    serverCache.invalidatePattern("sales:");
    serverCache.invalidatePattern("dashboard:");

    await logAuditEvent({
      action: "create_package_reservations",
      targetCollection: "reservations",
      targetId: packageGroupId,
      siteId: firstRes.siteId || "bkgalabovo",
      details: `Създаден пакет от ${parsedReservations.length} резервации за ${firstRes.clientName || "клиент"}`,
      userId: user.uid,
      userEmail: user.email || undefined,
    }).catch(() => {});

    return { success: true, message: "Пакетът е създаден успешно." };
  } catch (error: unknown) {
    console.error("Create Package Error:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Грешка при създаване на пакета.",
    };
  }
}

export async function updatePackageReservationsAction(
  idToken: string,
  packageGroupId: string,
  data: any
) {
  try {
    const user = await getAuthUser(idToken);
    const db = getAdminDb();

    const reservationsSnap = await db
      .collection("reservations")
      .where("packageGroupId", "==", packageGroupId)
      .get();

    if (reservationsSnap.empty) {
      throw new Error("Пакетът не е намерен.");
    }

    const firstRes = reservationsSnap.docs[0].data();
    const finalMemberId =
      data.memberId !== undefined ? data.memberId : firstRes.memberId;
    let saleId = firstRes.saleId || "";

    if (data.status === "paid" && firstRes.status !== "paid") {
      saleId = await createSaleForReservation(
        db,
        user,
        packageGroupId,
        {
          ...firstRes,
          memberId: finalMemberId,
        },
        data.paymentMethod || "Cash"
      );
    } else if (data.status === "unpaid" && firstRes.status === "paid") {
      if (saleId) {
        await deleteSaleForReservation(db, packageGroupId, user);
        const saleSnap = await db.collection("sales").doc(saleId).get();
        if (saleSnap.exists) {
          const voidBatch = db.batch();
          voidOrDeleteSaleDoc(voidBatch, saleSnap, user);
          await voidBatch.commit();
        }
        saleId = "";
      }
    }

    const batch = db.batch();

    const sharedFields = [
      "clientName",
      "clientPhone",
      "clientEmail",
      "client2Name",
      "client2Phone",
      "selectedZone",
      "client2Zone",
      "memberId",
      "notes",
    ];

    reservationsSnap.docs.forEach((doc: any) => {
      const updatePayload: any = {
        updatedAt: Timestamp.now(),
        updatedBy: {
          userId: user.uid,
          userName: user.name || user.email || "Администратор",
        },
      };

      if (data.status !== undefined) {
        updatePayload.status = data.status;
        updatePayload.saleId = saleId;
      }
      if (data.paymentMethod !== undefined) {
        updatePayload.paymentMethod = data.paymentMethod;
      }

      for (const field of sharedFields) {
        if (data[field] !== undefined) {
          updatePayload[field] = data[field];
        }
      }

      batch.update(doc.ref, updatePayload);
    });

    await batch.commit();

    revalidatePath("/schedule/courts");
    revalidatePath("/schedule/recovery");
    serverCache.invalidatePattern("sales:");
    serverCache.invalidatePattern("dashboard:");

    await logAuditEvent({
      action: "update_package_reservations",
      targetCollection: "reservations",
      targetId: packageGroupId,
      siteId: firstRes.siteId || "bkgalabovo",
      details: `Актуализиран пакет резервации (${reservationsSnap.size} бр., статус: ${data.status ?? firstRes.status})`,
      userId: user.uid,
      userEmail: user.email || undefined,
    }).catch(() => {});

    return { success: true, message: "Пакетът е актуализиран успешно." };
  } catch (error: unknown) {
    console.error("Update Package Error:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Грешка при актуализиране на пакета.",
    };
  }
}

export async function getPackageReservationsAction(
  idToken: string,
  packageGroupId: string
) {
  try {
    await ensureAdmin(idToken);
    const db = getAdminDb();
    const snap = await db
      .collection("reservations")
      .where("packageGroupId", "==", packageGroupId)
      .get();

    if (snap.empty) return { success: true, data: [] };

    const reservations = snap.docs.map((doc: any) => {
      const data = doc.data();
      return {
        id: doc.id,
        ...data,
        startTime: data.startTime?.toDate().toISOString(),
        endTime: data.endTime?.toDate().toISOString(),
        createdAt: data.createdAt?.toDate().toISOString(),
        updatedAt: data.updatedAt?.toDate().toISOString(),
      };
    });
    // Sort by startTime
    reservations.sort((a: any, b: any) => {
      const timeA = new Date(a.startTime).getTime();
      const timeB = new Date(b.startTime).getTime();
      return timeA - timeB;
    });

    return { success: true, data: JSON.parse(JSON.stringify(reservations)) };
  } catch (error: unknown) {
    console.error("Get Package Error:", error);
    return { success: false, data: [] };
  }
}

export async function checkRecoveryInventoryAction(
  siteId: string,
  startTimeIso: string,
  endTimeIso: string,
  reqResources: {
    compressors: number;
    attachments: { legs: number; arms: number; hips: number };
  },
  ignoreReservationId?: string
) {
  try {
    if (siteId !== "recoveryzone") return { success: true };
    const db = getAdminDb();
    const siteDoc = await db.collection("sites").doc("recoveryzone").get();
    if (!siteDoc.exists) return { success: true };
    const siteInfo = siteDoc.data() || {};
    if (!siteInfo.inventory) return { success: true };

    const maxComp = siteInfo.inventory.compressors || 0;
    const maxLegs = siteInfo.inventory.attachments?.legs || 0;
    const maxArms = siteInfo.inventory.attachments?.arms || 0;
    const maxHips = siteInfo.inventory.attachments?.hips || 0;

    const startDateObj = new Date(startTimeIso);
    const startTime = Timestamp.fromDate(startDateObj);
    const endTime = Timestamp.fromDate(new Date(endTimeIso));
    const lookbackStart = Timestamp.fromDate(
      new Date(startDateObj.getTime() - 24 * 60 * 60 * 1000)
    );

    const overlappingRes = await db
      .collection("reservations")
      .where("siteId", "==", "recoveryzone")
      .where("startTime", ">=", lookbackStart)
      .where("startTime", "<", endTime)
      .limit(200)
      .get();

    let usedComp = 0;
    let usedLegs = 0;
    let usedArms = 0;
    let usedHips = 0;

    const startMs = toMillis(startTime);
    overlappingRes.docs.forEach((doc: any) => {
      if (ignoreReservationId && doc.id === ignoreReservationId) return;
      const res = doc.data();
      if (res.status === "cancelled") return;
      if (toMillis(res.endTime) > startMs && res.usedResources) {
        usedComp += res.usedResources.compressors || 0;
        usedLegs += res.usedResources.attachments?.legs || 0;
        usedArms += res.usedResources.attachments?.arms || 0;
        usedHips += res.usedResources.attachments?.hips || 0;
      }
    });

    const reqComp = reqResources.compressors || 0;
    const reqLegs = reqResources.attachments?.legs || 0;
    const reqArms = reqResources.attachments?.arms || 0;
    const reqHips = reqResources.attachments?.hips || 0;

    if (usedComp + reqComp > maxComp)
      return {
        success: false,
        message: `Няма достатъчно компресори (търсени ${reqComp}, свободни ${Math.max(0, maxComp - usedComp)}).`,
      };
    if (usedLegs + reqLegs > maxLegs)
      return {
        success: false,
        message: `Няма достатъчно приставки КРАКА (свободни ${Math.max(0, maxLegs - usedLegs)}).`,
      };
    if (usedArms + reqArms > maxArms)
      return {
        success: false,
        message: `Няма достатъчно приставки РЪЦЕ (свободни ${Math.max(0, maxArms - usedArms)}).`,
      };
    if (usedHips + reqHips > maxHips)
      return {
        success: false,
        message: `Няма достатъчно приставки ТАЗ (свободни ${Math.max(0, maxHips - usedHips)}).`,
      };

    return { success: true };
  } catch (error) {
    console.error("Check recovery inventory error:", error);
    return { success: false, message: "Грешка при проверка на наличността." };
  }
}

export async function getReservationsFeedAction(params: {
  siteId: string;
  dateIso?: string;
}) {
  try {
    await ensureAdminWithSite(undefined, params.siteId);
    const db = getAdminDb();
    const { siteId, dateIso } = params;
    let reservationsQuery = db
      .collection("reservations")
      .where("siteId", "==", siteId);

    if (dateIso) {
      const d = new Date(dateIso);
      const startOfDay = new Date(d);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(d);
      endOfDay.setHours(23, 59, 59, 999);

      reservationsQuery = reservationsQuery
        .where("startTime", ">=", Timestamp.fromDate(startOfDay))
        .where("startTime", "<=", Timestamp.fromDate(endOfDay))
        .orderBy("startTime", "asc");
    } else {
      reservationsQuery = reservationsQuery
        .orderBy("startTime", "desc")
        .limit(500);
    }

    const snap = await reservationsQuery.limit(500).get();
    const reservations = snap.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        ...data,
        startTime:
          data.startTime && typeof data.startTime.toDate === "function"
            ? data.startTime.toDate().toISOString()
            : data.startTime,
        endTime:
          data.endTime && typeof data.endTime.toDate === "function"
            ? data.endTime.toDate().toISOString()
            : data.endTime,
      };
    });

    return { success: true, reservations };
  } catch (error) {
    console.error("getReservationsFeedAction Error:", error);
    return { success: false, reservations: [] };
  }
}
