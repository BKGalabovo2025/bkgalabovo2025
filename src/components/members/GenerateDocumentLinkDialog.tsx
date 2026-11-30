"use client";

import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Link as LinkIcon,
  Loader2,
  Mail,
  RefreshCw,
} from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/auth-context";
import { createDocumentRequestAction } from "@/lib/actions/document-requests";
import { formatFullName } from "@/lib/utils";
import { DOCUMENT_TITLES, DocumentType } from "@/types/document-request.types";
import { Member } from "@/types/member.types";

interface GenerateDocumentLinkDialogProps {
  member: Member;
  documentType: DocumentType;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onGenerated?: () => void;
}

export function GenerateDocumentLinkDialog({
  member,
  documentType,
  open,
  onOpenChange,
  onGenerated,
}: GenerateDocumentLinkDialogProps) {
  const { idToken, getFreshToken } = useAuth();
  const [loading, setLoading] = useState(false);
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const memberName = formatFullName(member);
  const documentTitle = DOCUMENT_TITLES[documentType] || "Документ";

  // Use refs to prevent infinite re-render loops from callback prop changes
  const onGeneratedRef = useRef(onGenerated);
  useEffect(() => {
    onGeneratedRef.current = onGenerated;
  }, [onGenerated]);

  const hasGeneratedRef = useRef(false);
  const currentKey = `${member.id}-${documentType}`;
  const lastKeyRef = useRef<string>("");

  const generateLink = async () => {
    setLoading(true);
    setErrorMessage(null);

    try {
      const token = idToken || (await getFreshToken());
      if (!token) {
        setErrorMessage(
          "Грешка при оторизация. Моля, презаредете страницата или влезте отново."
        );
        setLoading(false);
        return;
      }

      const res = await createDocumentRequestAction({
        memberId: member.id,
        documentType,
        idToken: token,
      });

      if (res.success && res.data) {
        const origin =
          typeof window !== "undefined"
            ? window.location.origin
            : "https://bkgalabovo2025.vercel.app";
        const fullUrl = `${origin}/sign/${res.data.token}`;
        setGeneratedUrl(fullUrl);
        hasGeneratedRef.current = true;
        lastKeyRef.current = currentKey;

        // Notify parent safely without re-triggering this effect
        if (onGeneratedRef.current) {
          onGeneratedRef.current();
        }
      } else {
        setErrorMessage(res.error || "Грешка при генериране на линк.");
      }
    } catch (err) {
      console.error("Error generating link:", err);
      setErrorMessage("Възникна непредвидена грешка при създаване на линка.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) {
      setGeneratedUrl(null);
      setErrorMessage(null);
      setCopied(false);
      hasGeneratedRef.current = false;
      lastKeyRef.current = "";
      return;
    }

    // Only auto-generate once per open session or when documentType changes
    if (!hasGeneratedRef.current || lastKeyRef.current !== currentKey) {
      generateLink();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, member.id, documentType]);

  const handleCopy = async () => {
    if (!generatedUrl) return;
    try {
      await navigator.clipboard.writeText(generatedUrl);
      setCopied(true);
      toast.success("Линкът е копиран в клипборда!");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Неуспешно копиране. Моля, копирайте ръчно.");
    }
  };

  const shareText = `Здравейте! Изпращам Ви линк за онлайн попълване и подписване на „${documentTitle}” за ${memberName} в Бадминтон клуб Гълъбово: ${
    generatedUrl || ""
  }`;

  const handleCopyMessage = async () => {
    if (!shareText) return;
    try {
      await navigator.clipboard.writeText(shareText);
      toast.success("Съобщението с линк е копирано в клипборда!");
    } catch {
      toast.error("Неуспешно копиране.");
    }
  };

  const handleEmailShare = () => {
    if (!generatedUrl) return;
    const subject = encodeURIComponent(
      `Документ за подписване: ${documentTitle} - ${memberName}`
    );
    const body = encodeURIComponent(shareText);
    window.location.href = `mailto:${member.parentEmail || ""}?subject=${subject}&body=${body}`;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-2xl p-4 sm:p-5 bg-white dark:bg-zinc-950 dark:border-zinc-800">
        <DialogHeader className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="flex size-7.5 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
              <LinkIcon className="size-4" />
            </span>
            <DialogTitle className="text-base sm:text-lg font-bold text-zinc-950 dark:text-zinc-100">
              Линк за онлайн подписване
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-zinc-500 dark:text-zinc-400 pt-0.5">
            Изпратете този линк на родителя за попълване и подпис от телефон или
            компютър.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2.5 space-y-3">
          {/* Document & Member pill */}
          <div className="rounded-2xl border border-zinc-100 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/80 p-3.5 space-y-1.5 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-zinc-500 dark:text-zinc-400">
                Документ:
              </span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {documentTitle}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-zinc-500 dark:text-zinc-400">
                Състезател:
              </span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {memberName}
              </span>
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-8 space-y-3">
              <Loader2 className="size-8 animate-spin text-zinc-900 dark:text-zinc-100" />
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Генериране на сигурен криптографски токен...
              </p>
            </div>
          ) : errorMessage ? (
            <div className="rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-4 space-y-3 text-center">
              <div className="flex items-center justify-center gap-2 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                <AlertCircle className="size-4" />
                <span>{errorMessage}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={generateLink}
                className="rounded-xl border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-xs"
              >
                <RefreshCw className="size-3.5 mr-1.5" />
                Опитай отново
              </Button>
            </div>
          ) : generatedUrl ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/40 p-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                  ✓ Подпис на Председателя:
                </span>
                <span>
                  Документът е предварително заверен с официален ел. подпис на
                  клуба.
                </span>
              </div>

              {/* URL Input and Copy */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Линк за споделяне
                </label>
                <div className="flex gap-2">
                  <Input
                    readOnly
                    value={generatedUrl}
                    className="h-11 rounded-xl border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs font-mono select-all"
                  />
                  <Button
                    type="button"
                    onClick={handleCopy}
                    className="h-11 px-4 rounded-xl bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 shrink-0 hover:bg-zinc-800 dark:hover:bg-zinc-200"
                  >
                    {copied ? (
                      <Check className="size-4 text-emerald-400 dark:text-emerald-600" />
                    ) : (
                      <Copy className="size-4" />
                    )}
                  </Button>
                </div>
              </div>

              {/* Quick Share Buttons */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Бързо изпращане
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleCopyMessage}
                    className="h-11 rounded-xl border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 hover:text-blue-800 text-xs font-semibold gap-2"
                  >
                    <Copy className="size-4" />
                    Копирай текст
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleEmailShare}
                    className="h-11 rounded-xl border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 text-xs font-semibold gap-2"
                  >
                    <Mail className="size-4" />
                    Изпрати имейл
                  </Button>
                </div>
              </div>

              {/* Open in new tab & validity */}
              <div className="pt-2 flex justify-between items-center text-[11px] text-zinc-500 dark:text-zinc-400">
                <span>Валидност: 14 дни</span>
                <a
                  href={generatedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-zinc-900 dark:text-zinc-100 hover:underline"
                >
                  Отвори линка <ExternalLink className="size-3" />
                </a>
              </div>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
