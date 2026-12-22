"use client";

import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  Info,
  Landmark,
  Loader2,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { v4 as uuidv4 } from "uuid";

import { DocumentViewerDialog } from "@/components/schedule/DocumentViewerDialog";

const BusinessTripManagerDialog = dynamic(
  () =>
    import("@/components/business-trips/BusinessTripManagerDialog").then(
      (m) => m.BusinessTripManagerDialog
    ),
  { ssr: false }
);
import { detectStandingDocType } from "@/components/schedule/EventStandingsDialog";
import { Badge } from "@/components/ui/badge";
import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getInvoicesWarehouseAction } from "@/lib/actions/invoices";
import {
  adjustTripFuelDistanceAction,
  deleteSubsidyReportAction,
  getSubsidyWorkspaceAction,
  saveSubsidyReportAction,
} from "@/lib/actions/subsidies";
import { generatePdfFromElement } from "@/lib/html-to-pdf";
import {
  computeSubsidyPointLimits,
  getDefaultCapSettings,
  getDefaultPointCodeForCategory,
  getSubsidyPointByCode,
  SUBSIDY_POINT_GROUPS,
  SUBSIDY_POINTS,
  type SubsidyPointGroupId,
} from "@/lib/subsidy-points";
import {
  findStrategicTripCombinations,
  isNationalChampionshipTrip,
  type SubsidyCombinationSuggestion,
} from "@/lib/subsidy-solver";
import { cn } from "@/lib/utils";
import type { ScheduleEvent } from "@/types";
import {
  INVOICE_CATEGORY_LABELS,
  type WarehouseInvoice,
} from "@/types/invoice.types";
import {
  SUBSIDY_CATEGORY_LABELS,
  type SubsidyExpenseItem,
  type SubsidyExternalCategory,
  type SubsidyReport,
  type SubsidyTripOption,
} from "@/types/subsidy.types";

