import crypto from "crypto";

function getUnsubscribeSecret(): string {
  const secret =
    process.env.MARKETING_UNSUBSCRIBE_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.JWT_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    process.env.CRON_SECRET;

  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "MARKETING_UNSUBSCRIBE_SECRET or AUTH_SECRET must be configured in production."
    );
  }
  return "dev-marketing-unsubscribe-secret";
}

export function signUnsubscribeToken(email: string, siteId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      email: email.trim().toLowerCase(),
      siteId,
      iat: Date.now(),
    })
  ).toString("base64url");

  const sig = crypto
    .createHmac("sha256", getUnsubscribeSecret())
    .update(payload)
    .digest("base64url");

  return `${payload}.${sig}`;
}

export function verifyUnsubscribeToken(
  token: string
): { email: string; siteId: string } | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;

    const expectedSig = crypto
      .createHmac("sha256", getUnsubscribeSecret())
      .update(payload)
      .digest("base64url");

    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (
      sigBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return null;
    }

    const decoded = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { email?: string; siteId?: string };

    if (!decoded.email || !decoded.siteId) return null;
    return {
      email: decoded.email.trim().toLowerCase(),
      siteId: decoded.siteId,
    };
  } catch {
    return null;
  }
}

export function getUnsubscribeDocId(siteId: string, email: string): string {
  const normalized = email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9@._-]/g, "_");
  return `${siteId}__${normalized}`;
}
