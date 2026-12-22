"use client";

import { FileCheck2, Palette, Printer, UploadCloud } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import React from "react";

import { cn } from "@/lib/utils";

import {
  CERTIFICATE_SECTIONS,
  type CertificateSectionId,
  getActiveCertificateSectionId,
} from "./certificate-sections";

const SECTION_ICONS: Record<CertificateSectionId, typeof UploadCloud> = {
  issue: UploadCloud,
  studio: Printer,
  templates: Palette,
  issued: FileCheck2,
};

interface CertificatesNavProps {
  className?: string;
  issuedCount?: number;
}

export function CertificatesNav({
  className,
  issuedCount,
}: CertificatesNavProps) {
  const pathname = usePathname();
  const activeSection = getActiveCertificateSectionId(pathname) || "issue";

  return (
    <nav
      aria-label="Навигация в сертификати и ваучери"
      className={cn(
        "no-scrollbar flex w-full items-center gap-1.5 overflow-x-auto rounded-2xl border border-border/80 bg-muted/90 p-1.5 backdrop-blur-xs sm:w-fit",
        className
      )}
    >
      {CERTIFICATE_SECTIONS.map((section) => {
        const Icon = SECTION_ICONS[section.id] || section.icon;
        const isActive = activeSection === section.id;
        const href = section.pathSuffix
          ? `/certificates${section.pathSuffix.startsWith("/") ? section.pathSuffix : `/${section.pathSuffix}`}`
          : "/certificates";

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
                  ? section.id === "issue"
                    ? "text-blue-600 dark:text-blue-400"
                    : section.id === "studio"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : section.id === "templates"
                        ? "text-purple-600 dark:text-purple-400"
                        : "text-indigo-600 dark:text-indigo-400"
                  : "text-muted-foreground group-hover:text-foreground"
              )}
            />
            <span>
              {section.label}
              {section.id === "issued" && typeof issuedCount === "number"
                ? ` (${issuedCount})`
                : ""}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
