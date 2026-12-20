import { ArrowLeft, Package, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatPrice } from "@/lib/currency";
import { getAdminDb } from "@/lib/firebase-admin";
import { serializeFirestoreData } from "@/lib/serialize-utils";
import type { Product } from "@/types";

export const dynamic = "force-dynamic";

async function getProduct(id: string): Promise<Product | null> {
  try {
    const db = getAdminDb();
    const doc = await db.collection("products").doc(id).get();
    if (!doc.exists) return null;
    return serializeFirestoreData({ id: doc.id, ...doc.data() }) as Product;
  } catch (err) {
    console.error("Error loading inventory item:", err);
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const product = await getProduct(id);
  return {
    title: product?.name
      ? `${product.name} | Инвентар - БК Гълъбово`
      : "Артикул | Инвентар - БК Гълъбово",
  };
}

export default async function InventoryItemDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) notFound();

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" asChild className="rounded-xl">
          <Link href="/inventory">
            <ArrowLeft className="mr-2 size-4" />
            Назад към Инвентара
          </Link>
        </Button>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="font-mono text-xs">
            ID: {product.id}
          </Badge>
          <Button size="sm" asChild className="rounded-xl">
            <Link href={`/catalogs/shop/${product.id}/edit`}>
              <Pencil className="mr-2 size-3.5" />
              Редактирай
            </Link>
          </Button>
        </div>
      </div>

      <Card className="border-border">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Package className="size-4 text-primary" />
              <Badge variant="secondary">{product.category || "Артикул"}</Badge>
            </div>
            <CardTitle className="text-xl sm:text-2xl">
              {product.name}
            </CardTitle>
          </div>
          <p className="text-xl font-bold text-foreground">
            {formatPrice(Number(product.price || 0))}
          </p>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Наличност</p>
              <p className="mt-1 text-lg font-bold text-foreground">
                {product.stock ?? 0} бр.
              </p>
            </div>
            <div className="rounded-xl border border-border bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Категория</p>
              <p className="mt-1 font-semibold text-foreground">
                {product.category || "—"}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Звено</p>
              <p className="mt-1 font-semibold text-foreground">
                {product.siteId || "bkgalabovo"}
              </p>
            </div>
          </div>

          {product.description && (
            <p className="rounded-xl border border-border bg-muted/30 p-3 text-foreground/90 whitespace-pre-wrap">
              {product.description}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
