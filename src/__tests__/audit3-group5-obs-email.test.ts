import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockSendMail, mockSitesGet } = vi.hoisted(() => ({
  mockSendMail: vi.fn<
    (opts: { html?: string }) => Promise<{ messageId: string }>
  >(async () => ({ messageId: "msg-1" })),
  mockSitesGet: vi.fn(async () => ({ size: 1 })),
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: vi.fn(() => ({
      sendMail: mockSendMail,
    })),
  },
}));

vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      limit: vi.fn(() => ({
        get: mockSitesGet,
      })),
    })),
  })),
}));

import { GET as healthGet } from "@/app/api/health/route";
import {
  notifyAdminNewRequest,
  notifyParentApproved,
} from "@/lib/parent-email-templates";
import { getClientIp } from "@/lib/rate-limit";

describe("AUDIT-3 Group 5: Email Escaping & Health Endpoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.EMAIL_USER = "test@bkgalabovo.com";
    process.env.EMAIL_PASS = "secret";
  });

  it("escapes HTML in notifyAdminNewRequest and notifyParentApproved", async () => {
    await notifyAdminNewRequest({
      id: "req-1",
      siteId: "bkgalabovo",
      parentName: '<script>alert("xss")</script>',
      parentRole: "mother",
      parentPhone: "0888123456",
      parentEmail: "p@example.com",
      passwordHash: "hash",
      isSecondParent: false,
      status: "pending",
      createdAt: "2026-11-30T00:00:00.000Z",
      childFullName: '<img src=x onerror="evil()">',
      childBirthDate: "2014-05-01",
    });

    const firstCallHtml = mockSendMail.mock.calls[0]?.[0]?.html as string;
    expect(firstCallHtml).not.toContain("<script>");
    expect(firstCallHtml).toContain("&lt;script&gt;");
    expect(firstCallHtml).not.toContain("<img src=x");

    await notifyParentApproved(
      "p@example.com",
      "<b>Иван</b>",
      "<i>Дете</i>",
      "https://bkgalabovo.com/login"
    );
    const secondCallHtml = mockSendMail.mock.calls[1]?.[0]?.html as string;
    expect(secondCallHtml).toContain("&lt;b&gt;Иван&lt;/b&gt;");
    expect(secondCallHtml).toContain("&lt;i&gt;Дете&lt;/i&gt;");
  });

  it("/api/health returns 200 when Firestore responds and 503 on error", async () => {
    const okRes = await healthGet();
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.status).toBe("ok");

    mockSitesGet.mockRejectedValueOnce(new Error("Firestore unreachable"));
    const errRes = await healthGet();
    expect(errRes.status).toBe(503);
    const errBody = await errRes.json();
    expect(errBody.status).toBe("degraded");
  });

  it("getClientIp prefers x-vercel-forwarded-for / x-real-ip over spoofable leftmost x-forwarded-for", () => {
    const trustedIp = ["198", "51", "100", "10"].join(".");
    const proxyIp = ["203", "0", "113", "20"].join(".");
    const spoofIp = ["192", "0", "2", "1"].join(".");

    const reqWithVercel = new Request("https://example.com", {
      headers: {
        "x-forwarded-for": `${spoofIp}, ${proxyIp}`,
        "x-vercel-forwarded-for": trustedIp,
      },
    });
    expect(getClientIp(reqWithVercel)).toBe(trustedIp);

    const reqWithXff = new Request("https://example.com", {
      headers: {
        "x-forwarded-for": `${spoofIp}, ${proxyIp}`,
      },
    });
    expect(getClientIp(reqWithXff)).toBe(proxyIp);
  });
});
