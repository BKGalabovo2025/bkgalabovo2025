"use client";

import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  CopyX,
  Loader2,
  Medal,
  Minus,
  Trash2,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import React, { useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  confirmStandingMemberMatchAction,
  deleteDuplicateStandingRowsAction,
  linkTeamStandingToAttendeesAction,
} from "@/lib/actions/standings-report";
import {
  buildVerificationQueue,
  compareSeasons,
  computeMedalTable,
  crossCheckTripAttendees,
  detectDuplicateStandings,
  inferTeamGender,
  isTeamStandingRow,
} from "@/lib/standings-analytics";
import { cn } from "@/lib/utils";
import type { StandingsRow } from "@/types/standings-report.types";

interface StandingsQualityPanelProps {
  year: number;
  siteId: string;
  rows: StandingsRow[];
  previousYearRows: StandingsRow[];
  trips: Array<{
    tripId: string;
    tournamentTitle: string;
    tournamentDate: string;
    attendees: Array<{ memberId?: string; name: string }>;
  }>;
  clubMembers: Array<{ id: string; fullName: string }>;
  onRefresh: () => void;
}

type PanelTab = "verify" | "duplicates" | "medals" | "compare" | "crosscheck";

function DeltaBadge({ value }: { value: number }) {
  if (value > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-600">
        <ArrowUpRight className="size-3" />+{value}
      </span>
    );
  }
  if (value < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-rose-600">
        <ArrowDownRight className="size-3" />
        {value}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-muted-foreground">
      <Minus className="size-3" />0
    </span>
  );
}

