"use client";

import { Download, Eye, Loader2, Trash2, Trophy, Upload } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { v4 as uuidv4 } from "uuid";

import {
  DocumentAttachmentType,
  DocumentViewerDialog,
  getDocumentIcon,
  getDocumentTypeBadge,
} from "@/components/schedule/DocumentViewerDialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getSiteConfig } from "@/config/sites";
import { useAuth } from "@/context/auth-context";
import { syncEventStandingsToTripsAction } from "@/lib/actions/events";
import { uploadFile } from "@/services/storage-service";
import { EventStandingAttachment, ScheduleEvent } from "@/types";

export const detectStandingDocType = (
  fileName: string,
  mimeType?: string
): DocumentAttachmentType => {
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  if (ext === "pdf" || mimeType === "application/pdf") return "pdf";
  if (
    ["doc", "docx", "rtf", "odt", "txt"].includes(ext) ||
    mimeType?.includes("word") ||
    mimeType?.includes("rtf")
  ) {
    return "word";
  }
  if (
    ["xls", "xlsx", "csv"].includes(ext) ||
    mimeType?.includes("excel") ||
    mimeType?.includes("spreadsheet")
  ) {
    return "excel";
  }
  if (
    ["png", "jpg", "jpeg", "webp", "gif"].includes(ext) ||
    mimeType?.startsWith("image/")
  ) {
    return "image";
  }
  return "other";
};

interface EventStandingsDialogProps {
  isOpen: boolean;
  onClose: () => void;
  event: ScheduleEvent | null;
  onUpdateEvent: (
    eventId: string,
    eventData: Partial<ScheduleEvent>
  ) => Promise<void>;
}

