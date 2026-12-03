"use server";
import "server-only";

import * as admin from "firebase-admin";
import QRCode from "qrcode";

import { logAuditEvent } from "@/lib/audit-logger";
import { ensureAdminFromSession, ensureAdminWithSite } from "@/lib/auth-utils";
import { writeWithFallback } from "@/lib/db-failover";
import { getAdminDb } from "@/lib/firebase-admin";
import { getBackupDb } from "@/lib/firebase-admin-backup";
import {
  CertificateTemplate,
  generateCertificateSerialNumber,
  IssueCertificateInput,
  IssuedCertificate,
  SponsorPartner,
  VoucherStatus,
} from "@/types/certificates";

const CERTIFICATES_COLLECTION = "certificates";
const TEMPLATES_COLLECTION = "certificate_templates";
const SPONSORS_COLLECTION = "sponsors";

/**
 * Издава нов персонален сертификат/грамота/ваучер
 */
export async function issueCertificateAction(
  siteId: "bkgalabovo" | "recoveryzone",
  input: IssueCertificateInput
): Promise<{ success: boolean; data?: IssuedCertificate; error?: string }> {
  try {
    const user = await ensureAdminWithSite(undefined, siteId);
    const adminDb = getAdminDb();
    const issuerEmail = user.email || "admin@bkgalabovo.bg";
    const issuerName = user.name || "Клубен Администратор";

    // 1. Извличане на шаблона (ако е посочен)
    let templateData: CertificateTemplate | null = null;
    if (input.templateId && input.templateId !== "uploaded_voucher") {
      const templateDoc = await adminDb
        .collection(TEMPLATES_COLLECTION)
        .doc(input.templateId)
        .get();

      if (templateDoc.exists) {
        templateData = {
          id: templateDoc.id,
          ...(templateDoc.data() as Omit<CertificateTemplate, "id">),
        };
      }
    }

    // 2. Генериране на пореден сериен номер за текущата година чрез транзакционен брояч (BKG-2026-XXXX / RZ-2026-XXXX)
    const certYearStr = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Sofia",
      year: "numeric",
    }).format(new Date());
    const certCounterRef = adminDb
      .collection("document_counters")
      .doc(`certificates__${siteId}__${certYearStr}`);
    let serialNumber = generateCertificateSerialNumber(siteId);
    try {
      const nextCertSeq = await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(certCounterRef);
        const next =
          (snap.exists ? Number(snap.data()?.lastNumber || 0) : 0) + 1;
        tx.set(
          certCounterRef,
          {
            siteId,
            year: Number(certYearStr),
            lastNumber: next,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        return next;
      });
      const prefix = siteId === "recoveryzone" ? "RZ" : "BKG";
      serialNumber = `${prefix}-${certYearStr}-${String(nextCertSeq).padStart(4, "0")}`;
    } catch (counterErr) {
      console.warn(
        "[issueCertificateAction] Counter transaction failed, falling back to random serial:",
        counterErr
      );
    }

    // 3. Спонсори: използваме вече предадените от клиента (branding.partnerLogos)
    // НЕ правим допълнително четене от Firestore за sponsors!
    let allSponsors: SponsorPartner[] = [];
    if (
      !input.branding?.partnerLogos ||
      input.branding.partnerLogos.length === 0
    ) {
      // Само ако клиентът не е предал логота, зареждаме от Firestore като резерва
      try {
        const sponsorsSnapshot = await adminDb
          .collection(SPONSORS_COLLECTION)
          .where("siteId", "==", siteId)
          .get();
        allSponsors = sponsorsSnapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SponsorPartner, "id">),
        }));
      } catch (spErr) {
        console.warn(
          "Notice: sponsors snapshot bypassed during quota reset:",
          spErr
        );
      }
    }

    // Филтриране на активните спонсори от визуалната конфигурация
    const selectedSponsors = allSponsors.filter((sp) => {
      if (
        templateData?.visualConfig.selectedSponsorIds &&
        templateData.visualConfig.selectedSponsorIds.length > 0
      ) {
        return templateData.visualConfig.selectedSponsorIds.includes(sp.id);
      }
      return sp.isActive;
    });

    // 4. Генериране на временен ID и URL за QR код
    const docRef = adminDb.collection(CERTIFICATES_COLLECTION).doc();
    const certificateId = docRef.id;

    // Публичен URL за верификация: води право към страницата за проверка на този конкретен документ /cert/[id]
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.NEXTAUTH_URL ||
      "https://bkgalabovo2025.vercel.app";
    const cleanBaseUrl = baseUrl.replace(/\/$/, "");
    const publicValidationUrl = `${cleanBaseUrl}/cert/${encodeURIComponent(certificateId)}`;

    // 5. Генериране на QR код като base64 Data URL с библиотеката qrcode
    let qrCodeDataUrl = "";
    try {
      qrCodeDataUrl = await QRCode.toDataURL(publicValidationUrl, {
        margin: 1,
        width: 256,
        color: {
          dark: "#000000",
          light: "#FFFFFF",
        },
      });
    } catch (qrErr) {
      console.warn("Грешка при генериране на QR код с qrcode:", qrErr);
    }

    // 6. Подготовка на данните за ваучер
    const isVoucher = input.type === "voucher";
    const totalSessions =
      input.details.totalSessions ?? templateData?.defaultTotalSessions ?? 1;
    const remainingSessions = isVoucher ? totalSessions : undefined;
    const voucherStatus: VoucherStatus | undefined = isVoucher
      ? "active"
      : undefined;

    // Срок на валидност
    let validUntil = input.details.validUntil;
    if (isVoucher && !validUntil) {
      const days = templateData?.defaultValidityDays ?? 180;
      const expDate = new Date();
      expDate.setDate(expDate.getDate() + days);
      validUntil = expDate.toISOString();
    }

    const now = new Date().toISOString();

    const newCertificate: IssuedCertificate = {
      id: certificateId,
      siteId,
      templateId: input.templateId || "uploaded_voucher",
      type: input.type,
      serialNumber,
      recipient: input.recipient,
      details: {
        ...input.details,
        totalSessions: isVoucher ? totalSessions : undefined,
        usedSessions: 0,
        remainingSessions,
        validUntil,
        voucherStatus,
        usageLog: [],
      },
      uploadedDocument: input.uploadedDocument,
      branding: input.branding,
      visualSnapshot: {
        ...(templateData?.visualConfig || {
          orientation: "landscape",
          themeColor: siteId === "recoveryzone" ? "#0F766E" : "#1E3A8A",
          secondaryColor: siteId === "recoveryzone" ? "#EAB308" : "#D97706",
          backgroundColor: "#FFFFFF",
          frameStyle: "clean_border",
          layoutTemplate: "sports_voucher",
          selectedSponsorIds: [],
          signatoryName:
            siteId === "recoveryzone" ? "Recovery Zone by ZM" : "БК Гълъбово",
          signatoryTitle: "Клубна администрация",
          showBadge: true,
        }),
        templateTitle:
          input.details.voucherServiceType ||
          input.details.eventTitle ||
          templateData?.title ||
          "Официален Ваучер / Сертификат",
        sponsors: input.branding?.partnerLogos
          ? input.branding.partnerLogos.map((s) => ({
              name: s.name,
              logoUrl: s.logoUrl,
              websiteUrl: s.websiteUrl,
            }))
          : selectedSponsors.map((s) => ({
              name: s.name,
              logoUrl: s.logoUrl,
              websiteUrl: s.websiteUrl,
            })),
      },
      qrCodeDataUrl,
      issuedAt: now,
      issuedByEmail: issuerEmail,
      issuedByName: issuerName,
    };

    // 7. Запис в базата данни (санизиране на undefined стойности за Firestore Admin)
    try {
      const sanitizedCertificate = JSON.parse(JSON.stringify(newCertificate));
      // Използваме writeWithFallback: при quota грешка пише в резервната база
      await writeWithFallback(
        async (db) =>
          db
            .collection(CERTIFICATES_COLLECTION)
            .doc(certificateId)
            .set(sanitizedCertificate),
        "issueCertificateAction"
      );

      // 8. Логване в одит системата
      let docTypeLabel = "сертификат";
      if (input.type === "voucher") {
        docTypeLabel = "ваучер";
      } else if (input.type === "award") {
        docTypeLabel = "грамота";
      }

      await logAuditEvent({
        action: "issue_certificate",
        details: `Издаден ${docTypeLabel} на ${input.recipient.name} с № ${serialNumber}`,
        siteId,
        metadata: {
          certificateId,
          serialNumber,
          recipientName: input.recipient.name,
          recipientInstitution: input.recipient.institution,
          type: input.type,
        },
      });
    } catch (writeErr) {
      console.warn(
        "Notice: Cloud persistence deferred due to Firestore quota/network limit:",
        writeErr
      );
    }

    return { success: true, data: newCertificate };
  } catch (error) {
    console.error("Грешка при issueCertificateAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Неуспешно издаване на сертификат",
    };
  }
}

