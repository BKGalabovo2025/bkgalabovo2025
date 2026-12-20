"use client";

import { Trophy } from "lucide-react";
import React from "react";

import { TournamentBracket } from "@/components/tournaments/TournamentBracket";
import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { useTournamentDetailsContext } from "../TournamentDetailsContext";

export function TournamentBracketSectionView() {
  const {
    tournament,
    entries,
    matches,
    isGenerating,
    getCategoryName,
    getEntryNameById,
    handleGenerateMatches,
  } = useTournamentDetailsContext();

  if (!tournament) return null;

  return (
    <BentoCard className="p-3.5 sm:p-4.5">
      <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-base font-medium text-foreground sm:text-lg">
            Визуална Схема
          </h3>
          <p className="mt-0.5 text-xs font-light text-muted-foreground sm:text-sm">
            Прогрес на турнира по кръгове
          </p>
        </div>
        {entries.length >= 2 && (
          <Button
            onClick={handleGenerateMatches}
            disabled={isGenerating}
            className={cn(
              "h-9 rounded-xl px-4 text-xs font-semibold shadow-none transition-all",
              matches.length > 0
                ? "border border-border bg-card text-foreground hover:bg-muted/60"
                : "bg-blue-600 text-white hover:bg-blue-700"
            )}
          >
            <Trophy className="mr-1.5 size-3.5" />
            {matches.length > 0
              ? "Прегенерирай схемата"
              : "Генерирай турнирната схема"}
          </Button>
        )}
      </div>

      {tournament.categories.map((cat) => (
        <div key={cat} className="mb-6">
          <div className="mb-3 flex items-center rounded-lg border border-border bg-muted px-3 py-2">
            <h3 className="text-xs font-medium tracking-widest text-muted-foreground uppercase">
              {getCategoryName(cat)}
            </h3>
          </div>
          <TournamentBracket
            matches={matches}
            getEntryName={getEntryNameById}
            category={cat}
            onGenerateMatches={handleGenerateMatches}
            isGenerating={isGenerating}
            canGenerate={
              entries.filter((e) => e.categoryId === cat).length >= 2
            }
          />
        </div>
      ))}
    </BentoCard>
  );
}
