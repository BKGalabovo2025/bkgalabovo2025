"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React from "react";

import { cn } from "@/lib/utils";

import {
  DASHBOARD_SECTIONS,
  getActiveDashboardSectionId,
} from "./dashboard-sections";

interface DashboardNavProps {
  className?: string;
}

export function DashboardNav({ className }: DashboardNavProps) {
  const pathname = usePathname();
  const activeSection = getActiveDashboardSectionId(pathname) || "overview";

  return (
    <nav
      aria-label="Навигация в таблото"
      className={cn(
        "no-scrollbar flex w-full items-center gap-1.5 overflow-x-auto rounded-2xl border border-border/80 bg-muted/90 p-1.5 backdrop-blur-xs sm:w-fit",
        className
      )}
    >
      {DASHBOARD_SECTIONS.map((section) => {
        const Icon = section.icon;
        const isActive = activeSection === section.id;
        const href =
          section.id === "overview"
            ? "/dashboard"
            : `/dashboard/${section.pathSuffix}`;

        return (
          <Link
            key={section.id}
            href={href}
            aria-current={isActive ? "page" : undefined}
            title={section.tooltip}
            className={cn(
              "group inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-all duration-200",
              isActive
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:bg-background/60 hover:text-foreground"
            )}
          >
            <Icon
              className={cn(
                "size-4 shrink-0 transition-transform duration-200 group-hover:scale-110",
                isActive
                  ? section.id === "overview"
                    ? "text-blue-600 dark:text-blue-400"
                    : section.id === "activity"
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-rose-600 dark:text-rose-400"
                  : "text-muted-foreground/80 group-hover:text-foreground"
              )}
            />
            <span>{section.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
