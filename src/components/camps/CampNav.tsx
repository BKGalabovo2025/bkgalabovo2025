"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React from "react";

import { cn } from "@/lib/utils";

import { CAMP_SECTIONS, getActiveCampSectionId } from "./camp-sections";

interface CampNavProps {
  campId: string;
  className?: string;
  attendeesCount?: number;
}

export function CampNav({ campId, className, attendeesCount }: CampNavProps) {
  const pathname = usePathname();
  const activeSection = getActiveCampSectionId(pathname, campId) || "itinerary";

  return (
    <nav
      aria-label="Навигация в лагер"
      className={cn(
        "no-scrollbar flex w-full items-center gap-1.5 overflow-x-auto rounded-2xl border border-border/80 bg-muted/90 p-1.5 backdrop-blur-xs sm:w-fit",
        className
      )}
    >
      {CAMP_SECTIONS.map((section) => {
        const Icon = section.icon;
        const isActive = activeSection === section.id;
        const href = `/training/camps/${campId}/${section.pathSuffix}`;

        return (
          <Link
            key={section.id}
            href={href}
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
                "size-4 shrink-0 transition-transform duration-200 group-hover:scale-110",
                isActive
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-muted-foreground group-hover:text-foreground"
              )}
            />
            <span>
              {section.label}
              {section.id === "attendees" && typeof attendeesCount === "number"
                ? ` (${attendeesCount})`
                : ""}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
