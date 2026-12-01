"use client";

import { Download, Eye, Loader2, Pencil } from "lucide-react";
import React, { useState } from "react";
import { toast } from "sonner";

import { BusinessTripPdfTemplates } from "@/components/business-trips/BusinessTripPdfTemplates";
import { useTripDetails } from "@/components/business-trips/details/TripDetailsContext";
import { Badge } from "@/components/ui/badge";
import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
import { getTripOrderNumber } from "@/lib/business-trip-numbers";
import { formatDateShort } from "@/lib/date-utils";
import { businessTripService } from "@/services/business-trip-service";

export function TripOrderView() {
  const {
    trip,
    event,
    expenses,
    membersDict,
    isLocked,
    refreshData,
    openDialog,
  } = useTripDetails();
  const [isGenerating, setIsGenerating] = useState(false);
  const [isGeneratingWord, setIsGeneratingWord] = useState(false);
  const isBusy = isGenerating || isGeneratingWord;

  const num = getTripOrderNumber(trip);
  const isDailyCommute = trip.vehicle?.commuteMode === "daily_commute";

  const handlePrintOrDownload = (
    action: "download" | "preview" = "download"
  ) => {
    setIsGenerating(true);
    setTimeout(() => {
      const el = document.getElementById("pdf-order-template");
      if (el) {
        import("@/lib/html-to-pdf").then((m) => {
          const promise =
            action === "preview"
              ? m.previewPdfFromElement(el, "portrait")
              : m.generatePdfFromElement(
                  el,
                  `Заповед_${num}_${trip.title}`,
                  "portrait"
                );

          promise
            .then(() => {
              if (action === "download") {
                toast.success("Заповедта е генерирана успешно.");
                if (trip.id) {
                  businessTripService
                    .updateTrip(trip.id, {
                      orderDownloadedAt: new Date().toISOString(),
                    })
                    .then(refreshData)
                    .catch(console.error);
                }
              }
            })
            .catch((e) => {
              console.error(e);
              toast.error("Грешка при генериране на PDF документ.");
            })
            .finally(() => {
              setIsGenerating(false);
            });
        });
      } else {
        setIsGenerating(false);
        toast.error("Шаблонът не бе намерен.");
      }
    }, 150);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
            Заповед за командировка № {num}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Официален документ, издаден от Председателя на Бадминтон клуб
            Гълъбово
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={isLocked}
            onClick={() => openDialog("edit")}
            className="rounded-xl border-zinc-200 text-xs font-semibold dark:border-zinc-800"
            title={
              isLocked
                ? "Командировката е заключена. Отключете я за корекции."
                : "Редактирай параметри на нареждането"
            }
          >
            <Pencil className="mr-1.5 size-3.5 text-zinc-600 dark:text-zinc-400" />
            Редактирай нареждане
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => handlePrintOrDownload("preview")}
            disabled={isBusy}
            className="rounded-xl border-zinc-200 text-xs font-semibold dark:border-zinc-800"
            title="Преглед на заповедта в нов прозорец за печат"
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
            Изтегли Заповед (PDF)
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const el = document.getElementById("pdf-order-template");
              if (!el) return toast.error("Шаблонът не бе намерен.");
              setIsGeneratingWord(true);
              import("@/lib/html-to-word")
                .then((m) =>
                  m.generateWordFromElement(
                    el,
                    `Нареждане_${num}_${trip.title}`,
                    "portrait"
                  )
                )
                .catch(() => toast.error("Грешка при генериране на Word."))
                .finally(() => setIsGeneratingWord(false));
            }}
            disabled={isBusy}
            className="rounded-xl border-blue-200 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300"
          >
            {isGeneratingWord ? (
              <Loader2 className="mr-1.5 size-3.5 animate-spin" />
            ) : (
              <Download className="mr-1.5 size-3.5" />
            )}
            Word (.doc)
          </Button>
        </div>
      </div>

      <BentoCard className="rounded-2xl border border-zinc-200/80 bg-white p-6 shadow-none dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto max-w-2xl space-y-4 text-xs">
          <div className="border-b border-zinc-100 pb-4 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider text-[10px]">
                Клубен издател:
              </span>
              <p className="font-bold text-zinc-900 dark:text-white">
                Сдружение „Бадминтон клуб Гълъбово“
              </p>
            </div>
            <Badge
              variant="outline"
              className={
                isDailyCommute
                  ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                  : "border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
              }
            >
              <span aria-hidden="true">{isDailyCommute ? "🔄 " : "🏨 "}</span>
              {isDailyCommute
                ? "Ежедневно пътуване (без нощувка)"
                : "Еднократно пътуване (с престой)"}
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">
                Командировано лице:
              </span>
              <p className="font-bold text-zinc-900 dark:text-white">
                {trip.coachName || "—"}
              </p>
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">
                Длъжност:
              </span>
              <p className="font-bold text-zinc-900 dark:text-white">
                {trip.coachRole || "Треньор / Ръководител"}
              </p>
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">
                Дестинация:
              </span>
              <p className="font-bold text-zinc-900 dark:text-white">
                {trip.destination}
              </p>
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">Период:</span>
              <p className="font-bold text-zinc-900 dark:text-white">
                {formatDateShort(trip.startDate)} –{" "}
                {formatDateShort(trip.endDate)}
              </p>
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">
                Транспорт:
              </span>
              <p className="font-semibold text-zinc-900 dark:text-white">
                {trip.transportType === "fuel_only"
                  ? `Личен автомобил (${trip.vehicle?.brand || "—"}, ${trip.vehicle?.regNumber || "—"})`
                  : trip.transportType === "club_paid"
                    ? "Клубен транспорт"
                    : trip.transportType === "free"
                      ? "Безплатен (осигурен)"
                      : "Обществен транспорт"}
              </p>
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">
                Покрити разходи:
              </span>
              <p className="font-semibold text-zinc-900 dark:text-white">
                {trip.expensesCoverage === "transport_only" &&
                  "Само транспорт (гориво)"}
                {trip.expensesCoverage === "food_only" && "Само дневни пари"}
                {trip.expensesCoverage === "food_and_sleep" &&
                  "Дневни + Нощувки"}
                {trip.expensesCoverage === "transport_and_food" &&
                  "Транспорт + Дневни пари"}
                {(!trip.expensesCoverage ||
                  trip.expensesCoverage === "transport_food_sleep") &&
                  "Пълен пакет (Транспорт + Храна + Нощувки)"}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-100 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
            <span className="text-zinc-500 dark:text-zinc-400">
              Основание / Събитие:
            </span>
            <p className="font-semibold text-zinc-900 dark:text-white">
              {trip.title}
            </p>
            {trip.orderDownloadedAt && (
              <p className="mt-2 text-[10px] text-emerald-600 dark:text-emerald-400">
                ✓ Последно изтеглена:{" "}
                {new Date(trip.orderDownloadedAt).toLocaleString("bg-BG")}
              </p>
            )}
          </div>
        </div>
      </BentoCard>

      {/* PDF template (positioned off-screen for clean capture) */}
      <BusinessTripPdfTemplates
        trip={trip}
        event={event || undefined}
        membersDict={membersDict}
        expenses={expenses}
      />
    </div>
  );
}
