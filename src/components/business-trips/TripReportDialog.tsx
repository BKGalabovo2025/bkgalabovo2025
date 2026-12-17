"use client";

import { format } from "date-fns";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  ImageIcon,
  Loader2,
  RotateCcw,
  Save,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { v4 as uuidv4 } from "uuid";

import {
  DocumentAttachmentType,
  DocumentViewerDialog,
} from "@/components/schedule/DocumentViewerDialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/auth-context";
import {
  addMissingAthletesFromProtocolAction,
  getTournamentResultsSummaryAction,
} from "@/lib/actions/business-trips";
import { getTripStandingsRowsAction } from "@/lib/actions/standings-report";
import {
  buildStaySectionText,
  generateDefaultReportText,
  updateReportTextResultsSection,
  updateReportTextStaySection,
} from "@/lib/business-trip-report";
import type { ProtocolVerificationReport } from "@/lib/protocol-athlete-matcher";
import { businessTripService } from "@/services/business-trip-service";
import {
  BusinessTrip,
  TripExpense,
  TripProtocolAttachment,
} from "@/types/business-trip.types";
import { ScheduleEvent } from "@/types/index";
import { Member } from "@/types/member.types";
import type { StandingsRow } from "@/types/standings-report.types";

export {
  buildStaySectionText,
  generateDefaultReportText,
  updateReportTextStaySection,
};

interface TripReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trip: BusinessTrip | null;
  membersDict: Record<string, Member>;
  expenses?: TripExpense[];
  event?: ScheduleEvent | null;
  onSuccess?: (savedReportText?: string) => void;
  onRefresh?: () => void;
}

