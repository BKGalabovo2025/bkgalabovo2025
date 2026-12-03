"use server";
import "server-only";

import crypto from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { logAuditEvent } from "@/lib/audit-logger";
import { ensureAdmin, ensureAdminWithSite } from "@/lib/auth-utils";
import { allocateDocumentNumber } from "@/lib/document-numbering";
import { getAdminDb } from "@/lib/firebase-admin";
import { checkRateLimit } from "@/lib/rate-limit";
import { serializeFirestoreData } from "@/lib/serialize-utils";
import { serverCache } from "@/lib/server-cache";
import { isDocumentNumberKey } from "@/types/document-number.types";
import type {
  DocumentRequest,
  DocumentType,
  ParentData,
  PublicDocumentRequestDTO,
} from "@/types/document-request.types";
import {
  DOCUMENT_TITLES,
  DocumentTypeEnum,
  ParentDataSchema,
} from "@/types/document-request.types";
import type { ActionResult } from "@/types/document-template.types";
import { DEFAULT_OFFICIAL_TEMPLATES } from "@/types/document-template.types";

async function getDocRequestClientIp(): Promise<string> {
  try {
    const h = await headers();
    const vercelIp = h.get("x-vercel-forwarded-for");
    if (vercelIp) return vercelIp.split(",")[0]?.trim() || "unknown";
    const realIp = h.get("x-real-ip")?.trim();
    if (realIp) return realIp;
    const xff = h.get("x-forwarded-for");
    if (xff) {
      const parts = xff
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length > 0) return parts[parts.length - 1];
    }
  } catch {
    // Outside request scope (e.g. Vitest)
  }
  return "unknown";
}

const SIGNATURE_DATA_URL_REGEX = /^data:image\/(png|jpeg|webp);base64,/i;
const MAX_SIGNATURE_LENGTH = 1_500_000;

function isValidSignatureDataUrl(val: unknown): val is string {
  return (
    typeof val === "string" &&
    val.length <= MAX_SIGNATURE_LENGTH &&
    SIGNATURE_DATA_URL_REGEX.test(val)
  );
}

/**
 * Creates a new document signing request for a member (Admin only).
 */
