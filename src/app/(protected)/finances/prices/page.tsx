// src/app/(protected)/finances/prices/page.tsx
export const dynamic = "force-dynamic";

import { cookies } from "next/headers";

import { PageHeader } from "@/components/layout/page-header";
import { getSiteConfig } from "@/config/sites";
import { getAdminDb } from "@/lib/firebase-admin";
import { Price } from "@/types/index";

import { PricesClientPage } from "./client-page";

async function getServerPrices(): Promise<Price[]> {
  const cookieStore = await cookies();
  const activeBranch =
    cookieStore.get("activeBranch")?.value ||
    getSiteConfig().id ||
    "bkgalabovo";
  const adminDb = getAdminDb();

  let queryRef: FirebaseFirestore.Query = adminDb.collection("prices");
  if (activeBranch && activeBranch !== "all") {
    queryRef = queryRef.where("siteId", "==", activeBranch);
  }

  const snap = await queryRef.get();
  const prices: Price[] = snap.docs.map((doc) => {
    const data = doc.data() || {};
    return {
      id: doc.id,
      name: data.name || "Няма име",
      description: data.description || "",
      value: typeof data.value === "number" ? data.value : 0,
      currency: data.currency || "EUR",
      isActive: typeof data.isActive === "boolean" ? data.isActive : true,
      updatedAt: data.updatedAt || new Date().toISOString(),
      updatedBy: data.updatedBy || { userId: "system", userName: "System" },
      siteId: data.siteId || activeBranch || "bkgalabovo",
    };
  });

  return prices.sort((a, b) => a.name.localeCompare(b.name, "bg"));
}

export default async function PricesPage() {
  const prices = await getServerPrices();

  return (
    <div className="space-y-8 pb-12 duration-500 animate-in fade-in">
      <PageHeader
        title="Управление на цени"
        description="Преглед и актуализация на цените за всички услуги и абонаменти в клуба. Всяка промяна се записва в историята."
        breadcrumbs={[
          { label: "Начало", href: "/dashboard" },
          { label: "Каталози", href: "/catalogs" },
          { label: "Цени" },
        ]}
      />

      <div className="overflow-hidden rounded-4xl border border-slate-100 bg-white shadow-xl shadow-blue-900/5 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="p-8">
          <PricesClientPage initialPrices={prices} />
        </div>
      </div>
    </div>
  );
}
