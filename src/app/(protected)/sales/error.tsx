"use client";

import { ModuleErrorBoundary } from "@/components/shared/ModuleErrorBoundary";

export default function SalesError({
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
      title="Продажбите не можаха да се заредят"
      backHref="/dashboard"
    />
  );
}
