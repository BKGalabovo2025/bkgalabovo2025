"use client";

import React from "react";

import { SubsidiesAndInvoicesWorkspace } from "@/components/reports/SubsidiesAndInvoicesWorkspace";
import { ReportingFlowStrip } from "@/components/shared/ReportingFlowStrip";
import { BentoCard } from "@/components/ui/bento-card";

import { useReportsContext } from "../ReportsContext";

export function SubsidiesSectionView() {
  const { activeBranch } = useReportsContext();

  return (
    <div className="space-y-3">
      <ReportingFlowStrip current="subsidies" />
      <BentoCard className="overflow-hidden border border-border/80 bg-background p-3.5 sm:p-5 shadow-xs rounded-2xl">
        <SubsidiesAndInvoicesWorkspace
          siteId={activeBranch || "bkgalabovo"}
          defaultTab="subsidies"
        />
      </BentoCard>
    </div>
  );
}
