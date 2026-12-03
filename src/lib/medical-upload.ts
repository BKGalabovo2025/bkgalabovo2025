import "server-only";

import crypto from "crypto";

import { getAdminDb } from "@/lib/firebase-admin";

const ALLOWED_MEDICAL_MIMES = new Map<string, string>([
  ["image/jpeg", "jpg"],
  ["image/jpg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["application/pdf", "pdf"],
]);

const MAX_MEDICAL_BYTES = 10 * 1024 * 1024; // 10MB
const FIRESTORE_CHUNK_SIZE = 600 * 1024; // 600KB binary per chunk

export function validateMedicalCertificateDataUrl(dataUrl: string): {
  mimeType: string;
  ext: string;
  buffer: Buffer;
} {
  if (!dataUrl || typeof dataUrl !== "string") {
    throw new Error("Липсва прикачен файл.");
  }

  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) {
    throw new Error("Невалиден формат на файла (очаква се Data URL).");
  }

  const header = dataUrl.slice(0, commaIdx).toLowerCase();
  const base64Data = dataUrl.slice(commaIdx + 1);
  if (!header.includes(";base64") || !base64Data) {
    throw new Error("Невалидно base64 съдържание на файла.");
  }

  const mimeMatch = header.match(/^data:([^;]+);/);
  const rawMime = mimeMatch?.[1]?.trim() || "";
  const ext = ALLOWED_MEDICAL_MIMES.get(rawMime);
  if (!ext) {
    throw new Error(
      "Неразрешен тип файл. Позволени са само JPG, PNG, WEBP и PDF."
    );
  }

  const normalizedMime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
  const buffer = Buffer.from(base64Data, "base64");
  if (buffer.length === 0 || buffer.length > MAX_MEDICAL_BYTES) {
    throw new Error("Размерът на файла трябва да е между 1 B и 10 MB.");
  }

  return { mimeType: normalizedMime, ext, buffer };
}

/**
 * Stores a medical certificate privately in Firestore chunked storage (`sites/{siteId}/uploaded_files`)
 * and returns an authenticated `/api/upload` URL (never public Cloud Storage).
 */
export async function savePrivateMedicalCertificate(params: {
  siteId: string;
  memberId: string;
  fileBase64: string;
  fileName?: string;
}): Promise<string> {
  const { mimeType, ext, buffer } = validateMedicalCertificateDataUrl(
    params.fileBase64
  );

  const fileId = crypto.randomUUID();
  const safeBaseName = (params.fileName || `medical_${params.memberId}.${ext}`)
    .replace(/[^\p{L}\p{N}._-]+/gu, "_")
    .slice(0, 120);
  const storagePath = `medical/${params.memberId}/${fileId}.${ext}`;

  const adminDb = getAdminDb();
  const fileDocRef = adminDb
    .collection("sites")
    .doc(params.siteId)
    .collection("uploaded_files")
    .doc(fileId);

  const now = new Date().toISOString();
  if (buffer.length <= FIRESTORE_CHUNK_SIZE) {
    await fileDocRef.set({
      id: fileId,
      name: safeBaseName,
      contentType: mimeType,
      size: buffer.length,
      path: storagePath,
      memberId: params.memberId,
      data: buffer.toString("base64"),
      createdAt: now,
    });
  } else {
    const totalChunks = Math.ceil(buffer.length / FIRESTORE_CHUNK_SIZE);
    const batch = adminDb.batch();
    batch.set(fileDocRef, {
      id: fileId,
      name: safeBaseName,
      contentType: mimeType,
      size: buffer.length,
      path: storagePath,
      memberId: params.memberId,
      chunksCount: totalChunks,
      createdAt: now,
    });
    for (let i = 0; i < totalChunks; i++) {
      const start = i * FIRESTORE_CHUNK_SIZE;
      const end = Math.min(start + FIRESTORE_CHUNK_SIZE, buffer.length);
      const chunkRef = fileDocRef
        .collection("chunks")
        .doc(String(i).padStart(4, "0"));
      batch.set(chunkRef, {
        index: i,
        data: buffer.subarray(start, end).toString("base64"),
      });
    }
    await batch.commit();
  }

  return `/api/upload?fileId=${fileId}&siteId=${encodeURIComponent(params.siteId)}&fileName=${encodeURIComponent(safeBaseName)}`;
}
