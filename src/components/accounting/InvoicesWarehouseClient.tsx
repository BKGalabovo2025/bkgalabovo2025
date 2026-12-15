"use client";

import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Landmark,
  Loader2,
  Plus,
  Receipt,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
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

import { AccountingNav } from "@/components/accounting/AccountingNav";
import { PageHeader } from "@/components/layout/page-header";
import { DocumentViewerDialog } from "@/components/schedule/DocumentViewerDialog";
import { detectStandingDocType } from "@/components/schedule/EventStandingsDialog";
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
import { getSiteConfig } from "@/config/sites";
import { useAuth } from "@/context/auth-context";
import {
  createManualInvoiceAction,
  deleteManualInvoiceAction,
  getInvoicesWarehouseAction,
} from "@/lib/actions/invoices";
import { uploadFile } from "@/services/storage-service";
import {
  INVOICE_CATEGORY_LABELS,
  type InvoiceCategory,
  type WarehouseInvoice,
} from "@/types/invoice.types";

type SourceFilter = "all" | "manual" | "trip" | "free" | "allocated";

export default function InvoicesWarehouseClient() {
  const site = getSiteConfig();
  const { idToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [invoices, setInvoices] = useState<WarehouseInvoice[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  // Upload / Create form state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [category, setCategory] = useState<InvoiceCategory>("shuttlecocks");
  const [description, setDescription] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [documentDate, setDocumentDate] = useState("");
  const [amountEUR, setAmountEUR] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [previewInvoice, setPreviewInvoice] = useState<WarehouseInvoice | null>(
    null
  );

  const loadInvoices = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await getInvoicesWarehouseAction(selectedYear, site.id);
      if (res.success && res.invoices) {
        setInvoices(res.invoices);
      } else {
        toast.error(res.error || "Грешка при зареждане на фактурите");
      }
    } catch (err) {
      console.error(err);
      toast.error("Грешка при връзка със сървъра");
    } finally {
      setIsLoading(false);
    }
  }, [selectedYear, site.id]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = Number(amountEUR.replace(",", "."));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      toast.error("Моля, въведете валидна сума в EUR (> 0).");
      return;
    }

    setIsSubmitting(true);
    try {
      let attachmentUrl: string | undefined;
      let attachmentName: string | undefined;

      if (selectedFile) {
        const rawExt = selectedFile.name.includes(".")
          ? selectedFile.name.split(".").pop()
          : "";
        const ext =
          (rawExt || "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase() || "bin";
        const storagePath = `sites/${site.id}/invoices/${selectedYear}/${uuidv4()}.${ext}`;
        attachmentUrl = await uploadFile(storagePath, selectedFile, idToken);
        attachmentName = selectedFile.name;
      }

      const res = await createManualInvoiceAction({
        siteId: site.id,
        year: selectedYear,
        category,
        description: description.trim() || INVOICE_CATEGORY_LABELS[category],
        supplierName,
        documentNumber,
        documentDate,
        amountEUR: parsedAmount,
        attachmentUrl,
        attachmentName,
      });

      if (res.success) {
        toast.success("Фактурата е добавена в склада!");
        setDescription("");
        setSupplierName("");
        setDocumentNumber("");
        setDocumentDate("");
        setAmountEUR("");
        setSelectedFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        await loadInvoices();
      } else {
        toast.error(res.error || "Грешка при запис на фактурата");
      }
    } catch (err) {
      console.error(err);
      toast.error("Грешка при качване на фактурата");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (inv: WarehouseInvoice) => {
    const res = await deleteManualInvoiceAction(inv.id);
    if (res.success) {
      toast.success("Фактурата е премахната.");
      setInvoices((prev) => prev.filter((item) => item.id !== inv.id));
    } else {
      toast.error(res.error || "Грешка при изтриване");
    }
  };

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (sourceFilter === "manual" && inv.source !== "manual") return false;
      if (sourceFilter === "trip" && inv.source !== "trip") return false;
      if (sourceFilter === "free" && inv.allocations.length > 0) return false;
      if (sourceFilter === "allocated" && inv.allocations.length === 0)
        return false;
      if (categoryFilter !== "all" && inv.category !== categoryFilter)
        return false;
      if (!q) return true;
      return (
        inv.description.toLowerCase().includes(q) ||
        (inv.supplierName || "").toLowerCase().includes(q) ||
        (inv.documentNumber || "").toLowerCase().includes(q) ||
        (inv.tripTitle || "").toLowerCase().includes(q)
      );
    });
  }, [invoices, searchQuery, sourceFilter, categoryFilter]);

  const summary = useMemo(() => {
    const totalEUR = filteredInvoices.reduce((s, i) => s + i.amountEUR, 0);
    const manualCount = invoices.filter((i) => i.source === "manual").length;
    const tripCount = invoices.filter((i) => i.source === "trip").length;
    const allocatedCount = invoices.filter(
      (i) => i.allocations.length > 0
    ).length;
    return {
      totalEUR: Math.round(totalEUR * 100) / 100,
      manualCount,
      tripCount,
      allocatedCount,
    };
  }, [invoices, filteredInvoices]);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-3 py-4 sm:p-6">
      <PageHeader
        title="Годишен склад за фактури"
        description="Всички ръчно качени фактури (пера, МТО, наеми, нощувки, гориво) и фактури, извлечени автоматично от командировките."
        breadcrumbs={[
          { label: "Начало", href: "/dashboard" },
          { label: "Счетоводство", href: "/accounting" },
          { label: "Фактури" },
        ]}
      >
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

          <Link href="/reports/subsidies">
            <Button
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 text-xs font-semibold"
            >
              <Landmark className="size-3.5 text-indigo-600" />
              Към Конструктора за субсидии
            </Button>
          </Link>
        </div>
      </PageHeader>

      <AccountingNav />

      {/* Обобщени карти */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <BentoCard className="p-4 rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-[11px] font-medium text-zinc-500">
            Общо фактури ({selectedYear} г.)
          </p>
          <p className="mt-1 text-xl font-bold text-zinc-900 dark:text-white">
            {invoices.length} бр.
          </p>
          <p className="text-[10px] text-zinc-400">
            {summary.manualCount} ръчни · {summary.tripCount} от командировки
          </p>
        </BentoCard>

        <BentoCard className="p-4 rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-[11px] font-medium text-zinc-500">
            Стойност (филтър)
          </p>
          <p className="mt-1 text-xl font-bold text-indigo-700 dark:text-indigo-400">
            {summary.totalEUR.toFixed(2)} €
          </p>
          <p className="text-[10px] text-zinc-400">
            {filteredInvoices.length} показани документа
          </p>
        </BentoCard>

        <BentoCard className="p-4 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-900/50 dark:bg-emerald-950/20">
          <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
            Отчетени по субсидии
          </p>
          <p className="mt-1 text-xl font-bold text-emerald-800 dark:text-emerald-200">
            {summary.allocatedCount} бр.
          </p>
        </BentoCard>

        <BentoCard className="p-4 rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-[11px] font-medium text-zinc-500">
            Свободни (неотчетени)
          </p>
          <p className="mt-1 text-xl font-bold text-zinc-900 dark:text-white">
            {invoices.length - summary.allocatedCount} бр.
          </p>
        </BentoCard>
      </div>

      {/* Форма за качване на нова фактура */}
      <BentoCard className="p-5 rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-2 mb-3">
          <Receipt className="size-4 text-indigo-600" />
          <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
            Качи нова фактура в склада ({selectedYear} г.)
          </h2>
        </div>

        <form
          onSubmit={handleCreateInvoice}
          className="grid grid-cols-1 gap-3 sm:grid-cols-12"
        >
          <div className="sm:col-span-3 space-y-1">
            <Label className="text-[11px] text-zinc-500">Категория</Label>
            <Select
              value={category}
              onValueChange={(v) => setCategory(v as InvoiceCategory)}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(INVOICE_CATEGORY_LABELS).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="sm:col-span-4 space-y-1">
            <Label className="text-[11px] text-zinc-500">
              Описание (напр. Пера Yonex AS-30)
            </Label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Описание на разхода..."
              className="h-9 text-xs"
            />
          </div>

          <div className="sm:col-span-3 space-y-1">
            <Label className="text-[11px] text-zinc-500">Доставчик</Label>
            <Input
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              placeholder="Фирма / Доставчик"
              className="h-9 text-xs"
            />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <Label className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-400">
              Сума (EUR)
            </Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              required
              value={amountEUR}
              onChange={(e) => setAmountEUR(e.target.value)}
              placeholder="0.00"
              className="h-9 text-xs font-bold"
            />
          </div>

          <div className="sm:col-span-3 space-y-1">
            <Label className="text-[11px] text-zinc-500">№ Фактура / Бон</Label>
            <Input
              value={documentNumber}
              onChange={(e) => setDocumentNumber(e.target.value)}
              placeholder="напр. 0000123456"
              className="h-9 text-xs"
            />
          </div>

          <div className="sm:col-span-3 space-y-1">
            <Label className="text-[11px] text-zinc-500">Дата</Label>
            <Input
              type="date"
              value={documentDate}
              onChange={(e) => setDocumentDate(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div className="sm:col-span-4 space-y-1">
            <Label className="text-[11px] text-zinc-500">
              Файл на фактура (PDF / Снимка)
            </Label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="hidden"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              className="h-9 w-full justify-start gap-2 truncate text-xs"
            >
              <Upload className="size-3.5 shrink-0" />
              <span className="truncate">
                {selectedFile
                  ? selectedFile.name
                  : "Избери файл (по желание)..."}
              </span>
            </Button>
          </div>

          <div className="sm:col-span-2 flex items-end">
            <Button
              type="submit"
              disabled={isSubmitting}
              className="h-9 w-full gap-1.5 bg-indigo-600 text-xs text-white hover:bg-indigo-700"
            >
              {isSubmitting ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Plus className="size-3.5" />
              )}
              Запиши
            </Button>
          </div>
        </form>
      </BentoCard>

      {/* Филтри и списък */}
      <BentoCard className="p-5 rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute top-2.5 left-3 size-4 text-zinc-400" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Търси по описание, доставчик, № фактура..."
              className="h-9 pl-9 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={sourceFilter}
              onValueChange={(v) => setSourceFilter(v as SourceFilter)}
            >
              <SelectTrigger className="h-9 w-44 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Всички източници</SelectItem>
                <SelectItem value="manual">Само ръчно качени</SelectItem>
                <SelectItem value="trip">Само от командировки</SelectItem>
                <SelectItem value="free">Само свободни</SelectItem>
                <SelectItem value="allocated">
                  Само отчетени по субсидии
                </SelectItem>
              </SelectContent>
            </Select>

            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="h-9 w-44 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Всички категории</SelectItem>
                {Object.entries(INVOICE_CATEGORY_LABELS).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-12 text-xs text-zinc-500">
            <Loader2 className="mr-2 size-4 animate-spin" />
            Зареждане на фактурите...
          </div>
        ) : filteredInvoices.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-200 p-8 text-center text-xs text-zinc-400 dark:border-zinc-800">
            Няма намерени фактури по зададените критерии.
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200/80 dark:divide-zinc-800 dark:border-zinc-800">
            {filteredInvoices.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className={
                        inv.source === "trip"
                          ? "border-blue-200 bg-blue-50 text-blue-700 text-[10px]"
                          : "border-purple-200 bg-purple-50 text-purple-700 text-[10px]"
                      }
                    >
                      {inv.source === "trip"
                        ? `Командировка № ${inv.tripOrderNumber || "—"}`
                        : "Ръчно качена"}
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      {INVOICE_CATEGORY_LABELS[inv.category]}
                    </Badge>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {inv.description}
                    </span>
                    {inv.supplierName && (
                      <span className="text-zinc-500">
                        · {inv.supplierName}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                    <span>
                      Док. №: <strong>{inv.documentNumber || "—"}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Дата:{" "}
                      <strong>
                        {inv.documentDate
                          ? inv.documentDate.split("T")[0]
                          : "—"}
                      </strong>
                    </span>
                    {inv.tripId && (
                      <>
                        <span>·</span>
                        <Link
                          href={`/accounting/trips/${inv.tripId}`}
                          className="text-blue-600 underline hover:text-blue-800"
                        >
                          {inv.tripTitle}
                        </Link>
                      </>
                    )}
                  </div>

                  {inv.allocations.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {inv.allocations.map((al, aIdx) => (
                        <Badge
                          key={aIdx}
                          className="gap-1 bg-emerald-500/15 text-emerald-800 border-emerald-300/60 text-[10px]"
                        >
                          <CheckCircle2 className="size-3" />
                          Отчетена по: {al.subsidyTitle} ({al.subsidyPoint})
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-sm font-bold text-zinc-900 dark:text-white mr-2">
                    {inv.amountEUR.toFixed(2)} €
                  </span>

                  {inv.attachmentUrl ? (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setPreviewInvoice(inv)}
                        className="h-8 gap-1 text-[11px]"
                      >
                        <Eye className="size-3.5" />
                        Преглед
                      </Button>
                      <a
                        href={inv.attachmentUrl}
                        download={inv.attachmentName || "invoice"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex size-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-500 hover:bg-zinc-100"
                        title="Свали"
                      >
                        <Download className="size-3.5" />
                      </a>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] text-zinc-400 px-2">
                      <FileText className="size-3" />
                      Без файл
                    </span>
                  )}

                  {inv.source === "manual" && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDelete(inv)}
                      className="size-8 text-zinc-400 hover:text-rose-600"
                      title="Изтрий фактурата"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </BentoCard>

      {previewInvoice?.attachmentUrl && (
        <DocumentViewerDialog
          isOpen={!!previewInvoice}
          onClose={() => setPreviewInvoice(null)}
          documentUrl={previewInvoice.attachmentUrl}
          documentName={
            previewInvoice.attachmentName || previewInvoice.description
          }
          documentType={detectStandingDocType(
            previewInvoice.attachmentName || previewInvoice.attachmentUrl
          )}
        />
      )}
    </div>
  );
}
