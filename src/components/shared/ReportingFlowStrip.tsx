"use client";

import { ArrowRight, Briefcase, FileSpreadsheet, Landmark } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

export type ReportingFlowStep = "accounting" | "subsidies" | "mms";

const STEPS: Array<{
  id: ReportingFlowStep;
  label: string;
  href: string;
  icon: typeof Briefcase;
}> = [
  {
    id: "accounting",
    label: "1. Счетоводство (Командировки и Фактури)",
    href: "/accounting",
    icon: Briefcase,
  },
  {
    id: "subsidies",
    label: "2. Отчет по субсидии",
    href: "/reports/subsidies",
    icon: FileSpreadsheet,
  },
  {
    id: "mms",
    label: "3. Модул ММС",
    href: "/mms",
    icon: Landmark,
  },
];

export function ReportingFlowStrip({
  current,
}: {
  current: ReportingFlowStep;
}) {
  return (
    <nav
      aria-label="Верига на отчетността"
      className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border/70 bg-muted/40 px-3 py-2 text-xs"
    >
      <span className="mr-1 font-medium text-muted-foreground">
        Отчетен поток:
      </span>
      {STEPS.map((step, idx) => {
        const Icon = step.icon;
        const isCurrent = step.id === current;
        return (
          <div key={step.id} className="flex items-center gap-1.5">
            {idx > 0 && (
              <ArrowRight className="size-3.5 shrink-0 text-muted-foreground/60" />
            )}
            <Link
              href={step.href}
              aria-current={isCurrent ? "page" : undefined}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-medium transition-colors",
                isCurrent
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Icon className="size-3.5 shrink-0" />
              <span>{step.label}</span>
            </Link>
          </div>
        );
      })}
    </nav>
  );
}
