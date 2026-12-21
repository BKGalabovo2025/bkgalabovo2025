"use client";

import {
  Archive,
  CopyPlus,
  FileCheck2,
  FilePlus2,
  Landmark,
  Loader2,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ReportingFlowStrip } from "@/components/shared/ReportingFlowStrip";
import { Badge } from "@/components/ui/badge";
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
import { cloneMmsProjectForNextYear } from "@/lib/mms-analytics";
import { exportMmsZipPackage } from "@/lib/mms-export";
import { useAppStore } from "@/store/use-app-store";
import type {
  MmsClubPassport,
  MmsLiveSystemContext,
  MmsYearProject,
} from "@/types/mms.types";

import { MmsApplicationTab } from "./MmsApplicationTab";
import { MmsPassportTab } from "./MmsPassportTab";
import { MmsReadinessStrip } from "./MmsReadinessStrip";
import { MmsReportTab } from "./MmsReportTab";

const VALID_TABS = new Set(["application", "report", "passport"]);

function getDraftKey(siteId: string, year: number): string {
  return `mms_draft:${siteId}:${year}`;
}

export function MmsWorkspaceClient() {
  const { activeBranch } = useAppStore();
  const params = useParams<{ year?: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();

  const siteId =
    activeBranch === "recoveryzone"
      ? "bkgalabovo"
      : activeBranch || "bkgalabovo";

  const initialYear = (() => {
    const parsed = Number(params?.year);
    return Number.isInteger(parsed) && parsed >= 2020 && parsed <= 2035
      ? parsed
      : 2026;
  })();

  const initialTab = (() => {
    const t = searchParams?.get("tab") || "";
    return VALID_TABS.has(t) ? t : "application";
  })();

  const [selectedYear, setSelectedYear] = useState<number>(initialYear);
  const [activeTab, setActiveTab] = useState<string>(initialTab);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [isCloning, setIsCloning] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [hasDraftToRestore, setHasDraftToRestore] = useState(false);

  const [project, setProject] = useState<MmsYearProject | null>(null);
  const [passport, setPassport] = useState<MmsClubPassport | null>(null);
  const [liveContext, setLiveContext] = useState<MmsLiveSystemContext | null>(
    null
  );
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncUrl = useCallback(
    (year: number, tab: string) => {
      router.replace(`/mms/${year}?tab=${tab}`, { scroll: false });
    },
    [router]
  );

  const handleYearChange = (year: number) => {
    setSelectedYear(year);
    syncUrl(year, activeTab);
  };

  const handleTabChange = (tab: string) => {
    setActiveTab(tab);
    syncUrl(selectedYear, tab);
  };

  const loadWorkspace = useCallback(
    async (year: number) => {
      setIsLoading(true);
      setIsDirty(false);
      try {
        const res = await getMmsYearWorkspaceAction(siteId, year);
        if (res.success && res.project && res.passport && res.liveContext) {
          setProject(res.project);
          setPassport(res.passport);
          setLiveContext(res.liveContext);
          try {
            const rawDraft = window.localStorage.getItem(
              getDraftKey(siteId, year)
            );
            setHasDraftToRestore(Boolean(rawDraft));
          } catch {
            setHasDraftToRestore(false);
          }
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

  // Warn before closing tab with unsaved changes
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  const handleProjectChange = useCallback(
    (next: MmsYearProject) => {
      setProject(next);
      setIsDirty(true);
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
      draftTimerRef.current = setTimeout(() => {
        try {
          window.localStorage.setItem(
            getDraftKey(siteId, next.year),
            JSON.stringify(next)
          );
        } catch {
          // ignore storage quota
        }
      }, 600);
    },
    [siteId]
  );

  const handleRestoreDraft = () => {
    try {
      const raw = window.localStorage.getItem(
        getDraftKey(siteId, selectedYear)
      );
      if (!raw) return;
      const parsed = JSON.parse(raw) as MmsYearProject;
      setProject(parsed);
      setIsDirty(true);
      setHasDraftToRestore(false);
      toast.success(
        "Възстановена е локалната чернова. Не забравяйте да запазите."
      );
    } catch {
      toast.error("Локалната чернова не можа да бъде прочетена.");
      setHasDraftToRestore(false);
    }
  };

  const handleDiscardDraft = () => {
    try {
      window.localStorage.removeItem(getDraftKey(siteId, selectedYear));
    } catch {
      // ignore
    }
    setHasDraftToRestore(false);
  };

  const handleSaveProject = async (overrideProject?: MmsYearProject) => {
    const target = overrideProject || project;
    if (!target) return;
    setIsSaving(true);
    try {
      const res = await saveMmsYearProjectAction(siteId, selectedYear, target);
      if (res.success && res.project) {
        setProject(res.project);
        setIsDirty(false);
        setHasDraftToRestore(false);
        try {
          window.localStorage.removeItem(getDraftKey(siteId, selectedYear));
        } catch {
          // ignore
        }
        toast.success(`Данните за ММС (${selectedYear} г.) са запазени.`);
      } else {
        toast.error(res.error || "Грешка при запис.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleCloneFromPreviousYear = async () => {
    const prevYear = selectedYear - 1;
    if (
      !window.confirm(
        `Да клонирам ли структурата, шаблоните на протоколите и планираните дейности от ${prevYear} г. в ${selectedYear} г.?`
      )
    ) {
      return;
    }
    setIsCloning(true);
    try {
      const prevRes = await getMmsYearWorkspaceAction(siteId, prevYear);
      if (!prevRes.success || !prevRes.project) {
        toast.error(`Няма наличен проект за ${prevYear} г. за клониране.`);
        return;
      }
      const cloned = cloneMmsProjectForNextYear(prevRes.project, selectedYear);
      handleProjectChange(cloned);
      toast.success(
        `Клонирано от ${prevYear} г. Прегледайте и натиснете „Запази“.`
      );
    } finally {
      setIsCloning(false);
    }
  };

  const handleExportZip = async () => {
    if (!project || !passport) return;
    setIsZipping(true);
    try {
      await exportMmsZipPackage(project, passport, liveContext);
      toast.success(`Пълният пакет за ${selectedYear} г. (ZIP) е изтеглен.`);
    } catch {
      toast.error("Грешка при генериране на ZIP пакета.");
    } finally {
      setIsZipping(false);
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
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
              <Landmark className="size-6 text-indigo-600" />
              ММС — Програма за развитие на спортните клубове
            </h1>
            {isDirty && (
              <Badge
                variant="outline"
                className="border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 text-[10px]"
              >
                Незапазени промени
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Динамично кандидатстване, отчитане, Паспорт на СНЦ „Бадминтон клуб
            Гълъбово“ и контрол на договорите с ММС.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={String(selectedYear)}
            onValueChange={(v) => handleYearChange(Number(v))}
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
            onClick={handleCloneFromPreviousYear}
            disabled={isLoading || isCloning}
            className="h-9 gap-1.5 text-xs"
          >
            {isCloning ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <CopyPlus className="size-3.5 text-indigo-600" />
            )}
            Клонирай от {selectedYear - 1} г.
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportZip}
            disabled={isLoading || isZipping || !project}
            className="h-9 gap-1.5 text-xs"
          >
            {isZipping ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Archive className="size-3.5 text-emerald-600" />
            )}
            Пълен пакет (ZIP)
          </Button>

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

      {hasDraftToRestore && !isLoading && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <span>
            Открита е незапазена локална чернова за {selectedYear} г. Желаете ли
            да я възстановите?
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              className="h-7 text-xs"
              onClick={handleRestoreDraft}
            >
              Възстанови
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={handleDiscardDraft}
            >
              Изчисти
            </Button>
          </div>
        </div>
      )}

      {!isLoading && project && passport && (
        <MmsReadinessStrip
          project={project}
          passport={passport}
          onJumpToTab={handleTabChange}
        />
      )}

      {isLoading || !project || !passport || !liveContext ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-border/80 bg-white py-20 dark:bg-muted-950">
          <Loader2 className="mb-3 size-7 animate-spin text-indigo-600" />
          <p className="text-sm text-muted-foreground">
            Зареждане на модул ММС ({selectedYear} г.)...
          </p>
        </div>
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={handleTabChange}
          className="w-full"
        >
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
              onProjectChange={handleProjectChange}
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
              onProjectChange={handleProjectChange}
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