export async function createDocumentRequestAction(input: {
  memberId: string;
  documentType: DocumentType;
  idToken: string;
  signAsPresident?: boolean;
  presidentSignatureUrl?: string | null;
}): Promise<ActionResult<{ token: string; requestId: string }>> {
  try {
    const user = await ensureAdmin(input.idToken);
    const adminDb = getAdminDb();

    // Validate documentType
    const typeResult = DocumentTypeEnum.safeParse(input.documentType);
    if (!typeResult.success) {
      return { success: false, error: "Невалиден тип документ." };
    }

    // Check member exists
    const memberDoc = await adminDb
      .collection("members")
      .doc(input.memberId)
      .get();
    if (!memberDoc.exists) {
      return { success: false, error: "Състезателят не е намерен." };
    }

    const memberData = memberDoc.data() || {};
    const memberSiteId =
      typeof memberData.siteId === "string" && memberData.siteId
        ? memberData.siteId
        : "bkgalabovo";
    await ensureAdminWithSite(input.idToken, memberSiteId);
    const memberName =
      (memberData.name as string) ||
      [memberData.firstName, memberData.middleName, memberData.lastName]
        .filter(Boolean)
        .join(" ") ||
      "Член на клуба";

    let memberBirthDate: string | null = null;
    const rawBirthDate = memberData.dateOfBirth || memberData.birthDate;
    if (rawBirthDate) {
      memberBirthDate =
        typeof rawBirthDate === "string"
          ? rawBirthDate
          : rawBirthDate?.toDate?.()
            ? rawBirthDate.toDate().toISOString()
            : null;
    }

    // Check if there is an active parent account for this member in parent_users
    let linkedParentUserId: string | null = null;
    let linkedParentName = "";
    let linkedParentPhone = "";
    let linkedParentEmail = "";

    try {
      const parentUserSnap = await adminDb
        .collection("parent_users")
        .where("linkedMemberIds", "array-contains", input.memberId)
        .where("status", "==", "active")
        .limit(1)
        .get();

      if (!parentUserSnap.empty) {
        const pDoc = parentUserSnap.docs[0];
        const pData = pDoc.data();
        linkedParentUserId = pDoc.id;
        linkedParentName = (pData.name as string) || "";
        linkedParentPhone = (pData.phone as string) || "";
        linkedParentEmail = (pData.email as string) || "";
      }
    } catch {
      // Non-blocking fallback
    }

    const defaultParentData: ParentData = {
      parentName:
        linkedParentName ||
        (memberData.parentName as string) ||
        (memberData.fatherName as string) ||
        (memberData.motherName as string) ||
        "",
      parentPhone:
        linkedParentPhone ||
        (memberData.parentPhone as string) ||
        (memberData.fatherPhone as string) ||
        (memberData.motherPhone as string) ||
        (memberData.phone as string) ||
        "",
      parentEmail:
        linkedParentEmail ||
        (memberData.parentEmail as string) ||
        (memberData.email as string) ||
        "",
      parentAddress:
        (memberData.parentAddress as string) ||
        (memberData.address as string) ||
        "",
      secondParentName:
        (memberData.secondParentName as string) ||
        (memberData.motherName &&
        (memberData.parentName || linkedParentName) !== memberData.motherName
          ? (memberData.motherName as string)
          : ""),
      secondParentPhone:
        (memberData.secondParentPhone as string) ||
        (memberData.motherPhone &&
        (memberData.parentPhone || linkedParentPhone) !== memberData.motherPhone
          ? (memberData.motherPhone as string)
          : ""),
      participationType:
        (memberData.participationType as string) ||
        "Месечен абонамент - 1 дете (20 EUR)",
      notes: null,
    };

    const siteId = (memberData.siteId as string) || "bkgalabovo";
    const documentType = typeResult.data;
    const documentTitle = DOCUMENT_TITLES[documentType] || "Клубен документ";

    // Fetch active template to snapshot version and text (immutability guarantee)
    const defaultTpl = DEFAULT_OFFICIAL_TEMPLATES.find(
      (t) => t.id === documentType
    );
    let templateId: string | null = defaultTpl?.id || documentType;
    let templateVersion = defaultTpl?.version || 1;
    let documentLegalTextSnapshot: string | null = defaultTpl?.content || null;
    let documentTitleSnapshot = defaultTpl?.title || documentTitle;

    try {
      const tplSnap = await adminDb
        .collection("document_templates")
        .doc(documentType)
        .get();
      if (tplSnap.exists) {
        const tplData = tplSnap.data();
        templateId = tplSnap.id;
        templateVersion =
          typeof tplData?.version === "number" ? tplData.version : 1;
        documentLegalTextSnapshot =
          tplData?.content || documentLegalTextSnapshot;
        documentTitleSnapshot = tplData?.title || documentTitleSnapshot;
      }
    } catch {
      // If template doc is not yet seeded, fall back smoothly to defaultTpl
    }

    // Pre-resolve club chairperson signature if requested or available by default
    let finalPresidentSignatureUrl: string | null =
      input.presidentSignatureUrl || null;
    let finalPresidentSignedAt: string | null = null;

    if (input.signAsPresident !== false) {
      if (!finalPresidentSignatureUrl) {
        try {
          const chairSnap = await adminDb
            .collection("club_settings")
            .doc("chairperson")
            .get();
          if (chairSnap.exists) {
            finalPresidentSignatureUrl =
              (chairSnap.data()?.signatureUrl as string) || null;
          }
        } catch {
          // non-blocking fallback
        }
      }
      if (finalPresidentSignatureUrl) {
        finalPresidentSignedAt = new Date().toISOString();
      }
    }

    // Check if an active pending request already exists for this member and doc type
    const existingSnap = await adminDb
      .collection("document_requests")
      .where("memberId", "==", input.memberId)
      .where("documentType", "==", documentType)
      .where("status", "==", "pending")
      .limit(1)
      .get();

    if (!existingSnap.empty) {
      const existingDoc = existingSnap.docs[0];
      const existingData = existingDoc.data();
      if (new Date(existingData.expiresAt).getTime() > Date.now()) {
        const pendingUpdates: Record<string, unknown> = {};

        // Refresh template snapshot on pending request if template was updated
        if (
          documentLegalTextSnapshot &&
          existingData.documentLegalTextSnapshot !== documentLegalTextSnapshot
        ) {
          pendingUpdates.templateId = templateId;
          pendingUpdates.templateVersion = templateVersion;
          pendingUpdates.documentLegalTextSnapshot = documentLegalTextSnapshot;
          pendingUpdates.documentTitleSnapshot = documentTitleSnapshot;
          pendingUpdates.documentTitle = documentTitleSnapshot;
        }

        // Backfill parent data and member birth date if missing
        if (
          !existingData.parentData &&
          (defaultParentData.parentName || defaultParentData.parentPhone)
        ) {
          pendingUpdates.parentData = defaultParentData;
        }
        if (!existingData.memberBirthDate && memberBirthDate) {
          pendingUpdates.memberBirthDate = memberBirthDate;
        }
        if (!existingData.sentToParentUserId && linkedParentUserId) {
          pendingUpdates.sentToParentUserId = linkedParentUserId;
        }
        if (!existingData.presidentSignatureUrl && finalPresidentSignatureUrl) {
          pendingUpdates.presidentSignatureUrl = finalPresidentSignatureUrl;
          pendingUpdates.presidentSignedAt =
            finalPresidentSignedAt || new Date().toISOString();
        }

        if (Object.keys(pendingUpdates).length > 0) {
          await existingDoc.ref.update(pendingUpdates);
        }

        return {
          success: true,
          message: "Линкът за подписване е зареден успешно.",
          data: {
            token: existingData.token,
            requestId: existingDoc.id,
          },
        };
      }
    }

    // Generate secure token (UUIDv4)
    const token = crypto.randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000); // 14 days validity

    const newRequestData = {
      token,
      memberId: input.memberId,
      memberName,
      memberBirthDate,
      siteId,
      documentType,
      documentTitle: documentTitleSnapshot,
      templateId,
      templateVersion,
      documentLegalTextSnapshot,
      documentTitleSnapshot,
      status: "pending",
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      signedAt: null,
      signatureUrl: null,
      sentToParentUserId: linkedParentUserId || null,
      presidentSignatureUrl: finalPresidentSignatureUrl,
      presidentSignedAt: finalPresidentSignedAt,
      parentData:
        defaultParentData.parentName || defaultParentData.parentPhone
          ? defaultParentData
          : null,
      createdBy: {
        uid: user.uid,
        email: user.email || undefined,
      },
    };

    const docRef = await adminDb
      .collection("document_requests")
      .add(newRequestData);

    await logAuditEvent({
      action: "create_document_request",
      targetCollection: "document_requests",
      targetId: docRef.id,
      siteId,
      details: `Генериран линк за подписване: ${documentTitle} за ${memberName}`,
      userId: user.uid,
      userEmail: user.email || undefined,
      metadata: {
        memberId: input.memberId,
        documentType,
        tokenPreview: `${token.slice(0, 6)}...`,
      },
    });

    return {
      success: true,
      message: "Линкът за подписване е генериран успешно.",
      data: {
        token,
        requestId: docRef.id,
      },
    };
  } catch (err: unknown) {
    console.error("Error creating document request:", err);
    return {
      success: false,
      error:
        err instanceof Error ? err.message : "Грешка при генериране на линк.",
    };
  }
}

