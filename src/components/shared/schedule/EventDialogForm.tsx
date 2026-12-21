"use client";

import { format } from "date-fns";
import {
  AlignLeft,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Link2,
  Loader2,
  MapPin,
  Trophy,
} from "lucide-react";
import React, { useEffect, useId, useState } from "react";

import {
  DocumentAttachmentType,
  DocumentViewerDialog,
} from "@/components/schedule/DocumentViewerDialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { getSiteConfig } from "@/config/sites";
import { useAuth } from "@/context/auth-context";
import { cn } from "@/lib/utils";
import { uploadFile } from "@/services/storage-service";
import { ScheduleEventType } from "@/types";

import { EventAttachmentSection } from "./EventAttachmentSection";

// ── Shared constants ──────────────────────────────────────────────────────────

const eventTypeTranslations: Record<ScheduleEventType, string> = {
  training: "Тренировка",
  competition: "Състезание",
  camp: "Лагер",
  event: "Събитие",
  other: "Друго",
};

export const getDefaultStartTime = () => {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
};

export const getDefaultEndTime = (startTime: string) => {
  const parsed = new Date(startTime);
  if (Number.isNaN(parsed.getTime())) return "";
  return format(
    new Date(parsed.getTime() + 60 * 60 * 1000),
    "yyyy-MM-dd'T'HH:mm"
  );
};

export const toLocalISOString = (
  dateString: string | undefined | null
): string => {
  if (!dateString) return "";
  try {
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return "";
    return format(date, "yyyy-MM-dd'T'HH:mm");
  } catch {
    return "";
  }
};

export const detectFileType = (
  fileName: string,
  mimeType?: string
): DocumentAttachmentType => {
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  if (ext === "pdf" || mimeType === "application/pdf") return "pdf";
  if (
    ["doc", "docx", "rtf", "odt", "txt"].includes(ext) ||
    mimeType?.includes("word") ||
    mimeType?.includes("rtf")
  )
    return "word";
  if (
    ["xls", "xlsx", "csv"].includes(ext) ||
    mimeType?.includes("excel") ||
    mimeType?.includes("spreadsheet")
  ) {
    return "excel";
  }
  return "other";
};

// ── Shared EventDialogForm ────────────────────────────────────────────────────

interface EventDialogFormProps {
  isOpen: boolean;
  onClose: () => void;
  /** Dialog title shown in the header */
  dialogTitle: string;
  /** Label for the submit button on step 3 */
  submitLabel: string;
  /** Initial values — provide for edit mode, omit for create */
  initialValues?: {
    title?: string;
    startDate?: string;
    endDate?: string;
    type?: ScheduleEventType;
    location?: string;
    description?: string;
    tournamentUrl?: string | null;
    attachmentUrl?: string | null;
    attachmentName?: string | null;
    attachmentType?: DocumentAttachmentType | null;
  };
  /** Called on final submit */
  onSubmit: (data: {
    title: string;
    startDate: string;
    endDate: string;
    type: ScheduleEventType;
    location: string;
    description: string;
    tournamentUrl?: string | null;
    attachmentUrl?: string | null;
    attachmentName?: string | null;
    attachmentType?: DocumentAttachmentType | null;
  }) => Promise<void>;
  /** Unique prefix for form field IDs to avoid collisions when both dialogs coexist */
  idPrefix?: string;
}

