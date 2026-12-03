import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetAuthUser,
  mockGetAdminDb,
  mockTxSet,
  mockTxGet,
  mockTxUpdate,
  mockDelete,
  mockQueryGet,
  mockBatchUpdate,
  mockEnsureAdminWithSite,
} = vi.hoisted(() => ({
  mockGetAuthUser: vi.fn(),
  mockGetAdminDb: vi.fn(),
  mockTxSet: vi.fn(),
  mockTxGet: vi.fn(),
  mockTxUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockQueryGet: vi.fn(),
  mockBatchUpdate: vi.fn(),
  mockEnsureAdminWithSite: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth-utils", () => ({
  getAuthUser: mockGetAuthUser,
  ensureAdmin: vi.fn(),
  ensureAdminFromSession: vi.fn(),
  ensureAdminWithSite: mockEnsureAdminWithSite,
}));

vi.mock("@/lib/audit-logger", () => ({
  logAuditEvent: vi.fn(async () => {}),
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

import {
  createPackageReservationsAction,
  createReservationAction,
  deleteReservationAction,
} from "@/lib/actions/reservations";

describe("Reservations Server Actions (AUDIT-3 A3-FRD-001 & A2-CON-002)", () => {
  const deletedSaleIds: string[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    deletedSaleIds.length = 0;

    const mockTx = {
      get: mockTxGet,
      set: mockTxSet,
      update: mockTxUpdate,
    };

    mockTxGet.mockImplementation(async (target: { __col?: string }) => {
      if (target && target.__col === "query") {
        return { empty: true, docs: [], size: 0 };
      }
      return { exists: false, data: () => ({}) };
    });

    mockGetAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId?: string) => ({
          id: docId || "gen-doc-1",
          __col: colName,
          get: vi.fn(async () => {
            if (colName === "recoveryServices" && docId === "svc-1") {
              return {
                exists: true,
                data: () => ({ priceEUR: 30 }),
              };
            }
            if (colName === "reservations" && docId === "res-1") {
              return {
                exists: true,
                data: () => ({
                  siteId: "recoveryzone",
                  packageGroupId: "pkg-1",
                  memberId: "m-1",
                  status: "paid",
                }),
              };
            }
            if (colName === "client_packages" && docId === "pkg-1") {
              return {
                exists: true,
                data: () => ({ saleId: "sale-pkg-1" }),
              };
            }
            if (colName === "sales" && docId === "sale-pkg-1") {
              return {
                exists: true,
                ref: { id: "sale-pkg-1" },
                data: () => ({
                  isPaid: true,
                  receiptNumber: "RZ-2026-0001",
                }),
              };
            }
            return { exists: false, data: () => ({}) };
          }),
          delete: vi.fn(async () => {
            if (colName === "sales" && docId) {
              deletedSaleIds.push(docId);
            }
            await mockDelete(colName, docId);
          }),
        })),
        where: vi.fn((field: string, _op: string, val: unknown) => ({
          __col: "query",
          where: vi.fn(() => ({
            __col: "query",
            get: vi.fn(async () => ({ empty: true, docs: [], size: 0 })),
          })),
          get: vi.fn(async () => {
            if (colName === "reservations" && field === "packageGroupId") {
              return {
                empty: false,
                size: 2,
                docs: [{ id: "res-1" }, { id: "res-2" }],
              };
            }
            if (
              colName === "sales" &&
              field === "reservationId" &&
              val === "pkg-1"
            ) {
              return {
                empty: false,
                docs: [
                  {
                    id: "sale-pkg-1",
                    data: () => ({
                      isPaid: true,
                      receiptNumber: "RZ-2026-0001",
                    }),
                    ref: {
                      id: "sale-pkg-1",
                      delete: vi.fn(async () => {
                        deletedSaleIds.push("sale-pkg-1");
                      }),
                    },
                  },
                ],
              };
            }
            return (
              mockQueryGet(colName, field, val) ?? {
                empty: true,
                docs: [],
                size: 0,
              }
            );
          }),
        })),
      })),
      runTransaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb(mockTx)
      ),
      batch: vi.fn(() => ({
        update: mockBatchUpdate,
        delete: vi.fn(),
        commit: vi.fn(async () => {}),
      })),
    });
  });

  it("rejects negative totalPrice from non-admin in createReservationAction", async () => {
    mockGetAuthUser.mockResolvedValueOnce({
      uid: "user-1",
      email: "client@example.com",
      admin: false,
    });

    const res = await createReservationAction("client-token", {
      clientName: "Иван Иванов",
      clientPhone: "0888123456",
      startTime: "2026-12-01T10:00:00.000Z",
      endTime: "2026-12-01T11:00:00.000Z",
      totalPrice: -50,
      siteId: "recoveryzone",
      memberId: "m-1",
    });

    expect(res.success).toBe(false);
    expect(mockTxSet).not.toHaveBeenCalled();
  });

  it("overwrites client-supplied totalPrice with server catalog price for non-admins", async () => {
    mockGetAuthUser.mockResolvedValueOnce({
      uid: "user-1",
      email: "client@example.com",
      admin: false,
    });

    const res = await createReservationAction("client-token", {
      clientName: "Иван Иванов",
      clientPhone: "0888123456",
      startTime: "2026-12-01T10:00:00.000Z",
      endTime: "2026-12-01T11:00:00.000Z",
      totalPrice: 0,
      siteId: "recoveryzone",
      serviceId: "svc-1",
      memberId: "m-1",
    });

    expect(res.success).toBe(true);
    expect(mockTxSet).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        totalPrice: 30,
      })
    );
  });

  it("deleteReservationAction soft-voids package-level paid sale when deleting whole package (A4-FIN-003)", async () => {
    mockGetAuthUser.mockResolvedValueOnce({
      uid: "admin-1",
      email: "bkgalabovo2014@gmail.com",
      admin: true,
    });
    mockEnsureAdminWithSite.mockResolvedValueOnce({
      uid: "admin-1",
      email: "bkgalabovo2014@gmail.com",
      admin: true,
    });

    const res = await deleteReservationAction("admin-token", "res-1", {
      deletePackage: true,
    });

    expect(res).toMatchObject({ success: true });
    expect(mockEnsureAdminWithSite).toHaveBeenCalledWith(
      "admin-token",
      "recoveryzone"
    );
    expect(deletedSaleIds).toHaveLength(0);
    expect(mockBatchUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: "sale-pkg-1" }),
      expect.objectContaining({
        status: "cancelled",
        isPaid: false,
      })
    );
  });

  it("deleteReservationAction rejects cross-tenant admin deletion (A4-RBAC-002)", async () => {
    mockGetAuthUser.mockResolvedValueOnce({
      uid: "admin-bkg",
      email: "coach@bkg.bg",
      admin: true,
    });
    mockEnsureAdminWithSite.mockRejectedValueOnce(new Error("Forbidden"));

    const res = await deleteReservationAction("admin-token", "res-1");
    expect(res.success).toBe(false);
    expect(res.message).toContain("Нямате права");
  });

  it("deleteReservationAction forbids non-admin owner from deleting a paid reservation", async () => {
    mockGetAuthUser.mockResolvedValueOnce({
      uid: "m-1",
      email: "client@example.com",
      admin: false,
    });

    const res = await deleteReservationAction("client-token", "res-1");

    expect(res.success).toBe(false);
    expect(deletedSaleIds).toHaveLength(0);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("createPackageReservationsAction rejects non-admin paid packages and intra-package overlaps", async () => {
    mockGetAuthUser.mockResolvedValueOnce({
      uid: "user-1",
      email: "client@example.com",
      admin: false,
    });

    const paidRes = await createPackageReservationsAction("client-token", [
      {
        clientName: "Иван Иванов",
        clientPhone: "0888123456",
        courtId: 1,
        startTime: "2026-12-01T10:00:00.000Z",
        endTime: "2026-12-01T11:00:00.000Z",
        totalPrice: 20,
        status: "paid",
        siteId: "bkgalabovo",
      },
    ]);
    expect(paidRes.success).toBe(false);

    mockGetAuthUser.mockResolvedValueOnce({
      uid: "admin-1",
      email: "bkgalabovo2014@gmail.com",
      admin: true,
    });

    const overlapRes = await createPackageReservationsAction("admin-token", [
      {
        clientName: "Иван Иванов",
        clientPhone: "0888123456",
        courtId: 1,
        startTime: "2026-12-01T10:00:00.000Z",
        endTime: "2026-12-01T11:00:00.000Z",
        totalPrice: 20,
        status: "unpaid",
        siteId: "bkgalabovo",
      },
      {
        clientName: "Иван Иванов",
        clientPhone: "0888123456",
        courtId: 1,
        startTime: "2026-12-01T10:30:00.000Z",
        endTime: "2026-12-01T11:30:00.000Z",
        totalPrice: 20,
        status: "unpaid",
        siteId: "bkgalabovo",
      },
    ]);
    expect(overlapRes.success).toBe(false);
    expect(overlapRes.message).toContain("застъпват");
  });

  it("createReservationAction with status=paid allocates sequential receiptNumber on the generated sale", async () => {
    mockGetAuthUser.mockResolvedValueOnce({
      uid: "admin-1",
      email: "bkgalabovo2014@gmail.com",
      admin: true,
    });

    const res = await createReservationAction("admin-token", {
      clientName: "Иван Иванов",
      clientPhone: "0888123456",
      startTime: "2026-12-01T10:00:00.000Z",
      endTime: "2026-12-01T11:00:00.000Z",
      totalPrice: 30,
      status: "paid",
      siteId: "recoveryzone",
      memberId: "m-1",
    });

    expect(res.success).toBe(true);
    expect(mockTxSet).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        receiptNumber: "RZ-2026-0001",
        totalAmount: 30,
      })
    );
  });
});
