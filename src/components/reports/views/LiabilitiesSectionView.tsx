"use client";

import React from "react";

import LiabilitiesReport from "@/components/reports/liabilities-report";
import { BentoCard } from "@/components/ui/bento-card";

import { useReportsContext } from "../ReportsContext";

export function LiabilitiesSectionView() {
  const { initialLiabilities, initialLiabilitiesPeriod } = useReportsContext();

  return (
    <BentoCard className="overflow-hidden border border-border/80 bg-card p-3.5 sm:p-5 shadow-xs rounded-2xl">
      <LiabilitiesReport
        initialUnpaidMembers={initialLiabilities}
        initialYear={initialLiabilitiesPeriod.year}
        initialMonth={initialLiabilitiesPeriod.month}
      />
    </BentoCard>
  );
}