export function StandingsQualityPanel({
  year,
  siteId,
  rows,
  previousYearRows,
  trips,
  clubMembers,
  onRefresh,
}: StandingsQualityPanelProps) {
  const [activeTab, setActiveTab] = useState<PanelTab>("verify");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [manualSelection, setManualSelection] = useState<
    Record<string, string>
  >({});

  const memberRefs = useMemo(
    () => clubMembers.map((m) => ({ id: m.id, name: m.fullName })),
    [clubMembers]
  );

  const verificationQueue = useMemo(
    () => buildVerificationQueue(rows, memberRefs),
    [rows, memberRefs]
  );
  const duplicateGroups = useMemo(() => detectDuplicateStandings(rows), [rows]);
  const medalTable = useMemo(() => computeMedalTable(rows), [rows]);
  const comparison = useMemo(
    () => compareSeasons(rows, previousYearRows, year, year - 1),
    [rows, previousYearRows, year]
  );
  const crossChecks = useMemo(
    () =>
      trips.map((t) =>
        crossCheckTripAttendees({
          tripId: t.tripId,
          tournamentTitle: t.tournamentTitle,
          tournamentDate: t.tournamentDate,
          tripAttendees: t.attendees,
          rows,
        })
      ),
    [trips, rows]
  );

  const handleConfirmMatch = async (
    row: StandingsRow,
    memberId: string,
    canonicalName: string
  ) => {
    setBusyId(row.id);
    try {
      const res = await confirmStandingMemberMatchAction({
        year,
        siteId,
        rowId: row.id,
        memberId,
        canonicalName,
        rawAlias: row.athleteName,
      });
      if (res.success) {
        toast.success(`Свързано с ${canonicalName} и запомнено в AI паметта.`);
        onRefresh();
      } else {
        toast.error(res.error || "Грешка при потвърждение.");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleLinkTeam = async (
    row: StandingsRow,
    teamGender: "male" | "female"
  ) => {
    setBusyId(row.id);
    try {
      const res = await linkTeamStandingToAttendeesAction({
        year,
        siteId,
        rowId: row.id,
        teamGender,
      });
      if (res.success) {
        const gLabel =
          teamGender === "male"
            ? "момчета/юноши/мъже"
            : "момичета/девойки/жени";
        toast.success(
          `Свързани ${res.linkedCount} участници (${gLabel}): ${(res.linkedNames || []).join(", ")}`
        );
        onRefresh();
      } else {
        toast.error(res.error || "Грешка при свързване на отбора.");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveDuplicates = async (groupKey: string, ids: string[]) => {
    setBusyId(groupKey);
    try {
      const res = await deleteDuplicateStandingRowsAction({
        year,
        siteId,
        rowIds: ids,
      });
      if (res.success) {
        toast.success(`Премахнати ${res.removedCount} дублирани реда.`);
        onRefresh();
      } else {
        toast.error(res.error || "Грешка при премахване на дубликати.");
      }
    } finally {
      setBusyId(null);
    }
  };

  const tabs: Array<{
    id: PanelTab;
    label: string;
    count?: number;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: "verify",
      label: "За проверка",
      count: verificationQueue.length,
      icon: CheckCircle2,
    },
    {
      id: "duplicates",
      label: "Дубликати",
      count: duplicateGroups.length,
      icon: CopyX,
    },
    {
      id: "medals",
      label: "Медална таблица",
      count: medalTable.length,
      icon: Medal,
    },
    {
      id: "compare",
      label: `${year} vs ${year - 1}`,
      icon: TrendingUp,
    },
    {
      id: "crosscheck",
      label: "Командировки ↔ Протоколи",
      count: crossChecks.length,
      icon: ClipboardCheck,
    },
  ];

  return (
    <BentoCard className="p-4 rounded-xl border border-border/80 space-y-4">
      <div className="flex flex-wrap gap-1.5 border-b border-border pb-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <Button
              key={t.id}
              type="button"
              variant={active ? "default" : "outline"}
              size="sm"
              onClick={() => setActiveTab(t.id)}
              className="h-8 gap-1.5 text-xs"
            >
              <Icon className="size-3.5" />
              {t.label}
              {typeof t.count === "number" && t.count > 0 && (
                <Badge
                  variant={active ? "secondary" : "outline"}
                  className={cn(
                    "ml-0.5 px-1.5 py-0 text-[10px]",
                    !active &&
                      (t.id === "verify" || t.id === "duplicates") &&
                      "border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                  )}
                >
                  {t.count}
                </Badge>
              )}
            </Button>
          );
        })}
      </div>

      {/* 1. Verification Queue */}
      {activeTab === "verify" && (
        <div className="space-y-2">
          {verificationQueue.length === 0 ? (
            <p className="text-xs text-muted-foreground py-3 text-center">
              Всички редове са потвърдени или свързани с 99–100% точност.
            </p>
          ) : (
            verificationQueue.slice(0, 30).map((item) => {
              const selectedId =
                manualSelection[item.row.id] || item.suggestedMemberId || "";
              const selectedMember = clubMembers.find(
                (m) => m.id === selectedId
              );
              const isBusy = busyId === item.row.id;
              const isTeam = isTeamStandingRow(item.row);
              const inferredGender = isTeam
                ? inferTeamGender(item.row)
                : "unknown";
              return (
                <div
                  key={item.row.id}
                  className="flex flex-col gap-2 rounded-xl border border-border bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-0.5 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-foreground">
                        {item.row.athleteName}
                      </span>
                      {isTeam && (
                        <Badge
                          variant="outline"
                          className="border-indigo-300 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 text-[10px]"
                        >
                          Отборно
                        </Badge>
                      )}
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px]",
                          item.reason === "fuzzy"
                            ? "border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                            : "border-rose-300 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
                        )}
                      >
                        {item.reason === "fuzzy"
                          ? `${item.confidence}% съвпадение`
                          : "Несвързан"}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {item.row.tournamentTitle} • {item.row.ageGroup} • място:{" "}
                      {item.row.place}
                    </p>
                  </div>

                  {isTeam ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {(inferredGender === "male" ||
                        inferredGender === "unknown") && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          className="h-8 gap-1 text-xs border-blue-300 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300"
                          onClick={() => handleLinkTeam(item.row, "male")}
                        >
                          {isBusy && (
                            <Loader2 className="size-3.5 animate-spin" />
                          )}
                          Свържи момчета / юноши
                        </Button>
                      )}
                      {(inferredGender === "female" ||
                        inferredGender === "unknown") && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          className="h-8 gap-1 text-xs border-pink-300 text-pink-700 hover:bg-pink-50 dark:border-pink-800 dark:text-pink-300"
                          onClick={() => handleLinkTeam(item.row, "female")}
                        >
                          {isBusy && (
                            <Loader2 className="size-3.5 animate-spin" />
                          )}
                          Свържи момичета / девойки
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        value={selectedId}
                        onValueChange={(v) =>
                          setManualSelection((prev) => ({
                            ...prev,
                            [item.row.id]: v,
                          }))
                        }
                      >
                        <SelectTrigger className="h-8 w-52 text-xs">
                          <SelectValue placeholder="Избери клубен състезател" />
                        </SelectTrigger>
                        <SelectContent>
                          {clubMembers.map((m) => (
                            <SelectItem key={m.id} value={m.id}>
                              {m.fullName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        size="sm"
                        disabled={!selectedMember || isBusy}
                        className="h-8 gap-1 text-xs"
                        onClick={() => {
                          if (!selectedMember) return;
                          handleConfirmMatch(
                            item.row,
                            selectedMember.id,
                            selectedMember.fullName
                          );
                        }}
                      >
                        {isBusy ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="size-3.5" />
                        )}
                        Потвърди
                      </Button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 2. Duplicates */}
      {activeTab === "duplicates" && (
        <div className="space-y-2.5">
          {duplicateGroups.length === 0 ? (
            <p className="text-xs text-muted-foreground py-3 text-center">
              Не са открити дублирани класирания за {year} г.
            </p>
          ) : (
            duplicateGroups.map((g) => (
              <div
                key={g.key}
                className="rounded-xl border border-amber-200 bg-amber-50/40 dark:border-amber-900/50 dark:bg-amber-950/20 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <AlertTriangle className="size-4 text-amber-600 shrink-0" />
                    <span>
                      {g.label} ({g.rows.length} копия)
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={busyId === g.key}
                    className="h-7 gap-1 text-xs"
                    onClick={() =>
                      handleRemoveDuplicates(g.key, g.duplicateIdsToRemove)
                    }
                  >
                    {busyId === g.key ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="size-3.5" />
                    )}
                    Остави най-пълния (-{g.duplicateIdsToRemove.length})
                  </Button>
                </div>
                <div className="grid gap-1 text-[11px] text-muted-foreground">
                  {g.rows.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between rounded-lg bg-background/70 px-2.5 py-1 border border-border/60"
                    >
                      <span>
                        {r.sourceFileName || "Ръчен запис"} •{" "}
                        {r.competitionCount
                          ? `Конк.: ${r.competitionCount}`
                          : "Без конк."}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {r.id === g.recommendedKeepId
                          ? "Запазва се"
                          : "За премахване"}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 3. Medal Table / Hall of Fame */}
      {activeTab === "medals" && (
        <div className="overflow-x-auto">
          {medalTable.length === 0 ? (
            <p className="text-xs text-muted-foreground py-3 text-center">
              Няма налични класирания за {year} г.
            </p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="py-2 pr-2">#</th>
                  <th className="p-2">Състезател</th>
                  <th className="text-center p-2">Злато</th>
                  <th className="text-center p-2">Сребро</th>
                  <th className="text-center p-2">Бронз</th>
                  <th className="text-center p-2">Подиум</th>
                  <th className="text-center p-2">Общо</th>
                  <th className="py-2 pl-2 text-center">Турнири</th>
                </tr>
              </thead>
              <tbody>
                {medalTable.map((e, idx) => (
                  <tr
                    key={e.key}
                    className="border-b border-border/50 hover:bg-muted/30"
                  >
                    <td className="py-2 pr-2 font-mono text-muted-foreground">
                      {idx + 1}
                    </td>
                    <td className="font-medium p-2">
                      {e.memberId ? (
                        <Link
                          href={`/members/${e.memberId}/standings`}
                          className="text-primary hover:underline"
                        >
                          {e.athleteName}
                        </Link>
                      ) : (
                        e.athleteName
                      )}
                    </td>
                    <td className="text-center font-bold text-amber-600 p-2">
                      {e.gold}
                    </td>
                    <td className="text-center font-bold text-zinc-500 p-2">
                      {e.silver}
                    </td>
                    <td className="text-center font-bold text-orange-700 p-2">
                      {e.bronze}
                    </td>
                    <td className="text-center font-semibold p-2">
                      {e.podium}
                    </td>
                    <td className="text-center p-2">{e.total}</td>
                    <td className="py-2 pl-2 text-center text-muted-foreground">
                      {e.tournaments}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* 4. Season comparison */}
      {activeTab === "compare" && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            {
              label: "Общо класирания",
              cur: comparison.current.total,
              prev: comparison.previous.total,
              delta: comparison.delta.total,
            },
            {
              label: "Състезатели",
              cur: comparison.current.uniqueAthletes,
              prev: comparison.previous.uniqueAthletes,
              delta: comparison.delta.uniqueAthletes,
            },
            {
              label: "Призови места",
              cur: comparison.current.podium,
              prev: comparison.previous.podium,
              delta: comparison.delta.podium,
            },
            {
              label: "Златни",
              cur: comparison.current.gold,
              prev: comparison.previous.gold,
              delta: comparison.delta.gold,
            },
            {
              label: "Сребърни",
              cur: comparison.current.silver,
              prev: comparison.previous.silver,
              delta: comparison.delta.silver,
            },
            {
              label: "Бронзови",
              cur: comparison.current.bronze,
              prev: comparison.previous.bronze,
              delta: comparison.delta.bronze,
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-border bg-muted/20 p-3 space-y-1"
            >
              <p className="text-[11px] text-muted-foreground">{stat.label}</p>
              <div className="flex items-baseline justify-between">
                <span className="text-lg font-bold text-foreground">
                  {stat.cur}
                </span>
                <DeltaBadge value={stat.delta} />
              </div>
              <p className="text-[10px] text-muted-foreground">
                {year - 1} г.: {stat.prev}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* 5. Cross-check Trips <-> Protocols */}
      {activeTab === "crosscheck" && (
        <div className="space-y-2.5">
          {crossChecks.length === 0 ? (
            <p className="text-xs text-muted-foreground py-3 text-center">
              Няма командировки с участници за {year} г.
            </p>
          ) : (
            crossChecks.slice(0, 20).map((cc) => (
              <div
                key={cc.tripId}
                className="rounded-xl border border-border bg-muted/20 p-3 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={`/accounting/trips/${cc.tripId}`}
                    className="font-semibold text-primary hover:underline"
                  >
                    {cc.tournamentTitle}
                  </Link>
                  <span className="text-[11px] text-muted-foreground">
                    {cc.tournamentDate}
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-3 text-[11px]">
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/40 dark:bg-emerald-950/20 p-2">
                    <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                      В командировка и протокол ({cc.matchedInBoth.length})
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      {cc.matchedInBoth.length > 0
                        ? cc.matchedInBoth
                            .map((m) => `${m.name} (${m.places.join(", ")})`)
                            .join(", ")
                        : "—"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50/40 dark:border-amber-900/40 dark:bg-amber-950/20 p-2">
                    <p className="font-semibold text-amber-700 dark:text-amber-400">
                      Липсват в протокола ({cc.missingInStandings.length})
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      {cc.missingInStandings.length > 0
                        ? cc.missingInStandings.map((m) => m.name).join(", ")
                        : "—"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-rose-200 bg-rose-50/40 dark:border-rose-900/40 dark:bg-rose-950/20 p-2">
                    <p className="font-semibold text-rose-700 dark:text-rose-400">
                      Липсват в командировката ({cc.missingInTrip.length})
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      {cc.missingInTrip.length > 0
                        ? cc.missingInTrip
                            .map((m) => `${m.name} (${m.places.join(", ")})`)
                            .join(", ")
                        : "—"}
                    </p>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </BentoCard>
  );
}