export function TripReportDialog({
  open,
  onOpenChange,
  trip,
  membersDict,
  expenses = [],
  event,
  onSuccess,
  onRefresh,
}: TripReportDialogProps) {
  const { idToken } = useAuth();
  const [reportText, setReportText] = useState("");
  const [attachMatchProtocols, setAttachMatchProtocols] = useState(false);
  const [protocols, setProtocols] = useState<TripProtocolAttachment[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isImportingResults, setIsImportingResults] = useState(false);
  const [isVerifyingProtocols, setIsVerifyingProtocols] = useState(false);
  const [isSyncingMissing, setIsSyncingMissing] = useState(false);
  const [verificationReport, setVerificationReport] =
    useState<ProtocolVerificationReport | null>(null);
  const [standingsRows, setStandingsRows] = useState<StandingsRow[]>([]);
  const [viewerDoc, setViewerDoc] = useState<{
    url: string;
    name?: string;
    type?: DocumentAttachmentType;
    protocolId?: string;
  } | null>(null);
  const initializedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !trip) {
      initializedKeyRef.current = null;
      return;
    }
    const key = `${trip.id || "new"}`;
    if (initializedKeyRef.current === key) return;
    initializedKeyRef.current = key;

    const hasProtocols = Boolean(trip.attachMatchProtocols);
    setAttachMatchProtocols(hasProtocols);
    setProtocols(trip.matchProtocols || []);
    setVerificationReport(null);

    if (trip.reportText && trip.reportText.trim() !== "") {
      setReportText(trip.reportText);
    } else {
      setReportText(
        generateDefaultReportText(
          trip,
          membersDict,
          hasProtocols,
          expenses,
          event
        )
      );
    }

    if (trip.id) {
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
          if (
            res.rows.length > 0 &&
            (!trip.reportText || trip.reportText.trim() === "")
          ) {
            setReportText(
              generateDefaultReportText(
                trip,
                membersDict,
                hasProtocols,
                expenses,
                event,
                res.rows
              )
            );
          }
        }
      });
    }
  }, [open, trip, membersDict, expenses, event]);

  const handleToggleProtocols = (checked: boolean) => {
    setAttachMatchProtocols(checked);
    const filesListStr =
      protocols.length > 0 ? protocols.map((p) => p.name).join("; ") : "";
    const protocolItem = filesListStr
      ? `• Приложени: ${filesListStr};`
      : "• Официално класиране от съответното състезание;";

    if (checked) {
      if (!reportText.includes(protocolItem)) {
        if (reportText.includes("следните отчетни документи:")) {
          setReportText((prev) =>
            prev.replace(
              "следните отчетни документи:",
              `следните отчетни документи:\n${protocolItem}`
            )
          );
        } else if (reportText.includes("прилагат:")) {
          setReportText((prev) =>
            prev.replace("прилагат:", `прилагат:\n${protocolItem}`)
          );
        } else if (reportText.includes("Приложения:")) {
          setReportText((prev) =>
            prev.replace("Приложения:", `Приложения:\n${protocolItem}`)
          );
        } else if (reportText.includes("4. ЗАКЛЮЧЕНИЕ")) {
          setReportText((prev) =>
            prev.replace(
              "4. ЗАКЛЮЧЕНИЕ",
              `4. ЗАКЛЮЧЕНИЕ И ПРИЛОЖЕНИЯ\n(Приложени: ${filesListStr || "Официално класиране от съответното състезание"})\n`
            )
          );
        } else {
          setReportText((prev) => `${prev}\n\nПриложения:\n${protocolItem}`);
        }
      }
    } else {
      setReportText((prev) =>
        prev
          .replace(new RegExp(`\\n?•?\\s*Приложени:[^\\n\\)]+;?`, "g"), "")
          .replace(`\n${protocolItem}`, "")
          .replace(`${protocolItem}\n`, "")
          .replace(protocolItem, "")
      );
    }
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !trip?.id) return;
    setIsUploading(true);
    const fileCountLabel =
      files.length > 1 ? `${files.length} файла...` : "протокол...";
    const uploadToast = toast.loading(`Качване на ${fileCountLabel}`);
    try {
      const newProtocols: TripProtocolAttachment[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const url = await businessTripService.uploadTripProtocolDocument(
          trip.siteId,
          trip.id,
          file,
          idToken
        );
        newProtocols.push({
          id: uuidv4(),
          name: file.name,
          url,
          size: file.size,
          contentType: file.type,
          createdAt: new Date().toISOString(),
        });
      }

      const updated = [...protocols, ...newProtocols];
      setProtocols(updated);
      setAttachMatchProtocols(true);

      const filesListStr = updated.map((p) => p.name).join("; ");
      const newProtocolItem = `• Приложени: ${filesListStr};`;

      // Актуализираме текста на приложенията в отчета
      setReportText((prev) => {
        if (!prev) return prev;
        const oldPatterns = [
          /•\s*Официални съдийски протоколи от изиграните срещи на състезателите;?/g,
          /•\s*Официално класиране от съответното състезание:?[^;\n]*;?/g,
          /•\s*Официално класиране от съответното състезание;?/g,
          /\(Приложени:[^)\n]*\)/g,
          /•\s*Приложени:[^;\n]*;?/g,
        ];
        let next = prev;
        let replaced = false;
        for (const pat of oldPatterns) {
          if (pat.test(next)) {
            next = next.replace(pat, newProtocolItem);
            replaced = true;
            break;
          }
        }
        if (!replaced && !next.includes(filesListStr)) {
          if (next.includes("Приложения:")) {
            next = next.replace(
              "Приложения:",
              `Приложения:\n${newProtocolItem}`
            );
          } else if (next.includes("4. ЗАКЛЮЧЕНИЕ")) {
            next = next.replace(
              "4. ЗАКЛЮЧЕНИЕ",
              `4. ЗАКЛЮЧЕНИЕ И ПРИЛОЖЕНИЯ\n(Приложени: ${filesListStr})\n`
            );
          }
        }
        return next;
      });

      // Запазваме веднага в базата данни, за да не се загубят качените файлове
      await businessTripService.updateTrip(trip.id, {
        matchProtocols: updated,
        attachMatchProtocols: true,
      });

      toast.success("Протоколите бяха качени успешно!", { id: uploadToast });
      onRefresh?.();
      void handleVerifyProtocols(true);
    } catch (err) {
      console.error(err);
      toast.error("Грешка при качване на протокола.", { id: uploadToast });
    } finally {
      setIsUploading(false);
    }
  };

  const handleVerifyProtocols = async (silent = false) => {
    if (!trip?.id) return;
    setIsVerifyingProtocols(true);
    const loadingToast = silent
      ? null
      : toast.loading("Сверяване на имената от протоколите...");
    try {
      const res = await fetch("/api/ai/verify-trip-protocols", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ tripId: trip.id }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        report?: ProtocolVerificationReport;
        error?: string;
      };
      if (!res.ok || !json.success || !json.report) {
        throw new Error(json.error || "Неуспешна проверка на протоколите.");
      }
      setVerificationReport(json.report);
      if (json.report.missingInTripOrEvent.length > 0) {
        toast.warning(
          `Открити са ${json.report.missingInTripOrEvent.length} състезатели от протокола, които липсват в командировката или графика.`,
          loadingToast ? { id: loadingToast } : undefined
        );
      } else if (!silent) {
        toast.success(
          `Сверката завърши: ${json.report.matchedInBoth.length} състезатели са в пълен синхрон.`,
          loadingToast ? { id: loadingToast } : undefined
        );
      } else if (loadingToast) {
        toast.dismiss(loadingToast);
      }
    } catch (err) {
      console.error(err);
      if (!silent) {
        toast.error(
          err instanceof Error
            ? err.message
            : "Грешка при проверка на протоколите.",
          loadingToast ? { id: loadingToast } : undefined
        );
      }
    } finally {
      setIsVerifyingProtocols(false);
    }
  };

  const handleAddMissingFromProtocol = async (memberIds: string[]) => {
    if (!trip?.id || memberIds.length === 0) return;
    setIsSyncingMissing(true);
    try {
      const res = await addMissingAthletesFromProtocolAction(
        trip.id,
        memberIds
      );
      if (!res.success) {
        throw new Error(res.error || "Неуспешно добавяне.");
      }
      toast.success(
        "Липсващите състезатели са добавени в командировката и в графика!"
      );
      onRefresh?.();
      await handleVerifyProtocols(true);
    } catch (err) {
      console.error(err);
      toast.error(
        err instanceof Error
          ? err.message
          : "Грешка при добавяне на състезателите."
      );
    } finally {
      setIsSyncingMissing(false);
    }
  };

  const handleDeleteProtocol = async (protocolId: string) => {
    if (!trip?.id) return;
    const prevProtocols = protocols;
    const updated = protocols.filter((p) => p.id !== protocolId);
    setProtocols(updated);
    try {
      await businessTripService.updateTrip(trip.id, {
        matchProtocols: updated,
      });
      toast.success("Протоколът беше премахнат.");
      onRefresh?.();
    } catch (err) {
      console.error(err);
      setProtocols(prevProtocols);
      toast.error("Грешка при премахване на протокола.");
    }
  };

  const handlePreviewProtocol = (p: TripProtocolAttachment) => {
    const isPdf =
      p.url.toLowerCase().includes(".pdf") ||
      p.name.toLowerCase().endsWith(".pdf");
    const isImg =
      /\.(png|jpe?g|webp|gif|svg|bmp|avif)(\?.*)?$/i.test(p.url) ||
      /\.(png|jpe?g|webp|gif|svg|bmp|avif)$/i.test(p.name);
    const isWord =
      /\.(docx?|rtf|odt|txt)$/i.test(p.name) ||
      /\.(docx?|rtf|odt|txt)(\?.*)?$/i.test(p.url);
    const isExcel =
      /\.(xlsx?|csv)$/i.test(p.name) || /\.(xlsx?|csv)(\?.*)?$/i.test(p.url);
    let docType: DocumentAttachmentType | undefined;
    if (isPdf) {
      docType = "pdf";
    } else if (isWord) {
      docType = "word";
    } else if (isExcel) {
      docType = "excel";
    } else if (isImg) {
      docType = "image";
    }

    setViewerDoc({
      url: p.url,
      name: p.name,
      type: docType,
      protocolId: p.id,
    });
  };

  const handleDownloadProtocol = async (p: TripProtocolAttachment) => {
    if (!trip?.id) return;
    try {
      await businessTripService.logTripProtocolDownload(trip.id, p.id);
      const now = new Date().toISOString();
      setProtocols((prev) =>
        prev.map((item) =>
          item.id === p.id ? { ...item, downloadedAt: now } : item
        )
      );
      onRefresh?.();
    } catch {
      // non-critical
    }

    const a = document.createElement("a");
    a.href = p.url;
    a.download = p.name;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleResetToDefault = () => {
    if (!trip) return;
    setReportText(
      generateDefaultReportText(
        { ...trip, matchProtocols: protocols, attachMatchProtocols },
        membersDict,
        attachMatchProtocols,
        expenses,
        event,
        standingsRows
      )
    );
    toast.success("Възстановен е официалният стандартизиран текст на доклада.");
  };

  const handleInsertStandings = () => {
    if (!trip || standingsRows.length === 0) return;
    setReportText((prev) =>
      updateReportTextResultsSection(
        prev,
        { ...trip, matchProtocols: protocols, attachMatchProtocols },
        membersDict,
        standingsRows,
        expenses,
        event
      )
    );
    toast.success(
      `Вмъкнати са ${standingsRows.length} реални класирания в т. 2.`
    );
  };

  const handleSave = async () => {
    if (!trip?.id) return;
    setIsSaving(true);
    const trimmedText = reportText.trim();
    try {
      await businessTripService.updateTrip(trip.id, {
        reportText: trimmedText,
        attachMatchProtocols,
        matchProtocols: protocols,
      });
      toast.success("Докладът за извършената работа е записан успешно!");
      onSuccess?.(trimmedText);
      onOpenChange(false);
    } catch (err) {
      console.error(err);
      toast.error("Възникна грешка при записа на доклада.");
    } finally {
      setIsSaving(false);
    }
  };

  if (!trip) return null;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[92dvh] sm:max-h-[85vh] w-[calc(100%-1.25rem)] sm:w-full sm:max-w-2xl lg:max-w-3xl flex-col gap-0 overflow-hidden rounded-2xl sm:rounded-3xl border border-zinc-200/80 bg-white p-0 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950 [&>button:last-child]:top-3.5 [&>button:last-child]:right-3.5 sm:[&>button:last-child]:top-4 sm:[&>button:last-child]:right-4">
          {/* Fixed Sticky Header */}
          <div className="shrink-0 flex items-center justify-between border-b border-zinc-100 bg-zinc-50/50 px-4 py-3 sm:px-5 sm:py-3.5 dark:border-zinc-800 dark:bg-zinc-900/40">
            <div className="flex items-center gap-3 pr-8">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400">
                <FileText className="size-4" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="truncate text-base font-bold text-zinc-900 sm:text-lg dark:text-white">
                  Доклад за извършената работа (съгласно НКС)
                </DialogTitle>
                <DialogDescription className="truncate text-xs text-muted-foreground">
                  Писмен отчет за представяне в 3-дневен срок след завръщането
                </DialogDescription>
              </div>
            </div>
          </div>

          <div className="custom-scrollbar flex-1 overflow-y-auto overscroll-contain p-3.5 sm:p-4.5 space-y-3 min-h-0">
            {/* Checkbox за официални съдийски протоколи */}
            <div className="flex items-start gap-2.5 rounded-lg border border-indigo-100 bg-indigo-50/60 p-3 dark:border-indigo-950/60 dark:bg-indigo-950/20">
              <Checkbox
                id="attachProtocols"
                checked={attachMatchProtocols}
                onCheckedChange={(checked) =>
                  handleToggleProtocols(Boolean(checked))
                }
                className="mt-0.5"
              />
              <div className="space-y-0.5">
                <label
                  htmlFor="attachProtocols"
                  className="cursor-pointer text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  Прилагам официално класиране от съответното състезание.
                </label>
                <p className="text-[11px] text-muted-foreground">
                  Ако е отбелязано, класирането от турнира се описва автоматично
                  като приложение към Доклада за извършената работа.
                </p>
              </div>
            </div>

            {/* Секция за качване и преглед на класирането, когато чекбоксът е активен */}
            {attachMatchProtocols && (
              <div className="space-y-2.5 rounded-lg border border-indigo-200/80 bg-white p-3.5 shadow-xs dark:border-indigo-900/50 dark:bg-zinc-900">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h4 className="text-xs font-semibold text-foreground">
                      Прикачено официално класиране ({protocols.length})
                    </h4>
                    <p className="text-[11px] text-muted-foreground">
                      Качете PDF сканове или файлове с официалното класиране от
                      състезанието.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="file"
                      id="protocol-file-upload"
                      name="protocol-file-upload"
                      aria-label="Качване на съдийски протоколи"
                      accept="image/*,.pdf,.rtf,.xlsx,.xls,.csv,.txt"
                      multiple
                      className="hidden"
                      disabled={isUploading}
                      onChange={(e) => {
                        handleUploadFiles(e.target.files);
                        e.target.value = "";
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isUploading}
                      asChild
                      className="h-8 cursor-pointer gap-1.5 border-dashed border-indigo-300 text-xs font-medium text-indigo-700 hover:bg-indigo-50 dark:border-indigo-800 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                    >
                      <label htmlFor="protocol-file-upload">
                        {isUploading ? (
                          <>
                            <Loader2 className="size-3.5 animate-spin" />
                            <span>Качване...</span>
                          </>
                        ) : (
                          <>
                            <Upload className="size-3.5" />
                            <span>
                              Качи протокол (PDF / RTF / снимка / Excel)
                            </span>
                          </>
                        )}
                      </label>
                    </Button>

                    {protocols.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isVerifyingProtocols || isUploading}
                        onClick={() => handleVerifyProtocols(false)}
                        className="h-8 gap-1.5 border-emerald-300 bg-emerald-50/70 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300"
                      >
                        {isVerifyingProtocols ? (
                          <>
                            <Loader2 className="size-3.5 animate-spin" />
                            <span>Сверяване...</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="size-3.5" />
                            <span>Свери с командировката и графика</span>
                          </>
                        )}
                      </Button>
                    )}
                  </div>
                </div>

                {/* Списък с качени протоколи */}
                {protocols.length > 0 ? (
                  <div className="divide-y divide-zinc-100 rounded-md border border-zinc-200/70 bg-zinc-50/50 dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950/40">
                    {protocols.map((p) => {
                      const isPdf =
                        p.url.toLowerCase().includes(".pdf") ||
                        p.name.toLowerCase().endsWith(".pdf");
                      return (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {isPdf ? (
                              <FileText className="size-4 shrink-0 text-rose-500" />
                            ) : (
                              <ImageIcon className="size-4 shrink-0 text-purple-500" />
                            )}
                            <div className="min-w-0">
                              <p
                                className="truncate font-medium text-zinc-800 dark:text-zinc-200"
                                title={p.name}
                              >
                                {p.name}
                              </p>
                              <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                                {p.size && (
                                  <span>{(p.size / 1024).toFixed(0)} KB</span>
                                )}
                                {p.downloadedAt ? (
                                  <span
                                    className="font-medium text-emerald-600 dark:text-emerald-400"
                                    title={`Свалено на: ${format(new Date(p.downloadedAt), "dd.MM.yyyy HH:mm:ss")}`}
                                  >
                                    ↓ Свалено на:{" "}
                                    {format(
                                      new Date(p.downloadedAt),
                                      "dd.MM.yyyy HH:mm"
                                    )}
                                  </span>
                                ) : (
                                  <span className="text-zinc-400">
                                    Все още не е изтеглено
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            {/* Преглед */}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-7 text-zinc-500 hover:text-emerald-600"
                              title="Преглед на документа"
                              onClick={() => handlePreviewProtocol(p)}
                            >
                              <Eye className="size-3.5" />
                            </Button>

                            {/* Сваляне */}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-7 text-zinc-500 hover:text-indigo-600"
                              title="Изтегли документа"
                              onClick={() => handleDownloadProtocol(p)}
                            >
                              <Download className="size-3.5" />
                            </Button>

                            {/* Изтриване */}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-7 text-zinc-400 hover:text-rose-600"
                              title="Изтрий протокол"
                              onClick={() => handleDeleteProtocol(p.id)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-md border border-dashed border-zinc-200 py-3 text-center text-xs text-zinc-400 dark:border-zinc-800">
                    Няма качени протоколи. Натиснете „Качи протокол“, за да
                    прикачите PDF, снимка или Excel от турнира.
                  </div>
                )}

                {/* Панел за сверка на участниците от протокола */}
                {verificationReport && (
                  <div className="mt-2 space-y-2 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-900/50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        Сверка на участниците от протоколите (
                        {verificationReport.totalExtracted} открити от БК
                        Гълъбово)
                      </span>
                      {verificationReport.missingInTripOrEvent.length > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isSyncingMissing}
                          onClick={() =>
                            handleAddMissingFromProtocol(
                              verificationReport.missingInTripOrEvent.map(
                                (m) => m.memberId
                              )
                            )
                          }
                          className="h-7 gap-1 bg-amber-600 px-2.5 text-[11px] font-semibold text-white hover:bg-amber-700"
                        >
                          {isSyncingMissing ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <UserPlus className="size-3" />
                          )}
                          Добави всички липсващи (
                          {verificationReport.missingInTripOrEvent.length})
                        </Button>
                      )}
                    </div>

                    {verificationReport.missingInTripOrEvent.length > 0 ? (
                      <div className="space-y-1.5 rounded-md border border-amber-200 bg-amber-50/80 p-2.5 dark:border-amber-900/50 dark:bg-amber-950/30">
                        <p className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                          <AlertTriangle className="size-3.5 shrink-0" />
                          Липсват в командировката или графика:
                        </p>
                        <div className="space-y-1">
                          {verificationReport.missingInTripOrEvent.map((m) => (
                            <div
                              key={m.memberId}
                              className="flex flex-wrap items-center justify-between gap-2 rounded bg-white/80 px-2 py-1 dark:bg-zinc-950/60"
                            >
                              <div className="min-w-0">
                                <span className="font-semibold text-foreground">
                                  {m.memberName}
                                </span>{" "}
                                <span className="text-[11px] text-amber-800 dark:text-amber-300">
                                  (
                                  {[
                                    !m.inTrip && "липсва в командировката",
                                    !m.inEvent && "липсва в графика",
                                  ]
                                    .filter(Boolean)
                                    .join(" и ")}
                                  )
                                </span>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isSyncingMissing}
                                onClick={() =>
                                  handleAddMissingFromProtocol([m.memberId])
                                }
                                className="h-6 gap-1 border-amber-300 px-2 text-[11px] text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:text-amber-200"
                              >
                                <UserPlus className="size-3" />
                                Добави
                              </Button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      verificationReport.matchedInBoth.length > 0 && (
                        <p className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="size-3.5 shrink-0" />
                          Всички {verificationReport.matchedInBoth.length}{" "}
                          разпознати състезатели от БК Гълъбово присъстват и в
                          командировката, и в графика.
                        </p>
                      )
                    )}

                    {verificationReport.unmatchedFromProtocol.length > 0 && (
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
                        <span className="font-semibold">
                          Неразпознати в картотеката (от протокола):{" "}
                        </span>
                        {verificationReport.unmatchedFromProtocol
                          .map((u) => u.name)
                          .join(", ")}
                      </div>
                    )}

                    {verificationReport.missingFromProtocolMembers.length >
                      0 && (
                      <div className="text-[11px] text-muted-foreground">
                        <span className="font-semibold">
                          В командировката/графика, но не са открити в качените
                          файлове:{" "}
                        </span>
                        {verificationReport.missingFromProtocolMembers
                          .map((m) => m.memberName)
                          .join(", ")}
                      </div>
                    )}

                    {verificationReport.warnings.length > 0 && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-400">
                        {verificationReport.warnings.join(" • ")}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <label
                htmlFor="trip-report-text"
                className="font-medium text-zinc-700 dark:text-zinc-300"
              >
                Съдържание на доклада / спортния отчет:
              </label>
              <div className="flex items-center gap-1.5">
                {trip?.eventId && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isImportingResults}
                    onClick={async () => {
                      if (!trip?.eventId) return;
                      setIsImportingResults(true);
                      try {
                        const res = await getTournamentResultsSummaryAction(
                          trip.eventId,
                          trip.participantsIds || []
                        );
                        if (!res.success || !res.summary) {
                          toast.error(
                            res.error || "Няма данни за импорт от турнира."
                          );
                          return;
                        }
                        setReportText((prev) =>
                          prev.includes(res.summary!.trim())
                            ? prev
                            : `${prev.trimEnd()}\n${res.summary}`
                        );
                        toast.success(
                          "Резултатите от модул „Турнири“ са добавени в доклада."
                        );
                      } catch {
                        toast.error("Грешка при импортиране от Турнири.");
                      } finally {
                        setIsImportingResults(false);
                      }
                    }}
                    className="h-7 text-xs text-amber-600 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-300"
                  >
                    {isImportingResults ? (
                      <Loader2 className="mr-1 size-3.5 animate-spin" />
                    ) : (
                      <Trophy className="mr-1 size-3.5" />
                    )}
                    Импортирай от Турнири
                  </Button>
                )}
                {standingsRows.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleInsertStandings}
                    className="h-7 text-xs text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300"
                  >
                    <Trophy className="mr-1 size-3.5" />
                    Вмъкни класирания ({standingsRows.length})
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetToDefault}
                  className="h-7 text-xs text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
                >
                  <RotateCcw className="mr-1 size-3.5" />
                  Възстанови готов текст
                </Button>
              </div>
            </div>

            <Textarea
              id="trip-report-text"
              name="reportText"
              value={reportText}
              onChange={(e) => setReportText(e.target.value)}
              rows={10}
              className="font-sans text-xs leading-relaxed"
              placeholder="Въведете текст на доклада..."
            />

            <p className="text-[11px] text-muted-foreground">
              💡 <strong>Съвет:</strong> Ако състезателите са отпаднали на 2-рия
              ден и сте ползвали само 1 нощувка, опишете това в т. 3 за
              счетоводна обосновка на представената хотелска фактура.
            </p>
          </div>

          {/* Fixed Sticky Footer */}
          <div className="shrink-0 flex items-center justify-end gap-2 border-t border-zinc-100 bg-zinc-50/80 px-4 py-2.5 sm:px-5 sm:py-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <Button
              type="button"
              variant="ghost"
              className="h-9 rounded-xl px-4 text-xs font-bold text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
            >
              Отказ
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="h-9 rounded-xl bg-indigo-600 px-5 text-xs font-bold text-white shadow-sm transition-all hover:bg-indigo-700 dark:bg-indigo-600 dark:text-white dark:hover:bg-indigo-500"
            >
              {isSaving ? (
                <>
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                  Запазване...
                </>
              ) : (
                <>
                  <Save className="mr-1.5 size-3.5" />
                  Запази доклада
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Viewer диалог за визуализация и сваляне на съдийските протоколи */}
      {viewerDoc && (
        <DocumentViewerDialog
          isOpen={!!viewerDoc}
          onClose={() => setViewerDoc(null)}
          documentUrl={viewerDoc.url}
          documentName={viewerDoc.name || "Протокол"}
          documentType={viewerDoc.type}
          subtitle="Официален съдийски протокол от срещите"
          onDownload={async () => {
            if (trip?.id && viewerDoc.protocolId) {
              try {
                await businessTripService.logTripProtocolDownload(
                  trip.id,
                  viewerDoc.protocolId
                );
                const now = new Date().toISOString();
                setProtocols((prev) =>
                  prev.map((item) =>
                    item.id === viewerDoc.protocolId
                      ? { ...item, downloadedAt: now }
                      : item
                  )
                );
                onRefresh?.();
              } catch {
                // non-critical
              }
            }
          }}
        />
      )}
    </>
  );
}
