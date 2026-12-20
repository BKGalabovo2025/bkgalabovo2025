import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockEnsureAdmin,
  mockEnsureAdminFromSession,
  mockEnsureAdminWithSite,
  mockGetAdminDb,
} = vi.hoisted(() => ({
  mockEnsureAdmin: vi.fn(),
  mockEnsureAdminFromSession: vi.fn(),
  mockEnsureAdminWithSite: vi.fn(),
  mockGetAdminDb: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue(new Headers()),
}));

vi.mock("@/lib/auth-utils", () => ({
  ensureAdmin: mockEnsureAdmin,
  ensureAdminFromSession: mockEnsureAdminFromSession,
  ensureAdminWithSite: mockEnsureAdminWithSite,
}));

vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: mockGetAdminDb,
}));

vi.mock("@/lib/audit-logger", () => ({
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
  logSystemEvent: vi.fn().mockResolvedValue(undefined),
}));

import { getAuditLogsAction } from "@/lib/actions/audit";
import {
  getRecoveryClientPackagesAction,
  getRecoveryClientsAction,
  getRecoveryReservationsAction,
  getRecoveryServiceHistoryAction,
} from "@/lib/actions/recovery-services-server";
import { getTrainingServiceHistoryAction } from "@/lib/actions/training-services-server";
import { getOrCreateTripSigningTokenAction } from "@/lib/actions/trip-signatures";

describe("Independent Audit Remediation (A3-RBAC-002, A3-RBAC-003)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnsureAdmin.mockResolvedValue({ uid: "admin-1", email: "a@b.com" });
    mockEnsureAdminFromSession.mockResolvedValue({
      uid: "admin-1",
      email: "a@b.com",
    });
    mockEnsureAdminWithSite.mockRejectedValue(
      new Error("Нямате права за това звено.")
    );
  });

  it("A3-RBAC-002: enforces ensureAdminWithSite in recovery and training service actions", async () => {
    const r1 = await getRecoveryServiceHistoryAction("recoveryzone");
    const r2 = await getRecoveryReservationsAction("recoveryzone");
    const r3 = await getRecoveryClientPackagesAction("recoveryzone");
    const r4 = await getRecoveryClientsAction("recoveryzone");
    const r5 = await getTrainingServiceHistoryAction("bkgalabovo");

    expect(r1.success).toBe(false);
    expect(r2.success).toBe(false);
    expect(r3.success).toBe(false);
    expect(r4.success).toBe(false);
    expect(r5.success).toBe(false);
    expect(mockEnsureAdminWithSite).toHaveBeenCalledTimes(5);
    expect(mockGetAdminDb).not.toHaveBeenCalled();
  });

  it("A3-RBAC-003: enforces ensureAdminWithSite in getAuditLogsAction when siteId is provided", async () => {
    const logs = await getAuditLogsAction(20, "recoveryzone");
    expect(logs).toEqual([]);
    expect(mockEnsureAdminWithSite).toHaveBeenCalledWith(
      undefined,
      "recoveryzone"
    );
    expect(mockGetAdminDb).not.toHaveBeenCalled();
  });

  it("A3-RBAC-003: enforces ensureAdminWithSite in getOrCreateTripSigningTokenAction", async () => {
    mockGetAdminDb.mockReturnValue({
      collection: () => ({
        doc: () => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ siteId: "recoveryzone" }),
          }),
        }),
      }),
    });

    const res = await getOrCreateTripSigningTokenAction({
      tripId: "trip-1",
      memberId: "mem-1",
      memberName: "Иван Петров",
    });

    expect(res.success).toBe(false);
    expect(mockEnsureAdminWithSite).toHaveBeenCalledWith(
      undefined,
      "recoveryzone"
    );
  });
});