export const EventStandingsDialog: React.FC<EventStandingsDialogProps> = ({
  isOpen,
  onClose,
  event,
  onUpdateEvent,
}) => {
  const { idToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<EventStandingAttachment[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<EventStandingAttachment | null>(
    null
  );

  useEffect(() => {
    if (event) {
      setItems(event.standingsAttachments || []);
    } else {
      setItems([]);
    }
  }, [event]);

  if (!event) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setIsUploading(true);
    try {
      const siteId = getSiteConfig().id;
      const uploaded: EventStandingAttachment[] = [];

      for (const file of files) {
        const rawExt = file.name.includes(".")
          ? file.name.split(".").pop()
          : "";
        const ext =
          (rawExt || "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase() || "bin";
        const storagePath = `sites/${siteId}/events/${event.id}/standings/${uuidv4()}.${ext}`;
        const url = await uploadFile(storagePath, file, idToken);

        uploaded.push({
          id: uuidv4(),
          name: file.name,
          url,
          size: file.size,
          contentType: file.type || undefined,
          createdAt: new Date().toISOString(),
        });
      }

      const nextList = [...items, ...uploaded];
      await onUpdateEvent(event.id, { standingsAttachments: nextList });
      if (idToken) {
        syncEventStandingsToTripsAction(idToken, event.id, nextList).catch(
          () => {}
        );
      }
      setItems(nextList);
      toast.success(
        uploaded.length === 1
          ? "Класирането е качено успешно."
          : `Качени са ${uploaded.length} файла с класирания/протоколи.`
      );
    } catch (err) {
      console.error("Error uploading standings:", err);
      toast.error("Грешка при качване на класирането.");
    } finally {
      setIsUploading(false);
      e.target.value = "";
    }
  };

  const handleDelete = async (attId: string) => {
    setDeletingId(attId);
    try {
      const nextList = items.filter((a) => a.id !== attId);
      await onUpdateEvent(event.id, { standingsAttachments: nextList });
      if (idToken) {
        syncEventStandingsToTripsAction(idToken, event.id, nextList).catch(
          () => {}
        );
      }
      setItems(nextList);
      toast.success("Файлът е премахнат.");
    } catch (err) {
      console.error("Error removing standing attachment:", err);
      toast.error("Грешка при премахване на файла.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="flex max-h-[90dvh] sm:max-h-[85vh] w-[calc(100%-1.25rem)] sm:w-full sm:max-w-lg flex-col gap-0 overflow-hidden rounded-2xl border border-zinc-200/80 bg-white p-0 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
          <DialogHeader className="shrink-0 border-b border-zinc-100 bg-zinc-50/80 px-5 py-4 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                <Trophy className="size-4.5" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                  Класиране и протоколи
                </DialogTitle>
                <DialogDescription className="truncate text-xs text-zinc-500">
                  {event.title}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            <div className="rounded-xl border border-dashed border-amber-300/80 bg-amber-50/40 p-4 text-center dark:border-amber-800/60 dark:bg-amber-950/20">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.rtf,.doc,.docx,.xls,.xlsx,.csv,.png,.jpg,.jpeg,.webp"
                onChange={handleFileChange}
                className="hidden"
                disabled={isUploading}
              />
              <p className="mb-3 text-xs text-zinc-600 dark:text-zinc-300">
                Качете официално класиране или съдийски протоколи (.rtf, .pdf,
                Word, Excel или снимки). Файловете се отчитат автоматично и в
                годишния отчет, дори без създадена командировка.
              </p>
              <Button
                type="button"
                variant="outline"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="h-9 gap-2 rounded-xl border-amber-300 bg-white px-4 text-xs font-semibold text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:bg-zinc-900 dark:text-amber-300 dark:hover:bg-amber-950/40"
              >
                {isUploading ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" />
                    <span>Качване...</span>
                  </>
                ) : (
                  <>
                    <Upload className="size-3.5" />
                    <span>Избери файлове с класиране</span>
                  </>
                )}
              </Button>
            </div>

            <div className="space-y-2">
              <h4 className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                Качени документи ({items.length})
              </h4>

              {items.length === 0 ? (
                <div className="rounded-xl border border-zinc-100 bg-zinc-50/60 px-4 py-6 text-center text-xs text-zinc-400 dark:border-zinc-800 dark:bg-zinc-900/40">
                  Все още няма качени класирания или протоколи за това
                  състезание.
                </div>
              ) : (
                <div className="space-y-2">
                  {items.map((item) => {
                    const docType = detectStandingDocType(
                      item.name,
                      item.contentType
                    );
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900/50"
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(item)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left font-medium text-zinc-800 hover:text-blue-600 dark:text-zinc-200 dark:hover:text-blue-400"
                        >
                          {getDocumentIcon(docType, "size-4 shrink-0")}
                          <span className="truncate">{item.name}</span>
                          <span className="shrink-0 rounded-md bg-zinc-200/70 px-1.5 py-0.5 text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                            {getDocumentTypeBadge(docType)}
                          </span>
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7 rounded-lg text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                            onClick={() => setPreviewDoc(item)}
                            title="Преглед"
                          >
                            <Eye className="size-3.5" />
                          </Button>
                          <a
                            href={item.url}
                            download={item.name}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex size-7 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                            title="Свали"
                          >
                            <Download className="size-3.5" />
                          </a>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            disabled={deletingId === item.id}
                            className="size-7 rounded-lg text-rose-500 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"
                            onClick={() => handleDelete(item.id)}
                            title="Премахни"
                          >
                            {deletingId === item.id ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="size-3.5" />
                            )}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="shrink-0 flex items-center justify-end border-t border-zinc-100 bg-zinc-50/80 px-5 py-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="h-9 rounded-xl px-4 text-xs font-semibold"
            >
              Затвори
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {previewDoc && (
        <DocumentViewerDialog
          isOpen={!!previewDoc}
          onClose={() => setPreviewDoc(null)}
          documentUrl={previewDoc.url}
          documentName={previewDoc.name}
          documentType={detectStandingDocType(
            previewDoc.name,
            previewDoc.contentType
          )}
        />
      )}
    </>
  );
};
