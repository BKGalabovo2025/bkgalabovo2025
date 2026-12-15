export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { Suspense } from "react";

import { AccountingNav } from "@/components/accounting/AccountingNav";
import { PageHeader } from "@/components/layout/page-header";
import { SubsidiesAndInvoicesWorkspace } from "@/components/reports/SubsidiesAndInvoicesWorkspace";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Фактури и Субсидии | Счетоводство | БК Гълъбово",
  description:
    "Годишен склад за фактури (ръчно качени и от командировки) и конструктор за отчитане на субсидии на едно място.",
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
      <div className="mx-auto w-full max-w-7xl space-y-6 px-3 py-4 sm:p-6">
        <PageHeader
          title="Фактури и Субсидии"
          description="Годишен склад за фактури (пера, МТО, наеми, нощувки, гориво) и конструктор за отчитане на субсидии."
          breadcrumbs={[
            { label: "Начало", href: "/dashboard" },
            { label: "Счетоводство", href: "/accounting" },
            { label: "Фактури и Субсидии" },
          ]}
        />
        <AccountingNav />
        <SubsidiesAndInvoicesWorkspace defaultTab="invoices" />
      </div>
    </Suspense>
  );
}