import { SubsidyPrintPackageDialog } from "./SubsidyPrintPackageDialog";
import { SubsidyTripBalancerPanel } from "./SubsidyTripBalancerPanel";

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
  const [openedTrip, setOpenedTrip] = useState<SubsidyTripOption | null>(null);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isAdjustingTripFuel, setIsAdjustingTripFuel] = useState(false);
  const [suggestions, setSuggestions] = useState<
    SubsidyCombinationSuggestion[]
  >([]);
  const [excludeUsedInOtherSubsidies, setExcludeUsedInOtherSubsidies] =
    useState<boolean>(true);

  // Нова форма за външен разход (по точки 4.1 – 4.7)
  const [newPointCode, setNewPointCode] = useState<string>("4.5");
  const [newDescription, setNewDescription] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newDocNumber, setNewDocNumber] = useState("");
  const [newDocDate, setNewDocDate] = useState("");

  // Склад за фактури
  const [warehouseInvoices, setWarehouseInvoices] = useState<
    WarehouseInvoice[]
  >([]);
  const [isInvoicePickerOpen, setIsInvoicePickerOpen] = useState(false);
  const [isLoadingInvoices, setIsLoadingInvoices] = useState(false);
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [showOnlyFreeInvoices, setShowOnlyFreeInvoices] = useState(true);
  const [pickerPointMap, setPickerPointMap] = useState<Record<string, string>>(
    {}
  );
  const [previewDoc, setPreviewDoc] = useState<{
    name: string;
    url: string;
  } | null>(null);
  const [isPrintPackageOpen, setIsPrintPackageOpen] = useState(false);
  const [isEditingCaps, setIsEditingCaps] = useState(false);

  const printableRef = useRef<HTMLDivElement>(null);

  const loadWorkspace = useCallback(
    async (year: number, preferredId?: string, forceRefresh = false) => {
      setIsLoading(true);
      setSuggestions([]);
      setWarehouseInvoices([]);
      try {
        const res = await getSubsidyWorkspaceAction(year, siteId, forceRefresh);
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

    const pt = getSubsidyPointByCode(newPointCode);
    const category: SubsidyExternalCategory = pt?.category || "other";

    const item: SubsidyExpenseItem = {
      id: uuidv4(),
      category,
      subsidyPoint: pt?.shortLabel || newPointCode,
      description:
        newDescription.trim() ||
        pt?.shortLabel ||
        SUBSIDY_CATEGORY_LABELS[category],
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

  const handleOpenInvoicePicker = async () => {
    setIsInvoicePickerOpen(true);
    if (warehouseInvoices.length > 0) return;
    setIsLoadingInvoices(true);
    try {
      const invRes = await getInvoicesWarehouseAction(selectedYear, siteId);
      if (invRes.success && invRes.invoices) {
        setWarehouseInvoices(invRes.invoices);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingInvoices(false);
    }
  };

  const handlePickInvoice = (inv: WarehouseInvoice) => {
    const alreadyInReport = (activeReport.externalExpenses || []).some(
      (e) => e.invoiceId === inv.id
    );
    if (alreadyInReport) {
      toast.info("Тази фактура вече е добавена в текущия отчет.");
      return;
    }

    const chosenCode =
      pickerPointMap[inv.id] || getDefaultPointCodeForCategory(inv.category);
    const pt = getSubsidyPointByCode(chosenCode);
    const chosenCat: SubsidyExternalCategory = pt?.category || "other";
    const pointLabel = pt?.shortLabel || chosenCode;

    const item: SubsidyExpenseItem = {
      id: uuidv4(),
      documentKind: inv.documentKind || "invoice",
      category: chosenCat,
      description: inv.supplierName
        ? `${inv.description} (${inv.supplierName})`
        : inv.description,
      amountEUR: round2(inv.amountEUR),
      ...(inv.documentNumber ? { documentNumber: inv.documentNumber } : {}),
      ...(inv.documentDate ? { documentDate: inv.documentDate } : {}),
      invoiceId: inv.id,
      ...(inv.attachmentUrl ? { attachmentUrl: inv.attachmentUrl } : {}),
      ...(inv.attachmentName ? { attachmentName: inv.attachmentName } : {}),
      subsidyPoint: pointLabel,
    };

    setActiveReport((prev) => ({
      ...prev,
      externalExpenses: [...(prev.externalExpenses || []), item],
    }));
    setSuggestions([]);
    toast.success(`Фактурата е добавена по ${pointLabel}!`);
  };

  const handleToggleTrip = (tripId: string) => {
    const usedInOther = usedInOtherReportsMap.get(tripId);
    if (usedInOther) {
      toast.warning(
        `Тази командировка вече е отчетена в "${usedInOther}". Не може да се дублира.`
      );
      return;
    }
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

    const found = findStrategicTripCombinations(
      pool.map((t) => ({
        id: t.id,
        totalEUR: t.totalEUR,
        title: t.title,
        isNational: isNationalChampionshipTrip(t.title),
      })),
      totals.remainingForTrips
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
    const deletedId = activeReport.id;
    const res = await deleteSubsidyReportAction(deletedId);
    if (res.success) {
      const remaining = reports.filter((r) => r.id !== deletedId);
      setReports(remaining);
      setActiveReport(remaining[0] || createEmptyReport(selectedYear, siteId));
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

  const isExactZero = Math.abs(totals.finalBalance) < 0.005;
  const isTinyRounding = !isExactZero && Math.abs(totals.finalBalance) <= 0.05;
  const isOverBudget = totals.finalBalance <= -0.005;
  const selectedFuelTrips = useMemo(
    () =>
      totals.selectedTripsList.filter(
        (t) => t.fuelTotal > 0 && (t.fuelDistanceKm || 0) > 0
      ),
    [totals.selectedTripsList]
  );

  const normDestKey = (raw?: string) =>
    String(raw || "")
      .toLowerCase()
      .replace(/["„“'.,]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const handleAdjustTripFuel = async (explicitTripId?: string) => {
    const diff = round2(totals.finalBalance);
    if (Math.abs(diff) < 0.005) return;
    const targetTrip = explicitTripId
      ? selectedFuelTrips.find((t) => t.id === explicitTripId)
      : selectedFuelTrips[selectedFuelTrips.length - 1];
    if (!targetTrip) {
      toast.error(
        "Няма избрана командировка с гориво и километри за изравняване."
      );
      return;
    }
    const targetDestKey = normDestKey(targetTrip.destination);
    const sameDestGroup = targetDestKey
      ? selectedFuelTrips.filter(
          (t) => normDestKey(t.destination) === targetDestKey
        )
      : [targetTrip];
    const groupIds = sameDestGroup.map((t) => t.id);

    setIsAdjustingTripFuel(true);
    try {
      const res = await adjustTripFuelDistanceAction({
        tripIds: groupIds,
        deltaEUR: diff,
        siteId,
      });
      if (res.success) {
        const list = res.adjustedTrips || [];
        if (list.length > 1) {
          const orders = list.map((a) => `№ ${a.orderNumber}`).join(", ");
          const first = list[0];
          const details = list
            .map(
              (a) =>
                `№ ${a.orderNumber}: ${a.oldFuelEUR.toFixed(2)}→${a.newFuelEUR.toFixed(2)} €`
            )
            .join(" | ");
          toast.success(
            `Общ маршрут (${orders}): ${first.oldDistanceKm.toFixed(2)} → ${first.newDistanceKm.toFixed(2)} км еднакво | ${details}`
          );
        } else {
          toast.success(
            `Изравнена командировка № ${targetTrip.orderNumber}: ${res.oldDistanceKm?.toFixed(2)} → ${res.newDistanceKm?.toFixed(2)} км | ${res.oldLiters?.toFixed(2)} → ${res.newLiters?.toFixed(2)} л | ${res.oldFuelEUR?.toFixed(2)} → ${res.newFuelEUR?.toFixed(2)} €`
          );
        }
        await loadWorkspace(selectedYear, activeReport.id, true);
      } else {
        toast.error(res.error || "Неуспешно изравняване на командировката.");
      }
    } catch (err) {
      console.error(err);
      toast.error("Грешка при връзка със сървъра.");
    } finally {
      setIsAdjustingTripFuel(false);
    }
  };

  const handleApplyBalanceAdjustment = () => {
    const diff = round2(totals.finalBalance);
    if (Math.abs(diff) < 0.005) return;
    setActiveReport((prev) => {
      const existing = prev.externalExpenses || [];
      const idx = existing.findIndex((e) => e.id === "rounding_adjustment");
      if (idx >= 0) {
        const nextAmount = round2(Number(existing[idx].amountEUR || 0) + diff);
        const next = [...existing];
        if (Math.abs(nextAmount) < 0.005) {
          next.splice(idx, 1);
        } else {
          next[idx] = {
            ...next[idx],
            amountEUR: nextAmount,
          };
        }
        return { ...prev, externalExpenses: next };
      }
      const label =
        Math.abs(diff) <= 0.1
          ? "Закръгление / разлика за изравняване до 0.00 €"
          : diff < 0
            ? "Собствено финансиране (надхвърляне на субсидията)"
            : "Корекция / разлика за изравняване до 0.00 €";
      return {
        ...prev,
        externalExpenses: [
          ...existing,
          {
            id: "rounding_adjustment",
            category: "other",
            description: label,
            amountEUR: diff,
            documentDate: new Date().toISOString().slice(0, 10),
          },
        ],
      };
    });
    toast.success(
      `Разликата от ${diff > 0 ? "+" : ""}${diff.toFixed(2)} € е добавена като корекция за изравняване. Натиснете „Запази отчета“.`
    );
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <Loader2 className="size-8 animate-spin text-indigo-600 mb-3" />
        <p className="text-sm text-muted-foreground">
          Зареждане на конструктора за субсидии и командировки...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* 1. Контролна лента */}
      <BentoCard className="p-4 sm:p-5 rounded-2xl border border-border/80 bg-card">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400">
              <Landmark className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">
                Конструктор за отчет на субсидия
              </h2>
              <p className="text-xs text-muted-foreground">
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
              onClick={() => loadWorkspace(selectedYear, activeReport.id, true)}
              disabled={isLoading}
              title="Презареди актуалните командировки и отчети от базата данни"
              className="h-9 gap-1.5 text-xs"
            >
              <RotateCcw
                className={cn("size-3.5", isLoading && "animate-spin")}
              />
              Обнови
            </Button>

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

            <Button
              type="button"
              size="sm"
              onClick={() => setIsPrintPackageOpen(true)}
              className={cn(
                "h-9 gap-1.5 text-xs font-semibold",
                isExactZero && totals.subsidy > 0
                  ? "bg-emerald-600 text-white hover:bg-emerald-700"
                  : "bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
              )}
            >
              <Printer className="size-3.5" />
              Пълен пакет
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

        {/* Бързо превключване между субсидии (ММС, Община и др.) */}
        {reports.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
            <span className="text-[11px] font-medium text-muted-foreground mr-1">
              Субсидии за {selectedYear} г.:
            </span>
            {reports.map((rep) => {
              const isCurrent = rep.id === activeReport.id;
              return (
                <button
                  key={rep.id}
                  type="button"
                  onClick={() => {
                    setActiveReport(rep);
                    setSuggestions([]);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-semibold transition-all",
                    isCurrent
                      ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                      : "border-border bg-muted/50 text-foreground/80 hover:bg-muted"
                  )}
                >
                  <span>{rep.title}</span>
                  <span className="opacity-80">
                    ({Number(rep.totalAmountEUR || 0).toFixed(0)} €)
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setActiveReport(createEmptyReport(selectedYear, siteId));
                setSuggestions([]);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-dashed border-border px-3 py-1 text-xs font-medium text-muted-foreground hover:border-indigo-400 hover:text-indigo-600"
            >
              <Plus className="size-3" />
              Добави субсидия
            </button>
          </div>
        )}

        {/* Основни параметри на субсидията */}
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-border/70 pt-4 sm:grid-cols-3">
          <div className="space-y-1">
            <Label
              htmlFor="subsidy-title"
              className="text-[11px] text-muted-foreground"
            >
              Наименование на отчета
            </Label>
            <Input
              id="subsidy-title"
              name="subsidyTitle"
              value={activeReport.title}
              onChange={(e) =>
                setActiveReport((p) => ({ ...p, title: e.target.value }))
              }
              placeholder="напр. Субсидия Община Гълъбово 2026"
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label
              htmlFor="subsidy-grantor"
              className="text-[11px] text-muted-foreground"
            >
              Финансиращ орган (Община / Министерство)
            </Label>
            <Input
              id="subsidy-grantor"
              name="subsidyGrantor"
              value={activeReport.grantor}
              onChange={(e) =>
                setActiveReport((p) => ({ ...p, grantor: e.target.value }))
              }
              placeholder="напр. Община Гълъбово / ММС"
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label
              htmlFor="subsidy-total-eur"
              className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-400"
            >
              Получена субсидия (EUR)
            </Label>
            <Input
              id="subsidy-total-eur"
              name="subsidyTotalAmountEUR"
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
        <BentoCard className="p-4 rounded-2xl border border-border/80 bg-card">
          <p className="text-[11px] font-medium text-muted-foreground">
            Получена субсидия
          </p>
          <p className="mt-1 text-xl font-bold text-foreground">
            {totals.subsidy.toFixed(2)} €
          </p>
        </BentoCard>

        <BentoCard className="p-4 rounded-2xl border border-border/80 bg-card">
          <p className="text-[11px] font-medium text-muted-foreground">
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
                : "border-border/80 bg-card"
          )}
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-medium text-muted-foreground">
              Салдо до 0.00 € ({totals.selectedTripsList.length} ком.)
            </p>
            {isExactZero ? (
              <CheckCircle2 className="size-4 text-emerald-600" />
            ) : isOverBudget ? (
              <AlertTriangle className="size-4 text-amber-600" />
            ) : (
              <Calculator className="size-4 text-muted-foreground" />
            )}
          </div>
          <p
            className={cn(
              "mt-1 text-xl font-bold",
              isExactZero
                ? "text-emerald-700 dark:text-emerald-300"
                : isOverBudget
                  ? "text-amber-700 dark:text-amber-300"
                  : "text-foreground"
            )}
          >
            {totals.finalBalance.toFixed(2)} €
          </p>
          <p className="text-[10px] text-muted-foreground">
            Избрани командировки: {totals.tripsSum.toFixed(2)} €
            {isOverBudget
              ? ` (дофинансиране ${Math.abs(totals.finalBalance).toFixed(2)} €)`
              : ""}
          </p>
        </BentoCard>
      </div>

      {/* Банер при занулена субсидия */}
      {isExactZero && totals.subsidy > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-emerald-300 bg-emerald-50/90 px-5 py-4 text-xs text-emerald-950 shadow-xs dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-100">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div>
              <p className="text-sm font-bold">
                Субсидията е напълно занулена (0.00 €)!
              </p>
              <p className="mt-0.5 text-xs text-emerald-800 dark:text-emerald-300">
                Всички средства са покрити с фактури и командировки. Можете да
                принтирате пълния пакет документи (МТО, заплати, наеми, нощувки,
                гориво и пътни листове).
              </p>
            </div>
          </div>
          <Button
            type="button"
            onClick={() => setIsPrintPackageOpen(true)}
            className="h-10 shrink-0 gap-2 bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <Printer className="size-4" />
            Принтирай пълен пакет
          </Button>
        </div>
      )}

      {/* 3. Външни разходи (извън клубната система) */}
      <BentoCard className="p-5 rounded-2xl border border-border/80 bg-card">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              1. Разходи и фактури по субсидията (Наем, МТО, Заплати и др.)
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Въведете директно или изберете фактури от годишния склад — те се
              приспадат от субсидията до точния остатък за командировки.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleOpenInvoicePicker}
              className="h-9 gap-1.5 border-indigo-200 bg-indigo-50/70 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
            >
              <Receipt className="size-3.5" />
              Избери от Склада с фактури
              {warehouseInvoices.length > 0
                ? ` (${warehouseInvoices.length})`
                : ""}
            </Button>
            <Link href="/accounting/invoices">
              <Button variant="ghost" size="sm" className="h-9 text-xs">
                Отвори склада →
              </Button>
            </Link>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <Select value={newPointCode} onValueChange={setNewPointCode}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-80">
                {(
                  Object.keys(SUBSIDY_POINT_GROUPS) as SubsidyPointGroupId[]
                ).map((groupId) => (
                  <SelectGroup key={groupId}>
                    <SelectLabel className="text-[10px] font-bold text-indigo-700 dark:text-indigo-400">
                      {SUBSIDY_POINT_GROUPS[groupId]}
                    </SelectLabel>
                    {SUBSIDY_POINTS.filter((p) => p.group === groupId).map(
                      (p) => (
                        <SelectItem
                          key={p.code}
                          value={p.code}
                          className="text-xs"
                        >
                          {p.shortLabel}
                        </SelectItem>
                      )
                    )}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-3">
            <Input
              id="subsidy-new-expense-description"
              name="newExpenseDescription"
              aria-label="Описание на разход"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Описание (напр. Наем зала / Пера)"
              className="h-9 text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <Input
              id="subsidy-new-expense-amount"
              name="newExpenseAmount"
              aria-label="Сума в евро"
              type="number"
              step="0.01"
              min="0"
              value={newAmount}
              onChange={(e) => setNewAmount(e.target.value)}
              placeholder="Сума (€)"
              className="h-9 text-xs font-semibold"
            />
          </div>
          <div className="sm:col-span-1">
            <Input
              id="subsidy-new-expense-doc"
              name="newExpenseDocNumber"
              aria-label="Номер на документ"
              value={newDocNumber}
              onChange={(e) => setNewDocNumber(e.target.value)}
              placeholder="№ док."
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

        {/* Контрол на процентните лимити (само за ММС, с възможност за промяна на % всяка година) */}
        {totals.subsidy > 0 &&
          (() => {
            const capSettings =
              activeReport.capSettings ||
              getDefaultCapSettings(totals.subsidy, activeReport.grantor);
            const updateCapSettings = (patch: Partial<typeof capSettings>) => {
              setActiveReport((prev) => ({
                ...prev,
                capSettings: {
                  ...capSettings,
                  ...patch,
                },
              }));
            };

            return (
              <div className="mt-4 space-y-2.5 border-t border-border/70 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-medium text-foreground/80 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={capSettings.enabled}
                      onChange={(e) =>
                        updateCapSettings({ enabled: e.target.checked })
                      }
                      className="rounded border-border"
                    />
                    <span>
                      Следи процентни лимити по ММС (по избор, променят се всяка
                      година)
                    </span>
                  </label>

                  {capSettings.enabled && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setIsEditingCaps((v) => !v)}
                      className="h-7 px-2.5 text-[11px] text-indigo-700 hover:bg-indigo-50 dark:text-indigo-400"
                    >
                      {isEditingCaps ? "Готово" : "Настрой % за годината"}
                    </Button>
                  )}
                </div>

                {capSettings.enabled && isEditingCaps && (
                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3 sm:grid-cols-4 dark:border-indigo-900/50 dark:bg-indigo-950/20">
                    <div className="space-y-1">
                      <Label
                        htmlFor="cap-recovery-percent"
                        className="text-[10px] text-muted-foreground"
                      >
                        т. 4.1.6 Възстановяване (%)
                      </Label>
                      <Input
                        id="cap-recovery-percent"
                        name="recoveryMaxPercent"
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={capSettings.recoveryMaxPercent}
                        onChange={(e) =>
                          updateCapSettings({
                            recoveryMaxPercent: Number(e.target.value) || 0,
                          })
                        }
                        className="h-8 text-xs font-semibold"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label
                        htmlFor="cap-mto-percent"
                        className="text-[10px] text-muted-foreground"
                      >
                        т. 4.4 МТО (%)
                      </Label>
                      <Input
                        id="cap-mto-percent"
                        name="mtoMaxPercent"
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={capSettings.mtoMaxPercent}
                        onChange={(e) =>
                          updateCapSettings({
                            mtoMaxPercent: Number(e.target.value) || 0,
                          })
                        }
                        className="h-8 text-xs font-semibold"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label
                        htmlFor="cap-salary-percent"
                        className="text-[10px] text-muted-foreground"
                      >
                        т. 4.6 Възнаграждения (%)
                      </Label>
                      <Input
                        id="cap-salary-percent"
                        name="salaryMaxPercent"
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={capSettings.salaryMaxPercent}
                        onChange={(e) =>
                          updateCapSettings({
                            salaryMaxPercent: Number(e.target.value) || 0,
                          })
                        }
                        className="h-8 text-xs font-semibold"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label
                        htmlFor="cap-org-percent"
                        className="text-[10px] text-muted-foreground"
                      >
                        т. 4.7 Организационни (%)
                      </Label>
                      <Input
                        id="cap-org-percent"
                        name="orgMaxPercent"
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={capSettings.orgMaxPercent}
                        onChange={(e) =>
                          updateCapSettings({
                            orgMaxPercent: Number(e.target.value) || 0,
                          })
                        }
                        className="h-8 text-xs font-semibold"
                      />
                    </div>
                  </div>
                )}

                {capSettings.enabled && (
                  <div className="space-y-2 rounded-xl border border-sky-200/70 bg-sky-50/40 p-3 dark:border-sky-900/50 dark:bg-sky-950/15">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-800 dark:text-sky-300">
                      <Info className="size-3.5 shrink-0" />
                      <span>
                        Информативен контрол на таваните по ММС (не променя
                        сумите на разходите)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      {computeSubsidyPointLimits(
                        totals.subsidy,
                        activeReport.externalExpenses || [],
                        capSettings
                      ).map((lim) => {
                        const pctRatio =
                          lim.maxPercent > 0
                            ? Math.min(
                                100,
                                (lim.usedPercent / lim.maxPercent) * 100
                              )
                            : 0;
                        const isNearLimit = !lim.exceeded && pctRatio >= 85;
                        const widthClass =
                          pctRatio <= 0
                            ? "w-0"
                            : pctRatio < 15
                              ? "w-[10%]"
                              : pctRatio < 35
                                ? "w-1/4"
                                : pctRatio < 60
                                  ? "w-1/2"
                                  : pctRatio < 85
                                    ? "w-3/4"
                                    : pctRatio < 100
                                      ? "w-[90%]"
                                      : "w-full";
                        return (
                          <div
                            key={lim.id}
                            className={cn(
                              "rounded-xl border px-3 py-2 text-[11px]",
                              lim.exceeded
                                ? "border-rose-300 bg-rose-50/90 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
                                : isNearLimit
                                  ? "border-amber-300 bg-amber-50/90 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                                  : "border-sky-200/90 bg-white/90 text-sky-950 dark:border-sky-800/70 dark:bg-zinc-900/70 dark:text-sky-100"
                            )}
                          >
                            <div className="flex items-center justify-between gap-1 font-semibold">
                              <span className="truncate">{lim.label}</span>
                              <span
                                className={cn(
                                  "shrink-0 rounded-md px-1.5 py-0.5 text-[10px]",
                                  lim.exceeded
                                    ? "bg-rose-200/70 text-rose-900"
                                    : isNearLimit
                                      ? "bg-amber-200/70 text-amber-900"
                                      : "bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200"
                                )}
                              >
                                {lim.usedPercent.toFixed(1)}%
                              </span>
                            </div>
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-sky-100 dark:bg-zinc-800">
                              <div
                                className={cn(
                                  "h-full rounded-full transition-all",
                                  widthClass,
                                  lim.exceeded
                                    ? "bg-rose-500"
                                    : isNearLimit
                                      ? "bg-amber-500"
                                      : "bg-sky-500"
                                )}
                              />
                            </div>
                            <p className="mt-1 text-[10px] opacity-85">
                              {lim.usedAmountEUR.toFixed(2)} € / макс.{" "}
                              {lim.maxAmountEUR.toFixed(2)} €
                              {lim.exceeded ? " (Надвишен!)" : ""}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

        {activeReport.externalExpenses.length > 0 ||
        totals.selectedTripsList.length > 0 ? (
          <div className="mt-4 divide-y divide-border rounded-xl border border-border/80">
            {activeReport.externalExpenses.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <Badge variant="outline" className="text-[10px]">
                    {item.subsidyPoint ||
                      SUBSIDY_CATEGORY_LABELS[item.category]}
                  </Badge>
                  <span className="font-semibold text-foreground">
                    {item.description}
                  </span>
                  {item.documentNumber && (
                    <span className="text-muted-foreground">
                      (Док. № {item.documentNumber})
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-bold text-foreground mr-1">
                    {Number(item.amountEUR).toFixed(2)} €
                  </span>
                  {item.attachmentUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() =>
                        setPreviewDoc({
                          name: item.attachmentName || item.description,
                          url: item.attachmentUrl!,
                        })
                      }
                      className="size-7 text-indigo-600 hover:bg-indigo-50"
                      title="Преглед на фактурата"
                    >
                      <Eye className="size-3.5" />
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleRemoveExternalExpense(item.id)}
                    className="size-7 text-muted-foreground hover:text-rose-600"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}
            {totals.selectedTripsList.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-sky-50/60 px-3 py-2.5 text-xs dark:bg-sky-950/20">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant="outline"
                      className="border-sky-300 bg-sky-100/80 text-sky-900 dark:border-sky-800 dark:bg-sky-900/50 dark:text-sky-200 text-[10px]"
                    >
                      4.3.2. Командировъчни (ДСК)
                    </Badge>
                    <span className="font-semibold text-foreground">
                      {totals.selectedTripsList.length}{" "}
                      {totals.selectedTripsList.length === 1
                        ? "командировка"
                        : "командировки"}{" "}
                      <span className="font-normal text-muted-foreground">
                        (автоматично от Секция 2)
                      </span>
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground tabular-nums">
                    Дневни:{" "}
                    {round2(
                      totals.selectedTripsList.reduce(
                        (s, t) => s + t.perDiemTotal,
                        0
                      )
                    ).toFixed(2)}{" "}
                    € | Нощувки:{" "}
                    {round2(
                      totals.selectedTripsList.reduce(
                        (s, t) => s + t.accomTotal,
                        0
                      )
                    ).toFixed(2)}{" "}
                    € | Гориво:{" "}
                    {round2(
                      totals.selectedTripsList.reduce(
                        (s, t) => s + t.fuelTotal,
                        0
                      )
                    ).toFixed(2)}{" "}
                    € | Такси/др.:{" "}
                    {round2(
                      totals.selectedTripsList.reduce(
                        (s, t) => s + t.entryTotal + t.otherTotal,
                        0
                      )
                    ).toFixed(2)}{" "}
                    €
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-bold text-foreground tabular-nums">
                    {totals.tripsSum.toFixed(2)} €
                  </span>
                  <Badge
                    variant="secondary"
                    className="text-[10px] font-medium"
                    title="Информативен ред — управлява се от отметките в Секция 2 и не се дублира в сметката"
                  >
                    авто
                  </Badge>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
            Няма добавени външни разходи. Добавете наем, МТО, заплати или други
            разходи по-горе.
          </div>
        )}
      </BentoCard>

      {/* 4. Конструктор на командировки */}
      <BentoCard className="p-5 rounded-2xl border border-border/80 bg-card">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              2. Комбиниране на командировки (Цел:{" "}
              {totals.remainingForTrips.toFixed(2)} €)
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Използвайте автоматичното предложение или отметнете ръчно
              командировките, за да стигнете до 0.00 €.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer mr-2">
              <input
                type="checkbox"
                checked={excludeUsedInOtherSubsidies}
                onChange={(e) =>
                  setExcludeUsedInOtherSubsidies(e.target.checked)
                }
                className="rounded border-border"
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
                <div className="flex w-full items-center justify-between gap-2 font-bold">
                  <span className="truncate">
                    {sug.label || `Вариант ${idx + 1}`} ({sug.tripIds.length}{" "}
                    ком.)
                  </span>
                  <Badge
                    className={cn(
                      "shrink-0 text-[10px]",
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
                <span className="mt-1 text-[11px] text-muted-foreground">
                  Общо командировки: <strong>{sug.sumEUR.toFixed(2)} €</strong>
                  {(sug.nationalCount || 0) > 0 && (
                    <span className="ml-2 font-semibold text-amber-700 dark:text-amber-400">
                      • {sug.nationalCount} ДП
                    </span>
                  )}
                </span>
                <span className="mt-1 text-[10px] font-medium text-indigo-700 dark:text-indigo-400">
                  Кликни за прилагане →
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Жива лента за текущо изчисление при ръчен избор */}
        <div
          className={cn(
            "mt-4 sticky top-2 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs shadow-sm backdrop-blur-sm transition-colors",
            isExactZero
              ? "border-emerald-300 bg-emerald-50/95 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/90 dark:text-emerald-100"
              : isOverBudget
                ? "border-rose-300 bg-rose-50/95 text-rose-900 dark:border-rose-800 dark:bg-rose-950/90 dark:text-rose-100"
                : "border-indigo-200 bg-indigo-50/95 text-indigo-950 dark:border-indigo-800 dark:bg-indigo-950/90 dark:text-indigo-100"
          )}
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              Избрани: <strong>{totals.selectedTripsList.length} ком.</strong>
            </span>
            <span>
              Сума избрани:{" "}
              <strong className="tabular-nums">
                {totals.tripsSum.toFixed(2)} €
              </strong>
            </span>
            <span className="text-muted-foreground">
              Цел:{" "}
              <strong className="tabular-nums text-foreground">
                {totals.remainingForTrips.toFixed(2)} €
              </strong>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-bold tabular-nums">
            {isExactZero ? (
              <span className="text-emerald-700 dark:text-emerald-300">
                ✓ Точно 0.00 €
              </span>
            ) : isTinyRounding ? (
              <span className="text-amber-700 dark:text-amber-300">
                Закръгление: {totals.finalBalance > 0 ? "+" : ""}
                {totals.finalBalance.toFixed(2)} €
              </span>
            ) : isOverBudget ? (
              <span className="text-rose-700 dark:text-rose-300">
                Над целта с {Math.abs(totals.finalBalance).toFixed(2)} € (
                {totals.finalBalance.toFixed(2)} €)
              </span>
            ) : (
              <span>
                Остават още {totals.finalBalance.toFixed(2)} € до 0.00 €
              </span>
            )}
            {!isExactZero &&
              Math.abs(totals.finalBalance) <= 0.25 &&
              selectedFuelTrips.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  disabled={isAdjustingTripFuel}
                  onClick={() => handleAdjustTripFuel()}
                  className="h-7 px-2.5 text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white"
                  title={`Коригира км и литри в командировка № ${selectedFuelTrips[selectedFuelTrips.length - 1].orderNumber}, за да стане точно 0.00 €`}
                >
                  {isAdjustingTripFuel && (
                    <Loader2 className="mr-1 size-3 animate-spin" />
                  )}
                  Изравни км/л в №{" "}
                  {selectedFuelTrips[selectedFuelTrips.length - 1].orderNumber}{" "}
                  ({totals.finalBalance > 0 ? "+" : ""}
                  {totals.finalBalance.toFixed(2)} €)
                </Button>
              )}
            {!isExactZero &&
              (Math.abs(totals.finalBalance) > 0.25 ||
                selectedFuelTrips.length === 0) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleApplyBalanceAdjustment}
                  className="h-7 px-2.5 text-[11px] font-semibold bg-background"
                >
                  Изравни ({totals.finalBalance > 0 ? "+" : ""}
                  {totals.finalBalance.toFixed(2)} €)
                </Button>
              )}
          </div>
        </div>

        <SubsidyTripBalancerPanel
          selectedTrips={totals.selectedTripsList}
          targetEUR={totals.remainingForTrips}
          onOpenTrip={(trip) => setOpenedTrip(trip)}
          onApplyTripFuelBalance={handleAdjustTripFuel}
          isApplyingTripFuel={isAdjustingTripFuel}
        />

        {/* Подсказка за изравняване при превишение (гориво / километри) */}
        {isOverBudget &&
          totals.selectedTripsList.some((t) => t.fuelTotal > 0) && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-100">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                💡 Подсказка за изравняване на превишението (
                {Math.abs(totals.finalBalance).toFixed(2)} €) при командировки с
                гориво:
              </p>
              <ul className="mt-1.5 space-y-1 text-[11px]">
                {totals.selectedTripsList
                  .filter((t) => t.fuelTotal > 0)
                  .map((t) => {
                    const excess = Math.abs(totals.finalBalance);
                    const hasKm =
                      typeof t.fuelDistanceKm === "number" &&
                      t.fuelDistanceKm > 0 &&
                      t.fuelTotal > 0;
                    const kmEquivalent = hasKm
                      ? Math.round(
                          excess / (t.fuelTotal / (t.fuelDistanceKm as number))
                        )
                      : null;
                    return (
                      <li
                        key={t.id}
                        className="flex flex-wrap items-center justify-between gap-2"
                      >
                        <span>
                          • <strong>№ {t.orderNumber}</strong> ({t.title}) —
                          гориво <strong>{t.fuelTotal.toFixed(2)} €</strong>
                          {kmEquivalent !== null && (
                            <>
                              {" "}
                              ({t.fuelDistanceKm} км): разликата от{" "}
                              <strong>{excess.toFixed(2)} €</strong> отговаря на
                              около <strong>~{kmEquivalent} км</strong>
                            </>
                          )}
                        </span>
                        <a
                          href={`/accounting/trips/${t.id}`}
                          className="font-semibold text-indigo-700 underline hover:text-indigo-900 dark:text-indigo-300"
                        >
                          Отвори командировка →
                        </a>
                      </li>
                    );
                  })}
              </ul>
            </div>
          )}

        {/* Списък на всички командировки за годината */}
        <div className="mt-4 divide-y divide-border rounded-xl border border-border/80 max-h-112 overflow-y-auto">
          {trips.length > 0 ? (
            trips.map((trip) => {
              const isSelected = activeReport.selectedTripIds.includes(trip.id);
              const usedInOther = usedInOtherReportsMap.get(trip.id);
              return (
                <div
                  key={trip.id}
                  className={cn(
                    "flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 text-xs transition-colors",
                    usedInOther
                      ? "opacity-75 bg-muted/40"
                      : isSelected
                        ? "bg-indigo-50/70 dark:bg-indigo-950/30"
                        : "hover:bg-muted/60 dark:hover:bg-zinc-800/40"
                  )}
                >
                  <label
                    className={cn(
                      "flex flex-1 items-start gap-3 min-w-0",
                      usedInOther ? "cursor-not-allowed" : "cursor-pointer"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={Boolean(usedInOther)}
                      onChange={() => handleToggleTrip(trip.id)}
                      className="mt-0.5 size-4 rounded border-border text-indigo-600 disabled:opacity-50"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px]">
                          № {trip.orderNumber}
                        </Badge>
                        <span className="font-semibold text-foreground">
                          {trip.title}
                        </span>
                        {usedInOther && (
                          <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-[9px]">
                            Включена в „{usedInOther}“
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {trip.startDate ? trip.startDate.split("T")[0] : "—"} ·{" "}
                        {trip.destination} · Дневни:{" "}
                        {trip.perDiemTotal.toFixed(2)} € | Нощувки:{" "}
                        {trip.accomTotal.toFixed(2)} € | Гориво:{" "}
                        {trip.fuelTotal.toFixed(2)} € | Такси/др.:{" "}
                        {(trip.entryTotal + trip.otherTotal).toFixed(2)} €
                      </p>
                    </div>
                  </label>

                  <div className="flex shrink-0 items-center justify-end gap-2 pl-7 sm:pl-0">
                    <span className="text-sm font-bold text-foreground tabular-nums">
                      {trip.totalEUR.toFixed(2)} €
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setOpenedTrip(trip)}
                      className="h-7 gap-1 rounded-lg px-2 text-[11px] font-medium"
                      title="Отвори и редактирай командировката без да напускаш отчета"
                    >
                      <Pencil className="size-3" />
                      Отвори
                    </Button>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="p-6 text-center text-xs text-muted-foreground">
              Няма намерени командировки за {selectedYear} година.
            </div>
          )}
        </div>

        {/* Бутони за директно запазване и печат след избор на командировките */}
        <div className="mt-4 flex flex-col gap-3 border-t border-border/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-muted-foreground">
            <span>
              Избрани: <strong>{totals.selectedTripsList.length} ком.</strong> (
              <strong className="tabular-nums">
                {totals.tripsSum.toFixed(2)} €
              </strong>
              )
            </span>
            {isOverBudget && (
              <span className="ml-2 text-rose-600 dark:text-rose-400">
                · Разликата от {Math.abs(totals.finalBalance).toFixed(2)} €
                остава като съфинансиране от клуба
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="h-9 gap-1.5 bg-indigo-600 text-xs text-white hover:bg-indigo-700"
            >
              {isSaving ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Save className="size-3.5" />
              )}
              Запази отчета
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleExportPdf}
              disabled={isGeneratingPdf}
              className="h-9 gap-1.5 text-xs"
            >
              {isGeneratingPdf ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <FileDown className="size-3.5 text-rose-600" />
              )}
              PDF
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleExportWord}
              className="h-9 gap-1.5 text-xs"
            >
              <FileText className="size-3.5 text-blue-600" />
              Word
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isExportingExcel}
              onClick={async () => {
                setIsExportingExcel(true);
                try {
                  const { exportSubsidyAppendix4Excel } =
                    await import("@/lib/subsidy-appendix4-excel");
                  await exportSubsidyAppendix4Excel(
                    activeReport,
                    totals.selectedTripsList
                  );
                  toast.success(
                    "Експортирано е официалното Приложение 4 (Excel)."
                  );
                } catch (err) {
                  console.error("Appendix 4 Excel export error:", err);
                  toast.error("Грешка при генериране на Excel файла.");
                } finally {
                  setIsExportingExcel(false);
                }
              }}
              className="h-9 gap-1.5 border-emerald-300 text-xs font-medium text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
              title="Официален Excel шаблон Приложение 4 (Финансов отчет + Опис документи с живи формули)"
            >
              {isExportingExcel ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              )}
              Приложение 4 (Excel)
            </Button>
            <Button
              type="button"
              onClick={() => setIsPrintPackageOpen(true)}
              className="h-9 gap-1.5 bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Printer className="size-3.5" />
              Пълен пакет
            </Button>
          </div>
        </div>
      </BentoCard>

      {/* Скрит официален документ за печат / PDF / Word */}
      <div className="hidden">
        <div
          ref={printableRef}
          className="bg-white p-8 text-foreground font-sans text-xs leading-relaxed"
        >
          <div className="text-center border-b-2 border-zinc-800 pb-4 mb-5">
            <h1 className="text-lg font-bold uppercase tracking-wide">
              ФИНАНСОВ ОТЧЕТ ЗА УСВОЯВАНЕ НА СУБСИДИЯ
            </h1>
            <p className="text-sm font-semibold mt-1">{activeReport.title}</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Финансиращ орган: {activeReport.grantor} · Година: {selectedYear}{" "}
              г.
            </p>
          </div>

          <table className="w-full border-collapse border border-zinc-400 mb-5 text-xs">
            <thead>
              <tr className="bg-muted">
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
                <td className="border border-zinc-400 p-2 font-semibold bg-muted">
                  Общо получена субсидия:
                </td>
                <td className="border border-zinc-400 p-2 text-right font-bold">
                  {totals.subsidy.toFixed(2)} €
                </td>
              </tr>
              <tr>
                <td className="border border-zinc-400 p-2 font-semibold bg-muted">
                  Отчетени преки разходи (наем, МТО, заплати и др.):
                </td>
                <td className="border border-zinc-400 p-2 text-right">
                  {totals.external.toFixed(2)} €
                </td>
              </tr>
              <tr>
                <td className="border border-zinc-400 p-2 font-semibold bg-muted">
                  Отчетени състезателни командировки (
                  {totals.selectedTripsList.length} бр.):
                </td>
                <td className="border border-zinc-400 p-2 text-right">
                  {totals.tripsSum.toFixed(2)} €
                </td>
              </tr>
              <tr>
                <td className="border border-zinc-400 p-2 font-bold bg-muted">
                  Крайно салдо (остатък от субсидията):
                </td>
                <td className="border border-zinc-400 p-2 text-right font-bold bg-muted">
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
                  <tr className="bg-muted">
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
                  <tr className="bg-muted">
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

      {/* Диалог за избор на фактура от годишния склад */}
      <Dialog
        open={isInvoicePickerOpen}
        onOpenChange={(open) => !open && setIsInvoicePickerOpen(false)}
      >
        <DialogContent className="flex max-h-[88vh] w-[calc(100%-1.25rem)] sm:max-w-3xl flex-col gap-0 overflow-hidden rounded-2xl p-0">
          <DialogHeader className="border-b border-border/70 bg-muted/50 px-5 py-4">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Receipt className="size-4 text-indigo-600" />
              Склад за фактури ({selectedYear} г.)
            </DialogTitle>
            <DialogDescription className="text-xs">
              Изберете фактура (ръчно качена или от командировка) и посочете по
              коя точка от субсидията да се отчете.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center p-4 border-b border-border/60">
            <div className="relative flex-1">
              <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
              <Input
                value={invoiceSearch}
                onChange={(e) => setInvoiceSearch(e.target.value)}
                placeholder="Търси по описание, доставчик, № фактура или командировка..."
                className="h-9 pl-9 text-xs"
              />
            </div>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={showOnlyFreeInvoices}
                onChange={(e) => setShowOnlyFreeInvoices(e.target.checked)}
                className="rounded border-border"
              />
              <span>Само свободни (неотчетени)</span>
            </label>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            {isLoadingInvoices && (
              <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin" />
                Зареждане на склада с фактури...
              </div>
            )}
            {warehouseInvoices
              .filter((inv) => {
                const usedElsewhere = inv.allocations.some(
                  (a) => a.subsidyId !== activeReport.id
                );
                if (showOnlyFreeInvoices && usedElsewhere) return false;
                const q = invoiceSearch.trim().toLowerCase();
                if (!q) return true;
                return (
                  inv.description.toLowerCase().includes(q) ||
                  (inv.supplierName || "").toLowerCase().includes(q) ||
                  (inv.documentNumber || "").toLowerCase().includes(q) ||
                  (inv.tripTitle || "").toLowerCase().includes(q)
                );
              })
              .map((inv) => {
                const isAddedHere = (activeReport.externalExpenses || []).some(
                  (e) => e.invoiceId === inv.id
                );
                const otherAllocation = inv.allocations.find(
                  (a) => a.subsidyId !== activeReport.id
                );
                const selectedPointCode =
                  pickerPointMap[inv.id] ||
                  getDefaultPointCodeForCategory(inv.category);

                return (
                  <div
                    key={inv.id}
                    className="flex flex-col gap-2 rounded-xl border border-border/80 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px]">
                          {inv.source === "trip"
                            ? `Ком. № ${inv.tripOrderNumber || "—"}`
                            : "Ръчна"}
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">
                          {INVOICE_CATEGORY_LABELS[inv.category]}
                        </Badge>
                        <span className="font-semibold text-foreground">
                          {inv.description}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Док. № {inv.documentNumber || "—"} ·{" "}
                        {inv.documentDate
                          ? inv.documentDate.split("T")[0]
                          : "—"}{" "}
                        · <strong>{inv.amountEUR.toFixed(2)} €</strong>
                      </p>
                      {inv.allocations.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {inv.allocations.map((al, i) => (
                            <Badge
                              key={i}
                              className="bg-amber-100 text-amber-800 border-amber-300 text-[9px]"
                            >
                              Отчетена в: {al.subsidyTitle} ({al.subsidyPoint})
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {inv.attachmentUrl && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() =>
                            setPreviewDoc({
                              name: inv.attachmentName || inv.description,
                              url: inv.attachmentUrl!,
                            })
                          }
                          className="size-8 text-indigo-600"
                          title="Преглед"
                        >
                          <Eye className="size-3.5" />
                        </Button>
                      )}
                      <Select
                        value={selectedPointCode}
                        onValueChange={(v) =>
                          setPickerPointMap((prev) => ({
                            ...prev,
                            [inv.id]: v,
                          }))
                        }
                      >
                        <SelectTrigger className="h-8 w-52 text-[11px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="max-h-80">
                          {(
                            Object.keys(
                              SUBSIDY_POINT_GROUPS
                            ) as SubsidyPointGroupId[]
                          ).map((groupId) => (
                            <SelectGroup key={groupId}>
                              <SelectLabel className="text-[10px] font-bold text-indigo-700 dark:text-indigo-400">
                                {SUBSIDY_POINT_GROUPS[groupId]}
                              </SelectLabel>
                              {SUBSIDY_POINTS.filter(
                                (p) => p.group === groupId
                              ).map((p) => (
                                <SelectItem
                                  key={p.code}
                                  value={p.code}
                                  className="text-xs"
                                >
                                  {p.shortLabel}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        size="sm"
                        disabled={isAddedHere || Boolean(otherAllocation)}
                        onClick={() => handlePickInvoice(inv)}
                        className="h-8 text-[11px]"
                      >
                        {isAddedHere
                          ? "Добавена"
                          : otherAllocation
                            ? "Отчетена в друга"
                            : "+ Отчети"}
                      </Button>
                    </div>
                  </div>
                );
              })}
          </div>
        </DialogContent>
      </Dialog>

      {previewDoc && (
        <DocumentViewerDialog
          isOpen={!!previewDoc}
          onClose={() => setPreviewDoc(null)}
          documentUrl={previewDoc.url}
          documentName={previewDoc.name}
          documentType={detectStandingDocType(previewDoc.name)}
        />
      )}

      <SubsidyPrintPackageDialog
        isOpen={isPrintPackageOpen}
        onClose={() => setIsPrintPackageOpen(false)}
        report={activeReport}
        selectedTrips={totals.selectedTripsList}
        totals={totals}
      />

      {openedTrip && (
        <BusinessTripManagerDialog
          open={!!openedTrip}
          onOpenChange={(open) => {
            if (!open) {
              setOpenedTrip(null);
              void loadWorkspace(selectedYear, activeReport.id, true);
            }
          }}
          event={
            {
              id: openedTrip.id,
              siteId,
              title: openedTrip.title,
              startDate: openedTrip.startDate,
              endDate: openedTrip.endDate,
              location: openedTrip.destination,
              type: "competition",
              attendees: [],
            } as unknown as ScheduleEvent
          }
          initialTripId={openedTrip.id}
          onTripDeleted={(deletedId) => {
            setActiveReport((prev) => ({
              ...prev,
              selectedTripIds: prev.selectedTripIds.filter(
                (id) => id !== deletedId
              ),
            }));
            setOpenedTrip(null);
            void loadWorkspace(selectedYear, activeReport.id, true);
          }}
        />
      )}
    </div>
  );
}
