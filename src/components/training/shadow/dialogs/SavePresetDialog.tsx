"use client";

import { BookmarkPlus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShadowSettings } from "@/hooks/useShadowTrainer";

interface SavePresetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: ShadowSettings;
  newPresetName: string;
  setNewPresetName: (val: string) => void;
  newPresetDescription: string;
  setNewPresetDescription: (val: string) => void;
  onSave: () => void;
}

export function SavePresetDialog({
  open,
  onOpenChange,
  settings,
  newPresetName,
  setNewPresetName,
  newPresetDescription,
  setNewPresetDescription,
  onSave,
}: SavePresetDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-2xl p-5">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-black">
            <BookmarkPlus className="size-5 text-blue-600" />
            Запазване на треньорски шаблон
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            Текущите параметри ({settings.sets} серии, {settings.workSec}s
            работа / {settings.restSec}s почивка, темпо {settings.paceSec}s,{" "}
            {settings.drillMode}) ще се запазят като готов шаблон с директен URL
            линк.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="preset-name" className="text-xs font-bold">
              Име на шаблона *
            </Label>
            <Input
              id="preset-name"
              placeholder="Напр. Специфична за двойки – предна и средна зона"
              value={newPresetName}
              onChange={(e) => setNewPresetName(e.target.value)}
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="preset-desc" className="text-xs font-bold">
              Кратко описание (по избор)
            </Label>
            <Input
              id="preset-desc"
              placeholder="Напр. Защита и мрежа с бърз ритъм..."
              value={newPresetDescription}
              onChange={(e) => setNewPresetDescription(e.target.value)}
              className="h-9 text-xs"
            />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            Отказ
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onSave}
            className="bg-blue-600 text-xs font-bold text-white hover:bg-blue-700"
          >
            Запази шаблона
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
