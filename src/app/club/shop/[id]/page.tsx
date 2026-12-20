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
import type { Product } from "@/types";

export const dynamic = "force-dynamic";

async function getPublicProduct(
  id: string
): Promise<{ product: Product | null; error: boolean }> {
  try {
    const db = getAdminDb();
    const doc = await db.collection("products").doc(id).get();
    if (!doc.exists) return { product: null, error: false };
    const data = doc.data() || {};
    if (data.siteId && data.siteId !== "bkgalabovo") {
      return { product: null, error: false };
    }
    return {
      product: serializeFirestoreData({ id: doc.id, ...data }) as Product,
      error: false,
    };
  } catch (err) {
    console.error("Error loading public shop product:", err);
    return { product: null, error: true };
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { product } = await getPublicProduct(id);
  return {
    title: product?.name
      ? `${product.name} | Магазин - БК Гълъбово`
      : "Артикул | Магазин - БК Гълъбово",
    description: product?.description || "Артикул от магазина на БК Гълъбово.",
  };
}

export default async function PublicShopProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { product, error } = await getPublicProduct(id);
  if (!product && !error) notFound();

  if (!product) {
    return (
      <main
        id="main-content"
        className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6"
      >
        <Button variant="outline" size="sm" asChild className="rounded-xl">
          <Link href="/club">
            <ArrowLeft className="mr-2 size-4" />
            Назад към портала
          </Link>
        </Button>
        <Card className="border-border">
          <CardHeader>
            <CardTitle className="text-xl">
              Артикулът временно не може да бъде зареден
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Моля, опитайте отново след малко или разгледайте клубния портал.
            </p>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6"
    >
      <Button variant="outline" size="sm" asChild className="rounded-xl">
        <Link href="/club">
          <ArrowLeft className="mr-2 size-4" />
          Назад към портала
        </Link>
      </Button>

      <Card className="border-border">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="space-y-1">
            {product.category && (
              <Badge variant="secondary">{product.category}</Badge>
            )}
            <CardTitle className="text-2xl">{product.name}</CardTitle>
          </div>
          <p className="text-2xl font-bold text-foreground">
            {formatPrice(Number(product.price || 0))}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {product.imageUrl && (
            <div className="overflow-hidden rounded-2xl border border-border bg-muted/30">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={product.imageUrl}
                alt={product.name}
                className="max-h-112 w-full object-contain"
              />
            </div>
          )}
          {product.description && (
            <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-wrap">
              {product.description}
            </p>
          )}
          <div className="flex items-center justify-between border-t border-border pt-4 text-sm">
            <span className="text-muted-foreground">
              Наличност:{" "}
              {(product.stock ?? 0) > 0 ? "В наличност" : "По заявка"}
            </span>
            <Link
              href="/club"
              className="font-semibold text-foreground underline underline-offset-4 hover:opacity-80"
            >
              Свържете се с клуба →
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
