"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React from "react";

import { cn } from "@/lib/utils";

import {
  getActiveTournamentListSectionId,
  getTournamentListSectionHref,
  TOURNAMENT_LIST_SECTIONS,
} from "./tournament-list-sections";

export function TournamentsNav({ className }: { className?: string }) {
  const pathname = usePathname();
  const active = getActiveTournamentListSectionId(pathname) || "all";

  return (
    <nav
      aria-label="Навигация в списъка с турнири"
      className={cn(
        "no-scrollbar flex w-full items-center gap-1.5 overflow-x-auto rounded-2xl border border-border/80 bg-zinc-100/90 p-1.5 sm:w-fit",
        className
      )}
    >
      {TOURNAMENT_LIST_SECTIONS.map((section) => {
        const Icon = section.icon;
        const isActive = active === section.id;

        return (
          <Link
            key={section.id}
            href={getTournamentListSectionHref(section.id)}
            aria-current={isActive ? "page" : undefined}
            title={section.tooltip}
            className={cn(
              "group inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-all duration-200",
              isActive
                ? "bg-white text-foreground shadow-xs dark:bg-zinc-800"
                : "text-muted-foreground hover:bg-white/60 hover:text-foreground dark:hover:bg-zinc-800/50"
            )}
          >
            <Icon
              className={cn(
                "size-4 shrink-0 transition-transform duration-200 group-hover:scale-110",
                isActive
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-muted-foreground group-hover:text-zinc-600 dark:group-hover:text-zinc-300"
              )}
            />
            <span>{section.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