/**
 * Public action: Fetches safe document request details for the public signing page.
 * Strictly adheres to Least Privilege DTO to prevent data leakage.
 */
export async function getPublicDocumentRequestAction(
  token: string
): Promise<ActionResult<PublicDocumentRequestDTO>> {
  try {
    if (!token || typeof token !== "string" || token.length < 10) {
      return { success: false, error: "Невалиден код за достъп." };
    }

    const clientIp = await getDocRequestClientIp();
    const rate = await checkRateLimit(`doc-req-get:${clientIp}`, 30, 60_000);
    if (!rate.allowed) {
      return {
        success: false,
        error: "Твърде много заявки. Моля, опитайте по-късно.",
      };
    }

    const adminDb = getAdminDb();
    const snap = await adminDb
      .collection("document_requests")
      .where("token", "==", token)
      .limit(1)
      .get();

    if (snap.empty) {
      return {
        success: false,
        error: "Документът не е намерен или линкът е невалиден.",
      };
    }

    const docSnap = snap.docs[0];
    const rawData = docSnap.data();

    // Check expiration
    const expiresAt = new Date(rawData.expiresAt);
    const isExpired = Date.now() > expiresAt.getTime();
    let currentStatus: "pending" | "completed" | "expired" | "cancelled" =
      rawData.status;

    if (currentStatus === "pending" && isExpired) {
      currentStatus = "expired";
    }

    let viewedByParentAt: string | null = rawData.viewedByParentAt || null;
    if (currentStatus === "pending" && !viewedByParentAt) {
      viewedByParentAt = new Date().toISOString();
      try {
        await docSnap.ref.update({ viewedByParentAt });
      } catch {
        // non-blocking
      }
    }

    // Auto-resolve and prefill parent data from parent profile and member record
    let resolvedParentData: ParentData | null = rawData.parentData || null;
    if (
      !resolvedParentData ||
      !resolvedParentData.parentName ||
      !resolvedParentData.parentPhone ||
      !resolvedParentData.parentEmail ||
      !resolvedParentData.parentAddress ||
      !resolvedParentData.participationType
    ) {
      try {
        let pName = resolvedParentData?.parentName || "";
        let pPhone = resolvedParentData?.parentPhone || "";
        let pEmail = resolvedParentData?.parentEmail || "";
        let pAddress = resolvedParentData?.parentAddress || "";
        let secondPName = resolvedParentData?.secondParentName || "";
        let secondPPhone = resolvedParentData?.secondParentPhone || "";
        let partType = resolvedParentData?.participationType || "";

        // 1. Check parent_users collection
        if (rawData.sentToParentUserId) {
          const pUserDoc = await adminDb
            .collection("parent_users")
            .doc(rawData.sentToParentUserId)
            .get();
          if (pUserDoc.exists) {
            const pData = pUserDoc.data() || {};
            if (!pName && pData.name) pName = pData.name as string;
            if (!pPhone && pData.phone) pPhone = pData.phone as string;
            if (!pEmail && pData.email) pEmail = pData.email as string;
          }
        } else if (rawData.memberId) {
          const pUsersSnap = await adminDb
            .collection("parent_users")
            .where("linkedMemberIds", "array-contains", rawData.memberId)
            .where("status", "==", "active")
            .limit(1)
            .get();
          if (!pUsersSnap.empty) {
            const pData = pUsersSnap.docs[0].data() || {};
            if (!pName && pData.name) pName = pData.name as string;
            if (!pPhone && pData.phone) pPhone = pData.phone as string;
            if (!pEmail && pData.email) pEmail = pData.email as string;
          }
        }

        // 2. Check members collection
        if (rawData.memberId) {
          const mDoc = await adminDb
            .collection("members")
            .doc(rawData.memberId)
            .get();
          if (mDoc.exists) {
            const mData = mDoc.data() || {};
            if (!pName) {
              pName =
                (mData.parentName as string) ||
                (mData.fatherName as string) ||
                (mData.motherName as string) ||
                "";
            }
            if (!pPhone) {
              pPhone =
                (mData.parentPhone as string) ||
                (mData.fatherPhone as string) ||
                (mData.motherPhone as string) ||
                (mData.phone as string) ||
                "";
            }
            if (!pEmail) {
              pEmail =
                (mData.parentEmail as string) || (mData.email as string) || "";
            }
            if (!pAddress) {
              pAddress =
                (mData.parentAddress as string) ||
                (mData.address as string) ||
                "";
            }
            if (!secondPName) {
              secondPName =
                (mData.secondParentName as string) ||
                (mData.motherName && pName !== mData.motherName
                  ? (mData.motherName as string)
                  : "");
            }
            if (!secondPPhone) {
              secondPPhone =
                (mData.secondParentPhone as string) ||
                (mData.motherPhone && pPhone !== mData.motherPhone
                  ? (mData.motherPhone as string)
                  : "");
            }
            if (!partType) {
              partType =
                (mData.participationType as string) ||
                "Месечен абонамент - 1 дете (20 EUR)";
            }
          }
        }

        resolvedParentData = {
          parentName: pName,
          parentPhone: pPhone,
          parentEmail: pEmail,
          parentAddress: pAddress,
          secondParentName: secondPName,
          secondParentPhone: secondPPhone,
          participationType: partType || "Месечен абонамент - 1 дете (20 EUR)",
          notes: resolvedParentData?.notes || null,
        };
      } catch (err) {
        console.warn("Could not dynamically resolve parent data:", err);
      }
    }

    // Dynamically resolve president signature if missing
    let presidentSigUrl = rawData.presidentSignatureUrl || null;
    let presidentSignedAt = rawData.presidentSignedAt || null;
    if (!presidentSigUrl) {
      try {
        const chairSnap = await adminDb
          .collection("club_settings")
          .doc("chairperson")
          .get();
        if (chairSnap.exists) {
          presidentSigUrl = (chairSnap.data()?.signatureUrl as string) || null;
          if (presidentSigUrl && !presidentSignedAt) {
            presidentSignedAt = rawData.createdAt || new Date().toISOString();
          }
        }
      } catch {
        // non-blocking fallback
      }
    }

    // Safe DTO - only return required public fields
    const safeDto: PublicDocumentRequestDTO = {
      id: docSnap.id,
      token: rawData.token,
      memberId: rawData.memberId,
      memberName: rawData.memberName,
      memberBirthDate: rawData.memberBirthDate || null,
      documentType: rawData.documentType,
      documentTitle: rawData.documentTitle,
      siteId: rawData.siteId || "bkgalabovo",
      status: currentStatus,
      createdAt: rawData.createdAt,
      expiresAt: rawData.expiresAt,
      viewedByParentAt,
      sentToParentUserId: rawData.sentToParentUserId || null,
      signedAt: rawData.signedAt || null,
      parentData: resolvedParentData,
      signatureUrl: rawData.signatureUrl || null,
      secondParentSignatureUrl: rawData.secondParentSignatureUrl || null,
      memberSignatureUrl: rawData.memberSignatureUrl || null,
      presidentSignatureUrl: presidentSigUrl,
      presidentSignedAt: presidentSignedAt,
      templateId: rawData.templateId || null,
      templateVersion: rawData.templateVersion || 1,
      documentLegalTextSnapshot: rawData.documentLegalTextSnapshot || null,
      documentTitleSnapshot:
        rawData.documentTitleSnapshot || rawData.documentTitle,
    };

    return {
      success: true,
      data: safeDto,
    };
  } catch (err: unknown) {
    console.error("Error fetching public document request:", err);
    return {
      success: false,
      error: "Грешка при зареждане на документа.",
    };
  }
}

