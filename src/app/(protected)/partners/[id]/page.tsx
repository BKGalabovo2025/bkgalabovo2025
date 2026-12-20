import { ArrowLeft, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAdminDb } from "@/lib/firebase-admin";
import { serializeFirestoreData } from "@/lib/serialize-utils";

export const dynamic = "force-dynamic";

interface PartnerDoc {
  id: string;
  name?: string;
  tier?: string;
  category?: string;
  website?: string;
  logoUrl?: string;
  description?: string;
  siteId?: string;
}

async function getPartner(id: string): Promise<PartnerDoc | null> {
  try {
    const db = getAdminDb();
    const doc = await db.collection("sponsors").doc(id).get();
    if (!doc.exists) return null;
    return serializeFirestoreData({ id: doc.id, ...doc.data() }) as PartnerDoc;
  } catch (err) {
    console.error("Error loading partner:", err);
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const partner = await getPartner(id);
  return {
    title: partner?.name
      ? `${partner.name} | Партньори - БК Гълъбово`
      : "Партньор | БК Гълъбово",
  };
}

export default async function PartnerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const partner = await getPartner(id);
  if (!partner) notFound();

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" asChild className="rounded-xl">
          <Link href="/partners">
            <ArrowLeft className="mr-2 size-4" />
            Назад към Партньорите
          </Link>
        </Button>
        <Badge variant="outline" className="font-mono text-xs">
          ID: {partner.id}
        </Badge>
      </div>

      <Card className="border-border">
        <CardHeader className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {(partner.tier || partner.category) && (
              <Badge variant="secondary">
                {partner.tier || partner.category}
              </Badge>
            )}
          </div>
          <CardTitle className="text-xl sm:text-2xl">
            {partner.name || "Партньор"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {partner.logoUrl && (
            <div className="flex items-center justify-center rounded-2xl border border-border bg-muted/30 p-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={partner.logoUrl}
                alt={partner.name || "Logo"}
                className="max-h-32 object-contain"
              />
            </div>
          )}
          {partner.description && (
            <p className="rounded-xl border border-border bg-muted/30 p-3 text-foreground/90 whitespace-pre-wrap">
              {partner.description}
            </p>
          )}
          {partner.website && (
            <a
              href={partner.website}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
            >
              <ExternalLink className="size-4" />
              {partner.website}
            </a>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
