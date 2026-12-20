import { ArrowLeft, Mail, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAdminDb } from "@/lib/firebase-admin";
import { serializeFirestoreData } from "@/lib/serialize-utils";

export const dynamic = "force-dynamic";

interface InquiryDoc {
  id: string;
  name?: string;
  phone?: string;
  email?: string;
  message?: string;
  status?: string;
  eventTitle?: string;
  siteId?: string;
  createdAt?: string;
  notes?: string;
}

async function getInquiry(id: string): Promise<InquiryDoc | null> {
  try {
    const db = getAdminDb();
    const doc = await db.collection("inquiries").doc(id).get();
    if (!doc.exists) return null;
    return serializeFirestoreData({ id: doc.id, ...doc.data() }) as InquiryDoc;
  } catch (err) {
    console.error("Error loading inquiry:", err);
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const inquiry = await getInquiry(id);
  return {
    title: inquiry?.name
      ? `Запитване: ${inquiry.name} | БК Гълъбово`
      : "Запитване | БК Гълъбово",
  };
}

export default async function InquiryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const inquiry = await getInquiry(id);
  if (!inquiry) notFound();

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" asChild className="rounded-xl">
          <Link href="/inquiries">
            <ArrowLeft className="mr-2 size-4" />
            Назад към Запитванията
          </Link>
        </Button>
        <Badge variant="outline" className="font-mono text-xs">
          ID: {inquiry.id}
        </Badge>
      </div>

      <Card className="border-border">
        <CardHeader className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {inquiry.status && (
              <Badge variant="secondary">{inquiry.status}</Badge>
            )}
            {inquiry.siteId && (
              <Badge variant="outline">{inquiry.siteId}</Badge>
            )}
          </div>
          <CardTitle className="text-xl sm:text-2xl">
            {inquiry.name || "Запитване"}
          </CardTitle>
          {inquiry.createdAt && (
            <p className="text-xs text-muted-foreground">
              Получено на:{" "}
              {new Date(inquiry.createdAt).toLocaleString("bg-BG", {
                timeZone: "Europe/Sofia",
              })}
            </p>
          )}
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 p-3">
              <Phone className="size-4 text-primary" />
              <span>{inquiry.phone || "—"}</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 p-3">
              <Mail className="size-4 text-primary" />
              <span>{inquiry.email || "—"}</span>
            </div>
          </div>

          {inquiry.eventTitle && (
            <div className="rounded-xl border border-border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Събитие / Тема</p>
              <p className="mt-1 font-medium text-foreground">
                {inquiry.eventTitle}
              </p>
            </div>
          )}

          {inquiry.message && (
            <div className="rounded-xl border border-border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Съобщение</p>
              <p className="mt-1 whitespace-pre-wrap text-foreground/90">
                {inquiry.message}
              </p>
            </div>
          )}

          {inquiry.notes && (
            <div className="rounded-xl border border-border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Вътрешни бележки</p>
              <p className="mt-1 whitespace-pre-wrap text-foreground/90">
                {inquiry.notes}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