/**
 * Public action: Submits the signed document from the parent.
 */
export async function submitSignedDocumentAction(input: {
  token: string;
  parentData: ParentData;
  signatureBase64: string;
  secondParentSignatureBase64?: string | null;
  memberSignatureBase64?: string | null;
  metadata?: {
    userAgent?: string;
  };
}): Promise<ActionResult<{ signedAt: string }>> {
  try {
    const { token, signatureBase64 } = input;

    // Validate token
    if (!token || typeof token !== "string") {
      return { success: false, error: "Невалиден токен." };
    }

    const clientIp = await getDocRequestClientIp();
    const rate = await checkRateLimit(`doc-req-sign:${clientIp}`, 15, 60_000);
    if (!rate.allowed) {
      return {
        success: false,
        error: "Твърде много опити. Моля, изчакайте минута.",
      };
    }

    // Validate signature string (must be PNG/JPEG/WEBP data URL within size cap)
    if (!isValidSignatureDataUrl(signatureBase64)) {
      return {
        success: false,
        error: "Моля, положете валиден електронен подпис (PNG/JPEG/WEBP).",
      };
    }
    if (
      input.secondParentSignatureBase64 &&
      !isValidSignatureDataUrl(input.secondParentSignatureBase64)
    ) {
      return {
        success: false,
        error: "Невалиден формат на подписа на втория родител.",
      };
    }
    if (
      input.memberSignatureBase64 &&
      !isValidSignatureDataUrl(input.memberSignatureBase64)
    ) {
      return {
        success: false,
        error: "Невалиден формат на подписа на състезателя.",
      };
    }

    // Validate parentData
    const parentParse = ParentDataSchema.safeParse(input.parentData);
    if (!parentParse.success) {
      const issue =
        parentParse.error.issues[0]?.message || "Невалидни данни за родител.";
      return { success: false, error: issue };
    }
    const parentData = parentParse.data;

    const adminDb = getAdminDb();
    const snap = await adminDb
      .collection("document_requests")
      .where("token", "==", token)
      .limit(1)
      .get();

    if (snap.empty) {
      return { success: false, error: "Документът не е намерен." };
    }

    const docSnap = snap.docs[0];
    const signedAt = new Date().toISOString();

    const txResult = await adminDb.runTransaction(async (tx) => {
      const freshDocSnap = await tx.get(docSnap.ref);
      if (!freshDocSnap.exists) {
        return { error: "Документът не е намерен.", docData: null };
      }
      const docData = freshDocSnap.data()!;

      if (docData.status === "completed") {
        return {
          error:
            "Този документ вече е бил подписан и не може да се променя повторно.",
          docData: null,
        };
      }

      if (docData.status === "cancelled") {
        return {
          error: "Този линк е бил анулиран от администратор.",
          docData: null,
        };
      }

      if (new Date(docData.expiresAt).getTime() < Date.now()) {
        return {
          error: "Срокът за подписване на този линк е изтекъл.",
          docData: null,
        };
      }

      const memberRef = adminDb.collection("members").doc(docData.memberId);
      const memberDoc = await tx.get(memberRef);

      const docUpdates: Record<string, unknown> = {
        status: "completed",
        viewedByParentAt: docData.viewedByParentAt || signedAt,
        signedAt,
        signatureUrl: signatureBase64,
        secondParentSignatureUrl: input.secondParentSignatureBase64 || null,
        memberSignatureUrl: input.memberSignatureBase64 || null,
        parentData,
        metadata: {
          userAgent: input.metadata?.userAgent || "Unknown",
          signedAtTimestamp: FieldValue.serverTimestamp(),
        },
      };

      if (
        docData.documentType === "membershipApplication" &&
        parentData.participationType &&
        typeof docData.documentLegalTextSnapshot === "string"
      ) {
        const selectedPlan = parentData.participationType;
        const compiled = docData.documentLegalTextSnapshot.replace(
          /•\s*Месечен абонамент[\s\S]*?•\s*Единично посещение[^\n]*/i,
          `[✓] Избрана форма на участие: ${selectedPlan}`
        );
        docUpdates.documentLegalTextSnapshot = compiled;
      }

      tx.update(docSnap.ref, docUpdates);

      if (memberDoc.exists) {
        const docType = docData.documentType as DocumentType;
        const memberUpdates: Record<string, unknown> = {
          updatedAt: FieldValue.serverTimestamp(),
        };

        if (parentData.participationType) {
          memberUpdates.participationType = parentData.participationType;
        }

        if (parentData.parentName) {
          memberUpdates.parentName = parentData.parentName;
        }
        if (parentData.parentPhone) {
          memberUpdates.parentPhone = parentData.parentPhone;
        }
        if (parentData.parentEmail) {
          memberUpdates.parentEmail = parentData.parentEmail;
        }
        if (parentData.parentAddress) {
          memberUpdates.address = parentData.parentAddress;
          memberUpdates.parentAddress = parentData.parentAddress;
        }
        if (parentData.secondParentName !== undefined) {
          memberUpdates.secondParentName = parentData.secondParentName || null;
        }
        if (parentData.secondParentPhone !== undefined) {
          memberUpdates.secondParentPhone =
            parentData.secondParentPhone || null;
        }

        if (docType === "membershipApplication") {
          memberUpdates.hasMembershipApplication = true;
          memberUpdates.membershipApplicationHandedAt = signedAt;
          memberUpdates.membershipApplicationUrl = signatureBase64;
          memberUpdates.membershipApplicationSignatureUrl = signatureBase64;
        } else if (docType === "signedDeclaration") {
          memberUpdates.hasSignedDeclaration = true;
          memberUpdates.signedDeclarationHandedAt = signedAt;
          memberUpdates.signedDeclarationUrl = signatureBase64;
          memberUpdates.signedDeclarationSignatureUrl = signatureBase64;
        } else if (docType === "safetyInstruction") {
          memberUpdates.hasSafetyInstruction = true;
          memberUpdates.safetyInstructionHandedAt = signedAt;
          memberUpdates.safetyInstructionUrl = signatureBase64;
          memberUpdates.safetyInstructionSignatureUrl = signatureBase64;
          memberUpdates.safetyDeclarationSignatureUrl = signatureBase64;
        } else if (docType === "travelDeclaration") {
          memberUpdates.hasTravelDeclaration = true;
          memberUpdates.travelDeclarationHandedAt = signedAt;
          memberUpdates.travelDeclarationUrl = signatureBase64;
          memberUpdates.travelDeclarationSignatureUrl = signatureBase64;
        } else if (docType === "internalRules") {
          memberUpdates.hasInternalRules = true;
          memberUpdates.internalRulesHandedAt = signedAt;
          memberUpdates.internalRulesUrl = signatureBase64;
          memberUpdates.internalRulesSignatureUrl = signatureBase64;
        } else if (docType === "terminationRequest") {
          memberUpdates.hasTerminationRequest = true;
          memberUpdates.terminationRequestHandedAt = signedAt;
          memberUpdates.terminationRequestUrl = signatureBase64;
          memberUpdates.terminationRequestSignatureUrl = signatureBase64;
        } else if (docType === "amateurContract") {
          memberUpdates.hasAmateurContract = true;
          memberUpdates.amateurContractHandedAt = signedAt;
          memberUpdates.amateurContractUrl = signatureBase64;
          memberUpdates.amateurContractSignatureUrl = signatureBase64;
        } else if (docType === "licenseApplication") {
          memberUpdates.hasLicenseApplication = true;
          memberUpdates.licenseApplicationHandedAt = signedAt;
          memberUpdates.licenseApplicationUrl = signatureBase64;
          memberUpdates.licenseApplicationSignatureUrl = signatureBase64;
        }

        if (input.secondParentSignatureBase64) {
          memberUpdates[`${docType}SecondParentSignatureUrl`] =
            input.secondParentSignatureBase64;
        }
        if (input.memberSignatureBase64) {
          memberUpdates[`${docType}MemberSignatureUrl`] =
            input.memberSignatureBase64;
        }

        tx.update(memberRef, memberUpdates);
      }

      return { error: null, docData };
    });

    if (txResult.error || !txResult.docData) {
      return { success: false, error: txResult.error || "Грешка при запис." };
    }
    const docData = txResult.docData;

    // 2a. Allocate sequential document number for online-signed document
    try {
      if (
        isDocumentNumberKey(docData.documentType) &&
        !docData.documentNumber
      ) {
        const numberRecord = await allocateDocumentNumber(adminDb, {
          siteId: docData.siteId || "bkgalabovo",
          documentKey: docData.documentType,
          memberId: docData.memberId,
          memberName: docData.memberName || "Член на клуба",
          channel: "online_link",
        });
        await docSnap.ref.update({
          documentNumber: numberRecord.number,
          documentNumberId: numberRecord.id,
        });
      }
    } catch (numErr) {
      console.warn(
        "Could not allocate online document number for request:",
        docSnap.id,
        numErr
      );
    }

    // 2b. Update linked Parent Portal user activity so Admin immediately sees the signature in Parent Portal logs
    try {
      const parentSnap = await adminDb
        .collection("parent_users")
        .where("linkedMemberIds", "array-contains", docData.memberId)
        .limit(5)
        .get();
      if (!parentSnap.empty) {
        const targetParentDoc =
          parentSnap.docs.find((d) => d.id === docData.sentToParentUserId) ||
          parentSnap.docs[0];
        const actionTitle = `✍️ Подписан документ: ${docData.documentTitle}`;
        const pUpdates: Record<string, unknown> = {
          lastActiveAt: signedAt,
          lastAction: actionTitle,
          lastActionAt: signedAt,
          updatedAt: signedAt,
        };

        await targetParentDoc.ref.update(pUpdates);
      }
    } catch {
      // non-blocking
    }

    // 3. Log audit event
    await logAuditEvent({
      action: "sign_document_request",
      targetCollection: "document_requests",
      targetId: docSnap.id,
      siteId: docData.siteId || "bkgalabovo",
      details: `Документът "${docData.documentTitle}" за ${docData.memberName} беше успешно подписан онлайн от ${parentData.parentName}`,
      userId: "parent_online",
      userEmail: parentData.parentEmail || undefined,
      metadata: {
        memberId: docData.memberId,
        memberName: docData.memberName,
        documentType: docData.documentType,
        parentName: parentData.parentName,
        parentPhone: parentData.parentPhone,
        signedAt,
      },
    });

    // Revalidate relevant pages & invalidate parent dashboard cache
    serverCache.invalidatePattern("members:");
    serverCache.invalidatePattern("parent-dashboard:");
    revalidatePath("/members");
    revalidatePath(`/members/${docData.memberId}`);
    revalidatePath("/club/parents");
    revalidatePath("/parents");

    return {
      success: true,
      message:
        "Документът е подписан и записан успешно в профила на състезателя!",
      data: { signedAt },
    };
  } catch (err: unknown) {
    console.error("Error submitting signed document:", err);
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Грешка при подписване на документа.",
    };
  }
}

