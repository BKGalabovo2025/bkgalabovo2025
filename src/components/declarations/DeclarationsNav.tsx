"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

import {
  DECLARATION_SECTIONS,
  getActiveDeclarationSectionId,
  getDeclarationSectionHref,
} from "./declaration-sections";

export function DeclarationsNav({ className }: { className?: string }) {
  const pathname = usePathname();
  const active = getActiveDeclarationSectionId(pathname) || "signed";
  return (
    <nav
      aria-label="Навигация в декларации"
      className={cn(
        "no-scrollbar flex w-full items-center gap-1.5 overflow-x-auto rounded-2xl border border-border/80 bg-muted/90 p-1.5 sm:w-fit",
        className
      )}
    >
      {DECLARATION_SECTIONS.map((section) => {
        const isActive = active === section.id;
        return (
          <Link
            key={section.id}
            href={getDeclarationSectionHref(section.id)}
            aria-current={isActive ? "page" : undefined}
            title={section.tooltip}
            className={cn(
              "inline-flex items-center rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-all duration-200",
              isActive
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:bg-card/60 hover:text-foreground"
            )}
          >
            {section.label}
          </Link>
        );
      })}
    </nav>
  );
}
