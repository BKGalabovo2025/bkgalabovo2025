"use client";

import {
  ArrowUpRight,
  BarChart3,
  FileSpreadsheet,
  Loader2,
  Trophy,
} from "lucide-react";
import Link from "next/link";
import React, { useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
import { getStandingsReportAction } from "@/lib/actions/standings-report";
import {
  buildStandingsSummaryText,
  computePlanVsActual,
} from "@/lib/mms-analytics";
import { toBgn } from "@/lib/mms-export";
import { cn } from "@/lib/utils";
import type { MmsLiveSystemContext, MmsYearProject } from "@/types/mms.types";

interface MmsReportInsightsCardProps {
  siteId: string;
  project: MmsYearProject;
  liveContext: MmsLiveSystemContext;
  onInsertStandingsText: (text: string) => void;
}

export function MmsReportInsightsCard({
  siteId,
  project,
  liveContext,
  onInsertStandingsText,
}: MmsReportInsightsCardProps) {
  const [loadingStandings, setLoadingStandings] = useState(false);

  const metrics = useMemo(
    () => computePlanVsActual(project, liveContext),
    [project, liveContext]
  );

  const handlePullStandings = async () => {
    setLoadingStandings(true);
    try {
      const res = await getStandingsReportAction(project.year, siteId, false);
      if (!res.success || !res.data) {
        toast.error(res.error || "Грешка при зареждане на класиранията.");
        return;
      }
      const text = buildStandingsSummaryText(res.data.rows, project.year);
      onInsertStandingsText(text);
      toast.success(
        `Изтеглени ${res.data.rows.length} класирания от /reports/standings.`
      );
    } finally {
      setLoadingStandings(false);
    }
  };

  return (
    <BentoCard className="rounded-xl border border-indigo-200/70 bg-indigo-50/20 dark:border-indigo-900/40 dark:bg-indigo-950/10 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
          <BarChart3 className="size-4 text-indigo-600" />
          Планирано ↔ Реално отчетено ({project.year} г.)
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loadingStandings}
            onClick={handlePullStandings}
            className="h-8 gap-1.5 text-xs"
          >
            {loadingStandings ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Trophy className="size-3.5 text-amber-500" />
            )}
            Вмъкни от „Класирания“
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            asChild
            className="h-8 gap-1.5 text-xs"
          >
            <Link href="/reports/subsidies">
              <FileSpreadsheet className="size-3.5 text-emerald-600" />
              Приложение 4 / Субсидии
              <ArrowUpRight className="size-3" />
            </Link>
          </Button>
        </div>
      </div>

      {/* Budget progress */}
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground">
            Усвоен бюджет спрямо{" "}
            {metrics.approvedBudgetEur > 0
              ? "одобрена сума"
              : "планиран бюджет"}
          </span>
          <span className="font-semibold tabular-nums">
            {metrics.reportedBudgetEur.toFixed(2)} € (
            {toBgn(metrics.reportedBudgetEur).toFixed(2)} лв.) /{" "}
            {(metrics.approvedBudgetEur > 0
              ? metrics.approvedBudgetEur
              : metrics.plannedBudgetEur
            ).toFixed(2)}{" "}
            € ({metrics.utilizationPct}%)
          </span>
        </div>
        <progress
          value={Math.min(metrics.utilizationPct, 100)}
          max={100}
          aria-label={`Усвоен бюджет: ${metrics.utilizationPct}%`}
          className={cn(
            "h-2.5 w-full appearance-none overflow-hidden rounded-full bg-muted [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:transition-all",
            metrics.utilizationPct > 100
              ? "[&::-webkit-progress-value]:bg-rose-600 [&::-moz-progress-bar]:bg-rose-600"
              : metrics.utilizationPct >= 80
                ? "[&::-webkit-progress-value]:bg-emerald-600 [&::-moz-progress-bar]:bg-emerald-600"
                : "[&::-webkit-progress-value]:bg-indigo-600 [&::-moz-progress-bar]:bg-indigo-600"
          )}
        />
      </div>

      {/* Comparison table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border text-left text-muted-foreground">
              <th className="py-1.5 pr-2">Показател</th>
              <th className="py-1.5 px-2 text-right">Планирано</th>
              <th className="py-1.5 px-2 text-right">Реално / Отчетено</th>
              <th className="py-1.5 pl-2 text-right">Разлика / Статус</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-border/50">
              <td className="py-1.5 pr-2 font-medium">Бюджет (EUR)</td>
              <td className="py-1.5 px-2 text-right tabular-nums">
                {(metrics.approvedBudgetEur > 0
                  ? metrics.approvedBudgetEur
                  : metrics.plannedBudgetEur
                ).toFixed(2)}{" "}
                €
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums font-semibold">
                {metrics.reportedBudgetEur.toFixed(2)} €
              </td>
              <td className="py-1.5 pl-2 text-right">
                <Badge
                  variant="outline"
                  className={cn(
                    "text-[10px]",
                    metrics.budgetDeltaEur < 0
                      ? "border-rose-300 text-rose-700"
                      : "border-emerald-300 text-emerald-700"
                  )}
                >
                  {metrics.budgetDeltaEur >= 0
                    ? `Остатък ${metrics.budgetDeltaEur.toFixed(2)} €`
                    : `Надхвърлен ${Math.abs(metrics.budgetDeltaEur).toFixed(2)} €`}
                </Badge>
              </td>
            </tr>
            <tr className="border-b border-border/50">
              <td className="py-1.5 pr-2 font-medium">
                Бюджет (BGN, курс 1.95583)
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums">
                {toBgn(
                  metrics.approvedBudgetEur > 0
                    ? metrics.approvedBudgetEur
                    : metrics.plannedBudgetEur
                ).toFixed(2)}{" "}
                лв.
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums font-semibold">
                {toBgn(metrics.reportedBudgetEur).toFixed(2)} лв.
              </td>
              <td className="py-1.5 pl-2 text-right text-muted-foreground tabular-nums">
                {toBgn(metrics.budgetDeltaEur).toFixed(2)} лв.
              </td>
            </tr>
            <tr className="border-b border-border/50">
              <td className="py-1.5 pr-2 font-medium">
                Състезания / Командировки
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums">
                {metrics.plannedCompetitions}
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums font-semibold">
                {metrics.actualCompetitions}
              </td>
              <td className="py-1.5 pl-2 text-right text-muted-foreground">
                от модул Командировки
              </td>
            </tr>
            <tr>
              <td className="py-1.5 pr-2 font-medium">
                Спортисти (клубен състав)
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums">
                {metrics.plannedAthletes}
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums font-semibold">
                {metrics.actualAthletes}
              </td>
              <td className="py-1.5 pl-2 text-right text-muted-foreground">
                активни членове
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </BentoCard>
  );
}
