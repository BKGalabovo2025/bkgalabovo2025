"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  ListChecks,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
} from "lucide-react";
import React, { useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
  exportMmsReportExcel,
  exportMmsSectionsToWord,
  toBgn,
} from "@/lib/mms-export";
import type {
  MmsClubPassport,
  MmsDocKind,
  MmsDocumentRegistryRow,
  MmsLiveSystemContext,
  MmsUploadedDoc,
  MmsYearProject,
} from "@/types/mms.types";

import { MmsProtocolEditor } from "./MmsProtocolEditor";
import { MmsReportInsightsCard } from "./MmsReportInsightsCard";

interface MmsReportTabProps {
  siteId: string;
  project: MmsYearProject;
  passport: MmsClubPassport;
  liveContext: MmsLiveSystemContext;
  onProjectChange: (next: MmsYearProject) => void;
  onSaveProject: (next?: MmsYearProject) => Promise<void>;
  isSaving: boolean;
}

function mapInvoiceCategoryToActivity(cat: string): {
  code: string;
  label: string;
} {
  const c = (cat || "").toLowerCase();
  if (c.includes("recovery") || c.includes("медик")) {
    return { code: "1.6", label: "Подготовка и възстановяване" };
  }
  if (c.includes("mto") || c.includes("екипир") || c.includes("пера")) {
    return { code: "4", label: "МТО (уреди и екипировка)" };
  }
  if (c.includes("rent") || c.includes("наем")) {
    return { code: "5", label: "Наеми и консумативи" };
  }
  if (c.includes("salary") || c.includes("заплат") || c.includes("треньор")) {
    return { code: "6", label: "Възнаграждения треньори" };
  }
  if (c.includes("org") || c.includes("картотек") || c.includes("членски")) {
    return { code: "7", label: "Организационни разходи" };
  }
  if (
    c.includes("hotel") ||
    c.includes("нощув") ||
    c.includes("fuel") ||
    c.includes("гориво")
  ) {
    return { code: "3", label: "ДСК (пътни, нощувки, такси)" };
  }
  return { code: "7", label: "Други / Организационни" };
}

