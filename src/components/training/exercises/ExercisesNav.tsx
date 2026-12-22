"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

import {
  EXERCISE_SECTIONS,
  getActiveExerciseSectionId,
  getExerciseSectionHref,
} from "./exercise-sections";

export function ExercisesNav({ className }: { className?: string }) {
  const pathname = usePathname();
  const active = getActiveExerciseSectionId(pathname) || "all";

  return (
    <nav
      aria-label="Навигация в базата с упражнения"
      className={cn(
        "no-scrollbar flex w-full items-center gap-1.5 overflow-x-auto rounded-2xl border border-border/80 bg-muted/90 p-1.5 sm:w-fit",
        className
      )}
    >
      {EXERCISE_SECTIONS.map((section) => {
        const Icon = section.icon;
        const isActive = active === section.id;
        return (
          <Link
            key={section.id}
            href={getExerciseSectionHref(section.id)}
            aria-current={isActive ? "page" : undefined}
            title={section.tooltip}
            className={cn(
              "group inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-all duration-200",
              isActive
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:bg-card/60 hover:text-foreground"
            )}
          >
            <Icon
              className={cn(
                "size-4 shrink-0",
                isActive
                  ? "text-indigo-600 dark:text-indigo-400"
                  : "text-muted-foreground"
              )}
            />
            <span>{section.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
