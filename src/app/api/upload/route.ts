import crypto from "crypto";
import fs from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import path from "path";
import pathPosix from "path/posix";

import { getSiteConfig } from "@/config/sites";
import {
  extractAllowedSites,
  getAuthUser,
  isUserSuperAdmin,
} from "@/lib/auth-utils";
import { getAdminStorage } from "@/lib/firebase-admin";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { assembleFileDocBuffer } from "@/lib/server/stored-file-reader";

const FIRESTORE_MAX_FILE_SIZE = 15 * 1024 * 1024; // 15MB max per file using Firestore chunking
const FIRESTORE_CHUNK_SIZE = 600 * 1024; // 600KB binary per chunk (~800KB base64, safe under 1MB Firestore doc limit)

const ALLOWED_UPLOAD_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
]);

const SAFE_INLINE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "application/pdf",
]);

function isUserAdmin(user: {
  admin?: unknown;
  email?: string | null;
}): boolean {
  return Boolean(
    user.admin ||
    user.email === "bkgalabovo2014@gmail.com" ||
    user.email === "recoveryzonebyzm@gmail.com"
  );
}

function sanitizeAndValidateStoragePath(
  rawPath: string,
  allowedPrefixes: string[]
): { valid: boolean; normalizedPath: string } {
  if (!rawPath || typeof rawPath !== "string") {
    return { valid: false, normalizedPath: "" };
  }

  let decodedPath = rawPath;
  try {
    decodedPath = decodeURIComponent(rawPath);
    if (decodedPath.includes("%")) {
      decodedPath = decodeURIComponent(decodedPath);
    }
  } catch {
    return { valid: false, normalizedPath: "" };
  }

  const cleanPath = decodedPath.replace(/[\0\r\n]/g, "").replace(/\\/g, "/");
  const normalized = pathPosix.normalize(cleanPath).replace(/^\/+/, "");

  if (
    normalized.startsWith("..") ||
    normalized.includes("/../") ||
    normalized.endsWith("/..") ||
    normalized === ".."
  ) {
    return { valid: false, normalizedPath: "" };
  }

  const isAllowed = allowedPrefixes.some((prefix) => {
    const cleanPrefix = prefix.replace(/^\/+/, "");
    return normalized === cleanPrefix || normalized.startsWith(cleanPrefix);
  });

  return { valid: isAllowed, normalizedPath: normalized };
}

async function saveFileToFirestore(
  file: File,
  normalizedPath: string,
  userSiteId: string
): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const fileBuffer = Buffer.from(arrayBuffer);
  const fileId = crypto.randomUUID();

  const adminDb = (await import("@/lib/firebase-admin")).getAdminDb();
  const fileDocRef = adminDb
    .collection("sites")
    .doc(userSiteId)
    .collection("uploaded_files")
    .doc(fileId);

  if (fileBuffer.length <= FIRESTORE_CHUNK_SIZE) {
    await fileDocRef.set({
      id: fileId,
      name: file.name,
      contentType: file.type || "application/octet-stream",
      size: file.size,
      path: normalizedPath,
      data: fileBuffer.toString("base64"),
      createdAt: new Date().toISOString(),
    });
  } else {
    const totalChunks = Math.ceil(fileBuffer.length / FIRESTORE_CHUNK_SIZE);
    const batch = adminDb.batch();

    batch.set(fileDocRef, {
      id: fileId,
      name: file.name,
      contentType: file.type || "application/octet-stream",
      size: file.size,
      path: normalizedPath,
      chunksCount: totalChunks,
      createdAt: new Date().toISOString(),
    });

    for (let i = 0; i < totalChunks; i++) {
      const chunkStart = i * FIRESTORE_CHUNK_SIZE;
      const chunkEnd = Math.min(
        chunkStart + FIRESTORE_CHUNK_SIZE,
        fileBuffer.length
      );
      const chunkSlice = fileBuffer.subarray(chunkStart, chunkEnd);
      const chunkRef = fileDocRef
        .collection("chunks")
        .doc(String(i).padStart(4, "0"));

      batch.set(chunkRef, {
        index: i,
        data: chunkSlice.toString("base64"),
      });
    }

    await batch.commit();
  }

  const safeName = encodeURIComponent(file.name || "file");
  return `/api/upload?fileId=${fileId}&siteId=${userSiteId}&fileName=${safeName}`;
}

