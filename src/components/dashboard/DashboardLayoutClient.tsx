"use client";

import { HelpCircle, RefreshCw } from "lucide-react";
import Link from "next/link";
import React from "react";

import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/context/language-context";
import { cn } from "@/lib/utils";

import { useDashboardContext } from "./DashboardContext";
import { DashboardNav } from "./DashboardNav";

interface DashboardLayoutClientProps {
  children: React.ReactNode;
}

export function DashboardLayoutClient({
  children,
}: DashboardLayoutClientProps) {
  const { language } = useLanguage();
  const { firstName, displayGreeting, refreshing, handleRefresh } =
    useDashboardContext();

  return (
    <div className="space-y-4 pb-12 duration-500 animate-in fade-in">
      <PageHeader
        title={firstName}
        description={displayGreeting}
        breadcrumbs={[{ label: "Начало" }]}
      >
        <div className="flex items-center gap-2">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-9 rounded-xl border-border px-3 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Link href="/help" title="Ръководство за работа и потоци">
              <HelpCircle className="mr-1.5 size-3.5" />
              {language === "bg" ? "Ръководство" : "Help"}
            </Link>
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="flex size-9 shrink-0 items-center justify-center rounded-xl border-border transition-all hover:bg-muted shadow-2xs"
            onClick={() => handleRefresh(false)}
            disabled={refreshing}
            aria-label={
              language === "bg" ? "Обнови таблото" : "Refresh dashboard"
            }
            title={language === "bg" ? "Обнови таблото" : "Refresh dashboard"}
          >
            <RefreshCw
              className={cn(
                "size-3.5 text-muted-foreground transition-transform duration-500",
                refreshing && "animate-spin"
              )}
            />
          </Button>
        </div>
      </PageHeader>

      {/* Hierarchical Subpage Navigation */}
      <DashboardNav />

      {/* Subpage View Container */}
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
