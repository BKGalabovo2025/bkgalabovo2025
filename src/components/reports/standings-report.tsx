"use client";

import {
  AlertTriangle,
  ArrowUpDown,
  Brain,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  Users,
} from "lucide-react";
import Link from "next/link";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  addManualStandingRowAction,
  deleteStandingRowAction,
  getStandingsInsightsAction,
  getStandingsReportAction,
  updateStandingRowAction,
  updateStandingRowCompetitionAction,
} from "@/lib/actions/standings-report";
import {
  computeMedalTable,
  computeSourceQuality,
} from "@/lib/standings-analytics";
import { cn } from "@/lib/utils";
import {
  STANDINGS_DISCIPLINE_LABELS,
  type StandingsDiscipline,
  type StandingsRow,
  type StandingsSourceFile,
} from "@/types/standings-report.types";

import {
  RescanDiffDialog,
  type RescanDiffPreview,
} from "./standings/RescanDiffDialog";
import { StandingsAiMemoryDialog } from "./standings/StandingsAiMemoryDialog";
import { StandingsQualityPanel } from "./standings/StandingsQualityPanel";

interface StandingsReportProps {
  siteId?: string;
}

export default function StandingsReport({
  siteId = "bkgalabovo",
}: StandingsReportProps) {
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [isLoading, setIsLoading] = useState(true);
  const [rows, setRows] = useState<StandingsRow[]>([]);
  const [sources, setSources] = useState<StandingsSourceFile[]>([]);
  const [clubMembers, setClubMembers] = useState<
    Array<{ id: string; fullName: string }>
  >([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [ageFilter, setAgeFilter] = useState("all");
  const [disciplineFilter, setDisciplineFilter] = useState("all");
  const [tournamentFilter, setTournamentFilter] = useState("all");
  const [viewMode, setViewMode] = useState<"rows" | "athletes">("rows");
  const [sortBy, setSortBy] = useState<
    "date" | "place" | "athlete" | "tournament"
  >("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const [editingRow, setEditingRow] = useState<StandingsRow | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [showMemoryDialog, setShowMemoryDialog] = useState(false);
  const [diffPreview, setDiffPreview] = useState<RescanDiffPreview | null>(
    null
  );
  const [previousYearRows, setPreviousYearRows] = useState<StandingsRow[]>([]);
  const [insightTrips, setInsightTrips] = useState<
    Array<{
      tripId: string;
      tournamentTitle: string;
      tournamentDate: string;
      attendees: Array<{ memberId?: string; name: string }>;
    }>
  >([]);

  const yearOptions = useMemo(() => {
    const current = new Date().getFullYear();
    const set = new Set<number>([
      current - 2,
      current - 1,
      current,
      current + 1,
      selectedYear,
    ]);
    return Array.from(set).sort((a, b) => a - b);
  }, [selectedYear]);

  const [scanningFileId, setScanningFileId] = useState<string | null>(null);
  const [isBatchScanning, setIsBatchScanning] = useState(false);
  const [showSources, setShowSources] = useState(false);

  // Manual row form
  const [showAddForm, setShowAddForm] = useState(false);
  const [manualMemberId, setManualMemberId] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualAgeGroup, setManualAgeGroup] = useState("Под 15 г.");
  const [manualDiscipline, setManualDiscipline] =
    useState<StandingsDiscipline>("singles");
  const [manualPlace, setManualPlace] = useState("");
  const [manualPartner, setManualPartner] = useState("");
  const [manualTournament, setManualTournament] = useState("");
  const [manualDate, setManualDate] = useState(`${selectedYear}-01-01`);
  const [isSavingManual, setIsSavingManual] = useState(false);

  const loadData = useCallback(
    async (year: number, forceRefresh = false) => {
      setIsLoading(true);
      try {
        const [res, insights] = await Promise.all([
          getStandingsReportAction(year, siteId, forceRefresh),
          getStandingsInsightsAction(year, siteId),
        ]);
        if (res.success && res.data) {
          setRows(res.data.rows);
          setSources(res.data.sources);
          setClubMembers(res.clubMembers || []);
        } else {
          toast.error(res.error || "Грешка при зареждане на класиранията");
        }
        if (insights.success) {
          setPreviousYearRows(insights.previousYearRows);
          setInsightTrips(insights.trips);
        }
      } catch {
        toast.error("Неуспешно зареждане на класиранията");
      } finally {
        setIsLoading(false);
      }
    },
    [siteId]
  );

  const sourceQuality = useMemo(
    () =>
      computeSourceQuality(
        sources,
        rows,
        clubMembers.map((m) => ({ id: m.id, name: m.fullName }))
      ),
    [sources, rows, clubMembers]
  );

  useEffect(() => {
    void loadData(selectedYear);
  }, [selectedYear, loadData]);

  const handleExtractFile = async (
    src: StandingsSourceFile,
    previewDiff = false
  ) => {
    setScanningFileId(src.fileId);
    try {
      const res = await fetch("/api/ai/extract-standings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year: selectedYear,
          siteId,
          fileId: src.fileId,
          name: src.name,
          url: src.url,
          tournamentTitle: src.tournamentTitle,
          tournamentDate: src.tournamentDate,
          tripId: src.tripId,
          eventId: src.eventId,
          dryRun: previewDiff,
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        dryRun?: boolean;
        count?: number;
        partnersAdded?: number;
        rows?: StandingsRow[];
        diff?: RescanDiffPreview["diff"];
        error?: string;
      };
      if (!res.ok || !json.success) {
        toast.error(json.error || `Грешка при разчитане на ${src.name}`);
        return false;
      }
      if (previewDiff && json.dryRun && json.rows && json.diff) {
        setDiffPreview({
          fileId: src.fileId,
          fileName: src.name,
          rows: json.rows,
          diff: json.diff,
          partnersAdded: json.partnersAdded,
        });
        return true;
      }
      toast.success(
        `Извлечени ${json.count ?? 0} класирания от „${src.name}“.`
      );
      await loadData(selectedYear, true);
      return true;
    } catch {
      toast.error(`Грешка при връзка за ${src.name}`);
      return false;
    } finally {
      setScanningFileId(null);
    }
  };

  const handleBatchScanPending = async () => {
    const pending = sources.filter((s) => !s.isExtracted);
    if (pending.length === 0) {
      toast.info("Всички налични документи вече са сканирани.");
      return;
    }
    setIsBatchScanning(true);
    let okCount = 0;
    for (const src of pending) {
      const ok = await handleExtractFile(src);
      if (ok) okCount++;
    }
    setIsBatchScanning(false);
    toast.success(
      `Завършено: сканирани ${okCount} от ${pending.length} файла.`
    );
  };

  const handleRescanMissingCompetition = async () => {
    const filesMissingComp = sources.filter((s) => {
      const fileRows = rows.filter((r) => r.sourceFileId === s.fileId);
      return fileRows.length === 0 || fileRows.some((r) => !r.competitionCount);
    });
    if (filesMissingComp.length === 0) {
      toast.info("Всички документи вече имат попълнена Конкуренция.");
      return;
    }
    setIsBatchScanning(true);
    let okCount = 0;
    for (const src of filesMissingComp) {
      const ok = await handleExtractFile(src);
      if (ok) okCount++;
    }
    setIsBatchScanning(false);
    toast.success(
      `Пресканирани ${okCount} от ${filesMissingComp.length} документа за Конкуренция.`
    );
  };

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedName =
      manualMemberId && manualMemberId !== "__custom__"
        ? clubMembers.find((m) => m.id === manualMemberId)?.fullName ||
          manualName
        : manualName;

    if (
      !resolvedName.trim() ||
      !manualPlace.trim() ||
      !manualTournament.trim()
    ) {
      toast.error("Попълнете състезател, заето място и състезание.");
      return;
    }

    setIsSavingManual(true);
    try {
      const res = await addManualStandingRowAction(selectedYear, siteId, {
        ...(manualMemberId && manualMemberId !== "__custom__"
          ? { memberId: manualMemberId }
          : {}),
        athleteName: resolvedName.trim(),
        ageGroup: manualAgeGroup.trim() || "Обща / Неуточнена",
        discipline: manualDiscipline,
        place: manualPlace.trim(),
        ...(manualPartner.trim() ? { partnerName: manualPartner.trim() } : {}),
        tournamentTitle: manualTournament.trim(),
        tournamentDate: manualDate,
      });
      if (res.success) {
        toast.success("Класирането е добавено.");
        setManualPlace("");
        setManualPartner("");
        setShowAddForm(false);
        await loadData(selectedYear, true);
      } else {
        toast.error(res.error || "Грешка при запис.");
      }
    } finally {
      setIsSavingManual(false);
    }
  };

  const handleDeleteRow = async (id: string) => {
    const res = await deleteStandingRowAction(selectedYear, siteId, id);
    if (res.success) {
      setRows((prev) => prev.filter((r) => r.id !== id));
      toast.success("Редът е премахнат.");
    } else {
      toast.error(res.error || "Грешка при изтриване.");
    }
  };

  const ageOptions = useMemo(() => {
    return Array.from(
      new Set(rows.map((r) => r.ageGroup).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, "bg"));
  }, [rows]);

  const tournamentOptions = useMemo(() => {
    return Array.from(
      new Set(rows.map((r) => r.tournamentTitle).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, "bg"));
  }, [rows]);

  const parsePlaceNum = (p: string): number => {
    const m = String(p || "").match(/\d+/);
    return m ? Number(m[0]) : 9999;
  };

  const duplicateKeys = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      const k = `${r.athleteName.trim().toLowerCase()}|${r.tournamentTitle.trim().toLowerCase()}|${r.discipline}`;
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    const dups = new Set<string>();
    for (const [k, c] of counts.entries()) {
      if (c > 1) dups.add(k);
    }
    return dups;
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (ageFilter !== "all" && r.ageGroup !== ageFilter) return false;
      if (disciplineFilter !== "all" && r.discipline !== disciplineFilter)
        return false;
      if (tournamentFilter !== "all" && r.tournamentTitle !== tournamentFilter)
        return false;
      if (q) {
        const hay =
          `${r.athleteName} ${r.partnerName || ""} ${r.tournamentTitle} ${r.ageGroup} ${r.place}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const dir = sortDir === "asc" ? 1 : -1;
    return list.toSorted((a, b) => {
      if (sortBy === "place") {
        return (parsePlaceNum(a.place) - parsePlaceNum(b.place)) * dir;
      }
      if (sortBy === "athlete") {
        return a.athleteName.localeCompare(b.athleteName, "bg") * dir;
      }
      if (sortBy === "tournament") {
        return a.tournamentTitle.localeCompare(b.tournamentTitle, "bg") * dir;
      }
      return (
        (a.tournamentDate || "").localeCompare(b.tournamentDate || "") * dir
      );
    });
  }, [
    rows,
    searchQuery,
    ageFilter,
    disciplineFilter,
    tournamentFilter,
    sortBy,
    sortDir,
  ]);

  const athleteSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        memberId?: string;
        total: number;
        gold: number;
        silver: number;
        bronze: number;
        bestPlace: number;
      }
    >();
    for (const r of filteredRows) {
      const key = r.athleteName.trim().toLowerCase();
      const existing = map.get(key) || {
        name: r.athleteName,
        memberId: r.memberId,
        total: 0,
        gold: 0,
        silver: 0,
        bronze: 0,
        bestPlace: 9999,
      };
      existing.total += 1;
      const p = r.place.trim();
      if (p === "1") existing.gold += 1;
      else if (p === "2") existing.silver += 1;
      else if (p === "3" || p === "3/4") existing.bronze += 1;
      existing.bestPlace = Math.min(existing.bestPlace, parsePlaceNum(p));
      if (!existing.memberId && r.memberId) existing.memberId = r.memberId;
      map.set(key, existing);
    }
    return Array.from(map.values()).toSorted((a, b) => {
      if (b.gold !== a.gold) return b.gold - a.gold;
      if (b.silver !== a.silver) return b.silver - a.silver;
      if (b.bronze !== a.bronze) return b.bronze - a.bronze;
      return b.total - a.total;
    });
  }, [filteredRows]);

  const toggleSort = (col: "date" | "place" | "athlete" | "tournament") => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir(col === "place" || col === "athlete" ? "asc" : "desc");
    }
  };

  const handleSaveEditRow = async () => {
    if (!editingRow) return;
    if (!editingRow.athleteName.trim() || !editingRow.place.trim()) {
      toast.error("Името и мястото са задължителни.");
      return;
    }
    setIsSavingEdit(true);
    try {
      const res = await updateStandingRowAction(
        selectedYear,
        siteId,
        editingRow.id,
        {
          athleteName: editingRow.athleteName.trim(),
          ageGroup: editingRow.ageGroup.trim(),
          discipline: editingRow.discipline,
          place: editingRow.place.trim(),
          competitionCount: (editingRow.competitionCount || "").trim(),
          partnerName: (editingRow.partnerName || "").trim(),
          tournamentTitle: editingRow.tournamentTitle.trim(),
          tournamentDate: editingRow.tournamentDate.trim(),
        }
      );
      if (res.success) {
        setRows((prev) =>
          prev.map((r) => (r.id === editingRow.id ? editingRow : r))
        );
        setEditingRow(null);
        toast.success("Редът е обновен.");
      } else {
        toast.error(res.error || "Грешка при запис.");
      }
    } finally {
      setIsSavingEdit(false);
    }
  };

  const stats = useMemo(() => {
    const uniqueAthletes = new Set(rows.map((r) => r.athleteName)).size;
    const extractedSources = sources.filter((s) => s.isExtracted).length;
    const podiumCount = rows.filter((r) =>
      /^(1|2|3|3\/4)$/i.test((r.place || "").trim())
    ).length;
    return {
      totalRows: rows.length,
      uniqueAthletes,
      extractedSources,
      totalSources: sources.length,
      podiumCount,
    };
  }, [rows, sources]);

  const handleExportExcel = async () => {
    const { default: ExcelJS } = await import("exceljs");
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(`Класирания ${selectedYear}`);
    ws.columns = [
      { header: "Име и фамилия", key: "athleteName", width: 28 },
      { header: "Възрастова група", key: "ageGroup", width: 18 },
      { header: "Дисциплина", key: "discipline", width: 38 },
      { header: "Партньор (при двойки)", key: "partnerName", width: 24 },
      { header: "Място", key: "place", width: 12 },
      { header: "Конкуренция", key: "competitionCount", width: 14 },
      { header: "Състезание", key: "tournamentTitle", width: 42 },
      { header: "Дата", key: "tournamentDate", width: 14 },
      { header: "Източник", key: "sourceFileName", width: 30 },
    ];
    ws.getRow(1).font = { bold: true };
    for (const r of filteredRows) {
      ws.addRow({
        athleteName: r.athleteName,
        ageGroup: r.ageGroup,
        discipline: STANDINGS_DISCIPLINE_LABELS[r.discipline] || r.discipline,
        partnerName: r.partnerName || "",
        place: r.place,
        competitionCount: r.competitionCount || "",
        tournamentTitle: r.tournamentTitle,
        tournamentDate: r.tournamentDate,
        sourceFileName: r.sourceFileName || "Ръчно въведен",
      });
    }
    const medalWs = wb.addWorksheet("Медална таблица");
    medalWs.columns = [
      { header: "Състезател", key: "athleteName", width: 28 },
      { header: "Злато", key: "gold", width: 10 },
      { header: "Сребро", key: "silver", width: 10 },
      { header: "Бронз", key: "bronze", width: 10 },
      { header: "Подиум", key: "podium", width: 10 },
      { header: "Общо класирания", key: "total", width: 18 },
      { header: "Турнири", key: "tournaments", width: 12 },
    ];
    medalWs.getRow(1).font = { bold: true };
    for (const m of computeMedalTable(filteredRows)) {
      medalWs.addRow({
        athleteName: m.athleteName,
        gold: m.gold,
        silver: m.silver,
        bronze: m.bronze,
        podium: m.podium,
        total: m.total,
        tournaments: m.tournaments,
      });
    }

    const mmsWs = wb.addWorksheet("Отчет ММС - Община");
    mmsWs.columns = [
      { header: "Показател", key: "label", width: 34 },
      { header: "Стойност", key: "value", width: 18 },
    ];
    mmsWs.getRow(1).font = { bold: true };
    const mmsMedals = computeMedalTable(filteredRows);
    mmsWs.addRows([
      { label: "Година", value: selectedYear },
      { label: "Общо класирания", value: filteredRows.length },
      { label: "Брой клубни състезатели", value: mmsMedals.length },
      {
        label: "Златни медали (1-во място)",
        value: mmsMedals.reduce((s, x) => s + x.gold, 0),
      },
      {
        label: "Сребърни медали (2-ро място)",
        value: mmsMedals.reduce((s, x) => s + x.silver, 0),
      },
      {
        label: "Бронзови медали (3/4-то място)",
        value: mmsMedals.reduce((s, x) => s + x.bronze, 0),
      },
    ]);

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Klasiraniya_BK_Galabovo_${selectedYear}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
            <Trophy className="size-5 text-amber-500" />
            Отчет на класиранията на клубните състезатели ({selectedYear} г.)
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Всички заети места (1, 2, 3/4, 5/8, 9/16, 33 и др.) по възрастова
            група и дисциплина от всички качени документи.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={String(selectedYear)}
            onValueChange={(v) => setSelectedYear(Number(v))}
          >
            <SelectTrigger className="h-9 w-24 text-xs font-semibold">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {yearOptions.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y} г.
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => loadData(selectedYear, true)}
            disabled={isLoading}
            className="h-9 gap-1.5 text-xs"
          >
            <RotateCcw
              className={cn("size-3.5", isLoading && "animate-spin")}
            />
            Обнови
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={handleBatchScanPending}
            disabled={isBatchScanning || isLoading}
            className="h-9 gap-1.5 bg-indigo-600 text-xs text-white hover:bg-indigo-700"
          >
            {isBatchScanning ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Sparkles className="size-3.5" />
            )}
            Сканирай неразчетените (
            {sources.filter((s) => !s.isExtracted).length})
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRescanMissingCompetition}
            disabled={isBatchScanning || isLoading}
            className="h-9 gap-1.5 text-xs"
          >
            <RotateCcw className="size-3.5 text-indigo-600" />
            Извлечи Конкуренция
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowMemoryDialog(true)}
            className="h-9 gap-1.5 text-xs"
          >
            <Brain className="size-3.5 text-indigo-600" />
            AI Памет
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowAddForm((v) => !v)}
            className="h-9 gap-1.5 text-xs"
          >
            <Plus className="size-3.5" />
            Добави ръчно
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportExcel}
            disabled={filteredRows.length === 0}
            className="h-9 gap-1.5 text-xs"
          >
            <FileSpreadsheet className="size-3.5 text-emerald-600" />
            Excel
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            className="h-9 gap-1.5 text-xs print:hidden"
          >
            <Printer className="size-3.5" />
            Печат
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <BentoCard className="p-3.5 rounded-xl border border-border/80">
          <p className="text-[11px] text-muted-foreground">Общо класирания</p>
          <p className="mt-1 text-xl font-bold text-foreground">
            {stats.totalRows}
          </p>
        </BentoCard>
        <BentoCard className="p-3.5 rounded-xl border border-border/80">
          <p className="text-[11px] text-muted-foreground">
            Клубни състезатели
          </p>
          <p className="mt-1 text-xl font-bold text-indigo-600">
            {stats.uniqueAthletes}
          </p>
        </BentoCard>
        <BentoCard className="p-3.5 rounded-xl border border-border/80">
          <p className="text-[11px] text-muted-foreground">
            Призови места (1–3/4)
          </p>
          <p className="mt-1 text-xl font-bold text-amber-600">
            {stats.podiumCount}
          </p>
        </BentoCard>
        <BentoCard
          className="p-3.5 rounded-xl border border-border/80 cursor-pointer hover:bg-muted/60"
          onClick={() => setShowSources((v) => !v)}
        >
          <p className="text-[11px] text-muted-foreground">
            Разчетени документи (клик)
          </p>
          <p className="mt-1 text-xl font-bold text-emerald-600">
            {stats.extractedSources} / {stats.totalSources}
          </p>
        </BentoCard>
      </div>

      {/* Source files drawer */}
      {showSources && (
        <BentoCard className="p-4 rounded-xl border border-border/80 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Качени документи за {selectedYear} г. ({sources.length} бр.)
            </h3>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowSources(false)}
              className="h-7 text-xs"
            >
              Скрий
            </Button>
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-border rounded-lg border border-border/70">
            {sources.map((src) => (
              <div
                key={src.fileId}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="text-[10px] uppercase">
                      {src.fileKind}
                    </Badge>
                    <span className="font-semibold truncate">{src.name}</span>
                    {src.isExtracted ? (
                      <>
                        <Badge className="bg-emerald-100 text-emerald-800 text-[10px]">
                          Извлечени: {src.extractedCount}
                        </Badge>
                        {sourceQuality[src.fileId] && (
                          <>
                            <Badge
                              variant="outline"
                              className="text-[10px] border-emerald-300 text-emerald-700"
                            >
                              99-100%: {sourceQuality[src.fileId].exactCount}
                            </Badge>
                            {sourceQuality[src.fileId].reviewCount > 0 && (
                              <Badge
                                variant="outline"
                                className="text-[10px] border-amber-300 text-amber-700"
                              >
                                За проверка:{" "}
                                {sourceQuality[src.fileId].reviewCount}
                              </Badge>
                            )}
                            {sourceQuality[src.fileId].unmatchedCount > 0 && (
                              <Badge
                                variant="outline"
                                className="text-[10px] border-rose-300 text-rose-700"
                              >
                                Несвързани:{" "}
                                {sourceQuality[src.fileId].unmatchedCount}
                              </Badge>
                            )}
                          </>
                        )}
                      </>
                    ) : (
                      <Badge className="bg-amber-100 text-amber-800 text-[10px]">
                        Чака сканиране
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {src.tournamentDate} · {src.tournamentTitle}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={scanningFileId === src.fileId}
                    onClick={() => handleExtractFile(src, src.isExtracted)}
                    className="h-7 gap-1 text-[11px]"
                  >
                    {scanningFileId === src.fileId ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Sparkles className="size-3 text-indigo-600" />
                    )}
                    {src.isExtracted ? "Пресканирай (Diff)" : "Сканирай"}
                  </Button>
                  <Button
                    asChild
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-[11px]"
                  >
                    <a href={src.url} target="_blank" rel="noreferrer">
                      <ExternalLink className="size-3" />
                    </a>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </BentoCard>
      )}

      <StandingsQualityPanel
        year={selectedYear}
        siteId={siteId}
        rows={rows}
        previousYearRows={previousYearRows}
        trips={insightTrips}
        clubMembers={clubMembers}
        onRefresh={() => void loadData(selectedYear, true)}
      />

      <StandingsAiMemoryDialog
        open={showMemoryDialog}
        onOpenChange={setShowMemoryDialog}
        siteId={siteId}
      />

      <RescanDiffDialog
        preview={diffPreview}
        year={selectedYear}
        siteId={siteId}
        onClose={() => setDiffPreview(null)}
        onApplied={() => void loadData(selectedYear, true)}
      />

      {/* Manual Add Form */}
      {showAddForm && (
        <BentoCard className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/40 dark:border-indigo-900/50 dark:bg-indigo-950/20">
          <form
            onSubmit={handleAddManual}
            className="grid grid-cols-1 gap-3 sm:grid-cols-12"
          >
            <div className="sm:col-span-3 space-y-1">
              <Label htmlFor="st-member" className="text-[11px]">
                Клубен състезател
              </Label>
              <Select value={manualMemberId} onValueChange={setManualMemberId}>
                <SelectTrigger id="st-member" className="h-9 text-xs bg-white">
                  <SelectValue placeholder="Избери състезател..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__custom__">Друго име...</SelectItem>
                  {clubMembers.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.fullName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {(!manualMemberId || manualMemberId === "__custom__") && (
              <div className="sm:col-span-3 space-y-1">
                <Label htmlFor="st-name" className="text-[11px]">
                  Име и фамилия
                </Label>
                <Input
                  id="st-name"
                  name="athleteName"
                  autoComplete="off"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Име и фамилия"
                  className="h-9 text-xs bg-white"
                />
              </div>
            )}

            <div className="sm:col-span-2 space-y-1">
              <Label htmlFor="st-age" className="text-[11px]">
                Възрастова група
              </Label>
              <Input
                id="st-age"
                name="ageGroup"
                list="standings-age-suggestions"
                autoComplete="off"
                value={manualAgeGroup}
                onChange={(e) => setManualAgeGroup(e.target.value)}
                placeholder="Под 15 г."
                className="h-9 text-xs bg-white"
              />
            </div>

            <div className="sm:col-span-3 space-y-1">
              <Label htmlFor="st-discipline" className="text-[11px]">
                Дисциплина
              </Label>
              <Select
                value={manualDiscipline}
                onValueChange={(v) =>
                  setManualDiscipline(v as StandingsDiscipline)
                }
              >
                <SelectTrigger
                  id="st-discipline"
                  className="h-9 text-xs bg-white"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(STANDINGS_DISCIPLINE_LABELS).map(
                    ([k, lbl]) => (
                      <SelectItem key={k} value={k}>
                        {lbl}
                      </SelectItem>
                    )
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="sm:col-span-1 space-y-1">
              <Label htmlFor="st-place" className="text-[11px]">
                Място
              </Label>
              <Input
                id="st-place"
                name="place"
                autoComplete="off"
                value={manualPlace}
                onChange={(e) => setManualPlace(e.target.value)}
                placeholder="напр. 3/4"
                className="h-9 text-xs bg-white font-bold"
              />
            </div>

            <div className="sm:col-span-3 space-y-1">
              <Label htmlFor="st-partner" className="text-[11px]">
                Партньор (при двойки)
              </Label>
              <Input
                id="st-partner"
                name="partnerName"
                autoComplete="off"
                value={manualPartner}
                onChange={(e) => setManualPartner(e.target.value)}
                placeholder="по избор"
                className="h-9 text-xs bg-white"
              />
            </div>

            <div className="sm:col-span-5 space-y-1">
              <Label htmlFor="st-tournament" className="text-[11px]">
                Състезание
              </Label>
              <Input
                id="st-tournament"
                name="tournamentTitle"
                list="standings-tournament-suggestions"
                autoComplete="off"
                value={manualTournament}
                onChange={(e) => setManualTournament(e.target.value)}
                placeholder="Наименование на турнира..."
                className="h-9 text-xs bg-white"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <Label htmlFor="st-date" className="text-[11px]">
                Дата
              </Label>
              <Input
                id="st-date"
                name="tournamentDate"
                type="date"
                autoComplete="off"
                value={manualDate}
                onChange={(e) => setManualDate(e.target.value)}
                className="h-9 text-xs bg-white"
              />
            </div>

            <div className="sm:col-span-2 flex items-end">
              <Button
                type="submit"
                disabled={isSavingManual}
                className="h-9 w-full text-xs bg-indigo-600 text-white hover:bg-indigo-700"
              >
                {isSavingManual ? "Запис..." : "Запази реда"}
              </Button>
            </div>
          </form>
        </BentoCard>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
        <div className="relative sm:col-span-4">
          <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input
            id="standings-search"
            name="standingsSearch"
            type="search"
            autoComplete="off"
            aria-label="Търси състезател или турнир"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Търси по име, партньор, място или турнир..."
            className="h-9 pl-9 text-xs"
          />
        </div>
        <div className="sm:col-span-2">
          <Select value={ageFilter} onValueChange={setAgeFilter}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Всички възрасти" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Всички възрасти</SelectItem>
              {ageOptions.map((a) => (
                <SelectItem key={a} value={a}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
          <Select value={tournamentFilter} onValueChange={setTournamentFilter}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Всички състезания" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Всички състезания</SelectItem>
              {tournamentOptions.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* View Switcher + Datalist Suggestions */}
      <datalist id="standings-age-suggestions">
        {ageOptions.map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
      <datalist id="standings-tournament-suggestions">
        {tournamentOptions.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>

      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setViewMode("rows")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors",
              viewMode === "rows"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Trophy className="size-3.5" />
            Всички резултати ({filteredRows.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode("athletes")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors",
              viewMode === "athletes"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Users className="size-3.5" />
            По състезатели ({athleteSummary.length})
          </button>
        </div>
        {duplicateKeys.size > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            <AlertTriangle className="size-3" />
            Открити възможни дубликати: {duplicateKeys.size}
          </span>
        )}
      </div>

      {/* Results Table / Athletes Summary */}
      {viewMode === "athletes" ? (
        <div className="overflow-x-auto rounded-xl border border-border/80">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/50 text-[11px] font-semibold uppercase text-muted-foreground">
              <tr>
                <th className="px-3.5 py-2.5">Състезател</th>
                <th className="px-3.5 py-2.5 text-center">Участия</th>
                <th className="px-3.5 py-2.5 text-center">🥇 1-во</th>
                <th className="px-3.5 py-2.5 text-center">🥈 2-ро</th>
                <th className="px-3.5 py-2.5 text-center">🥉 3 / 3–4</th>
                <th className="px-3.5 py-2.5 text-center">Най-добро</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-card">
              {athleteSummary.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center text-muted-foreground"
                  >
                    Няма данни за показване.
                  </td>
                </tr>
              ) : (
                athleteSummary.map((a) => (
                  <tr key={a.name} className="hover:bg-muted/30">
                    <td className="px-3.5 py-2.5 font-semibold text-foreground">
                      {a.memberId ? (
                        <Link
                          href={`/members/${a.memberId}`}
                          className="hover:underline"
                        >
                          {a.name}
                        </Link>
                      ) : (
                        a.name
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-center font-medium">
                      {a.total}
                    </td>
                    <td className="px-3.5 py-2.5 text-center font-bold text-amber-600 dark:text-amber-400">
                      {a.gold || "—"}
                    </td>
                    <td className="px-3.5 py-2.5 text-center font-bold text-muted-foreground">
                      {a.silver || "—"}
                    </td>
                    <td className="px-3.5 py-2.5 text-center font-bold text-orange-600 dark:text-orange-400">
                      {a.bronze || "—"}
                    </td>
                    <td className="px-3.5 py-2.5 text-center">
                      {a.bestPlace < 9999 ? `${a.bestPlace}` : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border/80">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/50 text-[11px] font-semibold uppercase text-muted-foreground">
              <tr>
                <th className="px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort("athlete")}
                    className="inline-flex items-center gap-1 uppercase hover:text-foreground"
                  >
                    Име и фамилия
                    <ArrowUpDown className="size-3" />
                  </button>
                </th>
                <th className="px-3.5 py-2.5">Възрастова група</th>
                <th className="px-3.5 py-2.5">Дисциплина</th>
                <th className="px-3.5 py-2.5 text-center">
                  <button
                    type="button"
                    onClick={() => toggleSort("place")}
                    className="inline-flex items-center gap-1 uppercase hover:text-foreground"
                  >
                    Място
                    <ArrowUpDown className="size-3" />
                  </button>
                </th>
                <th className="px-3.5 py-2.5 text-center">Конкуренция</th>
                <th className="px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort("tournament")}
                    className="inline-flex items-center gap-1 uppercase hover:text-foreground"
                  >
                    Състезание / Документ
                    <ArrowUpDown className="size-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSort("date")}
                    className="ml-2 inline-flex items-center gap-0.5 text-[10px] font-normal normal-case hover:text-foreground"
                    title="Сортирай по дата"
                  >
                    (дата)
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right print:hidden">
                  Действия
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-card">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-muted-foreground"
                  >
                    <Loader2 className="mx-auto mb-2 size-5 animate-spin text-indigo-600" />
                    Зареждане на класиранията...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-muted-foreground"
                  >
                    Няма намерени класирания по зададените филтри.{" "}
                    {sources.some((s) => !s.isExtracted) && (
                      <span className="block mt-1 text-indigo-600">
                        Натиснете „Сканирай неразчетените“, за да извлечете
                        данните от качените PDF/снимки.
                      </span>
                    )}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const isGold = row.place.trim() === "1";
                  const isSilver = row.place.trim() === "2";
                  const isBronze =
                    row.place.trim() === "3" || row.place.trim() === "3/4";
                  const isDup = duplicateKeys.has(
                    `${row.athleteName.trim().toLowerCase()}|${row.tournamentTitle.trim().toLowerCase()}|${row.discipline}`
                  );
                  return (
                    <tr
                      key={row.id}
                      className={cn(
                        "hover:bg-muted/40",
                        isDup && "bg-amber-50/40 dark:bg-amber-950/15"
                      )}
                    >
                      <td className="px-3.5 py-2.5 font-semibold text-foreground">
                        {row.memberId ? (
                          <Link
                            href={`/members/${row.memberId}`}
                            className="hover:underline"
                          >
                            {row.athleteName}
                          </Link>
                        ) : (
                          row.athleteName
                        )}
                        {isDup && (
                          <Badge
                            variant="outline"
                            className="ml-1.5 border-amber-300 bg-amber-50 px-1.5 py-0 text-[9px] text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                          >
                            Дубликат?
                          </Badge>
                        )}
                        {row.partnerName && (
                          <span className="block text-[11px] font-normal text-muted-foreground">
                            Партньор: {row.partnerName}
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Badge variant="outline" className="text-[11px]">
                          {row.ageGroup}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span className="font-medium text-foreground">
                          {STANDINGS_DISCIPLINE_LABELS[row.discipline]}
                        </span>
                        {row.disciplineLabel && (
                          <span className="block text-[10px] text-muted-foreground">
                            {row.disciplineLabel}
                          </span>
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
                          {row.place}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-2.5 text-center text-xs text-muted-foreground">
                        <Input
                          key={`${row.id}_${row.competitionCount || ""}`}
                          defaultValue={row.competitionCount || ""}
                          placeholder="—"
                          aria-label="Конкуренция"
                          className="mx-auto h-7 w-14 text-center font-mono text-xs"
                          onBlur={async (e) => {
                            const nextVal = e.target.value.trim();
                            if (
                              nextVal === (row.competitionCount || "").trim()
                            ) {
                              return;
                            }
                            const res =
                              await updateStandingRowCompetitionAction(
                                selectedYear,
                                siteId,
                                row.id,
                                nextVal
                              );
                            if (res.success) {
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? { ...r, competitionCount: nextVal }
                                    : r
                                )
                              );
                              toast.success("Конкуренцията е запазена.");
                            } else {
                              toast.error(res.error || "Грешка при запис.");
                            }
                          }}
                        />
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-medium text-foreground">
                          {row.tournamentTitle}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                          <span>{row.tournamentDate || "—"}</span>
                          {row.sourceFileUrl && (
                            <a
                              href={row.sourceFileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-0.5 text-indigo-600 hover:underline"
                            >
                              {row.sourceFileName || "Документ"}
                              <ExternalLink className="size-2.5" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right print:hidden">
                        <div className="inline-flex items-center gap-0.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditingRow({ ...row })}
                            className="size-7 p-0 text-muted-foreground hover:text-foreground"
                            title="Редактирай реда"
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteRow(row.id)}
                            className="size-7 p-0 text-muted-foreground hover:text-rose-600"
                            title="Премахни реда"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Full Edit Row Dialog */}
      <Dialog
        open={!!editingRow}
        onOpenChange={(open) => {
          if (!open) setEditingRow(null);
        }}
      >
        <DialogContent className="max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Редакция на класиране
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Промените се запазват в отчета и резервната база.
            </DialogDescription>
          </DialogHeader>
          {editingRow && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="edit-st-name" className="text-xs">
                  Име и фамилия
                </Label>
                <Input
                  id="edit-st-name"
                  autoComplete="off"
                  value={editingRow.athleteName}
                  onChange={(e) =>
                    setEditingRow({
                      ...editingRow,
                      athleteName: e.target.value,
                    })
                  }
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-st-age" className="text-xs">
                  Възрастова група
                </Label>
                <Input
                  id="edit-st-age"
                  list="standings-age-suggestions"
                  autoComplete="off"
                  value={editingRow.ageGroup}
                  onChange={(e) =>
                    setEditingRow({ ...editingRow, ageGroup: e.target.value })
                  }
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-st-disc" className="text-xs">
                  Дисциплина
                </Label>
                <Select
                  value={editingRow.discipline}
                  onValueChange={(v) =>
                    setEditingRow({
                      ...editingRow,
                      discipline: v as StandingsDiscipline,
                    })
                  }
                >
                  <SelectTrigger id="edit-st-disc" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(STANDINGS_DISCIPLINE_LABELS).map(
                      ([k, lbl]) => (
                        <SelectItem key={k} value={k}>
                          {lbl}
                        </SelectItem>
                      )
                    )}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-st-place" className="text-xs">
                  Място
                </Label>
                <Input
                  id="edit-st-place"
                  autoComplete="off"
                  value={editingRow.place}
                  onChange={(e) =>
                    setEditingRow({ ...editingRow, place: e.target.value })
                  }
                  className="h-9 text-xs font-bold"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-st-comp" className="text-xs">
                  Конкуренция
                </Label>
                <Input
                  id="edit-st-comp"
                  autoComplete="off"
                  value={editingRow.competitionCount || ""}
                  onChange={(e) =>
                    setEditingRow({
                      ...editingRow,
                      competitionCount: e.target.value,
                    })
                  }
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="edit-st-partner" className="text-xs">
                  Партньор (при двойки)
                </Label>
                <Input
                  id="edit-st-partner"
                  autoComplete="off"
                  value={editingRow.partnerName || ""}
                  onChange={(e) =>
                    setEditingRow({
                      ...editingRow,
                      partnerName: e.target.value,
                    })
                  }
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="edit-st-tour" className="text-xs">
                  Състезание
                </Label>
                <Input
                  id="edit-st-tour"
                  list="standings-tournament-suggestions"
                  autoComplete="off"
                  value={editingRow.tournamentTitle}
                  onChange={(e) =>
                    setEditingRow({
                      ...editingRow,
                      tournamentTitle: e.target.value,
                    })
                  }
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-st-date" className="text-xs">
                  Дата
                </Label>
                <Input
                  id="edit-st-date"
                  type="date"
                  autoComplete="off"
                  value={editingRow.tournamentDate}
                  onChange={(e) =>
                    setEditingRow({
                      ...editingRow,
                      tournamentDate: e.target.value,
                    })
                  }
                  className="h-9 text-xs"
                />
              </div>
            </div>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditingRow(null)}
            >
              Отказ
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSavingEdit}
              onClick={handleSaveEditRow}
            >
              {isSavingEdit ? "Запис..." : "Запази промените"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
