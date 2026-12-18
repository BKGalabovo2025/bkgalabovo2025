import { beforeEach, describe, expect, it, vi } from "vitest";

const mockEnsureAdminWithSite = vi.fn();
const mockEnsureAdminFromSession = vi.fn();
const mockCheckRateLimit = vi.fn();

vi.mock("@/lib/auth-utils", () => ({
  ensureAdminWithSite: (...args: unknown[]) => mockEnsureAdminWithSite(...args),
  ensureAdminFromSession: (...args: unknown[]) =>
    mockEnsureAdminFromSession(...args),
  ensureAdmin: vi.fn(),
  getAuthUser: vi.fn(),
  getAuthUserFromSessionCookie: vi.fn(),
  extractAllowedSites: vi.fn().mockReturnValue([]),
  isUserSuperAdmin: vi.fn().mockReturnValue(false),
}));

vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
  getClientIp: () => "127.0.0.1",
}));

vi.mock("@/lib/audit-logger", () => ({
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({
          exists: true,
          id: "doc-1",
          data: () => ({ siteId: "recoveryzone", name: "Item" }),
        }),
      })),
    })),
  })),
  getRawAdminDb: vi.fn(),
  getAdminStorage: vi.fn(),
}));

describe("Independent Audit Remediation (A3-RBAC-001, A3-SEC-001)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckRateLimit.mockResolvedValue({ allowed: true });
    mockEnsureAdminWithSite.mockRejectedValue(
      new Error("Нямате права за това звено.")
    );
  });

  it("A3-RBAC-001: enforces ensureAdminWithSite in general-services, products, services, and document-numbers", async () => {
    const { getGeneralServicesServerAction, createGeneralServiceAction } =
      await import("@/lib/actions/general-services-server");
    const { getProductsServerAction, createProductAction } =
      await import("@/lib/actions/products-server");
    const { listDocumentNumbersAction } =
      await import("@/lib/actions/document-numbers");

    const r1 = await getGeneralServicesServerAction("recoveryzone");
    expect(r1.success).toBe(false);
    expect(r1.error).toContain("Нямате права");

    const r2 = await createGeneralServiceAction({
      name: "Test",
      price: 10,
      currency: "EUR",
      description: "Desc",
      siteId: "recoveryzone",
    } as never);
    expect(r2.success).toBe(false);

    const r3 = await getProductsServerAction("recoveryzone");
    expect(r3.success).toBe(false);

    const r4 = await createProductAction({
      name: "Shuttle",
      category: "shuttlecocks",
      price: 20,
      stock: 5,
      siteId: "recoveryzone",
    });
    expect(r4.success).toBe(false);

    const r5 = await listDocumentNumbersAction("tok", "recoveryzone");
    expect(r5.success).toBe(false);
    expect(mockEnsureAdminWithSite).toHaveBeenCalled();
  });

  it("A3-SEC-001: returns 429 when rate limit is exceeded on marketing, backup download, and upload routes", async () => {
    mockCheckRateLimit.mockResolvedValue({ allowed: false });

    const { POST: sendEmailPost } =
      await import("@/app/api/marketing/send-email/route");
    const { GET: backupDownloadGet } =
      await import("@/app/api/admin/backup/download/route");
    const { POST: uploadPost } = await import("@/app/api/upload/route");

    const res1 = await sendEmailPost(
      new Request("http://localhost/api/marketing/send-email", {
        method: "POST",
        body: JSON.stringify({}),
      })
    );
    expect(res1.status).toBe(429);

    const res2 = await backupDownloadGet(
      new Request("http://localhost/api/admin/backup/download") as never
    );
    expect(res2.status).toBe(429);

    const res3 = await uploadPost(
      new Request("http://localhost/api/upload", { method: "POST" }) as never
    );
    expect(res3.status).toBe(429);
  });
});
