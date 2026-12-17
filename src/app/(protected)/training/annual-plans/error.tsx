"use client";

import { ModuleErrorBoundary } from "@/components/shared/ModuleErrorBoundary";

export default function AnnualPlansError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ModuleErrorBoundary
      error={error}
      reset={reset}
      title="Възникна грешка в Годишни Планове"
      backHref="/dashboard"
    />
  );
}