export const EventDialogForm: React.FC<EventDialogFormProps> = ({
  isOpen,
  onClose,
  dialogTitle,
  submitLabel,
  initialValues,
  onSubmit,
  idPrefix = "event",
}) => {
  const { idToken } = useAuth();
  const defaultStart = getDefaultStartTime();

  const [step, setStep] = useState(1);
  const [title, setTitle] = useState(initialValues?.title ?? "");
  const [startDate, setStartDate] = useState(
    initialValues?.startDate ?? defaultStart
  );
  const [endDate, setEndDate] = useState(
    initialValues?.endDate ?? getDefaultEndTime(defaultStart)
  );
  const [type, setType] = useState<ScheduleEventType>(
    initialValues?.type ?? "training"
  );
  const [location, setLocation] = useState(initialValues?.location ?? "");
  const [description, setDescription] = useState(
    initialValues?.description ?? ""
  );
  const [tournamentUrl, setTournamentUrl] = useState(
    initialValues?.tournamentUrl ?? ""
  );
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(
    initialValues?.attachmentUrl ?? null
  );
  const [attachmentName, setAttachmentName] = useState<string | null>(
    initialValues?.attachmentName ?? null
  );
  const [attachmentType, setAttachmentType] =
    useState<DocumentAttachmentType | null>(
      initialValues?.attachmentType ?? null
    );
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const descriptionId = useId();

  // Sync state when initial values change (e.g. editing a different event)
  useEffect(() => {
    if (isOpen && initialValues) {
      setStep(1);
      setTitle(initialValues.title ?? "");
      setStartDate(initialValues.startDate ?? defaultStart);
      setEndDate(initialValues.endDate ?? getDefaultEndTime(defaultStart));
      setType(initialValues.type ?? "training");
      setLocation(initialValues.location ?? "");
      setDescription(initialValues.description ?? "");
      setTournamentUrl(initialValues.tournamentUrl ?? "");
      setAttachmentUrl(initialValues.attachmentUrl ?? null);
      setAttachmentName(initialValues.attachmentName ?? null);
      setAttachmentType(initialValues.attachmentType ?? null);
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleClose = () => {
    if (isSubmitting || isUploadingAttachment) return;
    setStep(1);
    setError(null);
    onClose();
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 800 * 1024) {
      setError(
        "Файлът е по-голям от 800KB. За по-големи документи използвайте опцията 'Постави външен линк' (Google Drive, OneDrive и др.)."
      );
      return;
    }

    setIsUploadingAttachment(true);
    setError(null);
    try {
      const detected = detectFileType(file.name, file.type);
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `sites/${getSiteConfig().id}/events/attachments/${Date.now()}_${safeName}`;

      const uploadedUrl = await uploadFile(storagePath, file, idToken);
      setAttachmentUrl(uploadedUrl);
      setAttachmentName(file.name);
      setAttachmentType(detected);
    } catch (err: unknown) {
      console.error("Upload failed", err);
      setError(
        err instanceof Error ? err.message : "Грешка при качване на файла."
      );
    } finally {
      setIsUploadingAttachment(false);
      e.target.value = "";
    }
  };

  const handleRemoveAttachment = () => {
    setAttachmentUrl(null);
    setAttachmentName(null);
    setAttachmentType(null);
  };

  const handleApplyManualLink = (url: string, name: string) => {
    if (!url.trim()) {
      setError("Моля, въведете линк към документа.");
      return;
    }
    const detected = detectFileType(url);
    setAttachmentUrl(url.trim());
    setAttachmentName(name.trim() || "Наредба за състезанието");
    setAttachmentType(detected);
    setError(null);
  };

  const validateStep = (currentStep: number) => {
    if (currentStep === 1) {
      if (!title || !type || !location) {
        setError("Моля, въведете име, тип и място.");
        return false;
      }
    }
    if (currentStep === 2) {
      if (!startDate || !endDate) {
        setError("Моля, въведете начало и край.");
        return false;
      }
      if (startDate >= endDate) {
        setError("Началото трябва да е преди края.");
        return false;
      }
    }
    setError(null);
    return true;
  };

  const handleNextStep = () => {
    if (validateStep(step)) setStep((prev) => prev + 1);
  };

  const handlePrevStep = () => {
    setError(null);
    setStep((prev) => prev - 1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    const target = e.target as HTMLElement;
    if (
      e.key === "Enter" &&
      !e.nativeEvent.isComposing &&
      target.tagName !== "TEXTAREA" &&
      target.tagName !== "BUTTON"
    ) {
      e.preventDefault();
      if (step < 3) handleNextStep();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      handleNextStep();
      return;
    }
    if (!validateStep(3)) return;
    if (!title || !startDate || !endDate || !type || !location) {
      setError("Моля, попълнете всички задължителни полета.");
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmit({
        title,
        startDate,
        endDate,
        type,
        location,
        description,
        tournamentUrl: tournamentUrl.trim() || null,
        attachmentUrl: attachmentUrl || null,
        attachmentName: attachmentName || null,
        attachmentType: attachmentType || null,
      });
      handleClose();
    } catch (err) {
      setError("Възникна грешка. Моля опитайте отново.");
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const formId = `${idPrefix}-form`;

  return (
    <>
      <Dialog open={isOpen} onOpenChange={handleClose}>
        <DialogContent
          className="flex max-h-[90dvh] sm:max-h-[85vh] w-[calc(100%-1.25rem)] sm:w-full sm:max-w-xl flex-col gap-0 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white p-0 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950 [&>button:last-child]:top-3.5 [&>button:last-child]:right-3.5"
          aria-describedby={descriptionId}
        >
          <div className="flex h-full flex-col overflow-hidden min-h-0">
            {/* Header */}
            <div className="z-10 shrink-0 border-b border-zinc-100 bg-zinc-50/50 px-4 py-3 sm:px-5 sm:py-3.5 dark:border-zinc-800 dark:bg-zinc-900/40">
              <DialogHeader>
                <DialogTitle className="flex items-center justify-between text-lg sm:text-xl font-bold tracking-tight text-zinc-950 dark:text-white">
                  <span>{dialogTitle}</span>
                  <span className="rounded-full bg-zinc-200/60 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-600 sm:text-xs dark:bg-zinc-800 dark:text-zinc-400">
                    Стъпка {step} от 3
                  </span>
                </DialogTitle>
                <DialogDescription
                  id={descriptionId}
                  className="mt-1 text-xs text-zinc-500"
                >
                  {step === 1 && "Основна информация за събитието."}
                  {step === 2 && "Кога ще се проведе?"}
                  {step === 3 && "Допълнителни детайли (по желание)."}
                </DialogDescription>
              </DialogHeader>

              {/* Progress Bar */}
              <div className="mt-3 sm:mt-4 flex gap-2">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className={cn(
                      "h-1.5 flex-1 rounded-full transition-all duration-500 ease-out",
                      i === step
                        ? "bg-zinc-950 dark:bg-white"
                        : i < step
                          ? "bg-zinc-950/30 dark:bg-white/30"
                          : "bg-zinc-200 dark:bg-zinc-800"
                    )}
                  />
                ))}
              </div>
            </div>

            {/* Form body */}
            <div className="custom-scrollbar relative flex-1 overflow-y-auto overscroll-contain min-h-0">
              <form
                id={formId}
                onSubmit={handleSubmit}
                onKeyDown={handleKeyDown}
                className="space-y-3.5 p-3.5 sm:p-4.5"
              >
                {/* STEP 1: Basic Info */}
                <div
                  className={cn(
                    "space-y-3.5 transition-all duration-500",
                    step === 1 ? "block opacity-100" : "hidden opacity-0"
                  )}
                >
                  <div className="space-y-2">
                    <label
                      htmlFor={`${idPrefix}-type`}
                      className="ml-1 flex items-center gap-2 text-[10px] font-medium tracking-[0.2em] text-zinc-400 uppercase"
                    >
                      <MapPin className="size-3" /> Тип на събитието
                    </label>
                    <Select
                      onValueChange={(value: ScheduleEventType) =>
                        setType(value)
                      }
                      value={type}
                    >
                      <SelectTrigger
                        id={`${idPrefix}-type`}
                        className="h-12 rounded-2xl border-zinc-100 bg-zinc-50/50 px-4 font-light shadow-none dark:border-zinc-800 dark:bg-zinc-900/50"
                      >
                        <SelectValue placeholder="Изберете тип" />
                      </SelectTrigger>
                      <SelectContent className="rounded-2xl border-zinc-100 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
                        {Object.entries(eventTypeTranslations).map(
                          ([key, value]) => (
                            <SelectItem
                              key={key}
                              value={key as ScheduleEventType}
                              className="cursor-pointer rounded-xl py-3"
                            >
                              {value}
                            </SelectItem>
                          )
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor={`${idPrefix}-title`}
                      className="ml-1 text-[10px] font-medium tracking-[0.2em] text-zinc-400 uppercase"
                    >
                      Име на събитието / Група
                    </label>
                    <Input
                      id={`${idPrefix}-title`}
                      name="title"
                      placeholder="Например: Тренировка - Напреднали"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="h-12 rounded-2xl border-zinc-100 bg-zinc-50/50 px-4 font-light shadow-none focus:ring-zinc-950 dark:border-zinc-800 dark:bg-zinc-900/50"
                      autoFocus={step === 1}
                    />
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor={`${idPrefix}-location`}
                      className="ml-1 text-[10px] font-medium tracking-[0.2em] text-zinc-400 uppercase"
                    >
                      Място / Корт
                    </label>
                    <Input
                      id={`${idPrefix}-location`}
                      name="location"
                      placeholder="Например: Спортна зала 'Енергетик'"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="h-12 rounded-2xl border-zinc-100 bg-zinc-50/50 px-4 font-light shadow-none dark:border-zinc-800 dark:bg-zinc-900/50"
                    />
                  </div>
                </div>

                {/* STEP 2: Time Range */}
                <div
                  className={cn(
                    "space-y-5 transition-all duration-500",
                    step === 2 ? "block opacity-100" : "hidden opacity-0"
                  )}
                >
                  <div className="space-y-2">
                    <label
                      htmlFor={`${idPrefix}-startDate`}
                      className="ml-1 flex items-center gap-2 text-[10px] font-medium tracking-[0.2em] text-zinc-400 uppercase"
                    >
                      <Calendar className="size-3" /> Начало
                    </label>
                    <Input
                      id={`${idPrefix}-startDate`}
                      name="startDate"
                      type="datetime-local"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="h-12 rounded-2xl border-zinc-100 bg-zinc-50/50 px-4 font-light shadow-none dark:border-zinc-800 dark:bg-zinc-900/50"
                      autoFocus={step === 2}
                    />
                  </div>
                  <div className="space-y-2">
                    <label
                      htmlFor={`${idPrefix}-endDate`}
                      className="ml-1 flex items-center gap-2 text-[10px] font-medium tracking-[0.2em] text-zinc-400 uppercase"
                    >
                      <Calendar className="size-3" /> Край
                    </label>
                    <Input
                      id={`${idPrefix}-endDate`}
                      name="endDate"
                      type="datetime-local"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="h-12 rounded-2xl border-zinc-100 bg-zinc-50/50 px-4 font-light shadow-none dark:border-zinc-800 dark:bg-zinc-900/50"
                    />
                  </div>
                </div>

                {/* STEP 3: Additional details */}
                <div
                  className={cn(
                    "space-y-5 transition-all duration-500",
                    step === 3 ? "block opacity-100" : "hidden opacity-0"
                  )}
                >
                  {type === "competition" && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                      <div className="flex items-center gap-2 font-medium">
                        <Trophy className="size-4 text-amber-600 dark:text-amber-400" />
                        <span>Състезание / Турнир</span>
                      </div>
                      <p className="mt-1 text-[11px] text-amber-800/80 dark:text-amber-300/70">
                        Можете да въведете линк към турнира или схемата (напр.
                        /tournaments/... или външен уеб адрес). Линкът ще бъде
                        активен и кликаем в графика.
                      </p>
                    </div>
                  )}

                  <div className="space-y-2">
                    <label
                      htmlFor={`${idPrefix}-tournamentUrl`}
                      className="ml-1 flex items-center gap-2 text-[10px] font-medium tracking-[0.2em] text-zinc-400 uppercase"
                    >
                      <Link2 className="size-3" /> Линк към турнира /
                      състезанието (по желание)
                    </label>
                    <Input
                      id={`${idPrefix}-tournamentUrl`}
                      name="tournamentUrl"
                      type="url"
                      placeholder="https://... или /tournaments/..."
                      value={tournamentUrl}
                      onChange={(e) => setTournamentUrl(e.target.value)}
                      className="h-12 rounded-2xl border-zinc-100 bg-zinc-50/50 px-4 font-light shadow-none dark:border-zinc-800 dark:bg-zinc-900/50"
                    />
                    <p className="ml-1 text-[11px] text-zinc-400">
                      Кликаем линк, водещ към страницата на турнира или схемата.
                    </p>
                  </div>

                  {/* Document attachment */}
                  <EventAttachmentSection
                    idPrefix={idPrefix}
                    attachmentUrl={attachmentUrl}
                    attachmentName={attachmentName}
                    attachmentType={attachmentType}
                    isUploadingAttachment={isUploadingAttachment}
                    onFileUpload={handleFileUpload}
                    onRemoveAttachment={handleRemoveAttachment}
                    onOpenPreview={() => setIsPreviewModalOpen(true)}
                    onApplyManualLink={handleApplyManualLink}
                  />

                  <div className="space-y-2">
                    <label
                      htmlFor={`${idPrefix}-description`}
                      className="ml-1 flex items-center gap-2 text-[10px] font-medium tracking-[0.2em] text-zinc-400 uppercase"
                    >
                      <AlignLeft className="size-3" /> Описание и бележки (по
                      желание)
                    </label>
                    <Textarea
                      id={`${idPrefix}-description`}
                      name="description"
                      placeholder="Допълнителни бележки, треньори, подробности или линкове..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="min-h-30 resize-none rounded-2xl border-zinc-100 bg-zinc-50/50 p-4 font-light shadow-none focus:ring-zinc-950 dark:border-zinc-800 dark:bg-zinc-900/50"
                      autoFocus={step === 3 && !tournamentUrl}
                    />
                    <p className="ml-1 text-[11px] text-zinc-400">
                      Ако напишете уеб линк в текста, той също автоматично ще
                      стане кликаем в списъка.
                    </p>
                  </div>
                </div>

                {error && (
                  <div className="rounded-xl border border-rose-100 bg-rose-50 p-3 dark:border-rose-900 dark:bg-rose-950/30">
                    <p className="flex items-center justify-center gap-2 text-center text-[11px] font-medium tracking-widest text-rose-500 uppercase">
                      <span className="size-1.5 animate-pulse rounded-full bg-rose-500" />
                      {error}
                    </p>
                  </div>
                )}
              </form>
            </div>

            {/* Footer */}
            <div className="z-10 shrink-0 border-t border-zinc-100 bg-zinc-50/80 px-4 py-2.5 sm:px-5 sm:py-3 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex w-full items-center justify-between">
                {step > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={handlePrevStep}
                    disabled={isSubmitting}
                    className="flex h-9 sm:h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-medium tracking-wide uppercase transition-all hover:bg-muted"
                  >
                    <ArrowLeft className="size-3.5" /> Назад
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={handleClose}
                    disabled={isSubmitting}
                    className="h-9 sm:h-10 rounded-xl px-4 text-xs font-medium tracking-wide text-zinc-500 uppercase transition-all hover:text-zinc-950 dark:hover:text-white"
                  >
                    Отказ
                  </Button>
                )}

                {step < 3 ? (
                  <Button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      handleNextStep();
                    }}
                    className="flex h-9 sm:h-10 items-center gap-1.5 rounded-xl bg-zinc-950 px-5 text-xs font-medium tracking-wide text-white uppercase shadow-md transition-all hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                  >
                    Напред <ArrowRight className="size-3.5" />
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    form={formId}
                    disabled={isSubmitting}
                    className="h-9 sm:h-10 rounded-xl bg-zinc-950 px-6 text-xs font-medium tracking-wide text-white uppercase shadow-md transition-all hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="mr-2 size-3.5 animate-spin" />{" "}
                        Запазване...
                      </>
                    ) : (
                      submitLabel
                    )}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {attachmentUrl && (
        <DocumentViewerDialog
          isOpen={isPreviewModalOpen}
          onClose={() => setIsPreviewModalOpen(false)}
          documentUrl={attachmentUrl}
          documentName={attachmentName || "Документ"}
          documentType={attachmentType}
        />
      )}
    </>
  );
};