/**
 * Извлича всички издадени документи за даден клуб
 */
export async function getIssuedCertificatesAction(
  siteId: "bkgalabovo" | "recoveryzone"
): Promise<{ success: boolean; data: IssuedCertificate[]; error?: string }> {
  try {
    const { ensureAdminWithSite } = await import("@/lib/auth-utils");
    await ensureAdminWithSite(undefined, siteId);
    const adminDb = getAdminDb();
    const backupDb = getBackupDb();

    let docs: admin.firestore.QueryDocumentSnapshot[] = [];
    try {
      const snapshot = await adminDb
        .collection(CERTIFICATES_COLLECTION)
        .where("siteId", "==", siteId)
        .orderBy("issuedAt", "desc")
        .get();
      docs = snapshot.docs;
    } catch (primaryErr) {
      console.warn(
        "Primary DB error in getIssuedCertificatesAction, trying backup DB:",
        primaryErr
      );
      if (backupDb) {
        const bSnap = await backupDb
          .collection(CERTIFICATES_COLLECTION)
          .where("siteId", "==", siteId)
          .orderBy("issuedAt", "desc")
          .get();
        docs = bSnap.docs;
      } else {
        throw primaryErr;
      }
    }

    const items: IssuedCertificate[] = docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<IssuedCertificate, "id">),
    }));

    return { success: true, data: items };
  } catch (error) {
    const isQuota =
      error instanceof Error && error.message.includes("RESOURCE_EXHAUSTED");
    if (isQuota) {
      console.warn(
        "getIssuedCertificatesAction: Firestore дневната квота е достигната временно."
      );
    } else {
      console.error("Грешка при getIssuedCertificatesAction:", error);
    }
    let errorMessage = "Грешка при зареждане на регистъра";
    if (isQuota) {
      errorMessage =
        "Дневната Firestore квота за четене е достигната. Списъкът ще се зареди автоматично при зануляване.";
    } else if (error instanceof Error) {
      errorMessage = error.message;
    }
    return {
      success: false,
      data: [],
      error: errorMessage,
    };
  }
}

