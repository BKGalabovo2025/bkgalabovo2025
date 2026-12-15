"use client";

import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  FileDown,
  FileText,
  Landmark,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { v4 as uuidv4 } from "uuid";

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
  deleteSubsidyReportAction,
  getSubsidyWorkspaceAction,
  saveSubsidyReportAction,
} from "@/lib/actions/subsidies";
import { generatePdfFromElement } from "@/lib/html-to-pdf";
import {
  findBestTripCombinations,
  type SubsidyCombinationSuggestion,
} from "@/lib/subsidy-solver";
import { cn } from "@/lib/utils";
import {
  SUBSIDY_CATEGORY_LABELS,
  type SubsidyExpenseItem,
  type SubsidyExternalCategory,
  type SubsidyReport,
  type SubsidyTripOption,
} from "@/types/subsidy.types";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const createEmptyReport = (year: number, siteId: string): SubsidyReport => {
  const now = new Date().toISOString();
  return {
    id: `new_${Date.now()}`,
    siteId,
    year,
    title: `Отчет по субсидия ${year}`,
    grantor: "Община Гълъбово",
    totalAmountEUR: 0,
    externalExpenses: [],
    selectedTripIds: [],
    notes: "",
    createdAt: now,
    updatedAt: now,
  };
};

interface SubsidiesReportProps {
  initialYear?: number;
  siteId?: string;
}

