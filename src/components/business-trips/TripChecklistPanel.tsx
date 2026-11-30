"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  XCircle,
} from "lucide-react";
import React, { useMemo, useState as useLocalState } from "react";

import {
  checkTripCompleteness,
  countBySeverity,
} from "@/lib/business-trip-checklist";
import { BusinessTrip, TripExpense } from "@/types/business-trip.types";

const SEVERITY_STYLES: Record<
  string,
  { bg: string; border: string; text: string; icon: React.ReactNode }
> = {
  error: {
    bg: "bg-red-50 dark:bg-red-950/30",
    border: "border-red-200 dark:border-red-900/60",
    text: "text-red-700 dark:text-red-300",
    icon: <XCircle className="size-3.5 shrink-0 text-red-500" />,
  },
  warning: {
    bg: "bg-amber-50 dark:bg-amber-950/30",
    border: "border-amber-200 dark:border-amber-900/60",
    text: "text-amber-700 dark:text-amber-300",
    icon: <AlertTriangle className="size-3.5 shrink-0 text-amber-500" />,
  },
  info: {
    bg: "bg-sky-50 dark:bg-sky-950/30",
    border: "border-sky-200 dark:border-sky-900/60",
    text: "text-sky-700 dark:text-sky-300",
    icon: <Info className="size-3.5 shrink-0 text-sky-500" />,
  },
};

export function TripChecklistPanel({
  trip,
  expenses,
}: {
  trip: BusinessTrip;
  expenses: TripExpense[];
}) {
  const [expanded, setExpanded] = useLocalState(false);
  const [expandedHint, setExpandedHint] = useLocalState<string | null>(null);

  const issues = useMemo(
    () => checkTripCompleteness(trip, expenses),
    [trip, expenses]
  );
  const counts = countBySeverity(issues);

  if (issues.length === 0) {
    return (
      <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400">
        <CheckCircle2 className="size-4 shrink-0" />
        Документите на командировката са пълни
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-zinc-200 dark:border-zinc-800">
      {/* Header / summary bar */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
      >
        <div className="flex items-center gap-2 text-xs">
          {counts.errors > 0 && (
            <span className="flex items-center gap-1 font-semibold text-red-600 dark:text-red-400">
              <XCircle className="size-3.5" />
              {counts.errors} грешки
            </span>
          )}
          {counts.warnings > 0 && (
            <span className="flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400">
              <AlertTriangle className="size-3.5" />
              {counts.warnings} предупреждения
            </span>
          )}
          {counts.infos > 0 && (
            <span className="flex items-center gap-1 text-sky-600 dark:text-sky-400">
              <Info className="size-3.5" />
              {counts.infos} информация
            </span>
          )}
        </div>
        {expanded ? (
          <ChevronUp className="size-4 text-zinc-400" />
        ) : (
          <ChevronDown className="size-4 text-zinc-400" />
        )}
      </button>

      {/* Issue list */}
      {expanded && (
        <div className="space-y-1.5 px-3 pb-3">
          {issues.map((item) => {
            const style = SEVERITY_STYLES[item.severity];
            return (
              <div
                key={item.id}
                className={`rounded-lg border p-2 text-xs ${style.bg} ${style.border}`}
              >
                <button
                  type="button"
                  className="flex w-full items-start gap-2 text-left"
                  onClick={() =>
                    setExpandedHint((v) => (v === item.id ? null : item.id))
                  }
                >
                  {style.icon}
                  <span className={`font-medium ${style.text}`}>
                    {item.message}
                  </span>
                </button>
                {expandedHint === item.id && item.hint && (
                  <p
                    className={`mt-1.5 pl-5 leading-relaxed ${style.text} opacity-80`}
                  >
                    💡 {item.hint}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
