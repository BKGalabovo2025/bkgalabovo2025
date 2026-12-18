"use client";

import {
  FileCheck2,
  FilePlus2,
  Landmark,
  Loader2,
  RotateCcw,
  Trash2,
} from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { ReportingFlowStrip } from "@/components/shared/ReportingFlowStrip";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  deleteMmsYearProjectAction,
  getMmsYearWorkspaceAction,
  saveMmsYearProjectAction,
} from "@/lib/actions/mms";
import { useAppStore } from "@/store/use-app-store";
import type {
  MmsClubPassport,
  MmsLiveSystemContext,
  MmsYearProject,
} from "@/types/mms.types";

import { MmsApplicationTab } from "./MmsApplicationTab";
import { MmsPassportTab } from "./MmsPassportTab";
import { MmsReportTab } from "./MmsReportTab";

export function MmsWorkspaceClient() {
  const { activeBranch } = useAppStore();
  const siteId =
    activeBranch === "recoveryzone"
      ? "bkgalabovo"
      : activeBranch || "bkgalabovo";
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [activeTab, setActiveTab] = useState<string>("application");

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [project, setProject] = useState<MmsYearProject | null>(null);
  const [passport, setPassport] = useState<MmsClubPassport | null>(null);
  const [liveContext, setLiveContext] = useState<MmsLiveSystemContext | null>(
    null
  );

  const loadWorkspace = useCallback(
    async (year: number) => {
      setIsLoading(true);
      try {
        const res = await getMmsYearWorkspaceAction(siteId, year);
        if (res.success && res.project && res.passport && res.liveContext) {
          setProject(res.project);
          setPassport(res.passport);
          setLiveContext(res.liveContext);
        } else {
          toast.error(res.error || "Грешка при зареждане на ММС модула.");
        }
      } finally {
        setIsLoading(false);
      }
    },
    [siteId]
  );

  useEffect(() => {
    loadWorkspace(selectedYear);
  }, [selectedYear, loadWorkspace]);

  const handleSaveProject = async (overrideProject?: MmsYearProject) => {
    const target = overrideProject || project;
    if (!target) return;
    setIsSaving(true);
    try {
      const res = await saveMmsYearProjectAction(siteId, selectedYear, target);
      if (res.success && res.project) {
        setProject(res.project);
        toast.success(`Данните за ММС (${selectedYear} г.) са запазени.`);
      } else {
        toast.error(res.error || "Грешка при запис.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteYearProject = async () => {
    if (
      !window.confirm(
        `Сигурни ли сте, че искате да изтриете проекта за ${selectedYear} г.? (Паспортът на клуба се запазва.)`
      )
    ) {
      return;
    }
    const res = await deleteMmsYearProjectAction(siteId, selectedYear);
    if (res.success) {
      toast.success(`Проектът за ${selectedYear} г. беше изтрит.`);
      await loadWorkspace(selectedYear);
    } else {
      toast.error(res.error || "Грешка при изтриване.");
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
            <Landmark className="size-6 text-indigo-600" />
            ММС — Програма за развитие на спортните клубове
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Динамично кандидатстване, отчитане, Паспорт на СНЦ „Бадминтон клуб
            Гълъбово“ и контрол на договорите с ММС.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={String(selectedYear)}
            onValueChange={(v) => setSelectedYear(Number(v))}
          >
            <SelectTrigger className="h-9 w-28 text-xs font-semibold">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="2025">2025 г.</SelectItem>
              <SelectItem value="2026">2026 г.</SelectItem>
              <SelectItem value="2027">2027 г.</SelectItem>
              <SelectItem value="2028">2028 г.</SelectItem>
            </SelectContent>
          </Select>

          <Button
            variant="outline"
            size="sm"
            onClick={() => loadWorkspace(selectedYear)}
            disabled={isLoading}
            className="h-9 gap-1.5 text-xs"
          >
            <RotateCcw
              className={isLoading ? "size-3.5 animate-spin" : "size-3.5"}
            />
            Обнови
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleDeleteYearProject}
            disabled={isLoading}
            className="h-9 gap-1.5 text-xs text-rose-600 hover:text-rose-700"
          >
            <Trash2 className="size-3.5" />
            Изтрий {selectedYear} г.
          </Button>
        </div>
      </div>

      <ReportingFlowStrip current="mms" />

      {isLoading || !project || !passport || !liveContext ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-border/80 bg-white py-20 dark:bg-muted-950">
          <Loader2 className="mb-3 size-7 animate-spin text-indigo-600" />
          <p className="text-sm text-muted-foreground">
            Зареждане на модул ММС ({selectedYear} г.)...
          </p>
        </div>
      ) : (
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="mb-4 flex h-auto w-full max-w-2xl flex-wrap justify-start gap-1 p-1 sm:grid sm:grid-cols-3">
            <TabsTrigger
              value="application"
              className="flex-1 gap-1.5 px-2.5 py-2 text-xs"
            >
              <FilePlus2 className="size-3.5 shrink-0" />
              <span>Кандидатстване</span>
            </TabsTrigger>
            <TabsTrigger
              value="report"
              className="flex-1 gap-1.5 px-2.5 py-2 text-xs"
            >
              <FileCheck2 className="size-3.5 shrink-0" />
              <span>Отчитане</span>
            </TabsTrigger>
            <TabsTrigger
              value="passport"
              className="flex-1 gap-1.5 px-2.5 py-2 text-xs"
            >
              <Landmark className="size-3.5 shrink-0" />
              <span>Паспорт</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="application">
            <MmsApplicationTab
              siteId={siteId}
              project={project}
              passport={passport}
              liveContext={liveContext}
              onProjectChange={setProject}
              onSaveProject={handleSaveProject}
              isSaving={isSaving}
            />
          </TabsContent>

          <TabsContent value="report">
            <MmsReportTab
              siteId={siteId}
              project={project}
              passport={passport}
              liveContext={liveContext}
              onProjectChange={setProject}
              onSaveProject={handleSaveProject}
              isSaving={isSaving}
            />
          </TabsContent>

          <TabsContent value="passport">
            <MmsPassportTab
              siteId={siteId}
              passport={passport}
              onPassportSaved={setPassport}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
