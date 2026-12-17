"use client";

import { Copy, FileText, Hash, Sparkles } from "lucide-react";
import React from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { exportProtocolToWord } from "@/lib/mms-export";
import type {
  MmsClubPassport,
  MmsLiveSystemContext,
  MmsProtocolDraft,
} from "@/types/mms.types";

interface MmsProtocolEditorProps {
  protocol: MmsProtocolDraft;
  passport: MmsClubPassport;
  liveContext: MmsLiveSystemContext;
  year: number;
  onChange: (next: MmsProtocolDraft) => void;
}

export function MmsProtocolEditor({
  protocol,
  passport,
  liveContext,
  year,
  onChange,
}: MmsProtocolEditorProps) {
  const applySuggestedNumbers = () => {
    onChange({
      ...protocol,
      protocolNumber: liveContext.nextProtocolNumberSuggestion,
      decisionNumber: liveContext.nextDecisionNumberSuggestion,
    });
    toast.success(
      `Приложени следващи свободни номера: ${liveContext.nextProtocolNumberSuggestion} / ${liveContext.nextDecisionNumberSuggestion}`
    );
  };

  const handleCopyText = async () => {
    const fullText = `П Р О Т О К О Л
№ ${protocol.protocolNumber || "..."} / ${protocol.protocolDate || "..."} г.
от заседание на Управителния съвет на ${passport.clubName}

Днес ${protocol.protocolDate || "..."} г. в ${protocol.location} с начален час ${protocol.startTime} часа се проведе заседание на Управителния съвет на ${passport.clubName}.
Заседанието бе открито и председателствано от Председателя на УС – ${protocol.chairperson}, а за протоколист беше избран ${protocol.secretary}.
В работата на Управителния съвет участваха ${protocol.membersPresent} от общо ${protocol.membersTotal} членове на управителния орган.
От броя на участниците се установи наличие на необходимия кворум за провеждане на заседанието.

ДНЕВЕН РЕД:
Точка 1.: ${protocol.agendaItem}

РЕШЕНИЕ № ${protocol.decisionNumber || "..."}:
${protocol.decisionText}`;
    await navigator.clipboard.writeText(fullText);
    toast.success("Протоколът и Решението са копирани.");
  };

  return (
    <BentoCard className="rounded-2xl border border-zinc-200/80 p-5 dark:border-zinc-800">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-zinc-100">
            <FileText className="size-4 text-indigo-600" />
            Протокол и Решение на УС (
            {protocol.purpose === "application"
              ? "Кандидатстване"
              : "Отчитане"}{" "}
            {year} г.)
          </h3>
          <p className="text-xs text-zinc-500">
            Заети номера в Командировки ({year} г.):{" "}
            {liveContext.usedProtocolNumbers.length > 0
              ? liveContext.usedProtocolNumbers.slice(-5).join(", ")
              : "няма"}{" "}
            · Следващ свободен:{" "}
            <span className="font-semibold text-indigo-600">
              {liveContext.nextProtocolNumberSuggestion} /{" "}
              {liveContext.nextDecisionNumberSuggestion}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={applySuggestedNumbers}
            className="gap-1.5 text-xs"
          >
            <Hash className="size-3.5 text-indigo-600" />
            Попълни следващ №
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopyText}
            className="gap-1.5 text-xs"
          >
            <Copy className="size-3.5" />
            Копирай
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => exportProtocolToWord(protocol, passport, year)}
            className="gap-1.5 text-xs"
          >
            <Sparkles className="size-3.5 text-blue-600" />
            Word (.doc)
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <Label htmlFor={`proto-num-${protocol.purpose}`} className="text-xs">
            № на Протокол
          </Label>
          <Input
            id={`proto-num-${protocol.purpose}`}
            name="protocolNumber"
            value={protocol.protocolNumber}
            onChange={(e) =>
              onChange({ ...protocol, protocolNumber: e.target.value })
            }
            placeholder={liveContext.nextProtocolNumberSuggestion}
            className="h-9 text-xs font-semibold"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`proto-date-${protocol.purpose}`} className="text-xs">
            Дата на заседанието
          </Label>
          <Input
            id={`proto-date-${protocol.purpose}`}
            name="protocolDate"
            type="date"
            value={protocol.protocolDate}
            onChange={(e) =>
              onChange({ ...protocol, protocolDate: e.target.value })
            }
            className="h-9 text-xs"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`proto-dec-${protocol.purpose}`} className="text-xs">
            № на Решение
          </Label>
          <Input
            id={`proto-dec-${protocol.purpose}`}
            name="decisionNumber"
            value={protocol.decisionNumber}
            onChange={(e) =>
              onChange({ ...protocol, decisionNumber: e.target.value })
            }
            placeholder={liveContext.nextDecisionNumberSuggestion}
            className="h-9 text-xs font-semibold"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`proto-time-${protocol.purpose}`} className="text-xs">
            Начален час
          </Label>
          <Input
            id={`proto-time-${protocol.purpose}`}
            name="startTime"
            value={protocol.startTime}
            onChange={(e) =>
              onChange({ ...protocol, startTime: e.target.value })
            }
            className="h-9 text-xs"
          />
        </div>

        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor={`proto-loc-${protocol.purpose}`} className="text-xs">
            Място на провеждане
          </Label>
          <Input
            id={`proto-loc-${protocol.purpose}`}
            name="location"
            value={protocol.location}
            onChange={(e) =>
              onChange({ ...protocol, location: e.target.value })
            }
            className="h-9 text-xs"
          />
        </div>
        <div className="space-y-1">
          <Label
            htmlFor={`proto-chair-${protocol.purpose}`}
            className="text-xs"
          >
            Председателстващ
          </Label>
          <Input
            id={`proto-chair-${protocol.purpose}`}
            name="chairperson"
            value={protocol.chairperson}
            onChange={(e) =>
              onChange({ ...protocol, chairperson: e.target.value })
            }
            className="h-9 text-xs"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`proto-sec-${protocol.purpose}`} className="text-xs">
            Протоколист
          </Label>
          <Input
            id={`proto-sec-${protocol.purpose}`}
            name="secretary"
            value={protocol.secretary}
            onChange={(e) =>
              onChange({ ...protocol, secretary: e.target.value })
            }
            className="h-9 text-xs"
          />
        </div>

        <div className="space-y-1 sm:col-span-2">
          <Label
            htmlFor={`proto-agenda-${protocol.purpose}`}
            className="text-xs"
          >
            Дневен ред (Точка 1)
          </Label>
          <Input
            id={`proto-agenda-${protocol.purpose}`}
            name="agendaItem"
            value={protocol.agendaItem}
            onChange={(e) =>
              onChange({ ...protocol, agendaItem: e.target.value })
            }
            className="h-9 text-xs"
          />
        </div>
        <div className="flex items-end gap-2 sm:col-span-2">
          <div className="flex-1 space-y-1">
            <Label
              htmlFor={`proto-present-${protocol.purpose}`}
              className="text-xs"
            >
              Присъствали членове
            </Label>
            <Input
              id={`proto-present-${protocol.purpose}`}
              name="membersPresent"
              type="number"
              value={protocol.membersPresent}
              onChange={(e) =>
                onChange({
                  ...protocol,
                  membersPresent: Number(e.target.value || 0),
                })
              }
              className="h-9 text-xs"
            />
          </div>
          <div className="flex-1 space-y-1">
            <Label
              htmlFor={`proto-total-${protocol.purpose}`}
              className="text-xs"
            >
              Общо членове на УС
            </Label>
            <Input
              id={`proto-total-${protocol.purpose}`}
              name="membersTotal"
              type="number"
              value={protocol.membersTotal}
              onChange={(e) =>
                onChange({
                  ...protocol,
                  membersTotal: Number(e.target.value || 0),
                })
              }
              className="h-9 text-xs"
            />
          </div>
          <Badge variant="outline" className="h-9 px-3 text-xs">
            Кворум:{" "}
            {protocol.membersPresent >= Math.ceil(protocol.membersTotal / 2)
              ? "Да"
              : "Не"}
          </Badge>
        </div>

        <div className="space-y-1 sm:col-span-4">
          <Label
            htmlFor={`proto-dectext-${protocol.purpose}`}
            className="text-xs"
          >
            Текст на Решението
          </Label>
          <Textarea
            id={`proto-dectext-${protocol.purpose}`}
            name="decisionText"
            rows={4}
            value={protocol.decisionText}
            onChange={(e) =>
              onChange({ ...protocol, decisionText: e.target.value })
            }
            className="text-xs"
          />
        </div>
      </div>
    </BentoCard>
  );
}
