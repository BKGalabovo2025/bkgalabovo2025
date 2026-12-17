"use client";

import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Lightbulb,
  Loader2,
  Plus,
  Printer,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import React, { useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/auth-context";
import {
  exportMmsApplicationExcel,
  exportMmsSectionsToWord,
  toBgn,
} from "@/lib/mms-export";
import type {
  MmsClubPassport,
  MmsDocKind,
  MmsLiveSystemContext,
  MmsPlannedCompetitionRow,
  MmsUploadedDoc,
  MmsYearProject,
} from "@/types/mms.types";

import { MmsProtocolEditor } from "./MmsProtocolEditor";

interface MmsApplicationTabProps {
  siteId: string;
  project: MmsYearProject;
  passport: MmsClubPassport;
  liveContext: MmsLiveSystemContext;
  onProjectChange: (next: MmsYearProject) => void;
  onSaveProject: (next?: MmsYearProject) => Promise<void>;
  isSaving: boolean;
}

const DOC_KIND_LABELS: Record<MmsDocKind, string> = {
  program: "Програма РСК",
  methodology: "Методика за оценка",
  draft_calendar: "Проекто-календар за новата година",
  app_form: "Формуляр на проект (Word)",
  app_tables: "Таблици № 1–9 (Excel)",
  contract: "Договор РСК (одобрен)",
  report_content: "Съдържателен отчет (Прил. 3)",
  report_finance: "Финансов отчет (Прил. 4)",
  declaration: "Декларация (Прил. 5)",
  other: "Друг документ",
};

export function MmsApplicationTab({
  siteId,
  project,
  passport,
  liveContext,
  onProjectChange,
  onSaveProject,
  isSaving,
}: MmsApplicationTabProps) {
  const { user } = useAuth();
  const [uploadKind, setUploadKind] = useState<MmsDocKind>("draft_calendar");
  const [isUploading, setIsUploading] = useState(false);
  const [generatingKey, setGeneratingKey] = useState<string | null>(null);

  const licensedCount = useMemo(
    () => liveContext.athletes.filter((a) => a.isLicensed).length,
    [liveContext.athletes]
  );

  const nationalTeamCount = useMemo(
    () => liveContext.athletes.filter((a) => a.isNationalTeamAthlete).length,
    [liveContext.athletes]
  );

  const sportsSchoolCount = useMemo(
    () => liveContext.athletes.filter((a) => a.enteredSportsSchool).length,
    [liveContext.athletes]
  );

  const finalistsCount = useMemo(
    () =>
      liveContext.standings.filter((s) =>
        /^(1|2|3|3\/4|5\/8)$/.test((s.place || "").trim())
      ).length,
    [liveContext.standings]
  );

  // Totals for Table 9
  const totals = useMemo(() => {
    const camps = project.application.plannedCamps.reduce((acc, c) => {
      const ppl =
        Number(c.athletesCount || 0) +
        Number(c.coachesCount || 0) +
        Number(c.officialsCount || 0);
      return (
        acc +
        Number(c.boardingPerDayEur || 0) * Number(c.days || 1) * ppl +
        Number(c.transportTotalEur || 0) +
        Number(c.insuranceAbroadEur || 0)
      );
    }, 0);

    const recovery = Number(project.application.plannedRecoveryEur || 0);

    const dsk = project.application.plannedCompetitions
      .filter((c) => c.category === "dsk" || c.category === "national")
      .reduce((acc, c) => {
        const ppl =
          Number(c.athletesCount || 0) +
          Number(c.coachesCount || 0) +
          Number(c.officialsCount || 0);
        return (
          acc +
          Number(c.boardingPerDayEur || 0) * Number(c.days || 1) * ppl +
          Number(c.participationFeeEur || 0) +
          Number(c.transportTotalEur || 0) +
          Number(c.insuranceTotalEur || 0)
        );
      }, 0);

    const msk = project.application.plannedCompetitions
      .filter((c) => c.category === "msk")
      .reduce((acc, c) => {
        const ppl =
          Number(c.athletesCount || 0) +
          Number(c.coachesCount || 0) +
          Number(c.officialsCount || 0);
        return (
          acc +
          Number(c.boardingPerDayEur || 0) * Number(c.days || 1) * ppl +
          Number(c.participationFeeEur || 0) +
          Number(c.transportTotalEur || 0) +
          Number(c.insuranceTotalEur || 0)
        );
      }, 0);

    const mto = project.application.plannedMto.reduce(
      (acc, m) => acc + Number(m.quantity || 0) * Number(m.unitPriceEur || 0),
      0
    );

    const coaches = passport.coaches.reduce(
      (acc, c) => acc + Number(c.monthlyGrossEur || 0) * Number(c.months || 0),
      0
    );

    const rent = Number(project.application.plannedFacilityRentEur || 0);

    const org = project.application.plannedOrgExpenses.reduce(
      (acc, o) => acc + Number(o.quantity || 0) * Number(o.unitPriceEur || 0),
      0
    );

    const grandTotal =
      camps + recovery + dsk + msk + mto + coaches + rent + org;

    return {
      camps,
      recovery,
      dsk,
      msk,
      mto,
      coaches,
      rent,
      org,
      grandTotal,
      recoveryPct: grandTotal > 0 ? (recovery / grandTotal) * 100 : 0,
      mtoPct: grandTotal > 0 ? (mto / grandTotal) * 100 : 0,
      coachesPct: grandTotal > 0 ? (coaches / grandTotal) * 100 : 0,
      orgPct: grandTotal > 0 ? (org / grandTotal) * 100 : 0,
    };
  }, [project.application, passport.coaches]);

  const handleUploadAndAnalyze = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const token = await user?.getIdToken();
      if (!token) {
        throw new Error("Моля, влезте отново в профила си (липсва сесия).");
      }

      const fd = new FormData();
      fd.append("file", file);
      fd.append(
        "path",
        `sites/${siteId}/mms/${project.year}/${Date.now()}_${file.name}`
      );
      const upRes = await fetch("/api/upload", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: fd,
      });
      const upJson = await upRes.json();
      if (!upRes.ok || !upJson.downloadUrl) {
        throw new Error(upJson.error || "Грешка при качване на файла.");
      }

      const parsedUrl = new URL(upJson.downloadUrl, window.location.origin);
      const fileId = parsedUrl.searchParams.get("fileId") || upJson.downloadUrl;

      toast.info("Файлът е качен. AI анализира съдържанието...");
      const aiRes = await fetch("/api/ai/mms/analyze-document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId,
          year: project.year,
          fileId,
          fileName: file.name,
          docKind: uploadKind,
        }),
      });
      const aiJson = await aiRes.json();
      if (!aiRes.ok) {
        throw new Error(aiJson.error || "Грешка при AI анализ.");
      }

      const newDoc: MmsUploadedDoc = {
        id: `doc_${Date.now()}`,
        kind: uploadKind,
        name: file.name,
        fileId,
        url: upJson.downloadUrl || "",
        uploadedAt: new Date().toISOString(),
        aiAnalyzed: true,
        extractedSummary: aiJson.result?.summary || "",
        extractedRules: aiJson.result?.rules || undefined,
      };

      let updatedProject: MmsYearProject = {
        ...project,
        uploadedDocs: [...project.uploadedDocs, newDoc],
      };

      if (aiJson.result?.rules) {
        updatedProject = {
          ...updatedProject,
          rules: {
            ...updatedProject.rules,
            ...Object.fromEntries(
              Object.entries(aiJson.result.rules).filter(
                ([, v]) => v !== "" && v !== 0 && v !== undefined
              )
            ),
          },
        };
      }

      if (
        uploadKind === "draft_calendar" &&
        Array.isArray(aiJson.result?.competitions)
      ) {
        const parsedComps: MmsPlannedCompetitionRow[] =
          aiJson.result.competitions.map(
            (c: Record<string, unknown>, idx: number) => ({
              id: `cal_${Date.now()}_${idx}`,
              category:
                c.category === "msk" || c.category === "dsk"
                  ? c.category
                  : "national",
              title: String(c.title || ""),
              period: String(c.period || ""),
              location: String(c.location || ""),
              ageGroup: String(c.ageGroup || "Обща"),
              athletesCount: 6,
              coachesCount: 1,
              officialsCount: 0,
              days: Number(c.days || 2),
              boardingPerDayEur: 11,
              participationFeeEur: 0,
              transportTotalEur: 0,
              insuranceTotalEur: 0,
              sourceLabel: `Проекто-календар (${file.name})`,
            })
          );
        updatedProject = {
          ...updatedProject,
          application: {
            ...updatedProject.application,
            plannedCompetitions: [
              ...updatedProject.application.plannedCompetitions,
              ...parsedComps,
            ],
          },
        };
        toast.success(
          `Извлечени ${parsedComps.length} състезания от Проекто-календара!`
        );
      } else {
        toast.success(`Документът „${file.name}“ е анализиран успешно.`);
      }

      onProjectChange(updatedProject);
      await onSaveProject(updatedProject);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Грешка при обработка.");
    } finally {
      setIsUploading(false);
      e.target.value = "";
    }
  };

  const handleOrientFromPastTrip = (compId: string) => {
    const comp = project.application.plannedCompetitions.find(
      (c) => c.id === compId
    );
    if (!comp) return;
    const locLower = (comp.location || comp.title).toLowerCase();
    const match = liveContext.trips.find(
      (t) =>
        (t.location && locLower.includes(t.location.toLowerCase())) ||
        (comp.location &&
          t.location.toLowerCase().includes(comp.location.toLowerCase()))
    );
    if (!match) {
      toast.info(
        `Няма минала командировка за „${comp.location || comp.title}“. Въведете сумите ръчно.`
      );
      return;
    }

    const updated = project.application.plannedCompetitions.map((c) =>
      c.id === compId
        ? {
            ...c,
            transportTotalEur: Number(match.transportEur.toFixed(2)),
            participationFeeEur: Number(match.feesEur.toFixed(2)),
            sourceLabel: `${c.sourceLabel || "Ръчно"} · Ориентир: ${match.title} (${match.orderNumber})`,
          }
        : c
    );
    onProjectChange({
      ...project,
      application: { ...project.application, plannedCompetitions: updated },
    });
    toast.success(`Попълнен ориентир от командировка ${match.orderNumber}.`);
  };

  const addCompetition = () => {
    const next: MmsPlannedCompetitionRow = {
      id: `comp_${Date.now()}`,
      category: "dsk",
      title: "",
      period: "",
      location: "",
      ageGroup: "Под 15 г.",
      athletesCount: 6,
      coachesCount: 1,
      officialsCount: 0,
      days: 2,
      boardingPerDayEur: 11,
      participationFeeEur: 0,
      transportTotalEur: 0,
      insuranceTotalEur: 0,
      sourceLabel: "Ръчно добавено",
    };
    onProjectChange({
      ...project,
      application: {
        ...project.application,
        plannedCompetitions: [...project.application.plannedCompetitions, next],
      },
    });
  };

  const handleGenerateSection = async (sectionKey: string) => {
    const sec = project.application.textSections.find(
      (s) => s.key === sectionKey
    );
    if (!sec) return;
    setGeneratingKey(sectionKey);
    try {
      const res = await fetch("/api/ai/mms/generate-section", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId,
          year: project.year,
          mode: "application",
          sectionKey,
          sectionTitle: sec.title,
          factsPayload: {
            passport,
            rules: project.rules,
            licensedAthletesCount: licensedCount,
            nationalTeamAthletesCount: nationalTeamCount,
            sportsSchoolCount,
            standingsSummary: liveContext.standings.slice(0, 60),
            plannedCompetitions: project.application.plannedCompetitions,
            totals,
            ownFundsEur: project.application.plannedOwnFundsEur,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Грешка при генериране.");

      const nextSections = project.application.textSections.map((s) =>
        s.key === sectionKey
          ? {
              ...s,
              content: json.content,
              updatedAt: new Date().toISOString(),
            }
          : s
      );
      onProjectChange({
        ...project,
        application: { ...project.application, textSections: nextSections },
      });
      toast.success(`Секция „${sec.title}“ е генерирана по реални факти.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Грешка при AI.");
    } finally {
      setGeneratingKey(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            className={
              licensedCount >= project.rules.minLicensedInDp
                ? "gap-1 bg-emerald-100 text-emerald-800"
                : "gap-1 bg-amber-100 text-amber-800"
            }
          >
            {licensedCount >= project.rules.minLicensedInDp ? (
              <CheckCircle2 className="size-3.5" />
            ) : (
              <AlertTriangle className="size-3.5" />
            )}
            Картотекирани: {licensedCount} / мин.{" "}
            {project.rules.minLicensedInDp}
          </Badge>
          <Badge variant="outline">
            Финалисти: {finalistsCount} (мин. {project.rules.minFinalists})
          </Badge>
          <Badge variant="outline">Национални съст.: {nationalTeamCount}</Badge>
          <Badge variant="outline">Спортно у-ще: {sportsSchoolCount}</Badge>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              exportMmsSectionsToWord(
                `Проект ММС ${project.year} — Кандидатстване`,
                passport,
                project.application.textSections,
                `MMS_Proekt_Kandidatstvane_${project.year}.doc`
              )
            }
            className="gap-1.5 text-xs"
          >
            <FileText className="size-3.5 text-blue-600" /> Word
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              exportMmsApplicationExcel(project, passport, liveContext)
            }
            className="gap-1.5 text-xs"
          >
            <FileSpreadsheet className="size-3.5 text-emerald-600" /> Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            className="gap-1.5 text-xs print:hidden"
          >
            <Printer className="size-3.5" /> Печат
          </Button>
          <Button
            size="sm"
            onClick={() => onSaveProject()}
            disabled={isSaving}
            className="gap-1.5 bg-indigo-600 text-xs text-white hover:bg-indigo-700"
          >
            <Save className="size-3.5" />
            {isSaving ? "Запис..." : "Запази проекта"}
          </Button>
        </div>
      </div>

      {/* 1. Качване на документи + Проекто-календар */}
      <BentoCard className="rounded-2xl border border-zinc-200/80 p-5 dark:border-zinc-800">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              1. Годишни документи на ММС и Проекто-календар ({project.year} г.)
            </h3>
            <p className="text-xs text-zinc-500">
              Качете Програмата, Методиката, Формулярите и Проекто-календара за{" "}
              {project.year} г. — AI извлича правилата и състезанията без твърдо
              кодиране.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={uploadKind}
              onValueChange={(v) => setUploadKind(v as MmsDocKind)}
            >
              <SelectTrigger className="h-9 w-64 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(DOC_KIND_LABELS).map(([k, lbl]) => (
                  <SelectItem key={k} value={k}>
                    {lbl}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700">
              {isUploading ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Upload className="size-3.5" />
              )}
              {isUploading ? "Анализиране..." : "Качи и анализирай"}
              <input
                type="file"
                className="hidden"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.txt"
                onChange={handleUploadAndAnalyze}
                disabled={isUploading}
              />
            </label>
          </div>
        </div>

        {project.uploadedDocs.length > 0 && (
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {project.uploadedDocs.map((d) => (
              <div
                key={d.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-zinc-200/70 bg-zinc-50/60 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-900/40"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Badge className="bg-emerald-100 text-emerald-800 text-[10px]">
                      ✓ Качен
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      {DOC_KIND_LABELS[d.kind] || d.kind}
                    </Badge>
                    <span className="truncate">{d.name}</span>
                  </div>
                  {d.extractedSummary && (
                    <p className="mt-1 line-clamp-3 text-[11px] text-zinc-500">
                      {d.extractedSummary}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {d.url && (
                    <a
                      href={d.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-[11px] font-medium text-indigo-600 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <ExternalLink className="size-3" />
                      Преглед
                    </a>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7 text-rose-600"
                    onClick={() =>
                      onProjectChange({
                        ...project,
                        uploadedDocs: project.uploadedDocs.filter(
                          (x) => x.id !== d.id
                        ),
                      })
                    }
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </BentoCard>

      {/* 2. Планирани състезания и средства (Таблици № 4 и № 5) */}
      <BentoCard className="rounded-2xl border border-zinc-200/80 p-5 dark:border-zinc-800">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              2. Планирани състезания и средства (Таблици № 4 ДСК и № 5 МСК)
            </h3>
            <p className="text-xs text-zinc-500">
              Попълват се от Проекто-календара или ръчно. Бутонът с крушка
              ориентира разхода по минала командировка до същия град.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={addCompetition}
            className="gap-1.5 text-xs"
          >
            <CalendarPlus className="size-3.5" /> Добави състезание
          </Button>
        </div>

        {project.application.plannedCompetitions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-200 p-4 text-center text-xs text-zinc-500 dark:border-zinc-800">
            Качете Проекто-календар за {project.year} г. или добавете състезания
            ръчно.
          </p>
        ) : (
          <div className="space-y-2">
            {project.application.plannedCompetitions.map((comp) => {
              const ppl =
                Number(comp.athletesCount || 0) +
                Number(comp.coachesCount || 0) +
                Number(comp.officialsCount || 0);
              const rowTotal =
                Number(comp.boardingPerDayEur || 0) *
                  Number(comp.days || 1) *
                  ppl +
                Number(comp.participationFeeEur || 0) +
                Number(comp.transportTotalEur || 0) +
                Number(comp.insuranceTotalEur || 0);

              const updateRow = (patch: Partial<MmsPlannedCompetitionRow>) => {
                onProjectChange({
                  ...project,
                  application: {
                    ...project.application,
                    plannedCompetitions:
                      project.application.plannedCompetitions.map((x) =>
                        x.id === comp.id ? { ...x, ...patch } : x
                      ),
                  },
                });
              };

              return (
                <div
                  key={comp.id}
                  className="rounded-xl border border-zinc-200/70 bg-zinc-50/40 p-3 dark:border-zinc-800 dark:bg-zinc-900/30"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant="outline"
                        className="text-[10px] uppercase"
                      >
                        {comp.category}
                      </Badge>
                      <span className="text-[11px] text-zinc-500">
                        Източник: {comp.sourceLabel || "Ръчно"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-indigo-700 dark:text-indigo-400">
                        Общо: {rowTotal.toFixed(2)} € (
                        {toBgn(rowTotal).toFixed(2)} лв.)
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleOrientFromPastTrip(comp.id)}
                        title="Ориентирай по минал турнир до същия град"
                        className="h-7 gap-1 px-2 text-[11px]"
                      >
                        <Lightbulb className="size-3 text-amber-500" /> Ориентир
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                          onProjectChange({
                            ...project,
                            application: {
                              ...project.application,
                              plannedCompetitions:
                                project.application.plannedCompetitions.filter(
                                  (x) => x.id !== comp.id
                                ),
                            },
                          })
                        }
                        className="size-7 text-rose-600"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
                    <div className="col-span-2 space-y-1">
                      <Label className="text-[10px]">Наименование</Label>
                      <Input
                        value={comp.title}
                        onChange={(e) => updateRow({ title: e.target.value })}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">Град / Място</Label>
                      <Input
                        value={comp.location}
                        onChange={(e) =>
                          updateRow({ location: e.target.value })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">Период</Label>
                      <Input
                        value={comp.period}
                        onChange={(e) => updateRow({ period: e.target.value })}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">Спортисти / Дни</Label>
                      <div className="flex gap-1">
                        <Input
                          type="number"
                          value={comp.athletesCount}
                          onChange={(e) =>
                            updateRow({
                              athletesCount: Number(e.target.value || 0),
                            })
                          }
                          className="h-8 text-xs"
                        />
                        <Input
                          type="number"
                          value={comp.days}
                          onChange={(e) =>
                            updateRow({ days: Number(e.target.value || 1) })
                          }
                          className="h-8 text-xs"
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">Пансионат/ден (€)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={comp.boardingPerDayEur}
                        onChange={(e) =>
                          updateRow({
                            boardingPerDayEur: Number(e.target.value || 0),
                          })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">Такси правоуч. (€)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={comp.participationFeeEur}
                        onChange={(e) =>
                          updateRow({
                            participationFeeEur: Number(e.target.value || 0),
                          })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">Транспорт (€)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={comp.transportTotalEur}
                        onChange={(e) =>
                          updateRow({
                            transportTotalEur: Number(e.target.value || 0),
                          })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </BentoCard>

      {/* 3. Обобщен Финансов план (Таблица № 9) и Тавани по Програмата */}
      <BentoCard className="rounded-2xl border border-zinc-200/80 p-5 dark:border-zinc-800">
        <h3 className="mb-3 text-sm font-bold text-zinc-900 dark:text-zinc-100">
          3. Финансов план (Таблица № 9) и контрол на лимитите по Програмата
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="mms-app-recovery" className="text-xs">
              Възстановяване (EUR) — лимит {project.rules.maxRecoveryPct}% (
              {totals.recoveryPct.toFixed(1)}%)
            </Label>
            <Input
              id="mms-app-recovery"
              name="plannedRecoveryEur"
              type="number"
              step="0.01"
              value={project.application.plannedRecoveryEur}
              onChange={(e) =>
                onProjectChange({
                  ...project,
                  application: {
                    ...project.application,
                    plannedRecoveryEur: Number(e.target.value || 0),
                  },
                })
              }
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="mms-app-rent" className="text-xs">
              Наеми спортна база (EUR)
            </Label>
            <Input
              id="mms-app-rent"
              name="plannedFacilityRentEur"
              type="number"
              step="0.01"
              value={project.application.plannedFacilityRentEur}
              onChange={(e) =>
                onProjectChange({
                  ...project,
                  application: {
                    ...project.application,
                    plannedFacilityRentEur: Number(e.target.value || 0),
                  },
                })
              }
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="mms-app-ownfunds" className="text-xs">
              Предвидени собствени средства (EUR) — ръчно
            </Label>
            <Input
              id="mms-app-ownfunds"
              name="plannedOwnFundsEur"
              type="number"
              step="0.01"
              value={project.application.plannedOwnFundsEur}
              onChange={(e) =>
                onProjectChange({
                  ...project,
                  application: {
                    ...project.application,
                    plannedOwnFundsEur: Number(e.target.value || 0),
                  },
                })
              }
              className="h-9 text-xs font-semibold"
            />
          </div>
          <div className="rounded-xl bg-indigo-50/70 p-3 dark:bg-indigo-950/30">
            <p className="text-[11px] text-zinc-500">Общо искани от ММС:</p>
            <p className="text-base font-bold text-indigo-700 dark:text-indigo-300">
              {totals.grandTotal.toFixed(2)} €{" "}
              <span className="text-xs font-normal">
                ({toBgn(totals.grandTotal).toFixed(2)} лв.)
              </span>
            </p>
          </div>
        </div>

        {/* Quick MTO + Org add */}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              onProjectChange({
                ...project,
                application: {
                  ...project.application,
                  plannedMto: [
                    ...project.application.plannedMto,
                    {
                      id: `mto_${Date.now()}`,
                      group: "equipment",
                      name: "Пера за бадминтон / екипировка",
                      athletesCount: licensedCount,
                      coachesCount: 1,
                      officialsCount: 0,
                      quantity: 10,
                      unitPriceEur: 30,
                    },
                  ],
                },
              })
            }
            className="gap-1 text-xs"
          >
            <Plus className="size-3.5" /> Добави МТО ред (Табл. 6) — текущо{" "}
            {totals.mto.toFixed(2)} € ({totals.mtoPct.toFixed(1)}%)
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              onProjectChange({
                ...project,
                application: {
                  ...project.application,
                  plannedOrgExpenses: [
                    ...project.application.plannedOrgExpenses,
                    {
                      id: `org_${Date.now()}`,
                      name: "Картотека и членски внос БФ Бадминтон",
                      quantity: 1,
                      unitPriceEur: 250,
                    },
                  ],
                },
              })
            }
            className="gap-1 text-xs"
          >
            <Plus className="size-3.5" /> Добави Орг. разход (Табл. 8) — текущо{" "}
            {totals.org.toFixed(2)} € ({totals.orgPct.toFixed(1)}%)
          </Button>
        </div>
      </BentoCard>

      {/* 4. Текстови раздели на Формуляра (Приложение 1) */}
      <BentoCard className="rounded-2xl border border-zinc-200/80 p-5 dark:border-zinc-800">
        <h3 className="mb-3 text-sm font-bold text-zinc-900 dark:text-zinc-100">
          4. Текстови раздели за Формуляра (Приложение 1 — с източници и бутон
          Копирай)
        </h3>
        <div className="space-y-4">
          {project.application.textSections.map((sec) => (
            <div
              key={sec.key}
              className="rounded-xl border border-zinc-200/70 p-4 dark:border-zinc-800"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {sec.title}
                  </h4>
                  <p className="text-[11px] text-zinc-500">
                    Източник: {sec.sourceLabel}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleGenerateSection(sec.key)}
                    disabled={generatingKey === sec.key}
                    className="h-8 gap-1 text-xs"
                  >
                    {generatingKey === sec.key ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="size-3.5 text-indigo-600" />
                    )}
                    Генерирай по факти
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      await navigator.clipboard.writeText(sec.content || "");
                      toast.success("Текстът е копиран.");
                    }}
                    className="h-8 gap-1 text-xs"
                  >
                    <Copy className="size-3.5" /> Копирай
                  </Button>
                </div>
              </div>
              <Textarea
                rows={5}
                value={sec.content}
                onChange={(e) => {
                  const nextSections = project.application.textSections.map(
                    (s) =>
                      s.key === sec.key ? { ...s, content: e.target.value } : s
                  );
                  onProjectChange({
                    ...project,
                    application: {
                      ...project.application,
                      textSections: nextSections,
                    },
                  });
                }}
                placeholder="Натиснете „Генерирай по факти“ или напишете текста ръчно..."
                className="text-xs leading-relaxed"
              />
            </div>
          ))}
        </div>
      </BentoCard>

      {/* 5. Протокол и Решение на УС */}
      <MmsProtocolEditor
        protocol={project.application.protocol}
        passport={passport}
        liveContext={liveContext}
        year={project.year}
        onChange={(nextProto) =>
          onProjectChange({
            ...project,
            application: { ...project.application, protocol: nextProto },
          })
        }
      />
    </div>
  );
}