export default function SubsidiesReport({
  initialYear = 2026,
  siteId = "bkgalabovo",
}: SubsidiesReportProps) {
  const [selectedYear, setSelectedYear] = useState<number>(initialYear);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);

  const [reports, setReports] = useState<SubsidyReport[]>([]);
  const [activeReport, setActiveReport] = useState<SubsidyReport>(() =>
    createEmptyReport(initialYear, siteId)
  );
  const [trips, setTrips] = useState<SubsidyTripOption[]>([]);
  const [suggestions, setSuggestions] = useState<
    SubsidyCombinationSuggestion[]
  >([]);
  const [excludeUsedInOtherSubsidies, setExcludeUsedInOtherSubsidies] =
    useState<boolean>(true);

  // Нова форма за външен разход
  const [newCategory, setNewCategory] =
    useState<SubsidyExternalCategory>("rent");
  const [newDescription, setNewDescription] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newDocNumber, setNewDocNumber] = useState("");
  const [newDocDate, setNewDocDate] = useState("");

  const printableRef = useRef<HTMLDivElement>(null);

  const loadWorkspace = useCallback(
    async (year: number, preferredId?: string) => {
      setIsLoading(true);
      setSuggestions([]);
      try {
        const res = await getSubsidyWorkspaceAction(year, siteId);
        if (res.success) {
          const loadedReports = res.reports || [];
          const loadedTrips = res.trips || [];
          setReports(loadedReports);
          setTrips(loadedTrips);

          if (loadedReports.length > 0) {
            const target =
              (preferredId &&
                loadedReports.find((r) => r.id === preferredId)) ||
              loadedReports[0];
            setActiveReport(target);
          } else {
            setActiveReport(createEmptyReport(year, siteId));
          }
        } else {
          toast.error(res.error || "Грешка при зареждане на данните");
        }
      } catch (err) {
        console.error(err);
        toast.error("Грешка при връзка със сървъра");
      } finally {
        setIsLoading(false);
      }
    },
    [siteId]
  );

  useEffect(() => {
    loadWorkspace(selectedYear);
  }, [selectedYear, loadWorkspace]);

  // Кои командировки вече са използвани в ДРУГИ запазени субсидии за годината
  const usedInOtherReportsMap = useMemo(() => {
    const map = new Map<string, string>();
    reports.forEach((r) => {
      if (r.id === activeReport.id) return;
      (r.selectedTripIds || []).forEach((tid) => {
        map.set(tid, r.title);
      });
    });
    return map;
  }, [reports, activeReport.id]);

  // Живи изчисления
  const totals = useMemo(() => {
    const subsidy = round2(Number(activeReport.totalAmountEUR) || 0);
    const external = round2(
      (activeReport.externalExpenses || []).reduce(
        (acc, item) => acc + (Number(item.amountEUR) || 0),
        0
      )
    );
    const remainingForTrips = round2(subsidy - external);

    const selectedSet = new Set(activeReport.selectedTripIds || []);
    const selectedTripsList = trips.filter((t) => selectedSet.has(t.id));
    const tripsSum = round2(
      selectedTripsList.reduce((acc, t) => acc + t.totalEUR, 0)
    );
    const finalBalance = round2(remainingForTrips - tripsSum);

    return {
      subsidy,
      external,
      remainingForTrips,
      selectedTripsList,
      tripsSum,
      finalBalance,
    };
  }, [activeReport, trips]);

  const handleAddExternalExpense = () => {
    const amountNum = Number(newAmount.replace(",", "."));
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      toast.error("Моля, въведете валидна сума в EUR (> 0).");
      return;
    }

    const item: SubsidyExpenseItem = {
      id: uuidv4(),
      category: newCategory,
      description:
        newDescription.trim() || SUBSIDY_CATEGORY_LABELS[newCategory],
      amountEUR: round2(amountNum),
      ...(newDocNumber.trim() ? { documentNumber: newDocNumber.trim() } : {}),
      ...(newDocDate ? { documentDate: newDocDate } : {}),
    };

    setActiveReport((prev) => ({
      ...prev,
      externalExpenses: [...(prev.externalExpenses || []), item],
    }));
    setSuggestions([]);
    setNewDescription("");
    setNewAmount("");
    setNewDocNumber("");
    setNewDocDate("");
  };

  const handleRemoveExternalExpense = (id: string) => {
    setActiveReport((prev) => ({
      ...prev,
      externalExpenses: (prev.externalExpenses || []).filter(
        (e) => e.id !== id
      ),
    }));
    setSuggestions([]);
  };

  const handleToggleTrip = (tripId: string) => {
    setActiveReport((prev) => {
      const exists = (prev.selectedTripIds || []).includes(tripId);
      const nextIds = exists
        ? prev.selectedTripIds.filter((id) => id !== tripId)
        : [...(prev.selectedTripIds || []), tripId];
      return { ...prev, selectedTripIds: nextIds };
    });
  };

  const handleSuggestCombinations = () => {
    if (totals.remainingForTrips <= 0) {
      toast.info(
        "Остатъкът за отчитане чрез командировки е 0 или по-малко. Няма нужда от добавяне на командировки."
      );
      setSuggestions([]);
      return;
    }

    const pool = trips.filter((t) => {
      if (t.totalEUR <= 0) return false;
      if (excludeUsedInOtherSubsidies && usedInOtherReportsMap.has(t.id)) {
        return false;
      }
      return true;
    });

    const found = findBestTripCombinations(
      pool.map((t) => ({ id: t.id, totalEUR: t.totalEUR })),
      totals.remainingForTrips,
      3
    );

    if (found.length === 0) {
      toast.warning("Няма подходящи командировки с разходи за комбиниране.");
      setSuggestions([]);
      return;
    }

    setSuggestions(found);
    if (found[0].exactMatch) {
      toast.success(
        `Намерена е точна комбинация до 0.00 € (${found[0].tripIds.length} командировки)!`
      );
    } else {
      toast.info(
        `Намерена е най-близката комбинация (разлика: ${found[0].differenceEUR.toFixed(2)} €).`
      );
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await saveSubsidyReportAction(activeReport);
      if (res.success && res.id) {
        toast.success("Отчетът за субсидията е запазен успешно!");
        await loadWorkspace(selectedYear, res.id);
      } else {
        toast.error(res.error || "Грешка при запис.");
      }
    } catch (err) {
      console.error(err);
      toast.error("Грешка при запис в базата данни.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (activeReport.id.startsWith("new_")) {
      setActiveReport(reports[0] || createEmptyReport(selectedYear, siteId));
      return;
    }
    const res = await deleteSubsidyReportAction(activeReport.id);
    if (res.success) {
      toast.success("Отчетът за субсидията е изтрит.");
      await loadWorkspace(selectedYear);
    } else {
      toast.error(res.error || "Грешка при изтриване.");
    }
  };

  const handleExportPdf = async () => {
    if (!printableRef.current) return;
    setIsGeneratingPdf(true);
    try {
      const safeTitle = (activeReport.title || "Subsidia")
        .replace(/[^a-zA-Z0-9\u0400-\u04FF_-]+/g, "_")
        .slice(0, 40);
      await generatePdfFromElement(
        printableRef.current,
        `Otchet_subsidia_${safeTitle}_${selectedYear}.pdf`,
        "portrait"
      );
      toast.success("PDF отчетът е генериран успешно!");
    } catch (err) {
      console.error(err);
      toast.error("Възникна грешка при генерирането на PDF.");
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleExportWord = () => {
    if (!printableRef.current) return;
    const htmlContent = printableRef.current.innerHTML;
    const header =
      "<html xmlns:o='urn:schemas-microsoft-com:office:office' " +
      "xmlns:w='urn:schemas-microsoft-com:office:word' " +
      "xmlns='http://www.w3.org/TR/REC-html40'>" +
      "<head><meta charset='utf-8'><title>Отчет по субсидия</title>" +
      "<style>body { font-family: 'Calibri', 'Segoe UI', Arial, sans-serif; font-size: 11pt; line-height: 1.45; color: #111827; } " +
      "table { border-collapse: collapse; width: 100%; margin: 10px 0; } " +
      "th, td { border: 1px solid #cbd5e1; padding: 6px 8px; font-size: 9.5pt; text-align: left; } " +
      "th { background-color: #f1f5f9; font-weight: bold; }</style></head><body>";
    const blob = new Blob(["\ufeff", header + htmlContent + "</body></html>"], {
      type: "application/msword",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Otchet_subsidia_${selectedYear}.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("Word файлът е свален успешно!");
  };

  const isExactZero = Math.abs(totals.finalBalance) < 0.01;
  const isOverBudget = totals.finalBalance < -0.01;

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <Loader2 className="size-8 animate-spin text-indigo-600 mb-3" />
        <p className="text-sm text-zinc-500">
          Зареждане на конструктора за субсидии и командировки...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* 1. Контролна лента */}
      <BentoCard className="p-4 sm:p-5 rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400">
              <Landmark className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                Конструктор за отчет на субсидия
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Въведете получената субсидия и външните разходи (наем, МТО,
                заплати), а системата ще ви помогне да комбинирате командировки
                до 0.00 €.
              </p>
            </div>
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

            {reports.length > 0 && (
              <Select
                value={activeReport.id}
                onValueChange={(id) => {
                  if (id === "__new__") {
                    setActiveReport(createEmptyReport(selectedYear, siteId));
                    setSuggestions([]);
                  } else {
                    const found = reports.find((r) => r.id === id);
                    if (found) {
                      setActiveReport(found);
                      setSuggestions([]);
                    }
                  }
                }}
              >
                <SelectTrigger className="h-9 w-56 text-xs">
                  <SelectValue placeholder="Избери отчет..." />
                </SelectTrigger>
                <SelectContent>
                  {reports.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.title} ({Number(r.totalAmountEUR || 0).toFixed(2)} €)
                    </SelectItem>
                  ))}
                  <SelectItem value="__new__">+ Нова субсидия</SelectItem>
                </SelectContent>
              </Select>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setActiveReport(createEmptyReport(selectedYear, siteId));
                setSuggestions([]);
              }}
              className="h-9 gap-1.5 text-xs"
            >
              <Plus className="size-3.5" />
              Нова
            </Button>

            <Button
              type="button"
              size="sm"
              disabled={isSaving}
              onClick={handleSave}
              className="h-9 gap-1.5 bg-indigo-600 text-xs text-white hover:bg-indigo-700"
            >
              {isSaving ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Save className="size-3.5" />
              )}
              Запази
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isGeneratingPdf}
              onClick={handleExportPdf}
              className="h-9 gap-1.5 text-xs"
            >
              {isGeneratingPdf ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <FileDown className="size-3.5" />
              )}
              PDF
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportWord}
              className="h-9 gap-1.5 text-xs"
            >
              <FileText className="size-3.5" />
              Word
            </Button>

            {!activeReport.id.startsWith("new_") && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleDelete}
                className="size-9 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                title="Изтрий този отчет"
              >
                <Trash2 className="size-4" />
              </Button>
            )}
          </div>
        </div>

        {/* Основни параметри на субсидията */}
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-zinc-100 pt-4 sm:grid-cols-3 dark:border-zinc-800">
          <div className="space-y-1">
            <Label className="text-[11px] text-zinc-500">
              Наименование на отчета
            </Label>
            <Input
              value={activeReport.title}
              onChange={(e) =>
                setActiveReport((p) => ({ ...p, title: e.target.value }))
              }
              placeholder="напр. Субсидия Община Гълъбово 2026"
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] text-zinc-500">
              Финансиращ орган (Община / Министерство)
            </Label>
            <Input
              value={activeReport.grantor}
              onChange={(e) =>
                setActiveReport((p) => ({ ...p, grantor: e.target.value }))
              }
              placeholder="напр. Община Гълъбово / ММС"
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-400">
              Получена субсидия (EUR)
            </Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={activeReport.totalAmountEUR || ""}
              onChange={(e) => {
                setActiveReport((p) => ({
                  ...p,
                  totalAmountEUR: Number(e.target.value) || 0,
                }));
                setSuggestions([]);
              }}
              placeholder="напр. 6580"
              className="h-9 text-sm font-bold"
            />
          </div>
        </div>
      </BentoCard>

      {/* 2. Жив калкулатор (KPI лента) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <BentoCard className="p-4 rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-[11px] font-medium text-zinc-500">
            Получена субсидия
          </p>
          <p className="mt-1 text-xl font-bold text-zinc-900 dark:text-white">
            {totals.subsidy.toFixed(2)} €
          </p>
        </BentoCard>

        <BentoCard className="p-4 rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-[11px] font-medium text-zinc-500">
            Външни разходи ({activeReport.externalExpenses.length})
          </p>
          <p className="mt-1 text-xl font-bold text-rose-600 dark:text-rose-400">
            - {totals.external.toFixed(2)} €
          </p>
        </BentoCard>

        <BentoCard className="p-4 rounded-2xl border border-indigo-200/80 bg-indigo-50/50 dark:border-indigo-900/50 dark:bg-indigo-950/20">
          <p className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
            Остатък за командировки
          </p>
          <p className="mt-1 text-xl font-bold text-indigo-900 dark:text-indigo-100">
            {totals.remainingForTrips.toFixed(2)} €
          </p>
        </BentoCard>

        <BentoCard
          className={cn(
            "p-4 rounded-2xl border",
            isExactZero
              ? "border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30"
              : isOverBudget
                ? "border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30"
                : "border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900"
          )}
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
              Салдо до 0.00 € ({totals.selectedTripsList.length} ком.)
            </p>
            {isExactZero ? (
              <CheckCircle2 className="size-4 text-emerald-600" />
            ) : isOverBudget ? (
              <AlertTriangle className="size-4 text-amber-600" />
            ) : (
              <Calculator className="size-4 text-zinc-400" />
            )}
          </div>
          <p
            className={cn(
              "mt-1 text-xl font-bold",
              isExactZero
                ? "text-emerald-700 dark:text-emerald-300"
                : isOverBudget
                  ? "text-amber-700 dark:text-amber-300"
                  : "text-zinc-900 dark:text-white"
            )}
          >
            {totals.finalBalance.toFixed(2)} €
          </p>
          <p className="text-[10px] text-zinc-500">
            Избрани командировки: {totals.tripsSum.toFixed(2)} €
            {isOverBudget
              ? ` (дофинансиране ${Math.abs(totals.finalBalance).toFixed(2)} €)`
              : ""}
          </p>
        </BentoCard>
      </div>

      {/* 3. Външни разходи (извън клубната система) */}
      <BentoCard className="p-5 rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
          1. Разходи извън системата (Наем, МТО, Заплати и др.)
        </h3>
        <p className="mt-0.5 text-xs text-zinc-500">
          Тези разходи се приспадат директно от субсидията, за да се изчисли
          точният остатък за отчитане чрез командировки.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <Select
              value={newCategory}
              onValueChange={(v) =>
                setNewCategory(v as SubsidyExternalCategory)
              }
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(SUBSIDY_CATEGORY_LABELS).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-3">
            <Input
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Описание (напр. Наем зала)"
              className="h-9 text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <Input
              type="number"
              step="0.01"
              min="0"
              value={newAmount}
              onChange={(e) => setNewAmount(e.target.value)}
              placeholder="Сума (€)"
              className="h-9 text-xs font-semibold"
            />
          </div>
          <div className="sm:col-span-2">
            <Input
              value={newDocNumber}
              onChange={(e) => setNewDocNumber(e.target.value)}
              placeholder="№ фактура/док."
              className="h-9 text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <Button
              type="button"
              onClick={handleAddExternalExpense}
              className="h-9 w-full gap-1.5 text-xs"
            >
              <Plus className="size-3.5" />
              Добави разход
            </Button>
          </div>
        </div>

        {activeReport.externalExpenses.length > 0 ? (
          <div className="mt-4 divide-y divide-zinc-100 rounded-xl border border-zinc-200/80 dark:divide-zinc-800 dark:border-zinc-800">
            {activeReport.externalExpenses.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <Badge variant="outline" className="text-[10px]">
                    {SUBSIDY_CATEGORY_LABELS[item.category]}
                  </Badge>
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {item.description}
                  </span>
                  {item.documentNumber && (
                    <span className="text-zinc-400">
                      (Док. № {item.documentNumber})
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-bold text-zinc-900 dark:text-zinc-100">
                    {Number(item.amountEUR).toFixed(2)} €
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleRemoveExternalExpense(item.id)}
                    className="size-7 text-zinc-400 hover:text-rose-600"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-zinc-200 p-4 text-center text-xs text-zinc-400 dark:border-zinc-800">
            Няма добавени външни разходи. Добавете наем, МТО, заплати или други
            разходи по-горе.
          </div>
        )}
      </BentoCard>

      {/* 4. Конструктор на командировки */}
      <BentoCard className="p-5 rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              2. Комбиниране на командировки (Цел:{" "}
              {totals.remainingForTrips.toFixed(2)} €)
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500">
              Използвайте автоматичното предложение или отметнете ръчно
              командировките, за да стигнете до 0.00 €.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer mr-2">
              <input
                type="checkbox"
                checked={excludeUsedInOtherSubsidies}
                onChange={(e) =>
                  setExcludeUsedInOtherSubsidies(e.target.checked)
                }
                className="rounded border-zinc-300"
              />
              <span>Без използвани в др. субсидии</span>
            </label>

            <Button
              type="button"
              onClick={handleSuggestCombinations}
              className="h-9 gap-1.5 bg-amber-500 text-xs font-semibold text-white hover:bg-amber-600"
            >
              <Sparkles className="size-3.5" />
              Предложи комбинация до 0 €
            </Button>

            {activeReport.selectedTripIds.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setActiveReport((p) => ({ ...p, selectedTripIds: [] }))
                }
                className="h-9 gap-1 text-xs"
              >
                <RotateCcw className="size-3.5" />
                Изчисти
              </Button>
            )}
          </div>
        </div>

        {/* Предложени комбинации */}
        {suggestions.length > 0 && (
          <div className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-3">
            {suggestions.map((sug, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() =>
                  setActiveReport((p) => ({
                    ...p,
                    selectedTripIds: sug.tripIds,
                  }))
                }
                className={cn(
                  "flex flex-col items-start rounded-xl border p-3 text-left text-xs transition-all hover:shadow-sm",
                  sug.exactMatch
                    ? "border-emerald-300 bg-emerald-50/70 hover:bg-emerald-100/70 dark:border-emerald-800 dark:bg-emerald-950/30"
                    : "border-indigo-200 bg-indigo-50/50 hover:bg-indigo-100/60 dark:border-indigo-800 dark:bg-indigo-950/20"
                )}
              >
                <div className="flex w-full items-center justify-between font-bold">
                  <span>
                    Вариант {idx + 1} ({sug.tripIds.length} ком.)
                  </span>
                  <Badge
                    className={cn(
                      "text-[10px]",
                      sug.exactMatch
                        ? "bg-emerald-600 text-white"
                        : "bg-indigo-600 text-white"
                    )}
                  >
                    {sug.exactMatch
                      ? "Точно 0.00 €"
                      : `Разлика ${sug.differenceEUR.toFixed(2)} €`}
                  </Badge>
                </div>
                <span className="mt-1 text-[11px] text-zinc-600 dark:text-zinc-300">
                  Общо командировки: <strong>{sug.sumEUR.toFixed(2)} €</strong>
                </span>
                <span className="mt-1 text-[10px] font-medium text-indigo-700 dark:text-indigo-400">
                  Кликни за прилагане →
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Списък на всички командировки за годината */}
        <div className="mt-4 divide-y divide-zinc-100 rounded-xl border border-zinc-200/80 max-h-112 overflow-y-auto dark:divide-zinc-800 dark:border-zinc-800">
          {trips.length > 0 ? (
            trips.map((trip) => {
              const isSelected = activeReport.selectedTripIds.includes(trip.id);
              const usedInOther = usedInOtherReportsMap.get(trip.id);
              return (
                <label
                  key={trip.id}
                  className={cn(
                    "flex cursor-pointer flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 text-xs transition-colors",
                    isSelected
                      ? "bg-indigo-50/70 dark:bg-indigo-950/30"
                      : "hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                  )}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => handleToggleTrip(trip.id)}
                      className="mt-0.5 size-4 rounded border-zinc-300 text-indigo-600"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px]">
                          № {trip.orderNumber}
                        </Badge>
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {trip.title}
                        </span>
                        {usedInOther && (
                          <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-[9px]">
                            Включена в „{usedInOther}“
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-500">
                        {trip.startDate ? trip.startDate.split("T")[0] : "—"} ·{" "}
                        {trip.destination} · Дневни:{" "}
                        {trip.perDiemTotal.toFixed(2)} € | Нощувки:{" "}
                        {trip.accomTotal.toFixed(2)} € | Гориво:{" "}
                        {trip.fuelTotal.toFixed(2)} € | Такси/др.:{" "}
                        {(trip.entryTotal + trip.otherTotal).toFixed(2)} €
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 pl-7 sm:pl-0 text-right">
                    <span className="text-sm font-bold text-zinc-900 dark:text-white">
                      {trip.totalEUR.toFixed(2)} €
                    </span>
                  </div>
                </label>
              );
            })
          ) : (
            <div className="p-6 text-center text-xs text-zinc-400">
              Няма намерени командировки за {selectedYear} година.
            </div>
          )}
        </div>
      </BentoCard>

      {/* Скрит официален документ за печат / PDF / Word */}
      <div className="hidden">
        <div
          ref={printableRef}
          className="bg-white p-8 text-zinc-900 font-sans text-xs leading-relaxed"
        >
          <div className="text-center border-b-2 border-zinc-800 pb-4 mb-5">
            <h1 className="text-lg font-bold uppercase tracking-wide">
              ФИНАНСОВ ОТЧЕТ ЗА УСВОЯВАНЕ НА СУБСИДИЯ
            </h1>
            <p className="text-sm font-semibold mt-1">{activeReport.title}</p>
            <p className="text-xs text-zinc-600 mt-0.5">
              Финансиращ орган: {activeReport.grantor} · Година: {selectedYear}{" "}
              г.
            </p>
          </div>

          <table className="w-full border-collapse border border-zinc-400 mb-5 text-xs">
            <thead>
              <tr className="bg-zinc-100">
                <th className="border border-zinc-400 p-2 text-left">
                  Показател
                </th>
                <th className="border border-zinc-400 p-2 text-right">
                  Сума (EUR)
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-zinc-400 p-2 font-semibold bg-zinc-100">
                  Общо получена субсидия:
                </td>
                <td className="border border-zinc-400 p-2 text-right font-bold">
                  {totals.subsidy.toFixed(2)} €
                </td>
              </tr>
              <tr>
                <td className="border border-zinc-400 p-2 font-semibold bg-zinc-100">
                  Отчетени преки разходи (наем, МТО, заплати и др.):
                </td>
                <td className="border border-zinc-400 p-2 text-right">
                  {totals.external.toFixed(2)} €
                </td>
              </tr>
              <tr>
                <td className="border border-zinc-400 p-2 font-semibold bg-zinc-100">
                  Отчетени състезателни командировки (
                  {totals.selectedTripsList.length} бр.):
                </td>
                <td className="border border-zinc-400 p-2 text-right">
                  {totals.tripsSum.toFixed(2)} €
                </td>
              </tr>
              <tr>
                <td className="border border-zinc-400 p-2 font-bold bg-zinc-200">
                  Крайно салдо (остатък от субсидията):
                </td>
                <td className="border border-zinc-400 p-2 text-right font-bold bg-zinc-200">
                  {totals.finalBalance.toFixed(2)} €
                </td>
              </tr>
            </tbody>
          </table>

          {activeReport.externalExpenses.length > 0 && (
            <div className="mb-5">
              <h2 className="text-xs font-bold uppercase mb-2">
                I. Преки разходи по субсидията
              </h2>
              <table className="w-full border-collapse border border-zinc-400 text-[11px]">
                <thead>
                  <tr className="bg-zinc-100">
                    <th className="border border-zinc-400 p-1.5 text-left">
                      №
                    </th>
                    <th className="border border-zinc-400 p-1.5 text-left">
                      Категория
                    </th>
                    <th className="border border-zinc-400 p-1.5 text-left">
                      Описание
                    </th>
                    <th className="border border-zinc-400 p-1.5 text-left">
                      Документ №
                    </th>
                    <th className="border border-zinc-400 p-1.5 text-right">
                      Сума (€)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {activeReport.externalExpenses.map((e, i) => (
                    <tr key={e.id}>
                      <td className="border border-zinc-400 p-1.5">{i + 1}</td>
                      <td className="border border-zinc-400 p-1.5">
                        {SUBSIDY_CATEGORY_LABELS[e.category]}
                      </td>
                      <td className="border border-zinc-400 p-1.5">
                        {e.description}
                      </td>
                      <td className="border border-zinc-400 p-1.5">
                        {e.documentNumber || "—"}
                      </td>
                      <td className="border border-zinc-400 p-1.5 text-right font-semibold">
                        {Number(e.amountEUR).toFixed(2)} €
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totals.selectedTripsList.length > 0 && (
            <div className="mb-6">
              <h2 className="text-xs font-bold uppercase mb-2">
                II. Включени състезателни командировки
              </h2>
              <table className="w-full border-collapse border border-zinc-400 text-[11px]">
                <thead>
                  <tr className="bg-zinc-100">
                    <th className="border border-zinc-400 p-1.5 text-left">
                      №
                    </th>
                    <th className="border border-zinc-400 p-1.5 text-left">
                      Дата
                    </th>
                    <th className="border border-zinc-400 p-1.5 text-left">
                      Състезание / Направление
                    </th>
                    <th className="border border-zinc-400 p-1.5 text-right">
                      Дневни
                    </th>
                    <th className="border border-zinc-400 p-1.5 text-right">
                      Нощувки
                    </th>
                    <th className="border border-zinc-400 p-1.5 text-right">
                      Гориво
                    </th>
                    <th className="border border-zinc-400 p-1.5 text-right">
                      Такси/др.
                    </th>
                    <th className="border border-zinc-400 p-1.5 text-right">
                      Общо (€)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {totals.selectedTripsList.map((t) => (
                    <tr key={t.id}>
                      <td className="border border-zinc-400 p-1.5">
                        {t.orderNumber}
                      </td>
                      <td className="border border-zinc-400 p-1.5">
                        {t.startDate ? t.startDate.split("T")[0] : "—"}
                      </td>
                      <td className="border border-zinc-400 p-1.5">
                        {t.title} ({t.destination})
                      </td>
                      <td className="border border-zinc-400 p-1.5 text-right">
                        {t.perDiemTotal.toFixed(2)}
                      </td>
                      <td className="border border-zinc-400 p-1.5 text-right">
                        {t.accomTotal.toFixed(2)}
                      </td>
                      <td className="border border-zinc-400 p-1.5 text-right">
                        {t.fuelTotal.toFixed(2)}
                      </td>
                      <td className="border border-zinc-400 p-1.5 text-right">
                        {(t.entryTotal + t.otherTotal).toFixed(2)}
                      </td>
                      <td className="border border-zinc-400 p-1.5 text-right font-semibold">
                        {t.totalEUR.toFixed(2)} €
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-8 text-right text-xs">
            <p className="font-semibold">Изготвил:</p>
            <div className="h-8" />
            <p>Председател / Счетоводител, БК „Гълъбово“</p>
          </div>
        </div>
      </div>
    </div>
  );
}
