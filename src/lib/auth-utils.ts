import { cookies } from "next/headers";

import { getAdminAuth } from "@/lib/firebase-admin";

// removed top-level call to prevent module evaluation crashes

export async function getAuthUser(idToken: string) {
  try {
    const adminAuth = getAdminAuth();
    const decodedToken = await adminAuth.verifyIdToken(idToken, true);
    return decodedToken;
  } catch (error) {
    console.error("Error verifying ID token detail:", error);
    if (error instanceof Error) {
      console.error("Error message:", error.message);
    }
    throw new Error("Невалидна оторизация.");
  }
}

export function isUserSuperAdmin(user: {
  email?: unknown;
  superAdmin?: unknown;
  [key: string]: unknown;
}): boolean {
  return (
    user.superAdmin === true ||
    user.email === "bkgalabovo2014@gmail.com" ||
    user.email === "recoveryzonebyzm@gmail.com"
  );
}

export function extractAllowedSites(user: {
  siteId?: unknown;
  allowedSites?: unknown;
  [key: string]: unknown;
}): string[] {
  const sites = new Set<string>();
  if (typeof user.siteId === "string" && user.siteId.trim()) {
    sites.add(user.siteId.trim());
  }
  if (Array.isArray(user.allowedSites)) {
    for (const s of user.allowedSites) {
      if (typeof s === "string" && s.trim()) sites.add(s.trim());
    }
  } else if (user.allowedSites && typeof user.allowedSites === "object") {
    for (const [k, v] of Object.entries(
      user.allowedSites as Record<string, unknown>
    )) {
      if (v === true && k.trim()) sites.add(k.trim());
    }
  }
  return Array.from(sites);
}

export async function ensureAdmin(idToken?: string) {
  if (idToken) {
    const user = await getAuthUser(idToken);
    if (user.admin || isUserSuperAdmin(user)) {
      return user;
    }
    throw new Error("Нямате администраторски права.");
  }
  return await ensureAdminFromSession();
}

export async function getAuthUserFromSessionCookie(
  checkRevoked: boolean = false
) {
  try {
    const cookieStore = await cookies();
    const session = cookieStore.get("session")?.value;
    if (!session) return null;

    const adminAuth = getAdminAuth();
    try {
      const decodedToken = await adminAuth.verifySessionCookie(
        session,
        checkRevoked
      );
      return decodedToken;
    } catch (sessionErr) {
      const useEmulator =
        process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true" ||
        Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);
      if (useEmulator) {
        return await adminAuth.verifyIdToken(session);
      }
      throw sessionErr;
    }
  } catch (error) {
    console.error("Error verifying session cookie:", error);
    return null;
  }
}

export async function ensureAdminWithSite(
  idToken?: string,
  requiredSiteId?: string
) {
  const user = await ensureAdmin(idToken);
  if (requiredSiteId && !isUserSuperAdmin(user)) {
    const allowedSites = extractAllowedSites(user);
    if (allowedSites.length === 0 || !allowedSites.includes(requiredSiteId)) {
      throw new Error("Нямате достъп до този клон.");
    }
  }
  return user;
}

export async function ensureAdminFromSession() {
  const user = await getAuthUserFromSessionCookie(true);
  if (!user) {
    throw new Error("Невалидна сесия. Моля, влезте отново.");
  }
  if (
    !user.admin &&
    user.email !== "bkgalabovo2014@gmail.com" &&
    user.email !== "recoveryzonebyzm@gmail.com"
  ) {
    throw new Error("Нямате администраторски права.");
  }
  return user;
}
