import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { proxy } from "@/proxy";

function makeReq(pathname: string, hasSession = false): NextRequest {
  const req = new NextRequest(`https://bkgalabovo2025.vercel.app${pathname}`);
  if (hasSession) {
    req.cookies.set("session", "valid-test-cookie");
  }
  return req;
}

describe("PE-001: proxy feedback route protection", () => {
  it("redirects unauthenticated users from protected /feedback admin routes", () => {
    for (const p of [
      "/feedback",
      "/feedback/campaigns",
      "/feedback/submissions",
      "/feedback/templates",
    ]) {
      const res = proxy(makeReq(p, false));
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toContain(
        `/login?redirect=${encodeURIComponent(p)}`
      );
    }
  });

  it("allows authenticated users on protected /feedback admin routes", () => {
    for (const p of [
      "/feedback",
      "/feedback/campaigns",
      "/feedback/submissions",
      "/feedback/templates",
    ]) {
      const res = proxy(makeReq(p, true));
      expect(res.headers.get("location")).toBeNull();
    }
  });

  it("keeps public survey route /feedback/[campaignId] accessible without cookie", () => {
    const res = proxy(makeReq("/feedback/camp_2026_abc", false));
    expect(res.headers.get("location")).toBeNull();
  });
});
