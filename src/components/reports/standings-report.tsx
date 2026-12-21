"use client";

import ExcelJS from "exceljs";
import {
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Trophy,
} from "lucide-react";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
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
  getStandingsReportAction,
  updateStandingRowCompetitionAction,
} from "@/lib/actions/standings-report";
import { cn } from "@/lib/utils";
import {
  STANDINGS_DISCIPLINE_LABELS,
  type StandingsDiscipline,
  type StandingsRow,
  type StandingsSourceFile,
} from "@/types/standings-report.types";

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
        const res = await getStandingsReportAction(year, siteId, forceRefresh);
        if (res.success && res.data) {
          setRows(res.data.rows);
          setSources(res.data.sources);
          setClubMembers(res.clubMembers || []);
        } else {
          toast.error(res.error || "Грешка при зареждане на класиранията");
        }
      } catch {
        toast.error("Неуспешно зареждане на класиранията");
      } finally {
        setIsLoading(false);
      }
    },
    [siteId]
  );

  useEffect(() => {
    void loadData(selectedYear);
  }, [selectedYear, loadData]);

  const handleExtractFile = async (src: StandingsSourceFile) => {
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
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        count?: number;
        error?: string;
      };
      if (!res.ok || !json.success) {
        toast.error(json.error || `Грешка при разчитане на ${src.name}`);
        return false;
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

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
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
  }, [rows, searchQuery, ageFilter, disciplineFilter, tournamentFilter]);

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
              <SelectItem value="2025">2025 г.</SelectItem>
              <SelectItem value="2026">2026 г.</SelectItem>
              <SelectItem value="2027">2027 г.</SelectItem>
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
                      <Badge className="bg-emerald-100 text-emerald-800 text-[10px]">
                        Извлечени: {src.extractedCount}
                      </Badge>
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
                    onClick={() => handleExtractFile(src)}
                    className="h-7 gap-1 text-[11px]"
                  >
                    {scanningFileId === src.fileId ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Sparkles className="size-3 text-indigo-600" />
                    )}
                    {src.isExtracted ? "Пресканирай" : "Сканирай"}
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

      {/* Results Table */}
      <div className="overflow-x-auto rounded-xl border border-border/80">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/50 text-[11px] font-semibold uppercase text-muted-foreground">
            <tr>
              <th className="px-3.5 py-2.5">Име и фамилия</th>
              <th className="px-3.5 py-2.5">Възрастова група</th>
              <th className="px-3.5 py-2.5">Дисциплина</th>
              <th className="px-3.5 py-2.5 text-center">Място</th>
              <th className="px-3.5 py-2.5 text-center">Конкуренция</th>
              <th className="px-3.5 py-2.5">Състезание / Документ</th>
              <th className="px-3 py-2.5 text-right print:hidden">Действия</th>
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
                return (
                  <tr
                    key={row.id}
                    className="hover:bg-zinc-50/80 dark:hover:bg-zinc-900/40"
                  >
                    <td className="px-3.5 py-2.5 font-semibold text-foreground">
                      {row.athleteName}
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
                          if (nextVal === (row.competitionCount || "").trim()) {
                            return;
                          }
                          const res = await updateStandingRowCompetitionAction(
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
