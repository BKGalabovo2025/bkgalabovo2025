"use client";

import JSZip from "jszip";
import {
  CheckCircle2,
  ExternalLink,
  FileArchive,
  FileDown,
  Loader2,
  Printer,
} from "lucide-react";
import Link from "next/link";
import React, { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { generatePdfFromElement } from "@/lib/html-to-pdf";
import {
  SUBSIDY_CATEGORY_LABELS,
  type SubsidyExpenseItem,
  type SubsidyExternalCategory,
  type SubsidyReport,
  type SubsidyTripOption,
} from "@/types/subsidy.types";

const isImageAttachment = (url?: string, name?: string) => {
  const target = (name || url || "").toLowerCase();
  return /\.(png|jpe?g|webp|gif)(\?|$)/i.test(target);
};

interface SubsidyPrintPackageDialogProps {
  isOpen: boolean;
  onClose: () => void;
  report: SubsidyReport;
  selectedTrips: SubsidyTripOption[];
  totals: {
    subsidy: number;
    external: number;
    remainingForTrips: number;
    tripsSum: number;
    finalBalance: number;
  };
}

export const SubsidyPrintPackageDialog: React.FC<
  SubsidyPrintPackageDialogProps
> = ({ isOpen, onClose, report, selectedTrips, totals }) => {
  const packageRef = useRef<HTMLDivElement>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingZip, setIsExportingZip] = useState(false);

  const isExactZero = Math.abs(totals.finalBalance) < 0.01;

  // Групиране на външните разходи и фактури по категории (МТО, Заплати, Наем, Режийни, Други)
  const categoriesOrder: SubsidyExternalCategory[] = [
    "mto",
    "salary",
    "rent",
    "utility",
    "other",
  ];
  const groupedExpenses = categoriesOrder
    .map((cat) => {
      const items = (report.externalExpenses || []).filter(
        (e) => e.category === cat
      );
      const sum = items.reduce((s, i) => s + (Number(i.amountEUR) || 0), 0);
      return { category: cat, label: SUBSIDY_CATEGORY_LABELS[cat], items, sum };
    })
    .filter((g) => g.items.length > 0);

  // Суми по пера от командировките
  const tripsBreakdown = selectedTrips.reduce(
    (acc, t) => ({
      perDiem: acc.perDiem + t.perDiemTotal,
      accom: acc.accom + t.accomTotal,
      fuel: acc.fuel + t.fuelTotal,
      entry: acc.entry + t.entryTotal + t.otherTotal,
    }),
    { perDiem: 0, accom: 0, fuel: 0, entry: 0 }
  );

  // Всички прикачени документи/фактури (от външни разходи + от командировки)
  const allAttachments: Array<{
    section: string;
    label: string;
    docNum?: string;
    url: string;
    name?: string;
  }> = [];

  (report.externalExpenses || []).forEach((e: SubsidyExpenseItem) => {
    if (e.attachmentUrl) {
      const kindLabel =
        e.documentKind === "payment_order" ? "Платежно нареждане" : "Фактура";
      allAttachments.push({
        section: `${kindLabel} · ${SUBSIDY_CATEGORY_LABELS[e.category]}`,
        label: e.description,
        docNum: e.documentNumber,
        url: e.attachmentUrl,
        name: e.attachmentName,
      });
    }
  });

  selectedTrips.forEach((t) => {
    (t.expenses || []).forEach((ex) => {
      if (ex.attachmentUrl) {
        allAttachments.push({
          section: `Командировка № ${t.orderNumber}`,
          label: `${t.title} — ${ex.expenseType === "accommodation" ? "Нощувка" : ex.expenseType === "fuel" ? "Гориво" : "Разход"}`,
          docNum: ex.documentNumber,
          url: ex.attachmentUrl,
          name: ex.attachmentName,
        });
      }
    });
  });

  const handlePrint = () => {
    if (!packageRef.current) return;
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Браузърът блокира прозореца за печат.");
      return;
    }

    const content = packageRef.current.innerHTML;
    printWindow.document.write(`
      <html>
        <head>
          <title>Пълен пакет — ${report.title}</title>
          <style>
            @page { size: A4 portrait; margin: 14mm; }
            body { font-family: 'Segoe UI', Arial, sans-serif; color: #111827; font-size: 11px; line-height: 1.45; }
            table { width: 100%; border-collapse: collapse; margin: 8px 0 14px; }
            th, td { border: 1px solid #9ca3af; padding: 5px 7px; font-size: 10px; text-align: left; }
            th { background-color: #f3f4f6; font-weight: 700; }
            .text-right { text-align: right; }
            .page-break { page-break-before: always; }
            .no-print { display: none !important; }
            img { max-width: 100%; max-height: 220mm; object-fit: contain; margin-top: 8px; border: 1px solid #d1d5db; }
          </style>
        </head>
        <body>${content}</body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 300);
  };

  const handleExportPdf = async () => {
    if (!packageRef.current) return;
    setIsExportingPdf(true);
    try {
      await generatePdfFromElement(
        packageRef.current,
        `Palen_paket_${report.year}_subsidia.pdf`,
        "portrait"
      );
      toast.success("Пълният PDF пакет е генериран успешно!");
    } catch (err) {
      console.error(err);
      toast.error("Грешка при генерирането на PDF пакета.");
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadZip = async () => {
    if (allAttachments.length === 0) {
      toast.info("Няма прикачени файлове (фактури или платежни) за сваляне.");
      return;
    }
    setIsExportingZip(true);
    try {
      const zip = new JSZip();
      let added = 0;
      for (let i = 0; i < allAttachments.length; i++) {
        const att = allAttachments[i];
        let fetchUrl = att.url;
        const idx = fetchUrl.indexOf("/api/upload");
        if (idx !== -1) fetchUrl = fetchUrl.slice(idx);

        const res = await fetch(fetchUrl);
        if (!res.ok) continue;
        const blob = await res.blob();
        const rawName = att.name || `document_${i + 1}.pdf`;
        const safeName = rawName.replace(/[<>:"/\\|?*]/g, "_");
        const prefix = String(i + 1).padStart(2, "0");
        const folder = att.section.startsWith("Командировка")
          ? "02_Komandirovki_Fakturi"
          : "01_Fakturi_i_Platezhni";
        zip.file(`${folder}/${prefix}_${safeName}`, blob);
        added++;
      }

      if (added === 0) {
        toast.error("Не можаха да се изтеглят прикачените файлове.");
        return;
      }

      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Paket_dokumenti_${report.year}_subsidia.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Свалени са ${added} файла (фактури и платежни) в ZIP!`);
    } catch (err) {
      console.error("ZIP export error:", err);
      toast.error("Грешка при създаването на ZIP пакета.");
    } finally {
      setIsExportingZip(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[92vh] w-[calc(100%-1.25rem)] sm:max-w-5xl flex-col gap-0 overflow-hidden rounded-2xl p-0">
        <DialogHeader className="shrink-0 border-b border-zinc-100 bg-zinc-50/90 px-5 py-4 dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base font-bold">
                {isExactZero && (
                  <CheckCircle2 className="size-4.5 text-emerald-600" />
                )}
                Пълен пакет документи за отчитане на субсидия
              </DialogTitle>
              <DialogDescription className="text-xs">
                {report.title} ({report.grantor}) · {report.year} г. · Салдо:{" "}
                <strong>{totals.finalBalance.toFixed(2)} €</strong>
              </DialogDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={handlePrint}
                className="h-9 gap-1.5 bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Printer className="size-3.5" />
                Принтирай целия пакет
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isExportingPdf}
                onClick={handleExportPdf}
                className="h-9 gap-1.5 text-xs"
              >
                {isExportingPdf ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <FileDown className="size-3.5" />
                )}
                Свали PDF
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isExportingZip}
                onClick={handleDownloadZip}
                className="h-9 gap-1.5 text-xs"
              >
                {isExportingZip ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <FileArchive className="size-3.5" />
                )}
                Свали фактури + платежни (.ZIP)
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto bg-zinc-100/70 p-4 sm:p-6 dark:bg-zinc-950">
          <div
            ref={packageRef}
            className="mx-auto max-w-4xl rounded-xl border border-zinc-200 bg-white p-6 sm:p-8 text-zinc-900 shadow-xs text-xs leading-relaxed"
          >
            {/* Заглавие */}
            <div className="border-b-2 border-zinc-800 pb-4 mb-5 text-center">
              <p className="text-[10px] uppercase tracking-widest text-zinc-500">
                СНЦ „Бадминтон клуб Гълъбово“
              </p>
              <h1 className="mt-1 text-lg font-bold uppercase tracking-wide">
                ПЪЛЕН ФИНАНСОВ ОТЧЕТ И ПАКЕТ ДОКУМЕНТИ ПО СУБСИДИЯ
              </h1>
              <p className="mt-1 text-sm font-semibold">{report.title}</p>
              <p className="text-xs text-zinc-600">
                Финансиращ орган: {report.grantor} · Отчетна година:{" "}
                {report.year} г.
              </p>
            </div>

            {/* Обобщена рекапитулация */}
            <h2 className="text-xs font-bold uppercase mb-2">
              Обобщена рекапитулация на усвоените средства
            </h2>
            <table className="w-full border-collapse border border-zinc-400 mb-5 text-[11px]">
              <thead>
                <tr className="bg-zinc-100">
                  <th className="border border-zinc-400 p-2 text-left">
                    Разходно перо / Точка
                  </th>
                  <th className="border border-zinc-400 p-2 text-right">
                    Брой документи
                  </th>
                  <th className="border border-zinc-400 p-2 text-right">
                    Сума (EUR)
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-zinc-400 p-2 font-semibold">
                    Общо получена субсидия
                  </td>
                  <td className="border border-zinc-400 p-2 text-right">—</td>
                  <td className="border border-zinc-400 p-2 text-right font-bold">
                    {totals.subsidy.toFixed(2)} €
                  </td>
                </tr>
                {groupedExpenses.map((g) => (
                  <tr key={g.category}>
                    <td className="border border-zinc-400 p-2">
                      Преки разходи — {g.label}
                    </td>
                    <td className="border border-zinc-400 p-2 text-right">
                      {g.items.length}
                    </td>
                    <td className="border border-zinc-400 p-2 text-right">
                      {g.sum.toFixed(2)} €
                    </td>
                  </tr>
                ))}
                <tr>
                  <td className="border border-zinc-400 p-2">
                    Състезателни командировки (общо: Дневни{" "}
                    {tripsBreakdown.perDiem.toFixed(2)} € · Нощувки{" "}
                    {tripsBreakdown.accom.toFixed(2)} € · Гориво{" "}
                    {tripsBreakdown.fuel.toFixed(2)} € · Такси/др.{" "}
                    {tripsBreakdown.entry.toFixed(2)} €)
                  </td>
                  <td className="border border-zinc-400 p-2 text-right">
                    {selectedTrips.length}
                  </td>
                  <td className="border border-zinc-400 p-2 text-right">
                    {totals.tripsSum.toFixed(2)} €
                  </td>
                </tr>
                <tr className="bg-zinc-100 font-bold">
                  <td className="border border-zinc-400 p-2">
                    Общо отчетени разходи
                  </td>
                  <td className="border border-zinc-400 p-2 text-right">
                    {(report.externalExpenses?.length || 0) +
                      selectedTrips.length}
                  </td>
                  <td className="border border-zinc-400 p-2 text-right">
                    {(totals.external + totals.tripsSum).toFixed(2)} €
                  </td>
                </tr>
                <tr className="bg-emerald-50 font-bold">
                  <td className="border border-zinc-400 p-2">
                    Крайно салдо (остатък от субсидията)
                  </td>
                  <td className="border border-zinc-400 p-2 text-right">—</td>
                  <td className="border border-zinc-400 p-2 text-right">
                    {totals.finalBalance.toFixed(2)} €
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Раздел I: Преки разходи и фактури по категории */}
            {groupedExpenses.length > 0 && (
              <div className="mb-6">
                <h2 className="text-xs font-bold uppercase border-b border-zinc-300 pb-1 mb-3">
                  I. Опис на фактури и преки разходи по категории
                </h2>
                {groupedExpenses.map((g) => (
                  <div key={g.category} className="mb-4">
                    <h3 className="text-[11px] font-bold mb-1">
                      Категория: {g.label} (Общо: {g.sum.toFixed(2)} €)
                    </h3>
                    <table className="w-full border-collapse border border-zinc-400 text-[10px]">
                      <thead>
                        <tr className="bg-zinc-100">
                          <th className="border border-zinc-400 p-1.5 text-left">
                            №
                          </th>
                          <th className="border border-zinc-400 p-1.5 text-left">
                            Описание / Доставчик
                          </th>
                          <th className="border border-zinc-400 p-1.5 text-left">
                            Документ №
                          </th>
                          <th className="border border-zinc-400 p-1.5 text-left">
                            Дата
                          </th>
                          <th className="border border-zinc-400 p-1.5 text-right">
                            Сума (€)
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.items.map((item, idx) => (
                          <tr key={item.id}>
                            <td className="border border-zinc-400 p-1.5">
                              {idx + 1}
                            </td>
                            <td className="border border-zinc-400 p-1.5">
                              {item.documentKind === "payment_order"
                                ? "[Платежно] "
                                : ""}
                              {item.subsidyPoint
                                ? `${item.subsidyPoint} — `
                                : ""}
                              {item.description}
                            </td>
                            <td className="border border-zinc-400 p-1.5">
                              {item.documentNumber || "—"}
                            </td>
                            <td className="border border-zinc-400 p-1.5">
                              {item.documentDate
                                ? item.documentDate.split("T")[0]
                                : "—"}
                            </td>
                            <td className="border border-zinc-400 p-1.5 text-right font-semibold">
                              {Number(item.amountEUR).toFixed(2)} €
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}

            {/* Раздел II: Пълен опис на включените командировки и документите към тях */}
            {selectedTrips.length > 0 && (
              <div className="mb-6">
                <h2 className="text-xs font-bold uppercase border-b border-zinc-300 pb-1 mb-3">
                  II. Пълен опис на включените командировки и отчетни документи
                </h2>
                <table className="w-full border-collapse border border-zinc-400 text-[10px] mb-4">
                  <thead>
                    <tr className="bg-zinc-100">
                      <th className="border border-zinc-400 p-1.5 text-left">
                        №
                      </th>
                      <th className="border border-zinc-400 p-1.5 text-left">
                        Период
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
                    {selectedTrips.map((t) => (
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

                <div className="space-y-2">
                  {selectedTrips.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-lg border border-zinc-300 p-2.5 text-[10px]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                        <span>
                          {t.title} ({t.destination}) — {t.totalEUR.toFixed(2)}{" "}
                          €
                        </span>
                        <Link
                          href={`/accounting/trips/${t.id}`}
                          target="_blank"
                          className="no-print inline-flex items-center gap-1 text-indigo-700 underline font-medium"
                        >
                          <span>Отвори документите</span>
                          <ExternalLink className="size-3" />
                        </Link>
                      </div>
                      <p className="mt-1 text-zinc-600">
                        Документи: Протокол УС № {t.protocolNumber || "—"} ·
                        Решение УС № {t.decisionNumber || "—"} · Нареждане №{" "}
                        {t.orderNumber} · Ведомост № {t.statementNumber || "—"}{" "}
                        {t.fuelTotal > 0
                          ? `· Пътен лист № ${t.fuelNumber || "—"}`
                          : ""}{" "}
                        · Доклад № {t.reportNumber || "—"}
                      </p>
                      {t.expenses && t.expenses.length > 0 && (
                        <ul className="mt-1 list-disc pl-4 text-zinc-700">
                          {t.expenses.map((ex, i) => (
                            <li key={i}>
                              {ex.expenseType === "accommodation"
                                ? "Фактура за нощувка"
                                : ex.expenseType === "fuel"
                                  ? "Фактура/Бон за гориво"
                                  : "Разход"}
                              {ex.documentNumber
                                ? ` № ${ex.documentNumber}`
                                : ""}
                              {ex.supplierName ? ` (${ex.supplierName})` : ""}
                              {ex.attachmentUrl && (
                                <a
                                  href={ex.attachmentUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="no-print ml-1.5 text-indigo-700 underline"
                                >
                                  [Отвори файл]
                                </a>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Раздел III: Приложени фактури и документи */}
            {allAttachments.length > 0 && (
              <div className="mb-6">
                <h2 className="text-xs font-bold uppercase border-b border-zinc-300 pb-1 mb-3">
                  III. Опис на прикачените първични документи (фактури и бонове)
                </h2>
                <ul className="list-disc pl-5 space-y-1 text-[10px] mb-4">
                  {allAttachments.map((att, idx) => (
                    <li key={idx}>
                      <strong>[{att.section}]</strong> {att.label}
                      {att.docNum ? ` — Док. № ${att.docNum}` : ""}{" "}
                      <a
                        href={att.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="no-print text-indigo-700 underline ml-1"
                      >
                        [Отвори / Принтирай]
                      </a>
                    </li>
                  ))}
                </ul>

                {/* Директно вграждане на сканирани снимки на фактури за печат */}
                {allAttachments
                  .filter((att) => isImageAttachment(att.url, att.name))
                  .map((att, idx) => (
                    <div
                      key={`img_${idx}`}
                      className="page-break border border-zinc-300 p-3 rounded-lg mb-4"
                    >
                      <p className="text-[11px] font-bold mb-1">
                        Приложение {idx + 1}: [{att.section}] {att.label}
                        {att.docNum ? ` (№ ${att.docNum})` : ""}
                      </p>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={att.url}
                        alt={att.label}
                        className="max-h-140 w-auto mx-auto object-contain"
                      />
                    </div>
                  ))}
              </div>
            )}

            <div className="mt-8 flex justify-end text-xs">
              <div className="text-right">
                <p className="font-semibold">Изготвил:</p>
                <div className="h-8" />
                <p>Председател / Счетоводител, БК „Гълъбово“</p>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
