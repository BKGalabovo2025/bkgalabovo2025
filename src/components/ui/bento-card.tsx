"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

const BentoCard = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      "rounded-2xl border border-border bg-card text-card-foreground shadow-none transition-colors duration-200",
      className
    )}
    {...props}
  />
));
BentoCard.displayName = "BentoCard";

export { BentoCard };
