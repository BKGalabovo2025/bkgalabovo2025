export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { Suspense } from "react";

import InvoicesWarehouseClient from "@/components/accounting/InvoicesWarehouseClient";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Склад за фактури | Счетоводство | БК Гълъбово",
  description:
    "Годишен регистър на всички фактури (ръчно качени и от командировки) с проследяване по субсидии.",
};

export default function AccountingInvoicesPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 p-6">
          <Skeleton className="h-10 w-64 rounded-xl" />
          <Skeleton className="h-96 w-full rounded-2xl" />
        </div>
      }
    >
      <InvoicesWarehouseClient />
    </Suspense>
  );
}