/**
 * Публично или администраторско извличане на документ по ID или сериен номер за страница /cert/[id]
 */
export async function getCertificateByIdAction(
  idOrSerial: string
): Promise<{ success: boolean; data?: IssuedCertificate; error?: string }> {
  try {
    const adminDb = getAdminDb();
    const backupDb = getBackupDb();
    const clean = (idOrSerial || "").trim();

    if (!clean) {
      return { success: false, error: "Невалиден код или номер на документ." };
    }

    // 1. Директно търсене по Firestore Document ID
    try {
      const doc = await adminDb
        .collection(CERTIFICATES_COLLECTION)
        .doc(clean)
        .get();
      if (doc.exists) {
        return {
          success: true,
          data: {
            id: doc.id,
            ...(doc.data() as Omit<IssuedCertificate, "id">),
          },
        };
      }
    } catch (e) {
      console.warn("Notice: primary doc lookup error:", e);
    }

    // 2. Вторичен опит: търсене по serialNumber
    try {
      const snap = await adminDb
        .collection(CERTIFICATES_COLLECTION)
        .where("serialNumber", "==", clean)
        .limit(1)
        .get();

      if (!snap.empty) {
        const foundDoc = snap.docs[0];
        return {
          success: true,
          data: {
            id: foundDoc.id,
            ...(foundDoc.data() as Omit<IssuedCertificate, "id">),
          },
        };
      }
    } catch (e) {
      console.warn("Notice: primary serial lookup error:", e);
    }

    // 3. Третичен опит: търсене по voucherPromoCode
    try {
      const promoSnap = await adminDb
        .collection(CERTIFICATES_COLLECTION)
        .where("details.voucherPromoCode", "==", clean)
        .limit(1)
        .get();

      if (!promoSnap.empty) {
        const foundDoc = promoSnap.docs[0];
        return {
          success: true,
          data: {
            id: foundDoc.id,
            ...(foundDoc.data() as Omit<IssuedCertificate, "id">),
          },
        };
      }
    } catch (e) {
      console.warn("Notice: primary promo lookup error:", e);
    }

    // 4. Опит в Backup DB
    if (backupDb) {
      try {
        const bDoc = await backupDb
          .collection(CERTIFICATES_COLLECTION)
          .doc(clean)
          .get();
        if (bDoc.exists) {
          return {
            success: true,
            data: {
              id: bDoc.id,
              ...(bDoc.data() as Omit<IssuedCertificate, "id">),
            },
          };
        }

        const bSnap = await backupDb
          .collection(CERTIFICATES_COLLECTION)
          .where("serialNumber", "==", clean)
          .limit(1)
          .get();
        if (!bSnap.empty) {
          const foundDoc = bSnap.docs[0];
          return {
            success: true,
            data: {
              id: foundDoc.id,
              ...(foundDoc.data() as Omit<IssuedCertificate, "id">),
            },
          };
        }
      } catch (bErr) {
        console.warn("Notice: backup DB lookup error:", bErr);
      }
    }

    return { success: false, error: "Документът не е намерен в регистъра." };
  } catch (error) {
    console.error("Грешка при getCertificateByIdAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при търсене на документ",
    };
  }
}

