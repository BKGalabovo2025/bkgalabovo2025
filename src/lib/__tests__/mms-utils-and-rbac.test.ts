import { beforeEach, describe, expect, it, vi } from "vitest";

const ensureAdminWithSiteMock = vi.fn();

vi.mock("@/lib/auth-utils", () => ({
  ensureAdmin: vi.fn(),
  ensureAdminWithSite: ensureAdminWithSiteMock,
}));

vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: vi.fn(async () => ({ exists: false })),
        set: vi.fn(async () => undefined),
        delete: vi.fn(async () => undefined),
      })),
    })),
  })),
}));

vi.mock("@/lib/firebase-admin-backup", () => ({
  getBackupDb: vi.fn(() => null),
}));

describe("MMS & Financial RBAC / Utils (A4-RBAC-004, A4-TST-002)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("toBgn converts EUR to BGN accurately at official fixed rate 1.95583", async () => {
    const { toBgn } = await import("@/lib/mms-export");
    const { BGN_PER_EUR } = await import("@/types/mms.types");
    expect(BGN_PER_EUR).toBeCloseTo(1.95583, 5);
    expect(toBgn(100)).toBeCloseTo(195.58, 2);
    expect(toBgn(6430)).toBeCloseTo(12575.99, 2);
    expect(toBgn(0)).toBe(0);
  });

  it("createDefaultPassport and createDefaultRules provide valid club defaults", async () => {
    const { createDefaultPassport, createDefaultRules } =
      await import("@/types/mms.types");
    const passport = createDefaultPassport("bkgalabovo");
    expect(passport.eik).toBe("176641351");
    expect(passport.iban).toBe("BG96STSA93000021507239");
    expect(passport.publicityChannels?.websiteUrl).toBe(
      "https://bkgalabovo.alle.bg/"
    );

    const rules2026 = createDefaultRules(2026);
    expect(rules2026.approvedTotalEur).toBe(6430);
    expect(rules2026.maxMtoPct).toBe(20);
    expect(rules2026.maxRecoveryPct).toBe(10);
  });

  it("enforces ensureAdminWithSite in getSubsidyWorkspaceAction, getInvoicesWarehouseAction, and deleteMmsYearProjectAction", async () => {
    ensureAdminWithSiteMock.mockRejectedValue(
      new Error("Нямате права за това звено.")
    );

    const { getSubsidyWorkspaceAction } =
      await import("@/lib/actions/subsidies");
    const { getInvoicesWarehouseAction } =
      await import("@/lib/actions/invoices");
    const { deleteMmsYearProjectAction } = await import("@/lib/actions/mms");

    const subRes = await getSubsidyWorkspaceAction(2026, "recoveryzone");
    expect(subRes.success).toBe(false);
    expect(ensureAdminWithSiteMock).toHaveBeenCalledWith(
      undefined,
      "recoveryzone"
    );

    const invRes = await getInvoicesWarehouseAction(2026, "recoveryzone");
    expect(invRes.success).toBe(false);
    expect(ensureAdminWithSiteMock).toHaveBeenCalledWith(
      undefined,
      "recoveryzone"
    );

    const mmsRes = await deleteMmsYearProjectAction("recoveryzone", 2026);
    expect(mmsRes.success).toBe(false);
    expect(ensureAdminWithSiteMock).toHaveBeenCalledWith(
      undefined,
      "recoveryzone"
    );
  });

  it("enforces ensureAdminWithSite in annual-report, feedback, and families actions (A5-001)", async () => {
    ensureAdminWithSiteMock.mockRejectedValue(
      new Error("Нямате права за това звено.")
    );

    const { getAnnualReportAction } =
      await import("@/lib/actions/annual-report");
    const { getFeedbackAdminDataAction } =
      await import("@/lib/actions/feedback");
    const { createFamilyAction } = await import("@/lib/actions/families");

    const annualRes = await getAnnualReportAction(
      2026,
      undefined,
      "recoveryzone"
    );
    expect(annualRes.success).toBe(false);
    expect(ensureAdminWithSiteMock).toHaveBeenCalledWith(
      undefined,
      "recoveryzone"
    );

    const fbRes = await getFeedbackAdminDataAction("recoveryzone");
    expect(fbRes.success).toBe(false);
    expect(ensureAdminWithSiteMock).toHaveBeenCalledWith(
      undefined,
      "recoveryzone"
    );

    const famRes = await createFamilyAction(
      "Тест Семейство",
      "tok",
      "recoveryzone"
    );
    expect(famRes.success).toBe(false);
    expect(ensureAdminWithSiteMock).toHaveBeenCalledWith("tok", "recoveryzone");
  });
});
