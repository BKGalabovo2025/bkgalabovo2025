"use client";

import { useReportsContext } from "@/components/reports/ReportsContext";
import RestockReport from "@/components/reports/restock-report";
import { BentoCard } from "@/components/ui/bento-card";

export function RestockSectionView() {
  const { initialRestockProducts } = useReportsContext();

  return (
    <BentoCard className="overflow-hidden border border-border/80 bg-card p-3.5 sm:p-5 shadow-xs rounded-2xl">
      <RestockReport initialProducts={initialRestockProducts} />
    </BentoCard>
  );
}