/**
 * Отчитане / Осребряване на сесия от ваучер
 */
export async function redeemVoucherSessionAction(
  certificateId: string,
  note?: string,
  fallbackCertificate?: IssuedCertificate
): Promise<{ success: boolean; updated?: IssuedCertificate; error?: string }> {
  try {
    const user = await ensureAdminFromSession();
    const adminDb = getAdminDb();
    const backupDb = getBackupDb();
    const staffEmail = user.email || "staff@bkgalabovo.bg";
    const staffName = user.name || "Служител";

    const cleanId = (certificateId || "").trim();
    if (!cleanId && !fallbackCertificate) {
      return { success: false, error: "Невалиден идентификатор на ваучер." };
    }

    let targetDocRef: admin.firestore.DocumentReference | null = null;
    let cert: IssuedCertificate | null = null;

    // 1. Опит в Primary DB по Document ID
    if (cleanId) {
      try {
        const primaryDoc = await adminDb
          .collection(CERTIFICATES_COLLECTION)
          .doc(cleanId)
          .get();
        if (primaryDoc.exists) {
          targetDocRef = primaryDoc.ref;
          cert = {
            id: primaryDoc.id,
            ...(primaryDoc.data() as Omit<IssuedCertificate, "id">),
          };
        }
      } catch (err) {
        console.warn("Notice: primary doc lookup error:", err);
      }
    }

    // 2. Опит в Primary DB по serialNumber
    if (!cert && cleanId) {
      try {
        const snap = await adminDb
          .collection(CERTIFICATES_COLLECTION)
          .where("serialNumber", "==", cleanId)
          .limit(1)
          .get();
        if (!snap.empty) {
          const found = snap.docs[0];
          targetDocRef = found.ref;
          cert = {
            id: found.id,
            ...(found.data() as Omit<IssuedCertificate, "id">),
          };
        }
      } catch (err) {
        console.warn("Notice: primary serial lookup error:", err);
      }
    }

    // 3. Опит в Primary DB по voucherPromoCode
    if (!cert && cleanId) {
      try {
        const snap = await adminDb
          .collection(CERTIFICATES_COLLECTION)
          .where("details.voucherPromoCode", "==", cleanId)
          .limit(1)
          .get();
        if (!snap.empty) {
          const found = snap.docs[0];
          targetDocRef = found.ref;
          cert = {
            id: found.id,
            ...(found.data() as Omit<IssuedCertificate, "id">),
          };
        }
      } catch (err) {
        console.warn("Notice: primary promo lookup error:", err);
      }
    }

    // 4. Опит в Backup DB (ако е налична)
    if (!cert && backupDb && cleanId) {
      try {
        const bDoc = await backupDb
          .collection(CERTIFICATES_COLLECTION)
          .doc(cleanId)
          .get();
        if (bDoc.exists) {
          targetDocRef = bDoc.ref;
          cert = {
            id: bDoc.id,
            ...(bDoc.data() as Omit<IssuedCertificate, "id">),
          };
        } else {
          const bSnap = await backupDb
            .collection(CERTIFICATES_COLLECTION)
            .where("serialNumber", "==", cleanId)
            .limit(1)
            .get();
          if (!bSnap.empty) {
            const found = bSnap.docs[0];
            targetDocRef = found.ref;
            cert = {
              id: found.id,
              ...(found.data() as Omit<IssuedCertificate, "id">),
            };
          }
        }
      } catch (backupErr) {
        console.warn("Notice: backup DB lookup error:", backupErr);
      }
    }

    // 5. Fallback от клиента (ако ваучерът е бил издаден в клиентския кеш или локален сесиен регистър)
    if (!cert && fallbackCertificate) {
      cert = fallbackCertificate;
      const targetId =
        fallbackCertificate.id || cleanId || `cert_${Date.now()}`;
      targetDocRef = adminDb.collection(CERTIFICATES_COLLECTION).doc(targetId);

      // Записваме целия ваучер за да се синхронизира трайно в базата
      try {
        await writeWithFallback(
          async (db) =>
            db
              .collection(CERTIFICATES_COLLECTION)
              .doc(targetId)
              .set(JSON.parse(JSON.stringify(fallbackCertificate))),
          "redeemVoucherFallbackSync"
        );
      } catch (syncErr) {
        console.warn("Notice: Fallback voucher sync to Firestore:", syncErr);
      }
    }

    if (!cert) {
      return { success: false, error: "Ваучерът не беше намерен." };
    }

    if (cert.type !== "voucher") {
      return { success: false, error: "Документът не е от тип ваучер." };
    }

    const currentUsed = cert.details.usedSessions || 0;
    const total = cert.details.totalSessions || 1;

    if (currentUsed >= total) {
      return {
        success: false,
        error: "Всички процедури от този ваучер вече са изразходени!",
      };
    }

    const newUsed = currentUsed + 1;
    const newRemaining = Math.max(0, total - newUsed);
    const newStatus: VoucherStatus =
      newRemaining === 0 ? "fully_used" : "active";

    const newLogItem = {
      date: new Date().toISOString(),
      markedByEmail: staffEmail,
      markedByName: staffName,
      sessionNumber: newUsed,
      note: note || `Процедура #${newUsed} отбелязана от ${staffName}`,
    };

    const updatedDetails = {
      ...cert.details,
      usedSessions: newUsed,
      remainingSessions: newRemaining,
      voucherStatus: newStatus,
      usageLog: [...(cert.details.usageLog || []), newLogItem],
    };

    const updatedCert: IssuedCertificate = {
      ...cert,
      details: updatedDetails,
    };

    if (targetDocRef) {
      try {
        await targetDocRef.set(
          {
            details: JSON.parse(JSON.stringify(updatedDetails)),
          },
          { merge: true }
        );
      } catch (writeErr) {
        console.warn(
          "Notice: targetDocRef.set error, attempting writeWithFallback:",
          writeErr
        );
        await writeWithFallback(
          async (db) =>
            db
              .collection(CERTIFICATES_COLLECTION)
              .doc(cert!.id)
              .set(
                {
                  details: JSON.parse(JSON.stringify(updatedDetails)),
                },
                { merge: true }
              ),
          "redeemVoucherSessionAction"
        );
      }
    }

    // Одит дневник
    try {
      await logAuditEvent({
        action: "redeem_voucher_session",
        details: `Осребрена процедура #${newUsed} от ваучер № ${cert.serialNumber} (${cert.recipient.name})`,
        siteId: cert.siteId,
        metadata: {
          certificateId: cert.id,
          sessionNumber: newUsed,
          remaining: newRemaining,
          recipientName: cert.recipient.name,
        },
      });
    } catch (auditErr) {
      console.warn("Notice: logAuditEvent deferred:", auditErr);
    }

    return { success: true, updated: updatedCert };
  } catch (error) {
    console.error("Грешка при redeemVoucherSessionAction:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Грешка при отчитане на процедура",
    };
  }
}

