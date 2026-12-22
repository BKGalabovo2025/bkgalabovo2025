"use client";

import { ExternalLink, Minus, Plus, RotateCcw, Sliders } from "lucide-react";
import React, { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isNationalChampionshipTrip } from "@/lib/subsidy-solver";
import { cn } from "@/lib/utils";
import type { SubsidyTripOption } from "@/types/subsidy.types";

interface SubsidyTripBalancerPanelProps {
  selectedTrips: SubsidyTripOption[];
  targetEUR: number;
  onOpenTrip: (trip: SubsidyTripOption) => void;
  onApplyTripFuelBalance?: (tripId: string) => void | Promise<void>;
  isApplyingTripFuel?: boolean;
}

interface TripAdjustment {
  excludePerDiem: boolean;
  kmDelta: number;
}

function normDestKey(raw?: string): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/["„“'.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function SubsidyTripBalancerPanel({
  selectedTrips,
  targetEUR,
  onOpenTrip,
  onApplyTripFuelBalance,
  isApplyingTripFuel = false,
}: SubsidyTripBalancerPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [adjustments, setAdjustments] = useState<
    Record<string, TripAdjustment>
  >({});

  const setAdj = (id: string, patch: Partial<TripAdjustment>) => {
    setAdjustments((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || { excludePerDiem: false, kmDelta: 0 }),
        ...patch,
      },
    }));
  };

  const rows = useMemo(() => {
    const destCounts = new Map<string, number>();
    for (const t of selectedTrips) {
      const k = normDestKey(t.destination);
      if (k) destCounts.set(k, (destCounts.get(k) || 0) + 1);
    }

    return selectedTrips.map((trip) => {
      const adj = adjustments[trip.id] || { excludePerDiem: false, kmDelta: 0 };
      const ratePerKm =
        trip.fuelTotal > 0 && (trip.fuelDistanceKm || 0) > 0
          ? trip.fuelTotal / Number(trip.fuelDistanceKm)
          : 0;
      const perDiemSaving = adj.excludePerDiem ? trip.perDiemTotal : 0;
      const fuelDeltaEur = ratePerKm > 0 ? adj.kmDelta * ratePerKm : 0;
      const adjustedTotal = Math.max(
        0,
        Number((trip.totalEUR - perDiemSaving + fuelDeltaEur).toFixed(2))
      );
      const destKey = normDestKey(trip.destination);
      const sameDestCount = destKey ? destCounts.get(destKey) || 1 : 1;
      return {
        trip,
        adj,
        ratePerKm,
        perDiemSaving,
        fuelDeltaEur,
        adjustedTotal,
        destKey,
        sameDestCount,
        isNational: isNationalChampionshipTrip(trip.title),
      };
    });
  }, [selectedTrips, adjustments]);

  const totals = useMemo(() => {
    const rawSum = rows.reduce((s, r) => s + r.trip.totalEUR, 0);
    const adjustedSum = rows.reduce((s, r) => s + r.adjustedTotal, 0);
    const diff = Number((targetEUR - adjustedSum).toFixed(2));
    const hasChanges = rows.some(
      (r) => r.adj.excludePerDiem || r.adj.kmDelta !== 0
    );
    return { rawSum, adjustedSum, diff, hasChanges };
  }, [rows, targetEUR]);

  if (selectedTrips.length === 0) return null;

  const toggleAllPerDiem = (exclude: boolean) => {
    const next: Record<string, TripAdjustment> = { ...adjustments };
    for (const t of selectedTrips) {
      if (t.perDiemTotal > 0) {
        next[t.id] = {
          ...(next[t.id] || { excludePerDiem: false, kmDelta: 0 }),
          excludePerDiem: exclude,
        };
      }
    }
    setAdjustments(next);
  };

  const setKmDeltaForDestination = (tripId: string, nextKmDelta: number) => {
    const targetRow = rows.find((r) => r.trip.id === tripId);
    if (!targetRow) return;
    const sameRoute = targetRow.destKey
      ? rows.filter((r) => r.destKey === targetRow.destKey && r.ratePerKm > 0)
      : [targetRow];
    setAdjustments((prev) => {
      const next = { ...prev };
      for (const r of sameRoute) {
        next[r.trip.id] = {
          ...(next[r.trip.id] || { excludePerDiem: false, kmDelta: 0 }),
          kmDelta: nextKmDelta,
        };
      }
      return next;
    });
  };

  const handleAutoBalanceByKm = (tripId: string) => {
    const row = rows.find((r) => r.trip.id === tripId);
    if (!row || row.ratePerKm <= 0) return;
    const groupRows = row.destKey
      ? rows.filter((r) => r.destKey === row.destKey && r.ratePerKm > 0)
      : [row];
    const groupIds = new Set(groupRows.map((g) => g.trip.id));
    const otherAdjusted = rows
      .filter((r) => !groupIds.has(r.trip.id))
      .reduce((s, r) => s + r.adjustedTotal, 0);
    const groupBaseWithoutKm = groupRows.reduce(
      (s, g) => s + (g.trip.totalEUR - g.perDiemSaving),
      0
    );
    const totalGroupRate = groupRows.reduce((s, g) => s + g.ratePerKm, 0);
    if (totalGroupRate <= 0) return;
    const neededFuelDeltaEur = targetEUR - otherAdjusted - groupBaseWithoutKm;
    const sharedKmDelta = Math.round(neededFuelDeltaEur / totalGroupRate);
    setKmDeltaForDestination(tripId, sharedKmDelta);
  };

  const allPerDiemExcluded =
    rows.some((r) => r.trip.perDiemTotal > 0) &&
    rows
      .filter((r) => r.trip.perDiemTotal > 0)
      .every((r) => r.adj.excludePerDiem);

  return (
    <div className="mt-3 rounded-xl border border-border/80 bg-muted/20 p-3 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 font-semibold text-foreground hover:text-indigo-700"
        >
          <Sliders className="size-3.5 text-indigo-600" />
          Симулатор за изравняване (дневни пари / километри)
          {totals.hasChanges && (
            <Badge
              className={cn(
                "ml-1 text-[10px]",
                Math.abs(totals.diff) < 0.01
                  ? "bg-emerald-600 text-white"
                  : "bg-indigo-600 text-white"
              )}
            >
              {Math.abs(totals.diff) < 0.01
                ? "Изравнено: 0.00 €"
                : `След корекции: ${totals.diff.toFixed(2)} €`}
            </Badge>
          )}
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          {rows.some((r) => r.trip.perDiemTotal > 0) && (
            <Button
              type="button"
              variant={allPerDiemExcluded ? "default" : "outline"}
              size="sm"
              className="h-7 text-[11px]"
              onClick={() => toggleAllPerDiem(!allPerDiemExcluded)}
            >
              {allPerDiemExcluded
                ? "Върни дневните пари"
                : "Премахни всички дневни"}
            </Button>
          )}
          {totals.hasChanges && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 text-[11px]"
              onClick={() => setAdjustments({})}
            >
              <RotateCcw className="size-3" />
              Нулирай
            </Button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="space-y-2 pt-2 border-t border-border/70">
          <p className="text-[11px] text-muted-foreground">
            Това е безопасен предварителен калкулатор — променете дневните или
            километрите, за да видите точната комбинация до{" "}
            <strong>0.00 €</strong>, след което отворете съответната
            командировка за реален запис.
          </p>

          {rows.map((r) => (
            <div
              key={r.trip.id}
              className="flex flex-col gap-2 rounded-lg border border-border/70 bg-background p-2.5 lg:flex-row lg:items-center lg:justify-between"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold truncate">{r.trip.title}</span>
                  {r.isNational && (
                    <Badge
                      variant="outline"
                      className="border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 text-[10px]"
                    >
                      ДП
                    </Badge>
                  )}
                  {r.sameDestCount > 1 && r.ratePerKm > 0 && (
                    <Badge
                      variant="outline"
                      className="border-indigo-300 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 text-[10px]"
                    >
                      Общ маршрут ({r.sameDestCount} ком. — еднакви км)
                    </Badge>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  Оригинал: {r.trip.totalEUR.toFixed(2)} € →{" "}
                  <strong className="text-foreground">
                    {r.adjustedTotal.toFixed(2)} €
                  </strong>
                  {r.ratePerKm > 0 && (
                    <span className="ml-2">
                      ({r.trip.fuelDistanceKm} км • {r.ratePerKm.toFixed(3)}{" "}
                      €/км)
                    </span>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {r.trip.perDiemTotal > 0 && (
                  <label className="flex items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-[11px] cursor-pointer hover:bg-muted/50">
                    <input
                      type="checkbox"
                      checked={r.adj.excludePerDiem}
                      onChange={(e) =>
                        setAdj(r.trip.id, { excludePerDiem: e.target.checked })
                      }
                    />
                    <span>
                      Без дневни (-{r.trip.perDiemTotal.toFixed(2)} €)
                    </span>
                  </label>
                )}

                {r.ratePerKm > 0 && (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-1.5 text-[11px]"
                      onClick={() =>
                        setKmDeltaForDestination(r.trip.id, r.adj.kmDelta - 10)
                      }
                      title="Намали с 10 км (за всички командировки до това място)"
                    >
                      <Minus className="size-3" />
                      10
                    </Button>
                    <Input
                      type="number"
                      aria-label={`Промяна километри за ${r.trip.title}`}
                      value={r.adj.kmDelta}
                      onChange={(e) =>
                        setKmDeltaForDestination(
                          r.trip.id,
                          Number(e.target.value) || 0
                        )
                      }
                      className="h-7 w-16 text-center text-[11px] tabular-nums"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-1.5 text-[11px]"
                      onClick={() =>
                        setKmDeltaForDestination(r.trip.id, r.adj.kmDelta + 10)
                      }
                      title="Увеличи с 10 км (за всички командировки до това място)"
                    >
                      <Plus className="size-3" />
                      10
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="h-7 text-[11px]"
                      onClick={() => handleAutoBalanceByKm(r.trip.id)}
                    >
                      Изравни км
                    </Button>
                    {onApplyTripFuelBalance &&
                      Math.abs(targetEUR - totals.rawSum) >= 0.005 && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isApplyingTripFuel}
                          className="h-7 text-[11px] bg-amber-600 hover:bg-amber-700 text-white"
                          onClick={() => onApplyTripFuelBalance(r.trip.id)}
                          title="Записва точните км и литри директно в тази командировка"
                        >
                          Запиши км/л
                        </Button>
                      )}
                  </div>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 px-2 text-[11px] text-indigo-700"
                  onClick={() => onOpenTrip(r.trip)}
                >
                  <ExternalLink className="size-3" />
                  Отвори
                </Button>
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/50 dark:border-indigo-900/50 dark:bg-indigo-950/20 px-3 py-2 text-xs font-semibold tabular-nums">
            <span>
              Симулирана сума: {totals.adjustedSum.toFixed(2)} € (цел:{" "}
              {targetEUR.toFixed(2)} €)
            </span>
            <span
              className={
                Math.abs(totals.diff) < 0.01
                  ? "text-emerald-700 dark:text-emerald-400"
                  : totals.diff < 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-indigo-700 dark:text-indigo-300"
              }
            >
              {Math.abs(totals.diff) < 0.01
                ? "✓ Точно 0.00 €"
                : totals.diff < 0
                  ? `Над целта с ${Math.abs(totals.diff).toFixed(2)} €`
                  : `Остават ${totals.diff.toFixed(2)} €`}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
