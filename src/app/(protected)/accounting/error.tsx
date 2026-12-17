"use client";

import { ModuleErrorBoundary } from "@/components/shared/ModuleErrorBoundary";

export default function AccountingError({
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
      title="Счетоводството не можа да се зареди"
      backHref="/dashboard"
    />
  );
}
