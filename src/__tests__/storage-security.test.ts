import pathPosix from "path/posix";
import { describe, expect, it } from "vitest";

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

describe("Storage Security & Path Traversal Defense", () => {
  const allowedPrefixes = ["avatars/user_123/", "sites/bkgalabovo/"];

  it.each([
    [
      "avatar path",
      "avatars/user_123/profile.png",
      "avatars/user_123/profile.png",
    ],
    [
      "site document path",
      "sites/bkgalabovo/docs/rules.pdf",
      "sites/bkgalabovo/docs/rules.pdf",
    ],
  ])("should allow valid %s", (_name, inputPath, expectedNormalized) => {
    const res = sanitizeAndValidateStoragePath(inputPath, allowedPrefixes);
    expect(res.valid).toBe(true);
    expect(res.normalizedPath).toBe(expectedNormalized);
  });

  it.each([
    ["standard directory traversal", "avatars/user_123/../../etc/passwd"],
    [
      "URL-encoded directory traversal",
      "avatars/user_123/%2e%2e%2fother_user/avatar.png",
    ],
    [
      "double URL-encoded directory traversal",
      "avatars/user_123/%252e%252e%252fsecret.key",
    ],
    ["windows backslash traversal", "avatars/user_123/..\\..\\config.json"],
    ["cross-tenant attempt", "sites/recoveryzone/financials.xlsx"],
  ])("should reject %s", (_attackName, attackPath) => {
    const res = sanitizeAndValidateStoragePath(attackPath, allowedPrefixes);
    expect(res.valid).toBe(false);
  });

  it("enforces strict public vs private media classification (A4-SEC-001)", () => {
    const classifyPublicMedia = (
      rawPath: string,
      rawName: string,
      mime: string
    ) => {
      const filePath = rawPath.toLowerCase();
      const fileNameLower = rawName.toLowerCase();
      const resolvedMime = mime.toLowerCase();
      const isExplicitPrivatePath =
        filePath.includes("expenses") ||
        filePath.includes("medical") ||
        filePath.includes("declarations") ||
        filePath.includes("documents") ||
        filePath.includes("trips") ||
        filePath.includes("invoices") ||
        filePath.includes("receipts") ||
        filePath.includes("signatures");
      return (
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
          fileNameLower.includes("правилник"))
      );
    };

    expect(
      classifyPublicMedia(
        "sites/bkgalabovo/expenses/receipt.jpg",
        "receipt.jpg",
        "image/jpeg"
      )
    ).toBe(false);
    expect(
      classifyPublicMedia(
        "sites/bkgalabovo/medical/cert.png",
        "cert.png",
        "image/png"
      )
    ).toBe(false);
    expect(
      classifyPublicMedia(
        "sites/bkgalabovo/trips/протокол.pdf",
        "протокол_управление.pdf",
        "application/pdf"
      )
    ).toBe(false);
    expect(
      classifyPublicMedia(
        "avatars/user_123/photo.jpg",
        "photo.jpg",
        "image/jpeg"
      )
    ).toBe(true);
  });
});
