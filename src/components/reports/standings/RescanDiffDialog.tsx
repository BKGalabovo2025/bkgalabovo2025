"use client";

import { ArrowRight, GitCompare, Loader2, Minus, Plus } from "lucide-react";
import React, { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { applyExtractedFileRowsAction } from "@/lib/actions/standings-report";
import type { StandingsDiffResult } from "@/lib/standings-analytics";
import {
  STANDINGS_DISCIPLINE_SHORT_LABELS,
  type StandingsRow,
} from "@/types/standings-report.types";

export interface RescanDiffPreview {
  fileId: string;
  fileName: string;
  rows: StandingsRow[];
  diff: StandingsDiffResult;
  partnersAdded?: number;
}

interface RescanDiffDialogProps {
  preview: RescanDiffPreview | null;
  year: number;
  siteId: string;
  onClose: () => void;
  onApplied: () => void;
}

export function RescanDiffDialog({
  preview,
  year,
  siteId,
  onClose,
  onApplied,
}: RescanDiffDialogProps) {
  const [applying, setApplying] = useState(false);

  const handleApply = async () => {
    if (!preview) return;
    setApplying(true);
    try {
      const res = await applyExtractedFileRowsAction({
        year,
        siteId,
        fileId: preview.fileId,
        rows: preview.rows,
      });
      if (res.success) {
        toast.success(
          `Записани са ${res.count} класирания за „${preview.fileName}“.`
        );
        onApplied();
        onClose();
      } else {
        toast.error(res.error || "Грешка при запис на промените.");
      }
    } finally {
      setApplying(false);
    }
  };

  return (
    <Dialog open={Boolean(preview)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <GitCompare className="size-5 text-indigo-600" />
            Преглед на промените преди запис
          </DialogTitle>
          <DialogDescription className="text-xs">
            Файл: <span className="font-semibold">{preview?.fileName}</span>
            {preview?.partnersAdded ? (
              <span className="ml-2 text-emerald-700 dark:text-emerald-400">
                (автоматично добавени {preview.partnersAdded} записа за
                партньори на двойки)
              </span>
            ) : null}
          </DialogDescription>
        </DialogHeader>

        {preview && (
          <>
            <div className="flex flex-wrap gap-2 border-b border-border pb-3">
              <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 gap-1">
                <Plus className="size-3" />+{preview.diff.added.length} нови
              </Badge>
              <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 gap-1">
                ~{preview.diff.changed.length} променени
              </Badge>
              <Badge className="bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300 gap-1">
                <Minus className="size-3" />-{preview.diff.removed.length}{" "}
                премахнати
              </Badge>
              <Badge variant="outline">
                ={preview.diff.unchangedCount} без промяна
              </Badge>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 py-2 text-xs">
              {preview.diff.added.length === 0 &&
                preview.diff.changed.length === 0 &&
                preview.diff.removed.length === 0 && (
                  <p className="text-center text-muted-foreground py-6">
                    Няма промени спрямо текущите записи за този файл.
                  </p>
                )}

              {preview.diff.added.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Нови редове ({preview.diff.added.length})
                  </p>
                  {preview.diff.added.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-lg border border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/40 dark:bg-emerald-950/20 px-3 py-1.5"
                    >
                      <span className="font-semibold">{r.athleteName}</span> ·{" "}
                      {r.place} място · {r.ageGroup} ·{" "}
                      {STANDINGS_DISCIPLINE_SHORT_LABELS[r.discipline] ||
                        r.discipline}
                      {r.partnerName ? ` (с ${r.partnerName})` : ""}
                    </div>
                  ))}
                </div>
              )}

              {preview.diff.changed.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-semibold text-amber-700 dark:text-amber-400">
                    Променени редове ({preview.diff.changed.length})
                  </p>
                  {preview.diff.changed.map(({ before, after }) => (
                    <div
                      key={after.id}
                      className="rounded-lg border border-amber-200 bg-amber-50/40 dark:border-amber-900/40 dark:bg-amber-950/20 px-3 py-1.5 space-y-0.5"
                    >
                      <div className="font-semibold">
                        {after.athleteName} · {after.ageGroup} ·{" "}
                        {STANDINGS_DISCIPLINE_SHORT_LABELS[after.discipline] ||
                          after.discipline}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span>
                          място: {before.place}
                          {before.competitionCount
                            ? `, конк.: ${before.competitionCount}`
                            : ""}
                        </span>
                        <ArrowRight className="size-3" />
                        <span className="font-medium text-foreground">
                          място: {after.place}
                          {after.competitionCount
                            ? `, конк.: ${after.competitionCount}`
                            : ""}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {preview.diff.removed.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-semibold text-rose-700 dark:text-rose-400">
                    Ще бъдат премахнати ({preview.diff.removed.length})
                  </p>
                  {preview.diff.removed.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-lg border border-rose-200 bg-rose-50/40 dark:border-rose-900/40 dark:bg-rose-950/20 px-3 py-1.5 line-through text-muted-foreground"
                    >
                      {r.athleteName} · {r.place} място · {r.ageGroup} ·{" "}
                      {STANDINGS_DISCIPLINE_SHORT_LABELS[r.discipline] ||
                        r.discipline}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={applying}
          >
            Отказ
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={applying || !preview}
            onClick={handleApply}
          >
            {applying ? (
              <>
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                Запис...
              </>
            ) : (
              "Приложи промените"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
