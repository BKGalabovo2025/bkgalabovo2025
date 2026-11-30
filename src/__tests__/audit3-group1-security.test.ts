import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockVerifyIdToken, mockVerifySessionCookie, mockCookiesGet } =
  vi.hoisted(() => ({
    mockVerifyIdToken: vi.fn(),
    mockVerifySessionCookie: vi.fn(),
    mockCookiesGet: vi.fn(),
  }));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: mockCookiesGet,
  })),
}));

vi.mock("@/lib/firebase-admin", () => ({
  getAdminAuth: () => ({
    verifyIdToken: mockVerifyIdToken,
    verifySessionCookie: mockVerifySessionCookie,
  }),
  getAdminDb: vi.fn(),
}));

import {
  ensureAdmin,
  ensureAdminFromSession,
  ensureAdminWithSite,
  extractAllowedSites,
} from "@/lib/auth-utils";

describe("AUDIT-3 Group 1: RBAC & Site Isolation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockCookiesGet.mockReturnValue(undefined);
  });

  it("extractAllowedSites normalizes both array and object-map claims", () => {
    expect(
      extractAllowedSites({
        siteId: "bkgalabovo",
        allowedSites: ["recoveryzone", "bkgalabovo"],
      })
    ).toEqual(["bkgalabovo", "recoveryzone"]);

    expect(
      extractAllowedSites({
        allowedSites: { bkgalabovo: true, recoveryzone: false },
      })
    ).toEqual(["bkgalabovo"]);
  });

  it("ensureAdminWithSite fails closed when non-super-admin has missing or empty allowedSites", async () => {
    mockVerifyIdToken.mockResolvedValueOnce({
      uid: "admin-1",
      email: "staff@example.com",
      admin: true,
    });

    await expect(
      ensureAdminWithSite("valid-token", "bkgalabovo")
    ).rejects.toThrow("Нямате достъп до този клон.");

    mockVerifyIdToken.mockResolvedValueOnce({
      uid: "admin-2",
      email: "staff@example.com",
      admin: true,
      allowedSites: [],
    });

    await expect(
      ensureAdminWithSite("valid-token", "recoveryzone")
    ).rejects.toThrow("Нямате достъп до този клон.");
  });

  it("ensureAdminWithSite allows superAdmin even without allowedSites", async () => {
    mockVerifyIdToken.mockResolvedValueOnce({
      uid: "super-1",
      email: "bkgalabovo2014@gmail.com",
      admin: true,
    });

    const user = await ensureAdminWithSite("super-token", "recoveryzone");
    expect(user.uid).toBe("super-1");
  });

  it("ensureAdmin rejects non-admin idToken without falling back to session cookie", async () => {
    mockVerifyIdToken.mockResolvedValueOnce({
      uid: "parent-1",
      email: "parent@example.com",
      admin: false,
    });
    mockCookiesGet.mockReturnValue({ value: "valid-admin-cookie" });
    mockVerifySessionCookie.mockResolvedValueOnce({
      uid: "admin-cookie",
      email: "bkgalabovo2014@gmail.com",
      admin: true,
    });

    await expect(ensureAdmin("non-admin-token")).rejects.toThrow(
      "Нямате администраторски права."
    );
    expect(mockVerifySessionCookie).not.toHaveBeenCalled();
  });

  it("ensureAdminFromSession checks revoked session cookies (checkRevoked = true)", async () => {
    mockCookiesGet.mockReturnValue({ value: "revoked-cookie" });
    mockVerifySessionCookie.mockRejectedValueOnce(
      new Error("auth/session-cookie-revoked")
    );

    await expect(ensureAdminFromSession()).rejects.toThrow(
      "Невалидна сесия. Моля, влезте отново."
    );
    expect(mockVerifySessionCookie).toHaveBeenCalledWith(
      "revoked-cookie",
      true
    );
  });
});
