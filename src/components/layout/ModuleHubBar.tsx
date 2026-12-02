"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React from "react";

import { MODULE_HUBS, ModuleHubId } from "@/config/module-hubs";
import { cn } from "@/lib/utils";

interface ModuleHubBarProps {
  hub: ModuleHubId;
  className?: string;
}

export function ModuleHubBar({ hub, className }: ModuleHubBarProps) {
  const pathname = usePathname() || "";

  // Hide hub navigation on distraction-free live active workout view
  if (pathname.endsWith("/active")) {
    return null;
  }

  const config = MODULE_HUBS[hub];

  return (
    <nav
      aria-label={config.ariaLabel}
      className={cn(
        "no-scrollbar flex w-full items-center gap-1 overflow-x-auto rounded-2xl border border-border bg-card/80 p-1 shadow-2xs backdrop-blur-sm sm:w-fit",
        className
      )}
    >
      {config.tabs.map((tab) => {
        const isActive = tab.matchPrefixes.some(
          (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
        );

        return (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "inline-flex items-center rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all",
              isActive
                ? "bg-foreground text-background shadow-xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
