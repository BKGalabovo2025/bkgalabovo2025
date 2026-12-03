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
  revalidateTag: vi.fn(),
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
    invalidate: vi.fn(),
    invalidatePattern: vi.fn(),
  },
}));

vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: mockGetAdminDb,
}));

vi.mock("@/lib/firebase-admin-backup", () => ({
  getBackupDb: vi.fn(() => null),
}));

import {
  createCampFeeSaleAction,
  deleteSaleAction,
  updateSaleAction,
} from "@/lib/actions/sales";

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
      delete: vi.fn(),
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
      batch: vi.fn(() => ({
        update: vi.fn(),
        set: vi.fn(),
        delete: vi.fn(),
        commit: vi.fn(async () => undefined),
      })),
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

  it("createCampFeeSaleAction rounds valid positive amount to 2 decimals and allocates receiptNumber", async () => {
    mockTransactionGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ lastNumber: 4 }),
    });

    const res = await createCampFeeSaleAction(
      "ev-1",
      "Лагер",
      "m-1",
      "Иван",
      12.345,
      "Такса"
    );
    expect(res.success).toBe(true);
    expect(mockEnsureAdmin).toHaveBeenCalledWith(undefined, "bkgalabovo");
    expect(mockTransactionSet).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        totalAmount: 12.35,
        type: "camp_fee",
        receiptNumber: expect.stringMatching(/^BKG-\d{4}-0005$/),
      })
    );
  });

  it("deleteSaleAction rejects cross-tenant deletion via ensureAdminWithSite", async () => {
    mockDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        siteId: "recoveryzone",
        totalAmount: 50,
      }),
    });
    mockEnsureAdmin
      .mockResolvedValueOnce({ uid: "admin-1", email: "a@b.com" })
      .mockRejectedValueOnce(new Error("Forbidden"));

    const res = await deleteSaleAction("sale-rz-1", "valid-token");
    expect(res.success).toBe(false);
    expect(res.message).toContain("Нямате достъп");
  });

  it("deleteSaleAction soft-voids paid sales instead of deleting (A4-FIN-001)", async () => {
    mockDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        siteId: "bkgalabovo",
        isPaid: true,
        receiptNumber: "BKG-2026-0015",
        totalAmount: 100,
        items: [],
      }),
    });
    mockTransactionGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        siteId: "bkgalabovo",
        isPaid: true,
        receiptNumber: "BKG-2026-0015",
        totalAmount: 100,
        items: [],
      }),
    });

    const res = await deleteSaleAction("sale-paid-1", "valid-token");
    expect(res.success).toBe(true);
    expect(mockTransactionUpdate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        status: "cancelled",
        isPaid: false,
      })
    );
  });

  it("deleteSaleAction rejects double-void/deletion of already cancelled sale (A4-FIN-002)", async () => {
    mockDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        siteId: "bkgalabovo",
        isPaid: false,
        status: "cancelled",
        receiptNumber: "BKG-2026-0015",
        totalAmount: 100,
        items: [{ productId: "prod-1", name: "Ракета", quantity: 1 }],
      }),
    });
    mockTransactionGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        siteId: "bkgalabovo",
        isPaid: false,
        status: "cancelled",
        receiptNumber: "BKG-2026-0015",
        totalAmount: 100,
        items: [{ productId: "prod-1", name: "Ракета", quantity: 1 }],
      }),
    });

    const res = await deleteSaleAction("sale-cancelled-1", "valid-token");
    expect(res.success).toBe(false);
    expect(res.message).toContain("вече е анулирана");
    expect(mockTransactionUpdate).not.toHaveBeenCalled();
  });
});