/**
 * Изтриване на издаден документ от регистъра
 */
export async function deleteIssuedCertificateAction(
  idOrSerial: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await ensureAdminFromSession();

    const adminDb = getAdminDb();
    const backupDb = getBackupDb();
    const clean = (idOrSerial || "").trim();

    if (!clean) return { success: true };

    try {
      const docRef = adminDb.collection(CERTIFICATES_COLLECTION).doc(clean);
      const snap = await docRef.get();
      if (snap.exists) {
        await docRef.delete();
      } else {
        const querySnap = await adminDb
          .collection(CERTIFICATES_COLLECTION)
          .where("serialNumber", "==", clean)
          .limit(1)
          .get();
        if (!querySnap.empty) {
          await querySnap.docs[0].ref.delete();
        }
      }
    } catch (primaryErr) {
      console.warn("Notice: primary delete error:", primaryErr);
    }

    if (backupDb) {
      try {
        const bRef = backupDb.collection(CERTIFICATES_COLLECTION).doc(clean);
        const bSnap = await bRef.get();
        if (bSnap.exists) {
          await bRef.delete();
        } else {
          const bQuery = await backupDb
            .collection(CERTIFICATES_COLLECTION)
            .where("serialNumber", "==", clean)
            .limit(1)
            .get();
          if (!bQuery.empty) {
            await bQuery.docs[0].ref.delete();
          }
        }
      } catch (bErr) {
        console.warn("Notice: backup delete error:", bErr);
      }
    }

    await logAuditEvent({
      action: "delete_certificate",
      targetCollection: CERTIFICATES_COLLECTION,
      targetId: clean,
      details: `Изтрит издаден сертификат/ваучер: ${clean}`,
    }).catch(() => {});

    return { success: true };
  } catch (error) {
    console.error("Грешка при deleteIssuedCertificateAction:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Грешка при изтриване",
    };
  }
}
