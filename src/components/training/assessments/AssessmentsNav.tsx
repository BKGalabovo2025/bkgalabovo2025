"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

import {
  ASSESSMENT_SECTIONS,
  getActiveAssessmentSection,
} from "./assessment-sections";

interface AssessmentsNavProps {
  className?: string;
}

const TRANSIENT_PARAMS = [
  "action",
  "testId",
  "test",
  "id",
  "editQuiz",
  "sendQuiz",
  "quizId",
  "memberId",
  "result",
  "resultId",
];

export function AssessmentsNav({ className }: AssessmentsNavProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeSection = getActiveAssessmentSection(pathname);

  const cleanedParams = new URLSearchParams(searchParams?.toString() || "");
  for (const key of TRANSIENT_PARAMS) {
    cleanedParams.delete(key);
  }
  const queryString = cleanedParams.toString();
  const preservedQuery = queryString ? `?${queryString}` : "";

  return (
    <nav
      aria-label="Секции на Оценяване и Тестове"
      className={cn(
        "flex w-full items-center gap-1.5 overflow-x-auto border-b border-border/80 bg-zinc-50/50 p-1.5 pb-2 scrollbar-none dark:bg-zinc-900/40",
        className
      )}
    >
      {ASSESSMENT_SECTIONS.map((section) => {
        const isActive = activeSection === section.id;
        const targetHref = `${section.href}${preservedQuery}`;

        return (
          <Link
            key={section.id}
            href={targetHref}
            prefetch
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all",
              isActive
                ? "bg-zinc-900 text-white shadow-xs dark:bg-white dark:text-zinc-900"
                : "text-muted-foreground hover:bg-zinc-200/60 hover:text-foreground dark:hover:bg-zinc-800/60"
            )}
          >
            <span>{section.label}</span>
            {section.badge ? (
              <Badge
                variant="secondary"
                className={cn(
                  "px-1.5 py-0 text-[10px] font-bold uppercase tracking-wider",
                  isActive
                    ? "bg-white/20 text-white dark:bg-zinc-900/30 dark:text-zinc-900"
                    : "bg-muted text-foreground/80"
                )}
              >
                {section.badge}
              </Badge>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
