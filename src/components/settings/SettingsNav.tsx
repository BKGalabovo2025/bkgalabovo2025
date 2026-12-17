"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React from "react";

import { cn } from "@/lib/utils";

import {
  getActiveSettingsSectionId,
  SETTINGS_SECTIONS,
} from "./settings-sections";

interface SettingsNavProps {
  className?: string;
}

export function SettingsNav({ className }: SettingsNavProps) {
  const pathname = usePathname();
  const activeSection = getActiveSettingsSectionId(pathname) || "general";

  const clubSections = SETTINGS_SECTIONS.filter((s) => s.group === "club");
  const systemSections = SETTINGS_SECTIONS.filter((s) => s.group === "system");

  const renderLink = (section: (typeof SETTINGS_SECTIONS)[number]) => {
    const Icon = section.icon;
    const isActive = activeSection === section.id;
    const href = `/settings/${section.pathSuffix}`;

    return (
      <Link
        key={section.id}
        href={href}
        aria-current={isActive ? "page" : undefined}
        title={section.tooltip}
        className={cn(
          "group inline-flex shrink-0 items-center justify-start rounded-xl px-3.5 py-2 text-xs font-semibold tracking-wide whitespace-nowrap uppercase transition-all sm:px-4 sm:py-2.5 lg:w-full",
          isActive
            ? section.id === "recovery"
              ? "bg-cyan-500/10 text-cyan-700 dark:bg-[#00f2fe]/10 dark:text-[#00f2fe]"
              : section.id === "audit"
                ? "bg-indigo-500/10 text-indigo-500 dark:text-indigo-400"
                : section.id === "backup"
                  ? "bg-emerald-500/10 text-emerald-500 dark:text-emerald-400"
                  : "bg-primary/10 text-primary dark:bg-primary/20 dark:text-primary-foreground"
            : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
        )}
      >
        <Icon
          className={cn(
            "mr-2.5 size-4 shrink-0 transition-transform duration-200 group-hover:scale-110",
            isActive
              ? section.id === "recovery"
                ? "text-cyan-700 dark:text-[#00f2fe]"
                : section.id === "audit"
                  ? "text-indigo-500 dark:text-indigo-400"
                  : section.id === "backup"
                    ? "text-emerald-500 dark:text-emerald-400"
                    : "text-primary dark:text-primary-foreground"
              : "text-muted-foreground group-hover:text-foreground"
          )}
          strokeWidth={1.5}
        />
        <span>{section.label}</span>
      </Link>
    );
  };

  return (
    <nav
      aria-label="Навигация в настройки"
      className={cn(
        "no-scrollbar flex h-auto w-full flex-nowrap justify-start gap-1.5 overflow-x-auto bg-transparent p-1 lg:flex-col lg:overflow-visible lg:p-0",
        className
      )}
    >
      <span className="hidden px-3 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase lg:block py-1">
        Клуб и Екип
      </span>
      {clubSections.map(renderLink)}
      <span className="hidden px-3 pt-4 pb-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase lg:block">
        Сигурност и Система
      </span>
      {systemSections.map(renderLink)}
    </nav>
  );
}
