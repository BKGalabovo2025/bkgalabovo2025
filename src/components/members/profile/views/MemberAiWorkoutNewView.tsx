"use client";

import Link from "next/link";
import React from "react";

import { AiWorkoutGeneratorModal } from "@/components/training/AiWorkoutGeneratorModal";

import { useMemberProfileContext } from "../MemberProfileContext";

export function MemberAiWorkoutNewView() {
  const { member, memberId } = useMemberProfileContext();

  return (
    <div className="space-y-4">
      <div>
        <Link
          href={`/members/${memberId}/ai-workouts`}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border/80 bg-card px-3.5 py-2 text-xs font-medium text-foreground/80 transition-colors hover:border-zinc-300 hover:bg-muted/60 hover:text-foreground dark:hover:border-zinc-700"
        >
          ← Обратно към AI Програми
        </Link>
      </div>
      <AiWorkoutGeneratorModal member={member} standalone={true} />
    </div>
  );
}
