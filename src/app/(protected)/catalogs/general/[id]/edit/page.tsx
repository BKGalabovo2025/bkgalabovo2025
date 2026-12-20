import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatPrice } from "@/lib/currency";
import { getAdminDb } from "@/lib/firebase-admin";
import { serializeFirestoreData } from "@/lib/serialize-utils";

export const dynamic = "force-dynamic";

interface GeneralServiceDoc {
  id: string;
  name?: string;
  price?: number;
  description?: string;
  siteId?: string;
}

async function getGeneralService(
  id: string
): Promise<GeneralServiceDoc | null> {
  try {
    const db = getAdminDb();
    const doc = await db.collection("clubGeneralServices").doc(id).get();
    if (!doc.exists) return null;
    return serializeFirestoreData({
      id: doc.id,
      ...doc.data(),
    }) as GeneralServiceDoc;
  } catch (err) {
    console.error("Error loading general service:", err);
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const service = await getGeneralService(id);
  return {
    title: service?.name
      ? `Обща услуга: ${service.name} | БК Гълъбово`
      : "Обща услуга | БК Гълъбово",
  };
}

export default async function GeneralServiceEditDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const service = await getGeneralService(id);
  if (!service) notFound();

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" asChild className="rounded-xl">
          <Link href="/catalogs/general">
            <ArrowLeft className="mr-2 size-4" />
            Назад към Общи услуги
          </Link>
        </Button>
        <Badge variant="outline" className="font-mono text-xs">
          ID: {service.id}
        </Badge>
      </div>

      <Card className="border-border">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <CardTitle className="text-xl sm:text-2xl">
            {service.name || "Обща услуга"}
          </CardTitle>
          {typeof service.price === "number" && (
            <p className="text-xl font-bold text-foreground">
              {formatPrice(service.price)}
            </p>
          )}
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {service.description && (
            <p className="rounded-xl border border-border bg-muted/30 p-3 text-foreground/90 whitespace-pre-wrap">
              {service.description}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild className="rounded-xl">
              <Link href="/catalogs/general">Редактирай в каталога</Link>
            </Button>
            <Button variant="outline" size="sm" asChild className="rounded-xl">
              <Link href={`/finances/services/${service.id}/history`}>
                История
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild className="rounded-xl">
              <Link href={`/finances/services/${service.id}/print`}>Печат</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
