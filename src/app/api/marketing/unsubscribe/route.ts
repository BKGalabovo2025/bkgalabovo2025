import { NextResponse } from "next/server";

import { getAdminDb } from "@/lib/firebase-admin";
import {
  getUnsubscribeDocId,
  verifyUnsubscribeToken,
} from "@/lib/marketing-unsubscribe";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function recordUnsubscribe(token: string) {
  const verified = verifyUnsubscribeToken(token);
  if (!verified) {
    return {
      ok: false as const,
      error: "Невалиден или изтекъл линк за отписване.",
    };
  }

  const adminDb = getAdminDb();
  const docId = getUnsubscribeDocId(verified.siteId, verified.email);
  await adminDb.collection("marketing_unsubscribes").doc(docId).set(
    {
      email: verified.email,
      siteId: verified.siteId,
      unsubscribedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  return { ok: true as const, ...verified };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token") || "";
  const result = await recordUnsubscribe(token);

  if (!result.ok) {
    return new NextResponse(
      `<!DOCTYPE html><html lang="bg"><body style="font-family:sans-serif;padding:40px;text-align:center;"><h2>${escapeHtml(result.error)}</h2></body></html>`,
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  return new NextResponse(
    `<!DOCTYPE html><html lang="bg"><body style="font-family:sans-serif;padding:40px;text-align:center;"><h2>Успешно се отписахте от маркетинговите известия</h2><p>Имейл адресът <strong>${escapeHtml(result.email)}</strong> няма да получава бъдещи рекламни кампании.</p></body></html>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

/**
 * RFC 8058 One-Click Unsubscribe handler
 */
export async function POST(request: Request) {
  const { searchParams } = new URL(request.url);
  let token = searchParams.get("token") || "";
  if (!token) {
    try {
      const formData = await request.formData();
      token = String(formData.get("token") || "");
    } catch {
      // ignore
    }
  }

  const result = await recordUnsubscribe(token);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json({ success: true, email: result.email });
}
