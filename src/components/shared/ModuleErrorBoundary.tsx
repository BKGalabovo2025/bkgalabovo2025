"use client";

import { AlertCircle, RotateCcw, Shield } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { logSystemError } from "@/lib/actions/error-logging";

export interface ModuleErrorBoundaryProps {
  error: Error & { digest?: string };
  reset: () => void;
  title: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
  moduleName?: string;
}

export function ModuleErrorBoundary({
  error,
  reset,
  title,
  description = "Системата е уведомена автоматично. Опитайте отново или се върнете към началното табло.",
  backHref = "/dashboard",
  backLabel = "Към таблото",
  moduleName,
}: ModuleErrorBoundaryProps) {
  useEffect(() => {
    logSystemError({
      message: error.message || `Грешка в модул ${moduleName || title}`,
      stack: error.stack,
      path: typeof window !== "undefined" ? window.location.pathname : "",
      context: `Digest: ${error.digest || "N/A"}`,
    }).catch((err) => console.error("Неуспешно репортване на грешката:", err));
  }, [error, moduleName, title]);

  return (
    <div
      role="alert"
      className="mx-auto mt-10 flex max-w-md flex-col items-center gap-4 rounded-3xl border border-destructive/30 bg-destructive/5 p-8 text-center"
    >
      <AlertCircle className="size-10 text-destructive" />
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      <p className="text-sm text-muted-foreground">{description}</p>
      <div className="flex w-full flex-col gap-2 sm:flex-row">
        <Button onClick={() => reset()} className="flex-1 gap-2">
          <RotateCcw className="size-4" />
          Опитай отново
        </Button>
        <Button asChild variant="outline" className="flex-1 gap-2">
          <Link href={backHref}>
            <Shield className="size-4" />
            {backLabel}
          </Link>
        </Button>
      </div>
    </div>
  );
}