/**
 * Admin action: Cancel/revoke an existing document request.
 */
export async function cancelDocumentRequestAction(input: {
  requestId: string;
  idToken: string;
}): Promise<ActionResult> {
  try {
    const user = await ensureAdmin(input.idToken);
    const adminDb = getAdminDb();

    const docRef = adminDb.collection("document_requests").doc(input.requestId);
    const snap = await docRef.get();

    if (!snap.exists) {
      return { success: false, error: "Заявката не е намерена." };
    }

    const data = snap.data() || {};
    const docSiteId =
      typeof data.siteId === "string" && data.siteId
        ? data.siteId
        : "bkgalabovo";
    await ensureAdminWithSite(input.idToken, docSiteId);
    if (data.status === "completed") {
      return {
        success: false,
        error: "Подписан документ не може да бъде анулиран.",
      };
    }

    await docRef.update({
      status: "cancelled",
      cancelledAt: new Date().toISOString(),
      cancelledBy: {
        uid: user.uid,
        email: user.email || undefined,
      },
    });

    return {
      success: true,
      message: "Линкът за подписване е анулиран успешно.",
    };
  } catch (err: unknown) {
    console.error("Error cancelling document request:", err);
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Грешка при анулиране на заявката.",
    };
  }
}

/**
 * Admin action: Permanently delete a document request from the database (Firestore).
 * Cleans up the record from `document_requests` and, if it was a completed signed document,
 * resets the member's profile document fields (if no other completed request exists).
 */
