"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { cn } from "@/lib/utils";

import {
  ACCOUNTING_SECTIONS,
  getAccountingSectionHref,
  getActiveAccountingSectionId,
} from "./accounting-sections";

export function AccountingNav({ className }: { className?: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const active = getActiveAccountingSectionId(pathname) || "all";
  // Запазваме избрания месец, статус, търсене и филтър за липси при смяна на секция.
  const keep = new URLSearchParams();
  const month = searchParams.get("month");
  const status = searchParams.get("status");
  const incomplete = searchParams.get("incomplete");
  const missing = searchParams.get("missing");
  const q = searchParams.get("q");
  const view = searchParams.get("view");
  if (month) keep.set("month", month);
  if (status) keep.set("status", status);
  if (incomplete) keep.set("incomplete", incomplete);
  if (missing) keep.set("missing", missing);
  if (q) keep.set("q", q);
  if (view) keep.set("view", view);
  const qs = keep.toString() ? `?${keep.toString()}` : "";

  return (
    <nav
      aria-label="Навигация в счетоводни отчети"
      className={cn(
        "no-scrollbar flex w-full shrink-0 items-center gap-1 overflow-x-auto rounded-2xl border border-border bg-card/80 p-1 shadow-2xs backdrop-blur-sm sm:w-fit",
        className
      )}
    >
      {ACCOUNTING_SECTIONS.map((section) => {
        const Icon = section.icon;
        const isActive = active === section.id;
        return (
          <Link
            key={section.id}
            href={`${getAccountingSectionHref(section.id)}${qs}`}
            aria-current={isActive ? "page" : undefined}
            title={section.tooltip}
            className={cn(
              "group inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all duration-200",
              isActive
                ? "bg-foreground text-background shadow-xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <Icon
              className={cn(
                "size-4 shrink-0",
                isActive
                  ? "text-emerald-400 dark:text-emerald-600"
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
