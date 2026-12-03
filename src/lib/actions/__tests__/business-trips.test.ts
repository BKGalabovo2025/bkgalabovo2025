import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockEnsureAdmin,
  mockEnsureAdminWithSite,
  mockGetAdminDb,
  mockBatchDelete,
  mockBatchCommit,
  mockTripGet,
} = vi.hoisted(() => ({
  mockEnsureAdmin: vi.fn(),
  mockEnsureAdminWithSite: vi.fn(),
  mockGetAdminDb: vi.fn(),
  mockBatchDelete: vi.fn(),
  mockBatchCommit: vi.fn(),
  mockTripGet: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth-utils", () => ({
  ensureAdmin: mockEnsureAdmin,
  ensureAdminWithSite: mockEnsureAdminWithSite,
}));

vi.mock("@/lib/audit-logger", () => ({
  logAuditEvent: vi.fn(async () => undefined),
}));

vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: mockGetAdminDb,
}));

import {
  assignMissingBusinessTripNumbersAction,
  deleteBusinessTripAction,
} from "@/lib/actions/business-trips";

describe("Business Trips Server Actions Security (A4-RBAC-002)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnsureAdmin.mockResolvedValue({ uid: "admin-1", email: "a@b.com" });
    mockEnsureAdminWithSite.mockResolvedValue({
      uid: "admin-1",
      email: "a@b.com",
    });
    mockBatchCommit.mockResolvedValue(undefined);

    mockGetAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId: string) => ({
          id: docId,
          get: mockTripGet,
        })),
        where: vi.fn(() => ({
          get: vi.fn(async () => {
            if (colName === "trip_signing_tokens") {
              return { docs: [{ ref: { id: "tok-1" } }] };
            }
            return { docs: [{ ref: { id: "exp-1" } }] };
          }),
        })),
      })),
      batch: vi.fn(() => ({
        delete: mockBatchDelete,
        commit: mockBatchCommit,
      })),
    });
  });

  it("deleteBusinessTripAction blocks deletion of completed business trips on the server", async () => {
    mockTripGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ siteId: "bkgalabovo", status: "completed" }),
    });

    const res = await deleteBusinessTripAction("trip-completed-1");
    expect(res.success).toBe(false);
    expect(res.error).toContain("Приключена командировка");
    expect(mockBatchDelete).not.toHaveBeenCalled();
  });

  it("deleteBusinessTripAction enforces ensureAdminWithSite and cleans up signing tokens", async () => {
    mockTripGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ siteId: "bkgalabovo", status: "draft" }),
    });

    const res = await deleteBusinessTripAction("trip-draft-1");
    expect(res.success).toBe(true);
    expect(mockEnsureAdminWithSite).toHaveBeenCalledWith(
      undefined,
      "bkgalabovo"
    );
    expect(mockBatchDelete).toHaveBeenCalledWith({ id: "exp-1" });
    expect(mockBatchDelete).toHaveBeenCalledWith({ id: "tok-1" });
  });

  it("assignMissingBusinessTripNumbersAction enforces ensureAdminWithSite for target siteId", async () => {
    mockEnsureAdminWithSite.mockRejectedValueOnce(new Error("Forbidden"));
    const res = await assignMissingBusinessTripNumbersAction("recoveryzone");
    expect(res.success).toBe(false);
    expect(mockEnsureAdminWithSite).toHaveBeenCalledWith(
      undefined,
      "recoveryzone"
    );
  });
});
