import fs from "fs/promises";
import path from "path";

import { getAdminDb } from "@/lib/firebase-admin";

export interface StoredFileResult {
  buffer: Buffer;
  mimeType: string;
  name: string;
}

/**
 * Assembles a stored file's Buffer from either inline base64 `data`
 * or its ordered `chunks` subcollection in Firestore.
 */
export async function assembleFileDocBuffer(
  docRef: FirebaseFirestore.DocumentReference,
  data: FirebaseFirestore.DocumentData | undefined
): Promise<Buffer | null> {
  if (!data) return null;

  if (typeof data.data === "string" && data.data.length > 0) {
    return Buffer.from(data.data, "base64");
  }

  const chunksSnap = await docRef
    .collection("chunks")
    .orderBy("index", "asc")
    .get();
  if (chunksSnap.empty) return null;

  const parts: Buffer[] = [];
  chunksSnap.forEach((c) => {
    const b64 = c.data()?.data;
    if (typeof b64 === "string" && b64.length > 0) {
      parts.push(Buffer.from(b64, "base64"));
    }
  });

  if (parts.length === 0) return null;
  return Buffer.concat(parts);
}

function inferMimeFromExtension(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  switch (ext) {
    case ".pdf":
      return "application/pdf";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    case ".rtf":
      return "application/rtf";
    default:
      return "application/octet-stream";
  }
}

/**
 * Reads a stored file buffer from `sites/{siteId}/uploaded_files/{fileId}`,
 * falling back to the backup Firestore instance and (in non-production)
 * to `local-cloud-backup/files/{siteId}`.
 */
export async function readStoredFileBuffer(options: {
  siteId: string;
  fileId: string;
  fallbackName?: string;
  fallbackType?: string;
  includeLocalBackup?: boolean;
}): Promise<StoredFileResult | null> {
  const {
    siteId,
    fileId,
    fallbackName = "document",
    fallbackType = "application/octet-stream",
    includeLocalBackup = true,
  } = options;

  if (!siteId || !fileId) return null;

  const readFromDb = async (
    db: FirebaseFirestore.Firestore
  ): Promise<StoredFileResult | null> => {
    const ref = db
      .collection("sites")
      .doc(siteId)
      .collection("uploaded_files")
      .doc(fileId);
    const snap = await ref.get();
    if (!snap.exists) return null;

    const data = snap.data() || {};
    const buffer = await assembleFileDocBuffer(ref, data);
    if (!buffer) return null;

    return {
      buffer,
      mimeType: String(data.contentType || fallbackType),
      name: String(data.name || fallbackName),
    };
  };

  try {
    const primaryRes = await readFromDb(getAdminDb());
    if (primaryRes) return primaryRes;
  } catch {
    // Fallback to backup DB
  }

  try {
    const { getBackupDb } = await import("@/lib/firebase-admin-backup");
    const backupDb = getBackupDb();
    if (backupDb) {
      const backupRes = await readFromDb(backupDb);
      if (backupRes) return backupRes;
    }
  } catch {
    // Ignore backup error
  }

  if (includeLocalBackup && process.env.NODE_ENV !== "production") {
    try {
      const dir = path.join(
        process.cwd(),
        "local-cloud-backup",
        "files",
        siteId
      );
      const entries = await fs.readdir(dir);
      const match = entries.find((e) => e.startsWith(`${fileId}_`));
      if (match) {
        const buffer = await fs.readFile(path.join(dir, match));
        return {
          buffer,
          mimeType: inferMimeFromExtension(match),
          name: fallbackName || match,
        };
      }
    } catch {
      // Ignore missing local backup
    }
  }

  return null;
}