export async function deleteDocumentRequestAction(input: {
  requestId: string;
  idToken?: string;
}): Promise<ActionResult> {
  try {
    const user = await ensureAdmin(input.idToken);
    const adminDb = getAdminDb();

    const docRef = adminDb.collection("document_requests").doc(input.requestId);
    const snap = await docRef.get();

    if (!snap.exists) {
      return {
        success: false,
        error: "Заявката не е намерена в базата данни.",
      };
    }

    const docData = snap.data() || {};
    const docSiteId =
      typeof docData.siteId === "string" && docData.siteId
        ? docData.siteId
        : "bkgalabovo";
    await ensureAdminWithSite(input.idToken, docSiteId);

    // 1. If completed, clean member profile fields if no other completed request exists
    if (docData.memberId && docData.status === "completed") {
      const otherCompletedSnap = await adminDb
        .collection("document_requests")
        .where("memberId", "==", docData.memberId)
        .where("documentType", "==", docData.documentType)
        .where("status", "==", "completed")
        .get();

      // Only clean member profile if this was the only completed document of this type
      const otherDocs = otherCompletedSnap.docs.filter(
        (d) => d.id !== input.requestId
      );
      if (otherDocs.length === 0) {
        const memberRef = adminDb.collection("members").doc(docData.memberId);
        const memberSnap = await memberRef.get();
        if (memberSnap.exists) {
          const memberUpdates: Record<string, unknown> = {};
          const docType = docData.documentType;

          if (
            docType === "membershipApplication" ||
            docType === "membership_application"
          ) {
            memberUpdates.hasMembershipApplication = false;
            memberUpdates.membershipApplicationUrl = FieldValue.delete();
            memberUpdates.membershipApplicationSignatureUrl =
              FieldValue.delete();
            memberUpdates.membershipApplicationHandedAt = FieldValue.delete();
          } else if (
            docType === "internalRules" ||
            docType === "internal_rules"
          ) {
            memberUpdates.hasInternalRules = false;
            memberUpdates.internalRulesUrl = FieldValue.delete();
            memberUpdates.internalRulesSignatureUrl = FieldValue.delete();
            memberUpdates.internalRulesHandedAt = FieldValue.delete();
          } else if (
            docType === "safetyInstruction" ||
            docType === "safety_instruction"
          ) {
            memberUpdates.hasSafetyInstruction = false;
            memberUpdates.safetyInstructionUrl = FieldValue.delete();
            memberUpdates.safetyInstructionSignatureUrl = FieldValue.delete();
            memberUpdates.safetyInstructionHandedAt = FieldValue.delete();
            memberUpdates.hasSafetyDeclaration = false;
            memberUpdates.safetyDeclarationSignatureUrl = FieldValue.delete();
            memberUpdates.safetyDeclarationHandedAt = FieldValue.delete();
          } else if (
            docType === "travelDeclaration" ||
            docType === "travel_declaration"
          ) {
            memberUpdates.hasTravelDeclaration = false;
            memberUpdates.travelDeclarationUrl = FieldValue.delete();
            memberUpdates.travelDeclarationSignatureUrl = FieldValue.delete();
            memberUpdates.travelDeclarationHandedAt = FieldValue.delete();
          } else if (
            docType === "signedDeclaration" ||
            docType === "informed_consent"
          ) {
            memberUpdates.hasSignedDeclaration = false;
            memberUpdates.signedDeclarationUrl = FieldValue.delete();
            memberUpdates.signedDeclarationSignatureUrl = FieldValue.delete();
            memberUpdates.signedDeclarationHandedAt = FieldValue.delete();
          } else if (
            docType === "terminationRequest" ||
            docType === "termination_request"
          ) {
            memberUpdates.hasTerminationRequest = false;
            memberUpdates.terminationRequestUrl = FieldValue.delete();
            memberUpdates.terminationRequestSignatureUrl = FieldValue.delete();
            memberUpdates.terminationRequestHandedAt = FieldValue.delete();
          } else if (
            docType === "amateurContract" ||
            docType === "amateur_contract"
          ) {
            memberUpdates.hasAmateurContract = false;
            memberUpdates.amateurContractUrl = FieldValue.delete();
            memberUpdates.amateurContractSignatureUrl = FieldValue.delete();
            memberUpdates.amateurContractHandedAt = FieldValue.delete();
          } else if (
            docType === "licenseApplication" ||
            docType === "license_application"
          ) {
            memberUpdates.hasLicenseApplication = false;
            memberUpdates.licenseApplicationUrl = FieldValue.delete();
            memberUpdates.licenseApplicationSignatureUrl = FieldValue.delete();
            memberUpdates.licenseApplicationHandedAt = FieldValue.delete();
          } else if (docType === "full_membership_pack") {
            memberUpdates.hasMembershipApplication = false;
            memberUpdates.membershipApplicationUrl = FieldValue.delete();
            memberUpdates.membershipApplicationSignatureUrl =
              FieldValue.delete();
            memberUpdates.membershipApplicationHandedAt = FieldValue.delete();
            memberUpdates.hasSignedDeclaration = false;
            memberUpdates.signedDeclarationUrl = FieldValue.delete();
            memberUpdates.signedDeclarationSignatureUrl = FieldValue.delete();
            memberUpdates.signedDeclarationHandedAt = FieldValue.delete();
            memberUpdates.hasSafetyInstruction = false;
            memberUpdates.safetyInstructionUrl = FieldValue.delete();
            memberUpdates.safetyInstructionSignatureUrl = FieldValue.delete();
            memberUpdates.safetyInstructionHandedAt = FieldValue.delete();
            memberUpdates.hasInternalRules = false;
            memberUpdates.internalRulesUrl = FieldValue.delete();
            memberUpdates.internalRulesSignatureUrl = FieldValue.delete();
            memberUpdates.internalRulesHandedAt = FieldValue.delete();
          }

          if (Object.keys(memberUpdates).length > 0) {
            await memberRef.update(memberUpdates);
          }
        }
      }
    }

    // 2. Delete the document request record from Firestore
    await docRef.delete();

    // 3. Log audit event
    await logAuditEvent({
      action: "delete_document_request",
      targetCollection: "document_requests",
      targetId: input.requestId,
      siteId: docData.siteId || "bkgalabovo",
      details: `Документът "${docData.documentTitle || docData.documentType}" за ${docData.memberName || "състезател"} беше изтрит от базата данни от ${user.email || user.uid}`,
      userId: user.uid,
      userEmail: user.email || undefined,
      metadata: {
        memberId: docData.memberId,
        memberName: docData.memberName,
        documentType: docData.documentType,
        status: docData.status,
      },
    });

    // 4. Revalidate cache
    serverCache.invalidatePattern("members:");
    serverCache.invalidatePattern("parent-dashboard:");
    revalidatePath("/documents");
    revalidatePath("/members");
    if (docData.memberId) {
      revalidatePath(`/members/${docData.memberId}`);
    }
    revalidatePath("/parents");
    revalidatePath("/parents/accounts");
    revalidatePath("/club/parents");

    return {
      success: true,
      message: "Документът беше успешно изтрит от базата данни.",
    };
  } catch (err: unknown) {
    console.error("Error deleting document request:", err);
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Грешка при изтриване на записа от базата данни.",
    };
  }
}