export function MmsReportTab({
  siteId,
  project,
  passport,
  liveContext,
  onProjectChange,
  onSaveProject,
  isSaving,
}: MmsReportTabProps) {
  const { user } = useAuth();
  const [uploadKind, setUploadKind] = useState<MmsDocKind>("contract");
  const [isUploading, setIsUploading] = useState(false);
  const [generatingKey, setGeneratingKey] = useState<string | null>(null);

  const selectedSubsidy = useMemo(
    () =>
      liveContext.subsidies.find((s) => s.id === project.report.subsidyId) ||
      liveContext.subsidies[0],
    [liveContext.subsidies, project.report.subsidyId]
  );

  const approvedTotal =
    project.rules.approvedTotalEur || selectedSubsidy?.amountEur || 0;

  const limitCaps = useMemo(
    () => ({
      recoveryMax: (approvedTotal * project.rules.maxRecoveryPct) / 100,
      mtoMax: (approvedTotal * project.rules.maxMtoPct) / 100,
      coachesMax: (approvedTotal * project.rules.maxCoachesPct) / 100,
      orgMax: (approvedTotal * project.rules.maxOrgPct) / 100,
    }),
    [approvedTotal, project.rules]
  );

  const handleRebuildRegistryFromSystem = () => {
    const linkedInvoiceIds = new Set(selectedSubsidy?.linkedInvoiceIds || []);
    const relevantInvoices =
      linkedInvoiceIds.size > 0
        ? liveContext.invoices.filter((i) => linkedInvoiceIds.has(i.id))
        : liveContext.invoices;

    const rows: MmsDocumentRegistryRow[] = relevantInvoices.map((inv, idx) => {
      const act = mapInvoiceCategoryToActivity(inv.category);
      const isBoarding =
        inv.category.toLowerCase().includes("hotel") ||
        inv.description.toLowerCase().includes("нощув") ||
        inv.description.toLowerCase().includes("пансионат");
      return {
        id: `reg_${inv.id}_${idx}`,
        orderNo: idx + 1,
        activityCode: act.code,
        activityLabel: act.label,
        docType: "Фактура",
        docNumber: inv.invoiceNumber || "—",
        docDate: inv.date || "—",
        supplier: inv.supplier || "—",
        description: inv.description || "—",
        amountEur: inv.amountEur,
        hasPaymentProof: inv.hasPaymentOrder,
        paymentDocInfo: inv.hasPaymentOrder
          ? `Пл. нареждане ${inv.paymentOrderNumber || ""} ${inv.paymentOrderDate || ""}`.trim()
          : "ЛИПСВА ПЛАТЕЖНО",
        boardingDetailsOk: !isBoarding,
        sourceLabel: "Склад фактури + Субсидии",
      };
    });

    // Sort by activity code as required by MMS Art. 7.1.1.4
    rows.sort((a, b) => a.activityCode.localeCompare(b.activityCode));
    rows.forEach((r, i) => {
      r.orderNo = i + 1;
    });

    onProjectChange({
      ...project,
      report: { ...project.report, documentRegistry: rows },
    });
    toast.success(
      `Описът е обновен с ${rows.length} документа, подредени по дейности.`
    );
  };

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

      toast.info("Файлът е качен. AI анализира изискванията...");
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
      if (!aiRes.ok) throw new Error(aiJson.error || "Грешка при AI анализ.");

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

      const nextRules = aiJson.result?.rules
        ? {
            ...project.rules,
            ...Object.fromEntries(
              Object.entries(aiJson.result.rules).filter(
                ([, v]) => v !== "" && v !== 0 && v !== undefined
              )
            ),
          }
        : project.rules;

      const updated: MmsYearProject = {
        ...project,
        uploadedDocs: [...project.uploadedDocs, newDoc],
        rules: nextRules,
      };
      onProjectChange(updated);
      await onSaveProject(updated);
      toast.success(`Документът „${file.name}“ е анализиран и запазен.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Грешка при качване.");
    } finally {
      setIsUploading(false);
      e.target.value = "";
    }
  };

  const handleGenerateSection = async (sectionKey: string) => {
    const sec = project.report.textSections.find((s) => s.key === sectionKey);
    if (!sec) return;
    setGeneratingKey(sectionKey);
    try {
      const res = await fetch("/api/ai/mms/generate-section", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId,
          year: project.year,
          mode: "report",
          sectionKey,
          sectionTitle: sec.title,
          factsPayload: {
            passport,
            rules: project.rules,
            approvedTotalEur: approvedTotal,
            limitCaps,
            subsidy: selectedSubsidy,
            athletesCount: liveContext.athletes.length,
            licensedAthletesCount: liveContext.athletes.filter(
              (a) => a.isLicensed
            ).length,
            nationalTeamAthletes: liveContext.athletes.filter(
              (a) => a.isNationalTeamAthlete
            ),
            sportsSchoolAthletes: liveContext.athletes.filter(
              (a) => a.enteredSportsSchool
            ),
            trips: liveContext.trips,
            standingsWithCompetition: liveContext.standings,
            documentRegistry: project.report.documentRegistry,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Грешка при генериране.");

      const nextSections = project.report.textSections.map((s) =>
        s.key === sectionKey
          ? { ...s, content: json.content, updatedAt: new Date().toISOString() }
          : s
      );
      onProjectChange({
        ...project,
        report: { ...project.report, textSections: nextSections },
      });
      toast.success(`Секция „${sec.title}“ е генерирана по реални факти.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Грешка при AI.");
    } finally {
      setGeneratingKey(null);
    }
  };

  const missingPaymentCount = project.report.documentRegistry.filter(
    (r) => !r.hasPaymentProof
  ).length;

  return (
    <div className="space-y-6">
      <MmsReportInsightsCard
        siteId={siteId}
        project={project}
        liveContext={liveContext}
        onInsertStandingsText={(text) => {
          const sections = [...(project.report.textSections || [])];
          const targetIdx = sections.findIndex(
            (s) =>
              s.key.toLowerCase().includes("result") ||
              s.title.toLowerCase().includes("резултат") ||
              s.title.toLowerCase().includes("класиран")
          );
          if (targetIdx >= 0) {
            sections[targetIdx] = {
              ...sections[targetIdx],
              content: sections[targetIdx].content
                ? `${sections[targetIdx].content}\n\n${text}`
                : text,
              updatedAt: new Date().toISOString(),
            };
          } else {
            sections.push({
              key: `standings_${project.year}`,
              title: `Постигнати спортни резултати (${project.year} г.)`,
              content: text,
              sourceLabel: "Модул „Класирания“ (/reports/standings)",
              updatedAt: new Date().toISOString(),
            });
          }
          onProjectChange({
            ...project,
            report: { ...project.report, textSections: sections },
          });
        }}
      />
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge className="bg-indigo-100 text-indigo-800">
            Одобрена субсидия: {approvedTotal.toFixed(2)} € (
            {toBgn(approvedTotal).toFixed(2)} лв.)
          </Badge>
          <Badge variant="outline">
            Макс. Възст. ({project.rules.maxRecoveryPct}%):{" "}
            {limitCaps.recoveryMax.toFixed(2)} €
          </Badge>
          <Badge variant="outline">
            Макс. МТО ({project.rules.maxMtoPct}%):{" "}
            {limitCaps.mtoMax.toFixed(2)} €
          </Badge>
          <Badge variant="outline">
            Макс. Треньори ({project.rules.maxCoachesPct}%):{" "}
            {limitCaps.coachesMax.toFixed(2)} €
          </Badge>
          <Badge variant="outline">
            Срок за отчет: {project.rules.reportDeadline}
          </Badge>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              exportMmsSectionsToWord(
                `Съдържателен отчет ММС ${project.year} (Приложение 3)`,
                passport,
                project.report.textSections,
                `MMS_Otchet_Pril3_${project.year}.doc`
              )
            }
            className="gap-1.5 text-xs"
          >
            <FileText className="size-3.5 text-blue-600" /> Word (Прил. 3)
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportMmsReportExcel(project, passport, liveContext)}
            className="gap-1.5 text-xs"
          >
            <FileSpreadsheet className="size-3.5 text-emerald-600" /> Excel
            (Прил. 3 и 4)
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
            {isSaving ? "Запис..." : "Запази отчета"}
          </Button>
        </div>
      </div>

      {/* 1. Качване на Договор РСК и Отчетни бланки */}
      <BentoCard className="rounded-2xl border border-border/80 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              1. Договор РСК ({project.year} г.) и формуляри за отчитане
            </h3>
            <p className="text-xs text-muted-foreground">
              Качете подписания Договор с ММС (за да се извлекат точните лимити)
              и годишните бланки (Приложение 3, 4, 5).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={uploadKind}
              onValueChange={(v) => setUploadKind(v as MmsDocKind)}
            >
              <SelectTrigger className="h-9 w-56 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="contract">Договор РСК (одобрен)</SelectItem>
                <SelectItem value="report_content">
                  Съдържателен отчет (Прил. 3)
                </SelectItem>
                <SelectItem value="report_finance">
                  Финансов отчет (Прил. 4)
                </SelectItem>
                <SelectItem value="declaration">
                  Декларация (Прил. 5)
                </SelectItem>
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
                accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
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
                className="flex items-start justify-between gap-2 rounded-xl border border-border/70 bg-muted/50/60 p-3 text-xs "
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Badge className="bg-emerald-100 text-emerald-800 text-[10px]">
                      ✓ Качен
                    </Badge>
                    <span className="truncate">{d.name}</span>
                  </div>
                  {d.extractedSummary && (
                    <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">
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
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-white px-2 text-[11px] font-medium text-indigo-600 hover:bg-muted/50 "
                    >
                      <ExternalLink className="size-3" />
                      Преглед
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </BentoCard>

      {/* 2. Опис на документите (Приложение 4, лист 2) */}
      <BentoCard className="rounded-2xl border border-border/80 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
              <ListChecks className="size-4 text-indigo-600" />
              2. Опис на счетоводните документи (Приложение 4 — подредба по
              дейности)
            </h3>
            <p className="text-xs text-muted-foreground">
              По чл. 7 от Договора документите се подреждат по финансирани
              дейности с последователна номерация и приложен платежен документ.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {missingPaymentCount > 0 && (
              <Badge className="gap-1 bg-rose-100 text-rose-800">
                <AlertTriangle className="size-3.5" /> Липсва платежно:{" "}
                {missingPaymentCount} бр.
              </Badge>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={handleRebuildRegistryFromSystem}
              className="gap-1.5 text-xs"
            >
              <RefreshCw className="size-3.5 text-indigo-600" />
              Зареди от Склад и Субсидии
            </Button>
          </div>
        </div>

        {project.report.documentRegistry.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground ">
            Натиснете „Зареди от Склад и Субсидии“, за да извлечете автоматично
            всички фактури и платежни нареждания.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 text-[11px] font-semibold uppercase text-muted-foreground dark:text-muted-300">
                <tr>
                  <th className="px-2.5 py-2">№</th>
                  <th className="px-2.5 py-2">Дейност</th>
                  <th className="px-2.5 py-2">№ Док. / Дата</th>
                  <th className="px-2.5 py-2">Доставчик и описание</th>
                  <th className="px-2.5 py-2 text-right">Сума EUR (BGN)</th>
                  <th className="px-2.5 py-2">Платежен документ</th>
                  <th className="px-2.5 py-2 text-right">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {project.report.documentRegistry.map((row) => (
                  <tr key={row.id}>
                    <td className="px-2.5 py-2 font-bold">{row.orderNo}</td>
                    <td className="px-2.5 py-2">
                      <Badge variant="outline" className="text-[10px]">
                        т. {row.activityCode}
                      </Badge>{" "}
                      <span className="text-[11px] text-muted-foreground">
                        {row.activityLabel}
                      </span>
                    </td>
                    <td className="px-2.5 py-2">
                      {row.docNumber} · {row.docDate}
                    </td>
                    <td className="px-2.5 py-2">
                      <div className="font-medium">{row.supplier}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {row.description}
                      </div>
                    </td>
                    <td className="px-2.5 py-2 text-right font-semibold">
                      {row.amountEur.toFixed(2)} €{" "}
                      <span className="block text-[10px] font-normal text-muted-foreground">
                        {toBgn(row.amountEur).toFixed(2)} лв.
                      </span>
                    </td>
                    <td className="px-2.5 py-2">
                      {row.hasPaymentProof ? (
                        <Badge className="gap-1 bg-emerald-100 text-emerald-800 text-[10px]">
                          <CheckCircle2 className="size-3" />{" "}
                          {row.paymentDocInfo}
                        </Badge>
                      ) : (
                        <Badge className="gap-1 bg-rose-100 text-rose-800 text-[10px]">
                          <AlertTriangle className="size-3" /> Липсва платежно
                        </Badge>
                      )}
                    </td>
                    <td className="px-2.5 py-2 text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 text-rose-600"
                        onClick={() =>
                          onProjectChange({
                            ...project,
                            report: {
                              ...project.report,
                              documentRegistry:
                                project.report.documentRegistry.filter(
                                  (x) => x.id !== row.id
                                ),
                            },
                          })
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </BentoCard>

      {/* 3. Таблици по Приложение 3 (точна структура т. 1–7) */}
      <BentoCard className="rounded-2xl border border-border/80 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Trophy className="size-4 text-amber-500" />
            3. Таблици на Съдържателния отчет (Приложение 3 — т. 1 до т. 7)
          </h3>
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge variant="outline">
              т. 1 Спортисти:{" "}
              {liveContext.athletes.filter((a) => a.isLicensed).length}
            </Badge>
            <Badge variant="outline">
              т. 2 ДСК и Нац.:{" "}
              {liveContext.standings.filter((s) => s.category !== "msk").length}
            </Badge>
            <Badge variant="outline">
              т. 3 МСК:{" "}
              {liveContext.standings.filter((s) => s.category === "msk").length}
            </Badge>
            <Badge variant="outline">
              т. 6 Треньори: {passport.coaches.length}
            </Badge>
          </div>
        </div>

        <div className="space-y-4">
          {/* Таблица т. 2 ДСК / Национални */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-xs font-semibold text-foreground/80">
                т. 2. Участия в състезания от ДСК и Национални турнири (8
                колони)
              </p>
              <Button
                variant="outline"
                size="sm"
                className="h-7 gap-1 text-[11px]"
                onClick={async () => {
                  const rows = liveContext.standings
                    .filter((s) => s.category !== "msk")
                    .map((s) =>
                      [
                        s.tournamentTitle,
                        s.partnerName
                          ? `${s.athleteName} / ${s.partnerName}`
                          : s.athleteName,
                        s.location || "",
                        s.period || s.tournamentDate,
                        s.ageGroup,
                        s.discipline,
                        s.place,
                        s.competitionCount || "",
                      ].join("\t")
                    )
                    .join("\n");
                  await navigator.clipboard.writeText(rows);
                  toast.success(
                    "Таблица т. 2 е копирана (готова за поставяне в Word/Excel)."
                  );
                }}
              >
                <Copy className="size-3" /> Копирай т. 2
              </Button>
            </div>
            <div className="max-h-64 overflow-auto rounded-xl border border-border/70">
              <table className="w-full text-left text-[11px]">
                <thead className="sticky top-0 bg-muted/50 font-semibold uppercase text-muted-foreground dark:text-muted-300">
                  <tr>
                    <th className="px-2 py-1.5">Вид състезание</th>
                    <th className="px-2 py-1.5">Спортист</th>
                    <th className="px-2 py-1.5">Място</th>
                    <th className="px-2 py-1.5">Период</th>
                    <th className="px-2 py-1.5">Възраст</th>
                    <th className="px-2 py-1.5">Дисциплина</th>
                    <th className="px-2 py-1.5 text-center">Класиране</th>
                    <th className="px-2 py-1.5 text-center">Конкуренция</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {liveContext.standings
                    .filter((s) => s.category !== "msk")
                    .map((s) => (
                      <tr key={s.id}>
                        <td className="px-2 py-1.5 font-medium">
                          {s.tournamentTitle}
                        </td>
                        <td className="px-2 py-1.5">
                          {s.partnerName
                            ? `${s.athleteName} / ${s.partnerName}`
                            : s.athleteName}
                        </td>
                        <td className="px-2 py-1.5 text-muted-foreground">
                          {s.location || "—"}
                        </td>
                        <td className="px-2 py-1.5 text-muted-foreground">
                          {s.period || s.tournamentDate}
                        </td>
                        <td className="px-2 py-1.5">{s.ageGroup}</td>
                        <td className="px-2 py-1.5">{s.discipline}</td>
                        <td className="px-2 py-1.5 text-center font-bold">
                          {s.place}
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          {s.competitionCount || "—"}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Таблица т. 3 МСК */}
          {liveContext.standings.some((s) => s.category === "msk") && (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground/80">
                  т. 3. Участия в международни състезания — МСК (8 колони)
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-[11px]"
                  onClick={async () => {
                    const rows = liveContext.standings
                      .filter((s) => s.category === "msk")
                      .map((s) =>
                        [
                          s.tournamentTitle,
                          s.period || s.tournamentDate,
                          s.location || "",
                          s.partnerName
                            ? `${s.athleteName} / ${s.partnerName}`
                            : s.athleteName,
                          s.ageGroup,
                          s.discipline,
                          s.place,
                          s.competitionCount || "",
                        ].join("\t")
                      )
                      .join("\n");
                    await navigator.clipboard.writeText(rows);
                    toast.success("Таблица т. 3 (МСК) е копирана.");
                  }}
                >
                  <Copy className="size-3" /> Копирай т. 3
                </Button>
              </div>
              <div className="max-h-48 overflow-auto rounded-xl border border-border/70">
                <table className="w-full text-left text-[11px]">
                  <thead className="sticky top-0 bg-muted/50 font-semibold uppercase text-muted-foreground dark:text-muted-300">
                    <tr>
                      <th className="px-2 py-1.5">Вид състезание</th>
                      <th className="px-2 py-1.5">Период</th>
                      <th className="px-2 py-1.5">Място</th>
                      <th className="px-2 py-1.5">Спортист</th>
                      <th className="px-2 py-1.5">Възраст</th>
                      <th className="px-2 py-1.5">Дисциплина</th>
                      <th className="px-2 py-1.5 text-center">Класиране</th>
                      <th className="px-2 py-1.5 text-center">Конкуренция</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {liveContext.standings
                      .filter((s) => s.category === "msk")
                      .map((s) => (
                        <tr key={s.id}>
                          <td className="px-2 py-1.5 font-medium">
                            {s.tournamentTitle}
                          </td>
                          <td className="px-2 py-1.5 text-muted-foreground">
                            {s.period || s.tournamentDate}
                          </td>
                          <td className="px-2 py-1.5 text-muted-foreground">
                            {s.location || "—"}
                          </td>
                          <td className="px-2 py-1.5">
                            {s.partnerName
                              ? `${s.athleteName} / ${s.partnerName}`
                              : s.athleteName}
                          </td>
                          <td className="px-2 py-1.5">{s.ageGroup}</td>
                          <td className="px-2 py-1.5">{s.discipline}</td>
                          <td className="px-2 py-1.5 text-center font-bold">
                            {s.place}
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            {s.competitionCount || "—"}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </BentoCard>

      {/* 4. Текстови раздели на Приложение 3 */}
      <BentoCard className="rounded-2xl border border-border/80 p-5">
        <h3 className="mb-3 text-sm font-bold text-foreground">
          4. Съдържателен отчет (Приложение 3 — само по факти, без измислици)
        </h3>
        <div className="space-y-4">
          {project.report.textSections.map((sec) => (
            <div
              key={sec.key}
              className="rounded-xl border border-border/70 p-4"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-foreground">
                    {sec.title}
                  </h4>
                  <p className="text-[11px] text-muted-foreground">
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
                rows={8}
                value={sec.content}
                onChange={(e) => {
                  const nextSections = project.report.textSections.map((s) =>
                    s.key === sec.key ? { ...s, content: e.target.value } : s
                  );
                  onProjectChange({
                    ...project,
                    report: { ...project.report, textSections: nextSections },
                  });
                }}
                placeholder="Натиснете „Генерирай по факти“ или редактирайте ръчно..."
                className="text-xs leading-relaxed"
              />
            </div>
          ))}
        </div>

        {/* Приложение 5 Декларация */}
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-border/70 bg-muted/50/50 p-3 ">
          <Checkbox
            id="mms-decl-5"
            checked={project.report.declarationConfirmed}
            onCheckedChange={(checked) =>
              onProjectChange({
                ...project,
                report: {
                  ...project.report,
                  declarationConfirmed: Boolean(checked),
                },
              })
            }
          />
          <Label htmlFor="mms-decl-5" className="cursor-pointer text-xs">
            Потвърждавам проверка за Приложение 5: Отчетените разходи по Договор
            РСК ({project.year} г.) не са финансирани по друг проект, програма
            или публичен източник.
          </Label>
        </div>
      </BentoCard>

      {/* 5. Протокол и Решение на УС за Отчитане */}
      <MmsProtocolEditor
        protocol={project.report.protocol}
        passport={passport}
        liveContext={liveContext}
        year={project.year}
        onChange={(nextProto) =>
          onProjectChange({
            ...project,
            report: { ...project.report, protocol: nextProto },
          })
        }
      />
    </div>
  );
}
