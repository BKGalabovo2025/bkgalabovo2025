"use client";

import { CalendarClock, Download, Eye, Loader2, Pencil } from "lucide-react";
import Link from "next/link";
import React, { useEffect, useState } from "react";
import { toast } from "sonner";

import { BusinessTripPdfTemplates } from "@/components/business-trips/BusinessTripPdfTemplates";
import { useTripDetails } from "@/components/business-trips/details/TripDetailsContext";
import { TripReportDialog } from "@/components/business-trips/TripReportDialog";
import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
import { getTripStandingsRowsAction } from "@/lib/actions/standings-report";
import {
  calculateTripEarlyReturnCorrection,
  calculateTripExpensesSummary,
} from "@/lib/business-trip-calc";
import {
  getTripCorrectionProtocolNumber,
  getTripReportNumber,
} from "@/lib/business-trip-numbers";
import { formatDateShort } from "@/lib/date-utils";
import type { StandingsRow } from "@/types/standings-report.types";

export function TripReportView() {
  const {
    trip,
    event,
    expenses,
    membersDict,
    refreshData,
    isLocked,
    activeDialog,
    openDialog,
    closeDialog,
  } = useTripDetails();
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingWord, setGeneratingWord] = useState<
    "report" | "correction" | null
  >(null);
  const [standingsRows, setStandingsRows] = useState<StandingsRow[]>([]);
  const isBusy = isGenerating || Boolean(generatingWord);

  useEffect(() => {
    if (!trip?.id) return;
    const year = Number(String(trip.startDate || "").slice(0, 4)) || 2026;
    getTripStandingsRowsAction({
      siteId: trip.siteId || "bkgalabovo",
      year,
      tripId: trip.id,
      eventId: trip.eventId,
      tournamentTitle: trip.title,
    }).then((res) => {
      if (res.success && Array.isArray(res.rows)) {
        setStandingsRows(res.rows);
      }
    });
  }, [trip?.id, trip?.siteId, trip?.startDate, trip?.eventId, trip?.title]);

  const summary = calculateTripExpensesSummary(trip, expenses);
  const earlyCorrection = calculateTripEarlyReturnCorrection(trip);

  const handlePrintOrDownloadCorrection = (
    action: "download" | "preview" = "download"
  ) => {
    setIsGenerating(true);
    setTimeout(() => {
      const el = document.getElementById("pdf-correction-protocol-template");
      if (el) {
        import("@/lib/html-to-pdf").then((m) => {
          const promise =
            action === "preview"
              ? m.previewPdfFromElement(el, "portrait")
              : m.generatePdfFromElement(
                  el,
                  `Протокол_корекция_${trip.title}`,
                  "portrait"
                );
          promise
            .then(() => {
              if (action === "download") {
                toast.success("Протоколът за корекция е генериран успешно.");
              }
            })
            .catch((e) => {
              console.error(e);
              toast.error("Грешка при генериране на протокола за корекция.");
            })
            .finally(() => {
              setIsGenerating(false);
            });
        });
      } else {
        setIsGenerating(false);
        toast.error("Шаблонът на протокола за корекция не бе намерен.");
      }
    }, 150);
  };

  const handlePrintOrDownload = (
    action: "download" | "preview" = "download"
  ) => {
    setIsGenerating(true);
    setTimeout(() => {
      const el = document.getElementById("pdf-report-template");
      if (el) {
        import("@/lib/html-to-pdf").then((m) => {
          const promise =
            action === "preview"
              ? m.previewPdfFromElement(el, "portrait")
              : m.generatePdfFromElement(
                  el,
                  `Доклад_Командировка_${trip.title}`,
                  "portrait"
                );

          promise
            .then(() => {
              if (action === "download") {
                toast.success("Докладът е генериран успешно.");
                if (trip.id) {
                  import("@/services/business-trip-service").then((svc) => {
                    svc.businessTripService
                      .updateTrip(trip.id!, {
                        reportDownloadedAt: new Date().toISOString(),
                      })
                      .then(refreshData)
                      .catch(console.error);
                  });
                }
              }
            })
            .catch((e) => {
              console.error(e);
              toast.error("Грешка при генериране на доклада.");
            })
            .finally(() => {
              setIsGenerating(false);
            });
        });
      } else {
        setIsGenerating(false);
        toast.error("Шаблонът на доклада не бе намерен.");
      }
    }, 150);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
            Финансов & спортно-технически доклад
          </h2>
          <p className="text-xs text-muted-foreground">
            Обобщен отчет за постигнати резултати и разходвани средства
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={isLocked}
            onClick={() => openDialog("statement")}
            className="rounded-xl border-amber-300 bg-amber-50/70 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200"
            title={
              isLocked
                ? "Командировката е заключена. Отключете я за корекции."
                : "Отчетете реалните дни, нощувки и ранно прибиране (обновява Доклада, Констативния протокол и окончателната Ведомост)"
            }
          >
            <CalendarClock className="mr-1.5 size-3.5" />
            Реални дни / нощувки
          </Button>

          <Button
            variant="outline"
            size="sm"
            disabled={isLocked}
            onClick={() => openDialog("report")}
            className="rounded-xl border-zinc-200 text-xs font-semibold dark:border-zinc-800"
            title={
              isLocked
                ? "Командировката е заключена. Отключете я за корекции."
                : "Редактирай текста на доклада, резултати и класирания"
            }
          >
            <Pencil className="mr-1.5 size-3.5 text-zinc-600 dark:text-zinc-400" />
            Редактирай доклад
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => handlePrintOrDownload("preview")}
            disabled={isBusy}
            className="rounded-xl border-zinc-200 text-xs font-semibold dark:border-zinc-800"
            title="Преглед в нов прозорец за печат"
          >
            <Eye className="mr-1.5 size-3.5 text-blue-600 dark:text-blue-400" />
            Преглед
          </Button>

          <Button
            onClick={() => handlePrintOrDownload("download")}
            disabled={isBusy}
            className="rounded-xl bg-blue-600 text-xs font-bold text-white hover:bg-blue-700"
          >
            {isGenerating ? (
              <Loader2 className="mr-1.5 size-3.5 animate-spin" />
            ) : (
              <Download className="mr-1.5 size-3.5" />
            )}
            Изтегли Доклад (PDF)
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const el = document.getElementById("pdf-report-template");
              if (!el) return toast.error("Шаблонът не бе намерен.");
              setGeneratingWord("report");
              import("@/lib/html-to-word")
                .then((m) =>
                  m.generateWordFromElement(
                    el,
                    `Доклад_Отчет_${getTripReportNumber(trip)}_${trip.title}`,
                    "portrait"
                  )
                )
                .catch(() => toast.error("Грешка при генериране на Word."))
                .finally(() => setGeneratingWord(null));
            }}
            disabled={isBusy}
            className="rounded-xl border-blue-200 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300"
          >
            {generatingWord === "report" ? (
              <Loader2 className="mr-1.5 size-3.5 animate-spin" />
            ) : (
              <Download className="mr-1.5 size-3.5" />
            )}
            Доклад (Word)
          </Button>

          {earlyCorrection.hasCorrection && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handlePrintOrDownloadCorrection("download")}
                disabled={isBusy}
                className="rounded-xl border-amber-300 bg-amber-50/70 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200"
                title="Изтегли Констативен протокол за предсрочно приключване и корекция"
              >
                <Download className="mr-1.5 size-3.5" />
                Протокол корекция (PDF)
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const el = document.getElementById(
                    "pdf-correction-protocol-template"
                  );
                  if (!el) return toast.error("Шаблонът не бе намерен.");
                  setGeneratingWord("correction");
                  import("@/lib/html-to-word")
                    .then((m) =>
                      m.generateWordFromElement(
                        el,
                        `Протокол_Корекция_${getTripCorrectionProtocolNumber(trip)}_${trip.title}`,
                        "portrait"
                      )
                    )
                    .catch(() => toast.error("Грешка при генериране на Word."))
                    .finally(() => setGeneratingWord(null));
                }}
                disabled={isBusy}
                className="rounded-xl border-amber-300 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-amber-700/60 dark:text-blue-300"
              >
                {generatingWord === "correction" ? (
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                ) : (
                  <Download className="mr-1.5 size-3.5" />
                )}
                Протокол корекция (Word)
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <BentoCard className="space-y-4 rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-none dark:border-zinc-800 dark:bg-zinc-950">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-white">
            Финансово обобщение
          </h3>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between border-b border-zinc-100 py-1.5 dark:border-zinc-800">
              <span className="text-muted-foreground">
                Общо разходи за командировката:
              </span>
              <span className="font-bold text-zinc-900 dark:text-white">
                <Link
                  href={`/accounting/trips/${trip.id}/expenses`}
                  title="Към детайлните разходи"
                  className="hover:underline hover:text-blue-600 dark:hover:text-blue-400"
                >
                  €{summary.totalEstimatedCostEUR.toFixed(2)} (
                  {summary.totalEstimatedCostBGN.toFixed(2)} лв.)
                </Link>
              </span>
            </div>
            {summary.calcPerDiemEUR > 0 && (
              <div className="flex justify-between border-b border-zinc-100 py-1.5 dark:border-zinc-800">
                <span className="text-muted-foreground">
                  В т.ч. ведомост дневни пари:
                </span>
                <span className="font-bold text-zinc-900 dark:text-white">
                  €{summary.calcPerDiemEUR.toFixed(2)} (
                  {summary.calcPerDiemBGN.toFixed(2)} лв.)
                </span>
              </div>
            )}
            {!summary.hasFuelReceipts && summary.effectiveFuelEUR > 0 && (
              <div className="flex justify-between border-b border-zinc-100 py-1.5 dark:border-zinc-800">
                <span className="text-muted-foreground">
                  В т.ч. гориво по норма:
                </span>
                <span className="font-bold text-zinc-900 dark:text-white">
                  €{summary.effectiveFuelEUR.toFixed(2)} (
                  {summary.effectiveFuelBGN.toFixed(2)} лв.)
                </span>
              </div>
            )}
            {summary.invoicedPlusFuelEUR > 0 && (
              <div className="flex justify-between border-b border-zinc-100 py-1.5 dark:border-zinc-800">
                <span className="text-muted-foreground">
                  В т.ч. фактурирани разходи (+ гориво):
                </span>
                <span className="font-bold text-zinc-900 dark:text-white">
                  €{summary.invoicedPlusFuelEUR.toFixed(2)} (
                  {summary.invoicedPlusFuelBGN.toFixed(2)} лв.)
                </span>
              </div>
            )}
            <div className="flex justify-between border-b border-zinc-100 py-1.5 dark:border-zinc-800">
              <span className="text-muted-foreground">Брой фактури:</span>
              <span className="font-medium text-zinc-900 dark:text-white">
                <Link
                  href={`/accounting/trips/${trip.id}/expenses`}
                  title="Към детайлните разходи"
                  className="hover:underline hover:text-blue-600 dark:hover:text-blue-400"
                >
                  {expenses.length} бр.
                </Link>
              </span>
            </div>
            <div className="flex justify-between border-b border-zinc-100 py-1.5 dark:border-zinc-800">
              <span className="text-muted-foreground">Статус на отчитане:</span>
              <span
                className={`font-semibold ${
                  trip.status === "completed"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-amber-600 dark:text-amber-400"
                }`}
              >
                {trip.status === "completed"
                  ? "Окончателно отчетена"
                  : "В процес на отчитане"}
              </span>
            </div>
          </div>
        </BentoCard>

        <BentoCard className="space-y-4 rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-none dark:border-zinc-800 dark:bg-zinc-950">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-white">
            Параметри на пътуването
          </h3>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between border-b border-zinc-100 py-1.5 dark:border-zinc-800">
              <span className="text-muted-foreground">Място:</span>
              <span className="font-semibold text-zinc-900 dark:text-white">
                {trip.destination}
              </span>
            </div>
            <div className="flex justify-between border-b border-zinc-100 py-1.5 dark:border-zinc-800">
              <span className="text-muted-foreground">Период:</span>
              <span className="text-zinc-700 dark:text-zinc-300">
                {formatDateShort(trip.startDate)} –{" "}
                {formatDateShort(trip.endDate)}
              </span>
            </div>
            <div className="flex justify-between border-b border-zinc-100 py-1.5 dark:border-zinc-800">
              <span className="text-muted-foreground">Участници:</span>
              <span className="text-zinc-700 dark:text-zinc-300">
                <Link
                  href={`/accounting/trips/${trip.id}/athletes`}
                  title="Към списъка със състезатели"
                  className="hover:underline hover:text-blue-600 dark:hover:text-blue-400"
                >
                  {trip.participantsIds?.length || 0} състезатели
                </Link>
              </span>
            </div>
          </div>
        </BentoCard>
      </div>

      {/* PDF template (positioned off-screen for clean capture) */}
      <BusinessTripPdfTemplates
        trip={trip}
        event={event || undefined}
        membersDict={membersDict}
        expenses={expenses}
        standingsRows={standingsRows}
      />

      {!isLocked && activeDialog === "report" && (
        <TripReportDialog
          open={true}
          onOpenChange={(open) => {
            if (!open) closeDialog();
          }}
          trip={trip}
          event={event}
          expenses={expenses}
          membersDict={membersDict}
          onRefresh={refreshData}
          onSuccess={() => {
            closeDialog();
            refreshData();
          }}
        />
      )}
    </div>
  );
}