async function checkCloudStorageBucket() {
  try {
    const storage = getAdminStorage();
    const primaryBucketName =
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
      "bkgalabovo2025.appspot.com";
    const bucket = storage.bucket(primaryBucketName);
    const [exists] = await bucket.exists();
    if (exists) return bucket;

    const fallbackBucket = storage.bucket("bkgalabovo2025.firebasestorage.app");
    const [fallbackExists] = await fallbackBucket.exists();
    if (fallbackExists) return fallbackBucket;

    return null;
  } catch {
    return null;
  }
}

async function saveFileToCloudStorage(
  file: File,
  normalizedPath: string,
  bucket: ReturnType<typeof getAdminStorage>["bucket"] extends (
    ...args: string[]
  ) => infer R
    ? R
    : never
): Promise<string> {
  const fileRef = bucket.file(normalizedPath);
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const downloadToken = crypto.randomUUID();
  await fileRef.save(buffer, {
    metadata: {
      contentType: file.type,
      metadata: {
        firebaseStorageDownloadTokens: downloadToken,
      },
    },
  });

  const encodedPath = encodeURIComponent(normalizedPath);
  return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodedPath}?alt=media&token=${downloadToken}`;
}

export async function GET(request: NextRequest) {
  try {
    const rate = await checkRateLimit(
      `upload-get:${getClientIp(request)}`,
      120,
      60_000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many file requests" },
        { status: 429 }
      );
    }

    const { searchParams } = new URL(request.url);
    const fileId = searchParams.get("fileId");
    const siteId = searchParams.get("siteId") || getSiteConfig().id;

    if (!fileId) {
      return NextResponse.json({ error: "Missing fileId" }, { status: 400 });
    }

    // 1. Authenticate via Bearer token or session cookie
    let user = null;
    const authHeader = request.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      try {
        const { getAuthUser } = await import("@/lib/auth-utils");
        user = await getAuthUser(authHeader.substring(7));
      } catch {
        // Invalid bearer token, will try session cookie
      }
    }

    if (!user) {
      const { getAuthUserFromSessionCookie } = await import("@/lib/auth-utils");
      user = await getAuthUserFromSessionCookie();
    }

    const fileName = searchParams.get("fileName") || "";
    const isImageRequest =
      /\.(webp|png|jpe?g|gif|svg|avif)$/i.test(fileName) ||
      searchParams.get("type") === "image";

    const adminDb = (await import("@/lib/firebase-admin")).getAdminDb();
    const resolvedSiteId = siteId;
    let docSnap = await adminDb
      .collection("sites")
      .doc(siteId)
      .collection("uploaded_files")
      .doc(fileId)
      .get();

    // Fallback: If primary is exhausted or doc not found, check backup DB for the same siteId
    if (!docSnap.exists) {
      try {
        const { getBackupDb } = await import("@/lib/firebase-admin-backup");
        const backupDb = getBackupDb();
        if (backupDb) {
          const bSnap = await backupDb
            .collection("sites")
            .doc(siteId)
            .collection("uploaded_files")
            .doc(fileId)
            .get();
          if (bSnap.exists) {
            docSnap = bSnap;
          }
        }
      } catch {
        // ignore
      }
    }

    if (!docSnap.exists) {
      // In local development, fall back to local-cloud-backup/files/<siteId> for authenticated admins
      // when Primary Firestore is quota-exhausted and Backup Firestore lacks the file.
      if (
        process.env.NODE_ENV !== "production" &&
        user &&
        isUserAdmin(user) &&
        /^[a-zA-Z0-9_-]+$/.test(fileId) &&
        /^[a-zA-Z0-9_-]+$/.test(resolvedSiteId)
      ) {
        const allowedSites = extractAllowedSites(user);
        const isSuperAdmin = isUserSuperAdmin(user);
        if (isSuperAdmin || allowedSites.includes(resolvedSiteId)) {
          try {
            const backupFilesDir = path.join(
              process.cwd(),
              "local-cloud-backup",
              "files",
              resolvedSiteId
            );
            const entries = await fs.readdir(backupFilesDir);
            const match = entries.find((entry) =>
              entry.startsWith(`${fileId}_`)
            );
            if (match) {
              const fullPath = path.join(backupFilesDir, match);
              const fileBuffer = await fs.readFile(fullPath);
              const ext = path.extname(match).toLowerCase();
              const mimeMap: Record<string, string> = {
                ".pdf": "application/pdf",
                ".png": "image/png",
                ".jpg": "image/jpeg",
                ".jpeg": "image/jpeg",
                ".webp": "image/webp",
                ".gif": "image/gif",
                ".avif": "image/avif",
              };
              const contentType = mimeMap[ext] || "application/octet-stream";
              const resolvedName =
                fileName || match.slice(fileId.length + 1) || `document${ext}`;
              const hasExt = /\.[a-z0-9]{2,6}$/i.test(resolvedName);
              const finalName = hasExt ? resolvedName : `${resolvedName}${ext}`;
              const asciiFallback =
                finalName
                  .replace(/[^\x20-\x7E]|["\\;]/g, "_")
                  .replace(/^_+|_+$/g, "") || `document${ext}`;
              const safeAscii = /\.[a-z0-9]{2,6}$/i.test(asciiFallback)
                ? asciiFallback
                : `document${ext}`;
              const encodedName = encodeURIComponent(finalName);
              const disposition = SAFE_INLINE_MIMES.has(contentType)
                ? "inline"
                : "attachment";
              return new NextResponse(new Uint8Array(fileBuffer), {
                status: 200,
                headers: {
                  "Content-Type": contentType,
                  "Content-Disposition": `${disposition}; filename="${safeAscii}"; filename*=UTF-8''${encodedName}`,
                  "Cache-Control": "private, max-age=60",
                },
              });
            }
          } catch {
            // Fall through to standard 404/fallback handling
          }
        }
      }

      if (isImageRequest) {
        // Return a clean fallback avatar SVG so browser/UI never receives a broken 404
        const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128" fill="none"><rect width="128" height="128" rx="28" fill="#F1F5F9"/><circle cx="64" cy="50" r="22" fill="#94A3B8"/><path d="M28 110c0-19.882 16.118-36 36-36s36 16.118 36 36" fill="#94A3B8"/></svg>`;
        return new NextResponse(fallbackSvg, {
          status: 200,
          headers: {
            "Content-Type": "image/svg+xml",
            "Content-Disposition": "inline",
            "Cache-Control": "public, max-age=60",
          },
        });
      }
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const fileDoc = docSnap.data();
    const filePath = (fileDoc?.path || "").toLowerCase();
    const fileNameLower = (fileDoc?.name || fileName || "").toLowerCase();
    const resolvedMime = (
      fileDoc?.contentType || "application/octet-stream"
    ).toLowerCase();

    const isExplicitPrivatePath =
      filePath.includes("expenses") ||
      filePath.includes("medical") ||
      filePath.includes("declarations") ||
      filePath.includes("documents") ||
      filePath.includes("trips") ||
      filePath.includes("invoices") ||
      filePath.includes("receipts") ||
      filePath.includes("signatures");

    const isPublicMedia =
      !isExplicitPrivatePath &&
      resolvedMime !== "image/svg+xml" &&
      (filePath.includes("avatars/") ||
        filePath.includes("sponsors/") ||
        filePath.includes("media/") ||
        filePath.includes("certificates/") ||
        filePath.includes("vouchers/") ||
        filePath.includes("events/") ||
        filePath.includes("schedule/") ||
        filePath.includes("tournaments/") ||
        fileNameLower.includes("наредба") ||
        fileNameLower.includes("naredba") ||
        fileNameLower.includes("pravilnik") ||
        fileNameLower.includes("правилник"));

    if (!user && !isPublicMedia) {
      // Allow authenticated parent portal session to read medical certificates of their linked children
      let authorizedParent = false;
      if (filePath.startsWith("medical/") && fileDoc?.memberId) {
        try {
          const { getParentSession } = await import("@/lib/parent-auth");
          const parentSession = await getParentSession();
          if (parentSession) {
            const adminDb = (await import("@/lib/firebase-admin")).getAdminDb();
            const parentSnap = await adminDb
              .collection("parent_users")
              .doc(parentSession.parentId)
              .get();
            const linkedIds: string[] = Array.isArray(
              parentSnap.data()?.linkedMemberIds
            )
              ? (parentSnap.data()!.linkedMemberIds as string[])
              : [];
            if (linkedIds.includes(String(fileDoc.memberId))) {
              authorizedParent = true;
            }
          }
        } catch {
          authorizedParent = false;
        }
      }

      if (!authorizedParent) {
        return NextResponse.json(
          {
            error:
              "Unauthorized: Влизането в профил е задължително за достъп до прикачени документи.",
          },
          { status: 401 }
        );
      }
    }

    // 2. Strict Admin + Tenant isolation check (for protected private files)
    if (user && !isPublicMedia) {
      const allowedSites = extractAllowedSites(user);
      const isSuperAdmin = isUserSuperAdmin(user);
      if (
        !isUserAdmin(user) ||
        (!isSuperAdmin &&
          (allowedSites.length === 0 || !allowedSites.includes(resolvedSiteId)))
      ) {
        return NextResponse.json(
          { error: "Forbidden: Нямате достъп до файловете на този клон." },
          { status: 403 }
        );
      }
    }

    const buffer =
      (await assembleFileDocBuffer(docSnap.ref, fileDoc)) ?? Buffer.alloc(0);
    const mimeExtMap: Record<string, string> = {
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
        ".xlsx",
      "application/vnd.ms-excel": ".xls",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        ".docx",
      "application/msword": ".doc",
      "application/pdf": ".pdf",
      "image/jpeg": ".jpg",
      "image/png": ".png",
      "image/webp": ".webp",
      "image/gif": ".gif",
      "text/plain": ".txt",
      "application/rtf": ".rtf",
      "text/rtf": ".rtf",
    };
    const fallbackExt = mimeExtMap[resolvedMime] || "";
    const rawName = String(fileDoc?.name || fileName || "").trim();
    const baseName =
      rawName && rawName !== "document" ? rawName : `document${fallbackExt}`;
    const finalFileName =
      /\.[a-z0-9]{2,6}$/i.test(baseName) || !fallbackExt
        ? baseName
        : `${baseName}${fallbackExt}`;
    const extMatch = finalFileName.match(/\.[a-z0-9]{2,6}$/i);
    const actualExt = extMatch ? extMatch[0] : fallbackExt;
    const rawAscii = finalFileName
      .replace(/[^\x20-\x7E]|["\\;]/g, "_")
      .replace(/^_+|_+$/g, "");
    const asciiFallback =
      rawAscii && /\.[a-z0-9]{2,6}$/i.test(rawAscii)
        ? rawAscii
        : `document${actualExt}`;
    const encodedUtf8Name = encodeURIComponent(finalFileName);
    const disposition = SAFE_INLINE_MIMES.has(resolvedMime)
      ? "inline"
      : "attachment";

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": fileDoc?.contentType || "application/octet-stream",
        "Content-Disposition": `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8Name}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": isPublicMedia
          ? "public, max-age=31536000, immutable"
          : "private, no-store",
      },
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Error reading file";
    const { searchParams } = new URL(request.url);
    const fileName = searchParams.get("fileName") || "";
    const isImageRequest =
      /\.(webp|png|jpe?g|gif|svg|avif)$/i.test(fileName) ||
      searchParams.get("type") === "image";

    if (message.includes("RESOURCE_EXHAUSTED") || isImageRequest) {
      const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128" fill="none"><rect width="128" height="128" rx="28" fill="#F1F5F9"/><circle cx="64" cy="50" r="22" fill="#94A3B8"/><path d="M28 110c0-19.882 16.118-36 36-36s36 16.118 36 36" fill="#94A3B8"/></svg>`;
      return new NextResponse(fallbackSvg, {
        status: 200,
        headers: {
          "Content-Type": "image/svg+xml",
          "Cache-Control": "public, max-age=60",
        },
      });
    }
    return NextResponse.json({ error: "Error reading file" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const rate = await checkRateLimit(
      `upload-post:${getClientIp(request)}`,
      40,
      60_000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: "Твърде много качвания. Опитайте след минута.",
        },
        { status: 429 }
      );
    }

    const authHeader = request.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }
    const token = authHeader.substring(7);
    try {
      await getAuthUser(token);
    } catch (authError) {
      console.error("Auth error:", authError);
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Support JSON signed-url mode for direct client-to-Cloud-Storage uploads (>4.5MB)
    const contentTypeHeader = request.headers.get("content-type") || "";
    const { searchParams } = new URL(request.url);
    if (
      searchParams.get("mode") === "signed-url" ||
      contentTypeHeader.includes("application/json")
    ) {
      const body = (await request.json().catch(() => null)) as {
        path?: string;
        contentType?: string;
        size?: number;
      } | null;

      const rawPath = body?.path;
      const mimeType = (body?.contentType || "").toLowerCase();
      const size = typeof body?.size === "number" ? body.size : 0;

      if (!rawPath || !mimeType) {
        return NextResponse.json(
          { success: false, error: "Missing path or contentType" },
          { status: 400 }
        );
      }

      if (size > 50 * 1024 * 1024) {
        return NextResponse.json(
          { success: false, error: "File exceeds 50MB signed upload limit" },
          { status: 400 }
        );
      }

      if (!ALLOWED_UPLOAD_MIMES.has(mimeType)) {
        return NextResponse.json(
          {
            success: false,
            error: `Непозволен файлов формат (${mimeType}).`,
          },
          { status: 400 }
        );
      }

      const adminAuth = (await import("@/lib/firebase-admin")).getAdminAuth();
      const decodedToken = await adminAuth.verifyIdToken(token);
      const adminUser = isUserAdmin(decodedToken);
      const userSites = isUserSuperAdmin(decodedToken)
        ? Array.from(
            new Set([
              "bkgalabovo",
              "recoveryzone",
              ...extractAllowedSites(decodedToken),
            ])
          )
        : extractAllowedSites(decodedToken);
      const allowedPaths = [
        `avatars/${decodedToken.uid}/`,
        `avatars/${decodedToken.uid}`,
        ...(adminUser
          ? [...userSites.map((s) => `sites/${s}/`), `certificates/`]
          : []),
      ];
      const { valid, normalizedPath } = sanitizeAndValidateStoragePath(
        rawPath,
        allowedPaths
      );
      if (!valid) {
        return NextResponse.json(
          { success: false, error: "Invalid path for your site" },
          { status: 403 }
        );
      }

      const bucket = await checkCloudStorageBucket();
      if (!bucket) {
        return NextResponse.json(
          {
            success: false,
            fallbackRequired: true,
            error: "Cloud Storage bucket unavailable for signed upload",
          },
          { status: 503 }
        );
      }

      const fileRef = bucket.file(normalizedPath);
      const [signedUrl] = await fileRef.getSignedUrl({
        version: "v4",
        action: "write",
        expires: Date.now() + 15 * 60 * 1000,
        contentType: mimeType,
      });

      const downloadToken = crypto.randomUUID();
      const encodedPath = encodeURIComponent(normalizedPath);
      const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodedPath}?alt=media&token=${downloadToken}`;

      return NextResponse.json({
        success: true,
        signedUrl,
        path: normalizedPath,
        publicUrl,
      });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File;
    const rawPath = formData.get("path") as string;

    if (!file || !rawPath) {
      return NextResponse.json(
        { success: false, error: "Missing file or path" },
        { status: 400 }
      );
    }

    // Validate file size and MIME type before processing
    if (file.size > FIRESTORE_MAX_FILE_SIZE) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Файлът надвишава максималния размер от 15MB за директно качване. Моля, използвайте по-малък файл или външен линк.",
        },
        { status: 400 }
      );
    }

    const mimeType = (file.type || "application/octet-stream").toLowerCase();
    if (!ALLOWED_UPLOAD_MIMES.has(mimeType)) {
      return NextResponse.json(
        {
          success: false,
          error: `Непозволен файлов формат (${mimeType}). Позволени са изображения, PDF и Office документи.`,
        },
        { status: 400 }
      );
    }

    // Validate that the path belongs strictly to the user's allowed scope
    const adminAuth = (await import("@/lib/firebase-admin")).getAdminAuth();
    const decodedToken = await adminAuth.verifyIdToken(token);
    const adminUser = isUserAdmin(decodedToken);
    const userSites = isUserSuperAdmin(decodedToken)
      ? Array.from(
          new Set([
            "bkgalabovo",
            "recoveryzone",
            ...extractAllowedSites(decodedToken),
          ])
        )
      : extractAllowedSites(decodedToken);

    const allowedPaths = [
      `avatars/${decodedToken.uid}/`,
      `avatars/${decodedToken.uid}`,
      ...(adminUser
        ? [...userSites.map((s) => `sites/${s}/`), `certificates/`]
        : []),
    ];

    const { valid, normalizedPath } = sanitizeAndValidateStoragePath(
      rawPath,
      allowedPaths
    );

    if (!valid) {
      return NextResponse.json(
        { success: false, error: "Invalid path for your site" },
        { status: 403 }
      );
    }

    // Check if Cloud Storage is available
    const bucket = await checkCloudStorageBucket();

    if (bucket) {
      // Use Cloud Storage if available
      const downloadUrl = await saveFileToCloudStorage(
        file,
        normalizedPath,
        bucket
      );
      return NextResponse.json({ success: true, downloadUrl });
    }

    const pathMatch = /^sites\/([^/]+)\//.exec(normalizedPath);
    const targetSiteId = pathMatch?.[1] || userSites[0] || "bkgalabovo";
    const downloadUrl = await saveFileToFirestore(
      file,
      normalizedPath,
      targetSiteId
    );
    return NextResponse.json({ success: true, downloadUrl });
  } catch (error: unknown) {
    console.error("Server-side upload error:", error);
    return NextResponse.json(
      { success: false, error: "Upload failed" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const rate = await checkRateLimit(
      `upload-delete:${getClientIp(request)}`,
      40,
      60_000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: "Твърде много заявки. Опитайте след минута." },
        { status: 429 }
      );
    }

    const authHeader = request.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }
    const token = authHeader.substring(7);
    try {
      await getAuthUser(token);
    } catch (authError) {
      console.error("Auth error:", authError);
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const fileId = searchParams.get("fileId");
    const rawPath = searchParams.get("path");

    // Validate that the path belongs to the user's site
    const adminAuth = (await import("@/lib/firebase-admin")).getAdminAuth();
    const decodedToken = await adminAuth.verifyIdToken(token);
    const adminUser = isUserAdmin(decodedToken);
    const userSites = isUserSuperAdmin(decodedToken)
      ? Array.from(
          new Set([
            "bkgalabovo",
            "recoveryzone",
            ...extractAllowedSites(decodedToken),
          ])
        )
      : extractAllowedSites(decodedToken);
    const requestedSiteId = new URL(request.url).searchParams.get("siteId");
    const targetSiteId = requestedSiteId || userSites[0];

    if (fileId) {
      if (
        !adminUser ||
        !targetSiteId ||
        (!isUserSuperAdmin(decodedToken) && !userSites.includes(targetSiteId))
      ) {
        return NextResponse.json(
          { success: false, error: "Forbidden: Admin access required" },
          { status: 403 }
        );
      }
      const adminDb = (await import("@/lib/firebase-admin")).getAdminDb();
      const targetDocRef = adminDb
        .collection("sites")
        .doc(targetSiteId)
        .collection("uploaded_files")
        .doc(fileId);

      const docSnap = await targetDocRef.get();
      if (docSnap.exists) {
        const data = docSnap.data();
        if (data?.chunksCount) {
          const chunksSnap = await targetDocRef.collection("chunks").get();
          const batch = adminDb.batch();
          chunksSnap.docs.forEach((doc) => batch.delete(doc.ref));
          batch.delete(targetDocRef);
          await batch.commit();
          return NextResponse.json({ success: true });
        }
      }

      await targetDocRef.delete();
      return NextResponse.json({ success: true });
    }

    if (!rawPath) {
      return NextResponse.json(
        { success: false, error: "Missing path or fileId" },
        { status: 400 }
      );
    }

    const allowedPaths = [
      `avatars/${decodedToken.uid}/`,
      `avatars/${decodedToken.uid}`,
      ...(adminUser
        ? [...userSites.map((s) => `sites/${s}/`), `certificates/`]
        : []),
    ];

    const { valid, normalizedPath } = sanitizeAndValidateStoragePath(
      rawPath,
      allowedPaths
    );

    if (!valid) {
      return NextResponse.json(
        { success: false, error: "Invalid path for your site" },
        { status: 403 }
      );
    }

    const bucket = await checkCloudStorageBucket();
    if (bucket) {
      const fileRef = bucket.file(normalizedPath);
      await fileRef.delete();
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("Server-side delete error:", error);
    return NextResponse.json(
      { success: false, error: "Delete failed" },
      { status: 500 }
    );
  }
}