/**
 * Admin action: Fetch all document requests for a member.
 */
export async function getMemberDocumentRequestsAction(input: {
  memberId: string;
  idToken: string;
}): Promise<ActionResult<DocumentRequest[]>> {
  try {
    await ensureAdmin(input.idToken);
    const adminDb = getAdminDb();

    const snap = await adminDb
      .collection("document_requests")
      .where("memberId", "==", input.memberId)
      .get();

    const requests: DocumentRequest[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ...data,
      } as DocumentRequest;
    });

    // In-memory sort by createdAt descending
    requests.sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return timeB - timeA;
    });

    return {
      success: true,
      data: serializeFirestoreData(requests) as DocumentRequest[],
    };
  } catch (err: unknown) {
    console.error("Error fetching member document requests:", err);
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Грешка при зареждане на историята на заявките.",
    };
  }
}

/**
 * Admin action: Electronically sign a document request as the Club President.
 */
export async function signAsPresidentAction(input: {
  requestId: string;
  idToken: string;
  signatureBase64: string;
}): Promise<ActionResult<{ presidentSignedAt: string }>> {
  try {
    const adminUser = await ensureAdmin(input.idToken);
    const adminDb = getAdminDb();

    if (!input.requestId) {
      return { success: false, error: "Липсва ID на документа." };
    }

    if (!isValidSignatureDataUrl(input.signatureBase64)) {
      return {
        success: false,
        error: "Моля, положете валиден подпис на председател (PNG/JPEG/WEBP).",
      };
    }

    const docRef = adminDb.collection("document_requests").doc(input.requestId);
    const docSnap = await docRef.get();
    if (!docSnap.exists) {
      return { success: false, error: "Документът не е намерен." };
    }

    const presidentSignedAt = new Date().toISOString();

    await docRef.update({
      presidentSignatureUrl: input.signatureBase64,
      presidentSignedAt,
      updatedAt: FieldValue.serverTimestamp(),
    });

    await logAuditEvent({
      action: "sign_document_request",
      targetCollection: "document_requests",
      targetId: input.requestId,
      siteId: docSnap.data()?.siteId || "bkgalabovo",
      details: `Председателят подписа електронно документ: ${docSnap.data()?.documentTitle || input.requestId}`,
      userId: adminUser.uid,
      userEmail: adminUser.email || undefined,
    });

    serverCache.invalidatePattern("parent-dashboard:");
    revalidatePath("/club/parents");
    revalidatePath("/parents");

    return {
      success: true,
      message: "Документът беше подписан успешно от Председателя!",
      data: { presidentSignedAt },
    };
  } catch (err: unknown) {
    console.error("President sign error:", err);
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Грешка при подписване като председател.",
    };
  }
}
