"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import React, { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { BentoCard } from "@/components/ui/bento-card";
import { computeMmsReadiness } from "@/lib/mms-analytics";
import { cn } from "@/lib/utils";
import type { MmsClubPassport, MmsYearProject } from "@/types/mms.types";

interface MmsReadinessStripProps {
  project: MmsYearProject;
  passport: MmsClubPassport;
  onJumpToTab: (tab: "application" | "report" | "passport") => void;
}

export function MmsReadinessStrip({
  project,
  passport,
  onJumpToTab,
}: MmsReadinessStripProps) {
  const [expanded, setExpanded] = useState(false);
  const readiness = useMemo(
    () => computeMmsReadiness(project, passport),
    [project, passport]
  );

  return (
    <BentoCard className="rounded-xl border border-border/80 p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="space-y-1 flex-1 max-w-md">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">
                Готовност за подаване в ММС ({project.year} г.)
              </span>
              <span className="font-bold tabular-nums text-foreground">
                {readiness.percent}% ({readiness.completed}/{readiness.total})
              </span>
            </div>
            <progress
              value={readiness.percent}
              max={100}
              aria-label={`Готовност за подаване в ММС: ${readiness.percent}%`}
              className={cn(
                "h-2 w-full appearance-none overflow-hidden rounded-full bg-muted [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:transition-all",
                readiness.percent >= 85
                  ? "[&::-webkit-progress-value]:bg-emerald-600 [&::-moz-progress-bar]:bg-emerald-600"
                  : readiness.percent >= 55
                    ? "[&::-webkit-progress-value]:bg-amber-500 [&::-moz-progress-bar]:bg-amber-500"
                    : "[&::-webkit-progress-value]:bg-rose-500 [&::-moz-progress-bar]:bg-rose-500"
              )}
            />
          </div>
          {readiness.missing.length === 0 ? (
            <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 gap-1">
              <CheckCircle2 className="size-3.5" />
              Готов за подаване
            </Badge>
          ) : (
            <Badge
              variant="outline"
              className="border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 gap-1"
            >
              <AlertTriangle className="size-3.5" />
              {readiness.missing.length} липси
            </Badge>
          )}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
        >
          {expanded ? "Скрий чеклиста" : "Виж детайли"}
          {expanded ? (
            <ChevronUp className="size-3.5" />
          ) : (
            <ChevronDown className="size-3.5" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="grid gap-1.5 pt-2 border-t border-border/70 sm:grid-cols-2">
          {readiness.items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onJumpToTab(item.tab)}
              className={cn(
                "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-muted",
                item.ok
                  ? "border-emerald-200/70 bg-emerald-50/30 dark:border-emerald-900/40 dark:bg-emerald-950/15"
                  : item.severity === "error"
                    ? "border-rose-200 bg-rose-50/40 dark:border-rose-900/40 dark:bg-rose-950/20"
                    : "border-amber-200 bg-amber-50/40 dark:border-amber-900/40 dark:bg-amber-950/20"
              )}
            >
              <span className="flex items-center gap-2 min-w-0">
                {item.ok ? (
                  <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle
                    className={cn(
                      "size-3.5 shrink-0",
                      item.severity === "error"
                        ? "text-rose-600"
                        : "text-amber-600"
                    )}
                  />
                )}
                <span className="truncate">{item.label}</span>
              </span>
              <span className="shrink-0 text-[10px] font-medium text-muted-foreground">
                {item.tab === "passport"
                  ? "Паспорт →"
                  : item.tab === "application"
                    ? "Кандидатстване →"
                    : "Отчитане →"}
              </span>
            </button>
          ))}
        </div>
      )}
    </BentoCard>
  );
}
