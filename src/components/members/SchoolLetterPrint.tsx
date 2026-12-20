"use client";

import { Calendar } from "lucide-react";
import { useParams, useSearchParams } from "next/navigation";
import React, { useCallback, useEffect, useMemo, useState } from "react";

import { PrintableDocumentShell } from "@/components/members/documents/PrintableDocumentShell";
import {
  ChairpersonSignatureControl,
  ChairpersonSignatureLine,
} from "@/components/shared/members/ChairpersonSignatureControl";
import { ClubOfficialDocumentHeader } from "@/components/shared/members/ClubOfficialDocumentHeader";
import { useChairpersonSignature } from "@/hooks/useChairpersonSignature";
import { useMemberProfile } from "@/hooks/useMemberProfile";
import { getDocumentTemplatesAction } from "@/lib/actions/document-templates";
import { getEventsFeedAction } from "@/lib/actions/events";
import { formatFullName } from "@/lib/utils";
import type { ScheduleEvent } from "@/types";
import {
  DOCUMENT_NUMBER_LABELS,
  type DocumentNumberKey,
} from "@/types/document-number.types";
import { DEFAULT_OFFICIAL_TEMPLATES } from "@/types/document-template.types";

type FieldKey =
  "school" | "memberName" | "grade" | "dateFrom" | "dateTo" | "event";

const FIELD_MIN_CH: Record<FieldKey, number> = {
  school: 28,
  memberName: 24,
  grade: 6,
  dateFrom: 12,
  dateTo: 12,
  event: 0,
};

const FIELD_HINT: Record<FieldKey, string> = {
  school: "учебно заведение",
  memberName: "име на ученика",
  grade: "клас",
  dateFrom: "дд.мм.гггг",
  dateTo: "дд.мм.гггг",
  event: "събитие / турнир / тренировъчен процес",
};

const MULTILINE: FieldKey[] = ["school", "event"];

const todayIso = () => new Date().toISOString().slice(0, 10);

const formatBgDate = (iso: string) => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
};

const parseBgDateToIso = (bg: string): string | null => {
  const m = bg.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

const formatSofiaDateFromIso = (isoStr?: string) => {
  if (!isoStr) return "";
  const parsed = new Date(isoStr);
  if (Number.isNaN(parsed.getTime())) return "";
  const isoDay = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Sofia",
  }).format(parsed);
  return formatBgDate(isoDay);
};

const getSofiaIsoDaysBefore = (isoStr?: string, days = 2): string => {
  if (!isoStr) return "";
  const parsed = new Date(isoStr);
  if (Number.isNaN(parsed.getTime())) return "";
  const sofiaDay = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Sofia",
  }).format(parsed);
  const [y, m, d] = sofiaDay.split("-").map(Number);
  if (!y || !m || !d) return "";
  const utc = new Date(Date.UTC(y, m - 1, d));
  utc.setUTCDate(utc.getUTCDate() - days);
  return utc.toISOString().slice(0, 10);
};

const normalizeLegacySchoolText = (raw: string): string =>
  raw
    .replaceAll("Молим да бъде освободен/а/", "Моля да бъде освободен/а/")
    .replaceAll("Госпо/дин/жо Директор ,", "Господин/Госпожо Директор,")
    .replaceAll(
      "„Бадминтон клуб Гълъбово” гр.Гълъбово",
      "„Бадминтон клуб Гълъбово“, гр. Гълъбово,"
    )
    .replaceAll("ПРЕДСЕДАТЕЛ : /М.Георгиева/", "ПРЕДСЕДАТЕЛ: /М. Георгиева/");

const normalizeTemplatePlaceholders = (raw: string): string => {
  if (raw.includes("{{memberName}}")) return raw;
  return raw
    .replace(/(учени\/кът\/чката\s+)_{3,}/u, "$1{{memberName}}")
    .replace(/(от\s+)_{3,}(\s+клас)/u, "$1{{grade}}$2")
    .replace(
      /(за времето от\s+)_{3,}(\s+до\s+)_{3,}/u,
      "$1{{dateFrom}}$2{{dateTo}}"
    )
    .replace(/(участие в\s+)_{3,}/u, "$1{{event}}");
};

