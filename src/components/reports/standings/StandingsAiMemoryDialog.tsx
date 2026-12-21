"use client";

import { Brain, Loader2, Plus, Trash2, X } from "lucide-react";
import React, { useEffect, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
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
import {
  getStandingsAiMemoryAction,
  saveStandingsAiMemoryAction,
} from "@/lib/actions/standings-report";
import type { StandingsAiMemory } from "@/lib/standings-ai-memory";

interface StandingsAiMemoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  siteId: string;
}

export function StandingsAiMemoryDialog({
  open,
  onOpenChange,
  siteId,
}: StandingsAiMemoryDialogProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [memory, setMemory] = useState<StandingsAiMemory | null>(null);
  const [activeTab, setActiveTab] = useState<"athletes" | "taxonomy">(
    "athletes"
  );
  const [newAliasByAthlete, setNewAliasByAthlete] = useState<
    Record<string, string>
  >({});
  const [newAgeGroup, setNewAgeGroup] = useState("");
  const [newDiscipline, setNewDiscipline] = useState("");

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    getStandingsAiMemoryAction(siteId)
      .then((res) => {
        if (!active) return;
        if (res.success && res.memory) {
          setMemory(res.memory);
        } else {
          toast.error(res.error || "Грешка при зареждане на AI паметта.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, siteId]);

  const handleSave = async () => {
    if (!memory) return;
    setSaving(true);
    try {
      const res = await saveStandingsAiMemoryAction(memory);
      if (res.success) {
        toast.success("AI паметта е запазена успешно.");
        onOpenChange(false);
      } else {
        toast.error(res.error || "Грешка при запис на AI паметта.");
      }
    } finally {
      setSaving(false);
    }
  };

  const removeAthleteAlias = (athlete: string, alias: string) => {
    if (!memory) return;
    const info = memory.athletes[athlete];
    if (!info) return;
    setMemory({
      ...memory,
      athletes: {
        ...memory.athletes,
        [athlete]: {
          ...info,
          aliases: info.aliases.filter((a) => a !== alias),
        },
      },
    });
  };

  const addAthleteAlias = (athlete: string) => {
    if (!memory) return;
    const val = (newAliasByAthlete[athlete] || "").trim();
    if (!val) return;
    const info = memory.athletes[athlete];
    if (!info) return;
    if (info.aliases.some((a) => a.toLowerCase() === val.toLowerCase())) {
      setNewAliasByAthlete((prev) => ({ ...prev, [athlete]: "" }));
      return;
    }
    setMemory({
      ...memory,
      athletes: {
        ...memory.athletes,
        [athlete]: {
          ...info,
          aliases: [...info.aliases, val],
        },
      },
    });
    setNewAliasByAthlete((prev) => ({ ...prev, [athlete]: "" }));
  };

  const deleteAthlete = (athlete: string) => {
    if (!memory) return;
    const next = { ...memory.athletes };
    delete next[athlete];
    setMemory({ ...memory, athletes: next });
  };

  const addAgeGroup = () => {
    if (!memory) return;
    const val = newAgeGroup.trim();
    if (!val) return;
    if (
      !memory.knownAgeGroups.some((g) => g.toLowerCase() === val.toLowerCase())
    ) {
      setMemory({
        ...memory,
        knownAgeGroups: [...memory.knownAgeGroups, val],
      });
    }
    setNewAgeGroup("");
  };

  const addDiscipline = () => {
    if (!memory) return;
    const val = newDiscipline.trim();
    if (!val) return;
    if (
      !memory.knownDisciplineLabels.some(
        (d) => d.toLowerCase() === val.toLowerCase()
      )
    ) {
      setMemory({
        ...memory,
        knownDisciplineLabels: [...memory.knownDisciplineLabels, val],
      });
    }
    setNewDiscipline("");
  };

  const athleteEntries = memory
    ? Object.entries(memory.athletes).toSorted(([a], [b]) =>
        a.localeCompare(b, "bg")
      )
    : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Brain className="size-5 text-indigo-600" />
            Памет на AI агента за класирания
          </DialogTitle>
          <DialogDescription className="text-xs">
            Научени възрастови групи, дисциплини, партньори и алтернативни
            изписвания на имената (използват се при всяко следващо сканиране).
            {memory && (
              <span className="ml-1 font-medium text-foreground">
                Обучителни цикли: {memory.scansCount}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="flex gap-2 border-b border-border pb-2">
          <Button
            type="button"
            variant={activeTab === "athletes" ? "default" : "outline"}
            size="sm"
            className="h-8 text-xs"
            onClick={() => setActiveTab("athletes")}
          >
            Състезатели и псевдоними ({athleteEntries.length})
          </Button>
          <Button
            type="button"
            variant={activeTab === "taxonomy" ? "default" : "outline"}
            size="sm"
            className="h-8 text-xs"
            onClick={() => setActiveTab("taxonomy")}
          >
            Възрасти и дисциплини
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto pr-1 space-y-3 py-2">
          {loading ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin" />
              Зареждане на паметта...
            </div>
          ) : !memory ? (
            <p className="text-sm text-muted-foreground py-6 text-center">
              Няма налична памет.
            </p>
          ) : activeTab === "athletes" ? (
            athleteEntries.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">
                Все още няма научени състезатели.
              </p>
            ) : (
              athleteEntries.map(([name, info]) => (
                <div
                  key={name}
                  className="rounded-xl border border-border bg-muted/20 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {name}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                      onClick={() => deleteAthlete(name)}
                      title="Премахни от паметта"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>

                  {info.ageGroups?.length > 0 && (
                    <div className="flex flex-wrap gap-1 items-center text-[11px]">
                      <span className="text-muted-foreground mr-1">
                        Възрасти:
                      </span>
                      {info.ageGroups.map((g) => (
                        <Badge
                          key={g}
                          variant="secondary"
                          className="text-[10px]"
                        >
                          {g}
                        </Badge>
                      ))}
                    </div>
                  )}

                  {info.partners?.length > 0 && (
                    <div className="flex flex-wrap gap-1 items-center text-[11px]">
                      <span className="text-muted-foreground mr-1">
                        Партньори:
                      </span>
                      {info.partners.map((p) => (
                        <Badge
                          key={p}
                          variant="outline"
                          className="text-[10px]"
                        >
                          {p}
                        </Badge>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1 items-center text-[11px]">
                    <span className="text-muted-foreground mr-1">
                      Псевдоними (изписвания в протоколи):
                    </span>
                    {(info.aliases || []).map((alias) => (
                      <Badge
                        key={alias}
                        variant="outline"
                        className="text-[10px] gap-1 pr-1"
                      >
                        {alias}
                        <button
                          type="button"
                          onClick={() => removeAthleteAlias(name, alias)}
                          className="rounded-full hover:bg-muted p-0.5"
                          aria-label={`Премахни ${alias}`}
                        >
                          <X className="size-2.5" />
                        </button>
                      </Badge>
                    ))}
                  </div>

                  <div className="flex gap-1.5 pt-1">
                    <Input
                      autoComplete="off"
                      placeholder="Добави алтернативно име (напр. латиница)..."
                      value={newAliasByAthlete[name] || ""}
                      onChange={(e) =>
                        setNewAliasByAthlete((prev) => ({
                          ...prev,
                          [name]: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          addAthleteAlias(name);
                        }
                      }}
                      className="h-8 text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 px-2.5 text-xs gap-1"
                      onClick={() => addAthleteAlias(name)}
                    >
                      <Plus className="size-3.5" />
                      Добави
                    </Button>
                  </div>
                </div>
              ))
            )
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Познати възрастови групи ({memory.knownAgeGroups.length})
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {memory.knownAgeGroups.map((g) => (
                    <Badge key={g} variant="secondary" className="gap-1 pr-1">
                      {g}
                      <button
                        type="button"
                        onClick={() =>
                          setMemory({
                            ...memory,
                            knownAgeGroups: memory.knownAgeGroups.filter(
                              (x) => x !== g
                            ),
                          })
                        }
                        aria-label={`Премахни ${g}`}
                      >
                        <X className="size-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input
                    autoComplete="off"
                    placeholder="Нова възрастова група (напр. Под 13 г.)"
                    value={newAgeGroup}
                    onChange={(e) => setNewAgeGroup(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={addAgeGroup}
                  >
                    Добави
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Познати дисциплини / категории (
                  {memory.knownDisciplineLabels.length})
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {memory.knownDisciplineLabels.map((d) => (
                    <Badge key={d} variant="outline" className="gap-1 pr-1">
                      {d}
                      <button
                        type="button"
                        onClick={() =>
                          setMemory({
                            ...memory,
                            knownDisciplineLabels:
                              memory.knownDisciplineLabels.filter(
                                (x) => x !== d
                              ),
                          })
                        }
                        aria-label={`Премахни ${d}`}
                      >
                        <X className="size-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input
                    autoComplete="off"
                    placeholder="Ново наименование на дисциплина"
                    value={newDiscipline}
                    onChange={(e) => setNewDiscipline(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={addDiscipline}
                  >
                    Добави
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Отказ
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={saving || loading || !memory}
            onClick={handleSave}
          >
            {saving ? "Запис..." : "Запази паметта"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
