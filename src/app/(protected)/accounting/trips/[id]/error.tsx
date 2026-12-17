"use client";

import { ModuleErrorBoundary } from "@/components/shared/ModuleErrorBoundary";

export default function TripError({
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
      title="Възникна грешка при зареждане на командировката"
      backHref="/accounting"
    />
  );
}