interface SchoolLetterPrintProps {
  templateId: string;
  /** Document type used for the issued document number */
  documentKey: DocumentNumberKey;
  /** Label above the chairperson signature line */
  signatureLabel: string;
  /** Text under the signature line */
  signatureCaption: string;
}

/**
 * Printable school letter. The text always comes from the central template
 * catalog (/documents); the member's name and school are filled in
 * automatically and every field stays editable directly in the document.
 */
export const SchoolLetterPrint = ({
  templateId,
  documentKey,
  signatureLabel,
  signatureCaption,
}: SchoolLetterPrintProps) => {
  const params = useParams();
  const searchParams = useSearchParams();
  const requestedEventId = searchParams?.get("eventId") || "";
  const memberId = params.id as string;
  const { member, loading } = useMemberProfile(memberId);
  const chairperson = useChairpersonSignature();

  const defaultTpl = DEFAULT_OFFICIAL_TEMPLATES.find(
    (t) => t.id === templateId
  );
  const [content, setContent] = useState<string>(defaultTpl?.content || "");
  const [version, setVersion] = useState<number>(defaultTpl?.version || 1);
  const [values, setValues] = useState<Record<FieldKey, string>>({
    school: "",
    memberName: "",
    grade: "",
    dateFrom: "",
    dateTo: "",
    event: "",
  });
  const [date, setDate] = useState<string>(todayIso());
  const [dateText, setDateText] = useState<string>(() =>
    formatBgDate(todayIso())
  );
  const [initialized, setInitialized] = useState(false);
  const [scheduleEvents, setScheduleEvents] = useState<ScheduleEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>("");

  const applyScheduleEvent = useCallback((ev: ScheduleEvent | undefined) => {
    if (!ev) return;
    const fromStr = formatSofiaDateFromIso(ev.startDate);
    const toStr = formatSofiaDateFromIso(ev.endDate) || fromStr;
    const loc = ev.location?.trim();
    const period =
      fromStr && toStr && fromStr !== toStr
        ? `${fromStr} – ${toStr} г.`
        : fromStr
          ? `${fromStr} г.`
          : "";
    const metaParts = [
      loc && !ev.title.toLowerCase().includes(loc.toLowerCase()) ? loc : "",
      period,
    ].filter(Boolean);
    const eventLabel =
      metaParts.length > 0 ? `${ev.title} (${metaParts.join(", ")})` : ev.title;
    setValues((prev) => ({
      ...prev,
      dateFrom: fromStr,
      dateTo: toStr,
      event: eventLabel,
    }));
    const suggestedIssueDate = getSofiaIsoDaysBefore(ev.startDate, 2);
    if (suggestedIssueDate) {
      setDate(suggestedIssueDate);
      setDateText(formatBgDate(suggestedIssueDate));
    }
  }, []);

  useEffect(() => {
    let active = true;
    getDocumentTemplatesAction()
      .then((res) => {
        if (!active || !res.success || !res.data) return;
        const tpl = res.data.find((t) => t.id === templateId);
        if (tpl) {
          setContent(normalizeLegacySchoolText(tpl.content));
          setVersion(tpl.version);
        }
      })
      .catch((err) => console.error("Error loading template:", err));
    return () => {
      active = false;
    };
  }, [templateId]);

  useEffect(() => {
    if (!member || initialized) return;
    setValues((prev) => ({
      ...prev,
      memberName: formatFullName(member),
      school: member.educationInstitution?.trim() || "",
    }));
    setInitialized(true);
  }, [member, initialized]);

  useEffect(() => {
    if (!member) return;
    let active = true;
    const siteId =
      typeof (member as { siteId?: unknown }).siteId === "string" &&
      (member as { siteId?: string }).siteId
        ? (member as { siteId?: string }).siteId!
        : "bkgalabovo";

    getEventsFeedAction({ siteId, timeframe: "all" })
      .then((res) => {
        if (!active || !res.success || !Array.isArray(res.events)) return;
        const rawEvents = (res.events as ScheduleEvent[]).filter(
          (ev) => !ev.isCancelled && !ev.clubNotParticipating
        );

        const isMemberParticipant = (ev: ScheduleEvent) =>
          (Array.isArray(ev.attendeeMemberIds) &&
            ev.attendeeMemberIds.includes(memberId)) ||
          (Array.isArray(ev.attendees) &&
            ev.attendees.some((a) => a.memberId === memberId));

        const nowMs = Date.now();
        const sorted = [...rawEvents].sort((a, b) => {
          const aPart = isMemberParticipant(a) ? 0 : 1;
          const bPart = isMemberParticipant(b) ? 0 : 1;
          if (aPart !== bPart) return aPart - bPart;

          const aUpcoming =
            new Date(a.endDate || a.startDate).getTime() >= nowMs ? 0 : 1;
          const bUpcoming =
            new Date(b.endDate || b.startDate).getTime() >= nowMs ? 0 : 1;
          if (aUpcoming !== bUpcoming) return aUpcoming - bUpcoming;

          return (
            new Date(b.startDate).getTime() - new Date(a.startDate).getTime()
          );
        });

        setScheduleEvents(sorted);

        // Prefer ?eventId= from URL, otherwise auto-select an upcoming event for this member
        const requestedMatch = requestedEventId
          ? sorted.find((ev) => ev.id === requestedEventId)
          : undefined;
        const autoMatch =
          requestedMatch ||
          sorted.find(
            (ev) =>
              isMemberParticipant(ev) &&
              new Date(ev.endDate || ev.startDate).getTime() >=
                nowMs - 24 * 60 * 60 * 1000 &&
              (ev.type === "competition" ||
                ev.type === "camp" ||
                ev.type === "event")
          );
        if (autoMatch) {
          setSelectedEventId(autoMatch.id);
          applyScheduleEvent(autoMatch);
        }
      })
      .catch((err) => console.error("Error loading schedule events:", err));

    return () => {
      active = false;
    };
  }, [member, memberId, applyScheduleEvent, requestedEventId]);

  const lines = useMemo(
    () => normalizeTemplatePlaceholders(content).split("\n"),
    [content]
  );

  if (loading) {
    return (
      <div className="p-8 text-sm text-muted-foreground">Зареждане...</div>
    );
  }
  if (!member) {
    return (
      <div className="p-8 text-sm text-muted-foreground">
        Членът не е намерен.
      </div>
    );
  }

  const fullName = formatFullName(member);

  const setValue = (key: FieldKey, value: string) =>
    setValues((p) => ({ ...p, [key]: value }));

  const renderField = (key: FieldKey) => {
    const value = values[key];
    if (key === "event") {
      return (
        <span
          key={value}
          role="textbox"
          aria-label={FIELD_HINT.event}
          tabIndex={0}
          contentEditable
          suppressContentEditableWarning
          onBlur={(e) => {
            const next = e.currentTarget.textContent || "";
            if (next !== value) {
              setValue("event", next);
            }
          }}
          className="inline rounded-sm border-b border-dotted border-slate-700 px-0.5 font-bold text-slate-950 outline-none focus:bg-amber-50 print:border-slate-800 empty:before:font-normal empty:before:text-slate-400 empty:before:content-[attr(data-placeholder)] print:empty:before:content-['']"
          data-placeholder={FIELD_HINT.event}
        >
          {value}
        </span>
      );
    }
    if (MULTILINE.includes(key)) {
      const estimatedRows = Math.max(1, Math.ceil((value.length || 1) / 36));
      return (
        <textarea
          value={value}
          rows={estimatedRows}
          placeholder={FIELD_HINT[key]}
          aria-label={FIELD_HINT[key]}
          onChange={(e) => setValue(key, e.target.value)}
          className="block w-full resize-none border-0 border-b border-dotted border-slate-700 bg-transparent p-0.5 text-left font-bold leading-snug text-slate-950 outline-none placeholder:font-normal placeholder:text-slate-400 focus:bg-amber-50 print:border-slate-800 print:placeholder:text-transparent"
        />
      );
    }
    return (
      <input
        type="text"
        value={value}
        size={Math.max(value.length + 2, FIELD_MIN_CH[key])}
        placeholder={FIELD_HINT[key]}
        aria-label={FIELD_HINT[key]}
        onChange={(e) => setValue(key, e.target.value)}
        className="inline-block max-w-full border-0 border-b border-dotted border-slate-700 bg-transparent px-1.5 text-center font-bold text-slate-950 outline-none placeholder:font-normal placeholder:text-slate-400 focus:bg-amber-50 print:border-slate-800 print:placeholder:text-transparent"
      />
    );
  };

  // Filter out addressee lines, placeholder rule lines, and legacy footer signature lines
  // because SchoolLetterPrint renders dedicated addressee and signature blocks.
  const bodyLines = lines.filter((l) => {
    const trimmed = l.trim();
    if (!trimmed) return false;
    if (trimmed.includes("До ДИРЕКТОРА") || trimmed.includes("{{school}}")) {
      return false;
    }
    if (/^[\s_–—-]+$/u.test(trimmed)) {
      return false;
    }
    if (/^гр\.\s*Гълъбово$/iu.test(trimmed)) {
      return false;
    }
    if (/^председател\s*:/iu.test(trimmed)) {
      return false;
    }
    return true;
  });

  const renderBodyLine = (line: string, idx: number) => {
    if (!line.trim()) return <div key={idx} className="h-2" />;
    const parts = line.split(/(\{\{\w+\}\})/g);

    // Formal salutation
    if (
      line.includes("Госпо/дин/жо Директор") ||
      line.includes("Господин/жо Директор") ||
      line.includes("Уважаеми/а Господин/Госпожо Директор")
    ) {
      return (
        <p
          key={idx}
          className="mt-4 mb-2 font-serif font-bold text-slate-900 text-[11pt]"
        >
          Уважаеми/а Господин/Госпожо Директор,
        </p>
      );
    }

    return (
      <p
        key={idx}
        className="indent-8 text-justify leading-relaxed text-slate-900"
      >
        {parts.map((part, i) => {
          const match = part.match(/^\{\{(\w+)\}\}$/);
          if (!match) {
            return <span key={i}>{part}</span>;
          }
          const key = match[1] as FieldKey;
          return key in values ? (
            <span key={i}>{renderField(key)}</span>
          ) : (
            <span key={i}>{part}</span>
          );
        })}
      </p>
    );
  };

  return (
    <PrintableDocumentShell
      memberId={memberId}
      memberName={fullName}
      documentTitle={DOCUMENT_NUMBER_LABELS[documentKey]}
      printButtonLabel="Принтирай (A4)"
      printPageMargin="12mm 15mm 12mm 15mm"
      printFontSize="11pt"
      printLineHeight="1.45"
      printAreaClassName="font-serif text-[11pt] leading-relaxed"
      screenHint={
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="school-letter-event-select"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground/85"
            >
              <Calendar className="size-3.5 text-blue-600 dark:text-blue-400" />
              Събитие от графика:
            </label>
            <select
              id="school-letter-event-select"
              value={selectedEventId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedEventId(nextId);
                const found = scheduleEvents.find((ev) => ev.id === nextId);
                applyScheduleEvent(found);
              }}
              className="h-8 max-w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-800 outline-none focus:border-blue-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="">
                {scheduleEvents.length === 0
                  ? "Няма налични събития в графика"
                  : "— Изберете събитие от графика за автоматично попълване —"}
              </option>
              {scheduleEvents.filter((ev) => ev.type !== "training").length >
                0 && (
                <optgroup label="Състезания, лагери и събития">
                  {scheduleEvents
                    .filter((ev) => ev.type !== "training")
                    .map((ev) => {
                      const isParticipant =
                        (Array.isArray(ev.attendeeMemberIds) &&
                          ev.attendeeMemberIds.includes(memberId)) ||
                        (Array.isArray(ev.attendees) &&
                          ev.attendees.some((a) => a.memberId === memberId));
                      const dateLabel = formatSofiaDateFromIso(ev.startDate);
                      return (
                        <option key={ev.id} value={ev.id}>
                          {isParticipant ? "✓ " : ""}[{dateLabel}] {ev.title}
                          {ev.location ? ` — ${ev.location}` : ""}
                        </option>
                      );
                    })}
                </optgroup>
              )}
              {scheduleEvents.filter((ev) => ev.type === "training").length >
                0 && (
                <optgroup label="Тренировки">
                  {scheduleEvents
                    .filter((ev) => ev.type === "training")
                    .slice(0, 30)
                    .map((ev) => {
                      const isParticipant =
                        (Array.isArray(ev.attendeeMemberIds) &&
                          ev.attendeeMemberIds.includes(memberId)) ||
                        (Array.isArray(ev.attendees) &&
                          ev.attendees.some((a) => a.memberId === memberId));
                      const dateLabel = formatSofiaDateFromIso(ev.startDate);
                      return (
                        <option key={ev.id} value={ev.id}>
                          {isParticipant ? "✓ " : ""}[{dateLabel}] {ev.title}
                          {ev.location ? ` — ${ev.location}` : ""}
                        </option>
                      );
                    })}
                </optgroup>
              )}
            </select>
          </div>
          <p>
            Официален клубен образец v{version}. Изберете събитие от графика или
            редактирайте полетата директно в документа. Името и училището се
            попълват автоматично от профила на члена.
          </p>
        </div>
      }
      toolbarActions={
        <ChairpersonSignatureControl
          signatureUrl={chairperson.signatureUrl}
          isApplied={chairperson.isApplied}
          dialogOpen={chairperson.dialogOpen}
          setDialogOpen={chairperson.setDialogOpen}
          toggleApplied={chairperson.toggleApplied}
          handleSaveSignature={chairperson.handleSaveSignature}
          handleRemoveSignature={chairperson.handleRemoveSignature}
        />
      }
    >
      <ClubOfficialDocumentHeader
        documentKey={documentKey}
        overrideDate={`${formatBgDate(date)} г.`}
      />

      {/* Executive Addressee Block (Aligned to Right) */}
      <div className="mb-6 mt-3 flex justify-end">
        <div className="w-[55%] space-y-1 text-left font-serif">
          <p className="font-bold tracking-wider text-slate-950 text-[10.5pt] uppercase">
            ДО ДИРЕКТОРА НА
          </p>
          <div className="font-bold">{renderField("school")}</div>
          <p className="text-[8.5pt] text-slate-500 italic">
            / наименование на учебното заведение /
          </p>
        </div>
      </div>

      {/* Letter Body */}
      <div className="space-y-3 font-serif text-[11pt]">
        {bodyLines.map(renderBodyLine)}
      </div>

      {/* Institutional Sign-off and Signature Block */}
      <div className="mt-14 flex items-end justify-between font-serif text-[11pt]">
        <div className="space-y-1">
          <p className="font-medium text-slate-800">гр. Гълъбово</p>
          <div className="inline-flex items-baseline gap-1 font-medium">
            <span>Дата:</span>
            <input
              type="text"
              value={dateText}
              onChange={(e) => {
                const raw = e.target.value;
                setDateText(raw);
                const parsedIso = parseBgDateToIso(raw);
                if (parsedIso) {
                  setDate(parsedIso);
                }
              }}
              placeholder="дд.мм.гггг"
              aria-label="Дата на издаване"
              className="w-28 border-b border-dotted border-slate-600 bg-transparent px-0.5 text-center font-serif text-[11pt] font-medium outline-none focus:border-blue-600 print:border-solid print:border-slate-700"
            />
            <span>г.</span>
          </div>
        </div>

        <div className="min-w-60 text-center font-serif">
          <p className="mb-2 font-bold uppercase tracking-wider text-[10.5pt] text-slate-950">
            {signatureLabel}
          </p>
          <ChairpersonSignatureLine
            isApplied={chairperson.isApplied}
            signatureUrl={chairperson.signatureUrl}
            caption={signatureCaption}
            lineWidthClass="w-48"
          />
        </div>
      </div>
    </PrintableDocumentShell>
  );
};
