import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { proxy } from "../proxy";

describe("Edge Proxy (src/proxy.ts - Next.js 16)", () => {
  it.each([
    ["root path", "http://localhost:3000/"],
    ["offline path", "http://localhost:3000/offline"],
    ["login path", "http://localhost:3000/login"],
    ["quiz path", "http://localhost:3000/quiz/test-token"],
    ["landing schedule path", "http://localhost:3000/club/schedule"],
    [
      "public feedback survey path",
      "http://localhost:3000/feedback/PqRkjq8bh0J6iEkF9bHC",
    ],
    [
      "public certificate voucher path",
      "http://localhost:3000/cert/PvHMvhPj5kv6lIeGEQv5",
    ],
  ])("should allow public %s without session", (_name, url) => {
    const req = new NextRequest(url);
    const res = proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it.each([
    ["/dashboard", "%2Fdashboard"],
    ["/members", "%2Fmembers"],
    ["/sales", "%2Fsales"],
    ["/feedback", "%2Ffeedback"],
  ])(
    "should redirect unauthenticated request for '%s' to '/login'",
    (path, encodedRedirect) => {
      const req = new NextRequest(`http://localhost:3000${path}`);
      const res = proxy(req);
      expect(res.status).toBe(307);
      const location = res.headers.get("location");
      expect(location).toContain("/login");
      expect(location).toContain(`redirect=${encodedRedirect}`);
    }
  );

  it("should allow protected routes when valid session cookie exists", () => {
    const req = new NextRequest("http://localhost:3000/dashboard", {
      headers: {
        cookie: "session=valid-firebase-session-cookie",
      },
    });
    const res = proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("should include /mms/:path* in matcher and redirect unauthenticated /mms", async () => {
    const { config } = await import("@/proxy");
    expect(config.matcher).toContain("/mms/:path*");
    const req = new NextRequest("http://localhost:3000/mms");
    const res = proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/login");
  });
});
