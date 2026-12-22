import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

// Public root and prefixes that do not require authenticated session
const publicExactPaths = ["/", "/offline"];
const publicPrefixes = [
  "/login",
  "/quiz",
  "/club",
  "/recovery-zone",
  "/feedback/",
  "/cert/",
  "/sign",
];

const protectedFeedbackPrefixes = [
  "/feedback/campaigns",
  "/feedback/submissions",
  "/feedback/templates",
];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Allow root path exact match
  if (publicExactPaths.includes(pathname)) {
    return NextResponse.next();
  }

  // 2. Allow public prefixes (except protected admin /feedback/* subroutes)
  const isProtectedFeedbackSubroute = protectedFeedbackPrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (
    !isProtectedFeedbackSubroute &&
    publicPrefixes.some((prefix) => pathname.startsWith(prefix))
  ) {
    return NextResponse.next();
  }

  // 3. Allow Next.js internal static assets and file extensions
  if (pathname.startsWith("/_next") || pathname.includes(".")) {
    return NextResponse.next();
  }

  // 4. Verify session cookie for protected routes
  const session = request.cookies.get("session");
  if (!session?.value) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  // Run proxy only on protected admin routes; public portals, static assets, and APIs bypass Edge CPU overhead.
  matcher: [
    "/dashboard/:path*",
    "/members/:path*",
    "/families/:path*",
    "/inquiries/:path*",
    "/schedule/:path*",
    "/reservations/:path*",
    "/sales/:path*",
    "/catalogs/:path*",
    "/finances/:path*",
    "/inventory/:path*",
    "/reports/:path*",
    "/accounting/:path*",
    "/training/:path*",
    "/tournaments/:path*",
    "/rankings/:path*",
    "/certificates/:path*",
    "/documents/:path*",
    "/declarations/:path*",
    "/marketing/:path*",
    "/feedback",
    "/feedback/campaigns/:path*",
    "/feedback/submissions/:path*",
    "/feedback/templates/:path*",
    "/recovery/:path*",
    "/settings/:path*",
    "/parents/:path*",
    "/partners/:path*",
    "/camps/:path*",
    "/subscriptions/:path*",
    "/mms/:path*",
    "/help/:path*",
    "/print-declaration/:path*",
  ],
};
