import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockEnsureAdmin,
  mockEnsureAdminFromSession,
  mockGetAdminDb,
  mockLogAuditEvent,
  mockTransactionGet,
  mockTransactionSet,
  mockTransactionUpdate,
  mockDocUpdate,
  mockDocSet,
  mockDocGet,
} = vi.hoisted(() => ({
  mockEnsureAdmin: vi.fn(),
  mockEnsureAdminFromSession: vi.fn(),
  mockGetAdminDb: vi.fn(),
  mockLogAuditEvent: vi.fn(),
  mockTransactionGet: vi.fn(),
  mockTransactionSet: vi.fn(),
  mockTransactionUpdate: vi.fn(),
  mockDocUpdate: vi.fn(),
  mockDocSet: vi.fn(),
  mockDocGet: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth-utils", () => ({
  ensureAdmin: mockEnsureAdmin,
  ensureAdminFromSession: mockEnsureAdminFromSession,
  ensureAdminWithSite: mockEnsureAdmin,
}));

vi.mock("@/lib/audit-logger", () => ({
  logAuditEvent: mockLogAuditEvent,
}));

vi.mock("@/lib/server-cache", () => ({
  serverCache: {
    get: vi.fn(),
    set: vi.fn(),
    invalidatePattern: vi.fn(),
  },
}));

vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: mockGetAdminDb,
}));

vi.mock("@/lib/firebase-admin-backup", () => ({
  getBackupDb: vi.fn(() => null),
}));

import { createCampFeeSaleAction, updateSaleAction } from "@/lib/actions/sales";

describe("Sales Server Actions (AUDIT-3 A2-CON-001 & A3-FRD-001)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnsureAdmin.mockResolvedValue({
      uid: "admin-1",
      email: "bkgalabovo2014@gmail.com",
      admin: true,
    });
    mockEnsureAdminFromSession.mockResolvedValue({
      uid: "admin-1",
      email: "bkgalabovo2014@gmail.com",
      admin: true,
    });

    const mockTx = {
      get: mockTransactionGet,
      set: mockTransactionSet,
      update: mockTransactionUpdate,
    };

    const makeDocRef = (id = "sale-123") => ({
      id,
      get: mockDocGet,
      set: mockDocSet,
      update: mockDocUpdate,
    });

    const makeColRef = () => ({
      doc: vi.fn((id?: string) => makeDocRef(id || "new-sale-1")),
      where: vi.fn(() => ({
        get: vi.fn(async () => ({ empty: true, docs: [] })),
      })),
    });

    mockGetAdminDb.mockReturnValue({
      collection: vi.fn(() => makeColRef()),
      runTransaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb(mockTx)
      ),
    });
  });

  it("updateSaleAction preserves existing totalAmount on partial update without items or totalAmount", async () => {
    mockDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        siteId: "bkgalabovo",
        totalAmount: 45.5,
        isPaid: false,
      }),
    });

    const res = await updateSaleAction("sale-123", "valid-token", {
      isPaid: true,
    });

    expect(res.success).toBe(true);
    expect(mockDocUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = mockDocUpdate.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(updatePayload.isPaid).toBe(true);
    expect(updatePayload).not.toHaveProperty("totalAmount");
  });

  it("createCampFeeSaleAction rejects zero or negative amounts", async () => {
    const resZero = await createCampFeeSaleAction(
      "ev-1",
      "Лагер",
      "m-1",
      "Иван",
      0,
      "Такса"
    );
    expect(resZero.success).toBe(false);

    const resNeg = await createCampFeeSaleAction(
      "ev-1",
      "Лагер",
      "m-1",
      "Иван",
      -25,
      "Такса"
    );
    expect(resNeg.success).toBe(false);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it("createCampFeeSaleAction rounds valid positive amount to 2 decimals", async () => {
    const res = await createCampFeeSaleAction(
      "ev-1",
      "Лагер",
      "m-1",
      "Иван",
      12.345,
      "Такса"
    );
    expect(res.success).toBe(true);
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining({
        totalAmount: 12.35,
        type: "camp_fee",
      })
    );
  });
});
