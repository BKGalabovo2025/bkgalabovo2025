"use client";

import { Wifi, WifiOff, Zap } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ShadowOfflineStatus } from "@/lib/shadow-training/shadow-offline-cache";
import { cn } from "@/lib/utils";

interface OfflineAudioDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  offlineStatus: ShadowOfflineStatus;
  isCachingAudio: boolean;
  cachingProgress: number;
  onPreloadAllAudio: () => void;
}

export function OfflineAudioDialog({
  open,
  onOpenChange,
  offlineStatus,
  isCachingAudio,
  cachingProgress,
  onPreloadAllAudio,
}: OfflineAudioDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
              <Wifi size={18} />
            </span>
            <div>
              <DialogTitle className="text-base font-black text-zinc-900 dark:text-white">
                Офлайн готовност за спортни зали
              </DialogTitle>
              <DialogDescription className="text-xs text-zinc-500 dark:text-zinc-400">
                Гарантирана работа дори при липса на Wi-Fi или слаб мобилен
                обхват в залата.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-3 pt-2 text-xs">
          <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">
              Интернет връзка в залата:
            </span>
            <span
              className={`inline-flex items-center gap-1 font-bold ${
                offlineStatus.isOnline
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-amber-600 dark:text-amber-400"
              }`}
            >
              {offlineStatus.isOnline ? (
                <>
                  <Wifi size={13} /> Онлайн (Свързан)
                </>
              ) : (
                <>
                  <WifiOff size={13} /> Офлайн (Без връзка)
                </>
              )}
            </span>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">
              Кеширани MP3 команди:
            </span>
            <span className="font-bold text-zinc-900 dark:text-white">
              {offlineStatus.cachedCount} / {offlineStatus.totalCount} файла
            </span>
          </div>

          {isCachingAudio && (
            <div className="space-y-1.5 rounded-xl border border-blue-500/30 bg-blue-500/10 p-3">
              <div className="flex items-center justify-between text-[11px] font-bold text-blue-700 dark:text-blue-300">
                <span>Изтегляне и запис в офлайн кеша...</span>
                <span>{cachingProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-blue-200 dark:bg-blue-950">
                <div
                  className={cn(
                    "h-full bg-blue-600 transition-all duration-300",
                    cachingProgress >= 100
                      ? "w-full"
                      : cachingProgress >= 75
                        ? "w-3/4"
                        : cachingProgress >= 50
                          ? "w-1/2"
                          : cachingProgress >= 25
                            ? "w-1/4"
                            : "w-2"
                  )}
                />
              </div>
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
            Когато всички 32 MP3 команди (зони, удари, почивки, сигнали) са
            кеширани, софтуерът може да се стартира и използва в спортна зала
            без нужда от интернет.
          </p>
        </div>

        <DialogFooter className="flex flex-col gap-2 pt-2 sm:flex-row sm:justify-between">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="h-9 rounded-xl border-zinc-200 text-xs font-bold dark:border-zinc-800"
          >
            Затвори
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={isCachingAudio}
            onClick={onPreloadAllAudio}
            className="h-9 rounded-xl bg-emerald-600 px-3 text-xs font-black text-white hover:bg-emerald-700"
          >
            <Zap size={14} className="mr-1.5" />
            {isCachingAudio ? "Кеширане..." : "Кеширай всички 32 звука сега"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
