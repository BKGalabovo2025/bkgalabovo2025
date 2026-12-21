"use client";

import { ExternalLink, Loader2, Search, Trophy } from "lucide-react";
import Link from "next/link";
import React, { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { BentoCard } from "@/components/ui/bento-card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getMemberStandingsAction } from "@/lib/actions/standings-report";
import { cn } from "@/lib/utils";
import {
  STANDINGS_DISCIPLINE_LABELS,
  type StandingsRow,
} from "@/types/standings-report.types";

import { useMemberProfileContext } from "../MemberProfileContext";

type MatchedStanding = StandingsRow & { matchConfidence: number };

export function MemberStandingsTabView() {
  const { memberId, member, fullName } = useMemberProfileContext();
  const [rows, setRows] = useState<MatchedStanding[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [disciplineFilter, setDisciplineFilter] = useState("all");
  const [yearFilter, setYearFilter] = useState("all");

  useEffect(() => {
    let active = true;
    setLoading(true);
    getMemberStandingsAction({
      memberId,
      memberName: fullName,
      siteId: member.siteId || "bkgalabovo",
    })
      .then((res) => {
        if (active && res.success) {
          setRows(res.rows);
        }
      })
      .catch((err) => {
        console.error("Грешка при зареждане на класиранията на члена:", err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [memberId, fullName, member.siteId]);

  const years = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      const y = (r.tournamentDate || "").slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    }
    return Array.from(set).toSorted((a, b) => b.localeCompare(a));
  }, [rows]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (disciplineFilter !== "all" && r.discipline !== disciplineFilter) {
        return false;
      }
      if (
        yearFilter !== "all" &&
        !(r.tournamentDate || "").startsWith(yearFilter)
      ) {
        return false;
      }
      if (q) {
        const hay =
          `${r.tournamentTitle} ${r.ageGroup} ${r.partnerName || ""} ${r.place}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, searchQuery, disciplineFilter, yearFilter]);

  const stats = useMemo(() => {
    let gold = 0;
    let silver = 0;
    let bronze = 0;
    for (const r of filtered) {
      const p = r.place.trim();
      if (p === "1") gold++;
      else if (p === "2") silver++;
      else if (p === "3" || p === "3/4") bronze++;
    }
    return { total: filtered.length, gold, silver, bronze };
  }, [filtered]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
            <Trophy className="size-5 text-amber-500" />
            Класирания от състезания
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Официални резултати за {fullName}, свързани автоматично с
            протоколите (точност до 99–100%).
          </p>
        </div>
        <Link
          href="/reports/standings"
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
        >
          Отчет на класиранията
          <ExternalLink className="size-3.5" />
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <BentoCard className="p-3.5 rounded-xl">
          <div className="text-[11px] font-medium text-muted-foreground">
            Общо участия
          </div>
          <div className="mt-1 text-2xl font-bold text-foreground">
            {stats.total}
          </div>
        </BentoCard>
        <BentoCard className="p-3.5 rounded-xl">
          <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
            🥇 1-во място
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {stats.gold}
          </div>
        </BentoCard>
        <BentoCard className="p-3.5 rounded-xl">
          <div className="text-[11px] font-medium text-muted-foreground">
            🥈 2-ро място
          </div>
          <div className="mt-1 text-2xl font-bold text-foreground">
            {stats.silver}
          </div>
        </BentoCard>
        <BentoCard className="p-3.5 rounded-xl">
          <div className="text-[11px] font-medium text-orange-700 dark:text-orange-400">
            🥉 3 / 3–4 място
          </div>
          <div className="mt-1 text-2xl font-bold text-orange-600 dark:text-orange-400">
            {stats.bronze}
          </div>
        </BentoCard>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
        <div className="relative sm:col-span-6">
          <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input
            id="member-standings-search"
            type="search"
            autoComplete="off"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Търси по турнир, възраст, партньор или място..."
            className="h-9 pl-9 text-xs"
          />
        </div>
        <div className="sm:col-span-3">
          <Select value={disciplineFilter} onValueChange={setDisciplineFilter}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Всички дисциплини" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Всички дисциплини</SelectItem>
              {Object.entries(STANDINGS_DISCIPLINE_LABELS).map(([k, lbl]) => (
                <SelectItem key={k} value={k}>
                  {lbl}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="sm:col-span-3">
          <Select value={yearFilter} onValueChange={setYearFilter}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Всички години" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Всички години</SelectItem>
              {years.map((y) => (
                <SelectItem key={y} value={y}>
                  {y} г.
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Results Table */}
      <div className="overflow-x-auto rounded-xl border border-border/80 bg-card">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/50 text-[11px] font-semibold uppercase text-muted-foreground">
            <tr>
              <th className="px-3.5 py-2.5">Състезание</th>
              <th className="px-3.5 py-2.5">Възрастова група</th>
              <th className="px-3.5 py-2.5">Дисциплина</th>
              <th className="px-3.5 py-2.5 text-center">Място</th>
              <th className="px-3.5 py-2.5 text-center">Конкуренция</th>
              <th className="px-3.5 py-2.5">Съвпадение / Документ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td
                  colSpan={6}
                  className="py-10 text-center text-muted-foreground"
                >
                  <Loader2 className="mx-auto mb-2 size-5 animate-spin text-amber-500" />
                  Зареждане на класиранията...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="py-10 text-center text-muted-foreground"
                >
                  Няма открити класирания за {fullName} по зададените филтри.
                </td>
              </tr>
            ) : (
              filtered.map((s) => {
                const p = s.place.trim();
                const isGold = p === "1";
                const isSilver = p === "2";
                const isBronze = p === "3" || p === "3/4";
                return (
                  <tr key={s.id} className="hover:bg-muted/40">
                    <td className="px-3.5 py-2.5">
                      <div className="font-semibold text-foreground">
                        {s.tournamentTitle}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {s.tournamentDate || "—"}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <Badge variant="outline" className="text-[11px]">
                        {s.ageGroup}
                      </Badge>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-medium text-foreground">
                        {STANDINGS_DISCIPLINE_LABELS[s.discipline] ||
                          s.discipline}
                      </div>
                      {s.partnerName && (
                        <div className="text-[11px] text-muted-foreground">
                          Партньор: {s.partnerName}
                        </div>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-center">
                      <Badge
                        className={cn(
                          "min-w-10 justify-center text-xs font-bold",
                          isGold
                            ? "bg-amber-400 text-amber-950"
                            : isSilver
                              ? "bg-zinc-300 text-foreground"
                              : isBronze
                                ? "bg-orange-200 text-orange-950"
                                : "bg-muted text-foreground"
                        )}
                      >
                        {s.place}
                      </Badge>
                    </td>
                    <td className="px-3.5 py-2.5 text-center font-mono text-muted-foreground">
                      {s.competitionCount || "—"}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                            s.matchConfidence >= 99
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                              : "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"
                          )}
                        >
                          {s.matchConfidence}%
                        </span>
                        {s.sourceFileUrl && (
                          <a
                            href={s.sourceFileUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 text-[11px] text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            {s.sourceFileName || "Протокол"}
                            <ExternalLink className="size-2.5" />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
