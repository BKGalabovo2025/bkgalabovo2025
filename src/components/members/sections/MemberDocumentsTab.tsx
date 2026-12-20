"use client";

import {
  AlertTriangle,
  Calendar,
  CheckCircle,
  ClipboardCheck,
  Contact,
  ExternalLink,
  Eye,
  FileText,
  GraduationCap,
  Link as LinkIcon,
  Loader2,
  LucideIcon,
  MoreHorizontal,
  Printer,
  ScrollText,
  ShieldCheck,
  Stethoscope,
  Trash2,
  Upload,
  UserMinus,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { OfficialDocumentRenderer } from "@/components/documents/OfficialDocumentRenderer";
import { ViewSignedDocumentDialog } from "@/components/documents/ViewSignedDocumentDialog";
import { DocumentRequestsHistory } from "@/components/members/DocumentRequestsHistory";
import { GenerateDocumentLinkDialog } from "@/components/members/GenerateDocumentLinkDialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/auth-context";
import { useClubFeeServices } from "@/hooks/useClubFeeServices";
import {
  deleteDeclarationAction,
  getMemberDeclarationsAction,
} from "@/lib/actions/declarations";
import { getMemberDocumentRequestsAction } from "@/lib/actions/document-requests";
import { getDocumentTemplatesAction } from "@/lib/actions/document-templates";
import { getEventsFeedAction } from "@/lib/actions/events";
import { uploadAdminMedicalCertificateAction } from "@/lib/actions/members";
import { confirmDialog } from "@/lib/confirm-dialog";
import { getCalendarYearValidity } from "@/lib/document-validity";
import { isMatchingParticipation } from "@/lib/services-fees";
import { cn } from "@/lib/utils";
import { Member, ScheduleEvent, SignedDeclaration } from "@/types";
import { DocumentRequest, DocumentType } from "@/types/document-request.types";
import { DocumentTemplate } from "@/types/document-template.types";

// ── Types ─────────────────────────────────────────────────────────────────────

type DocumentField =
  | "signedDeclaration"
  | "medicalCertificate"
  | "isLicensed"
  | "travelDeclaration"
  | "safetyInstruction"
  | "internalRules"
  | "membershipApplication"
  | "terminationRequest"
  | "amateurContract"
  | "licenseApplication";

interface MemberDocumentsTabProps {
  member: Member;
  formatDocDate: (isoString: string | null | undefined) => string | null;
  updateDocumentStatus: (
    baseField: DocumentField,
    action: "print" | "submit" | "cancel"
  ) => Promise<void>;
  onRefresh?: () => Promise<unknown>;
}

// ── DocumentRow sub-component ────────────────────────────────────────────────

interface DocumentRowProps {
  icon: LucideIcon;
  altIcon?: LucideIcon;
  isCompleted: boolean;
  title: string;
  version?: number;
  statusText: string | React.ReactNode;
  printLabel?: string;
  submitLabel: string;
  cancelLabel?: string;
  /** Button variant when not completed. Defaults to dark (zinc-950). */
  pendingVariant?: "dark" | "danger";
  onPrint: () => void;
  onToggle?: () => void;
  onGenerateLink?: () => void;
  onViewSignature?: () => void;
  onUploadFile?: () => void;
  onViewFile?: () => void;
  templateHref?: string;
  onPreviewTemplate?: () => void;
}

const DocumentRow = ({
  icon: Icon,
  altIcon: AltIcon,
  isCompleted,
  title,
  version,
  statusText,
  submitLabel,
  cancelLabel = "Отмени",
  pendingVariant = "dark",
  onPrint,
  onToggle,
  onGenerateLink,
  onViewSignature,
  onUploadFile,
  onViewFile,
  templateHref,
  onPreviewTemplate,
}: DocumentRowProps) => {
  const IconComponent = isCompleted || !AltIcon ? Icon : AltIcon;

  const pendingClass =
    pendingVariant === "danger"
      ? "bg-rose-500 text-white border-rose-500 hover:bg-rose-600"
      : "bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 border-zinc-950 dark:border-zinc-100 hover:bg-zinc-800 dark:hover:bg-zinc-200";

  const hasMemberActions = Boolean(
    onViewSignature || onViewFile || onUploadFile || onGenerateLink
  );
  const hasTemplateActions = Boolean(onPreviewTemplate || templateHref);
  const hasMenuActions = hasMemberActions || hasTemplateActions;

  return (
    <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-border/60 bg-card/70 px-4 py-3 transition-colors hover:bg-muted/30 sm:flex-row sm:items-center sm:gap-4 sm:px-5 sm:py-3.5">
      <div className="flex min-w-0 w-full items-center gap-3 sm:gap-3.5">
        <div
          className={cn(
            "shrink-0 rounded-xl p-2.5",
            isCompleted
              ? "bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950"
              : "border border-border/60 bg-muted/40 text-muted-foreground"
          )}
        >
          <IconComponent className="size-4 sm:size-5" strokeWidth={1.6} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="truncate text-xs font-semibold text-foreground sm:text-sm">
              {title}
            </h4>
            {version !== undefined &&
              (onPreviewTemplate ? (
                <button
                  type="button"
                  onClick={onPreviewTemplate}
                  title="Бърз преглед на шаблона"
                  className="inline-flex items-center gap-0.5 rounded-md border border-border/60 bg-muted/60 px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground transition-colors hover:border-foreground/30 hover:bg-muted hover:text-foreground"
                >
                  v{version}
                  <ExternalLink className="size-2.5" strokeWidth={2} />
                </button>
              ) : templateHref ? (
                <Link
                  href={templateHref}
                  title="Отвори шаблона в /documents/templates"
                  className="inline-flex items-center gap-0.5 rounded-md border border-border/60 bg-muted/60 px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground transition-colors hover:border-foreground/30 hover:bg-muted hover:text-foreground"
                >
                  v{version}
                  <ExternalLink className="size-2.5" strokeWidth={2} />
                </Link>
              ) : (
                <span className="inline-flex items-center rounded-md border border-border/60 bg-muted/40 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  v{version}
                </span>
              ))}
          </div>
          <div className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
            {statusText}
          </div>
        </div>
      </div>

      <div className="flex w-full shrink-0 items-center justify-end gap-1.5 sm:w-auto sm:gap-2">
        <Button
          variant="outline"
          size="sm"
          className="h-8 rounded-lg border-border/70 px-3 text-xs font-medium hover:bg-zinc-950 hover:text-white dark:hover:bg-zinc-100 dark:hover:text-zinc-950 sm:h-9"
          onClick={onPrint}
        >
          <Printer className="mr-1.5 size-3.5" strokeWidth={1.6} />
          Печат
        </Button>

        {onToggle && (
          <Button
            variant="outline"
            size="sm"
            className={cn(
              "h-8 rounded-lg border-border/70 px-3 text-xs font-medium sm:h-9",
              !isCompleted && pendingClass
            )}
            onClick={onToggle}
          >
            {isCompleted ? cancelLabel : submitLabel}
          </Button>
        )}

        {hasMenuActions && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="shrink-0 rounded-lg border-border/70 size-8 sm:size-9"
                aria-label={`Още действия за ${title}`}
                title="Още действия"
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {onViewSignature && (
                <DropdownMenuItem onClick={onViewSignature}>
                  <Eye className="mr-2 size-4 text-emerald-600 dark:text-emerald-400" />
                  Виж електронен подпис
                </DropdownMenuItem>
              )}
              {onViewFile && (
                <DropdownMenuItem onClick={onViewFile}>
                  <Eye className="mr-2 size-4 text-sky-600 dark:text-sky-400" />
                  Виж прикачен файл
                </DropdownMenuItem>
              )}
              {onUploadFile && (
                <DropdownMenuItem onClick={onUploadFile}>
                  <Upload className="mr-2 size-4 text-muted-foreground" />
                  Качи скан / файл
                </DropdownMenuItem>
              )}
              {onGenerateLink && (
                <DropdownMenuItem onClick={onGenerateLink}>
                  <LinkIcon className="mr-2 size-4 text-emerald-600 dark:text-emerald-400" />
                  Линк за онлайн подпис
                </DropdownMenuItem>
              )}
              {hasMemberActions && hasTemplateActions && (
                <DropdownMenuSeparator />
              )}
              {onPreviewTemplate && (
                <DropdownMenuItem onClick={onPreviewTemplate}>
                  <FileText className="mr-2 size-4 text-muted-foreground" />
                  Преглед на шаблона
                </DropdownMenuItem>
              )}
              {templateHref && (
                <DropdownMenuItem asChild>
                  <Link href={templateHref}>
                    <ExternalLink className="mr-2 size-4 text-muted-foreground" />
                    Редактирай шаблона
                  </Link>
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
};

// ── Status text helpers ───────────────────────────────────────────────────────

function completedText(
  label: string,
  date: string | null,
  rawIsoDate?: string | null
): React.ReactNode {
  const validity = rawIsoDate ? getCalendarYearValidity(rawIsoDate) : null;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="font-medium text-emerald-600 dark:text-emerald-400">
        {label} {date}
      </span>
      {validity && (
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border",
            validity.isExpired
              ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60"
              : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"
          )}
        >
          {validity.badgeText}
        </span>
      )}
      {validity?.isExpired && (
        <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
          (Изисква подновяване за {validity.currentYear} г.!)
        </span>
      )}
    </span>
  );
}

function printedText(label: string, date: string | null): React.ReactNode {
  return (
    <span>
      {label} {date}
    </span>
  );
}

type StatusResult = string | React.ReactNode;

function getMembershipStatus(
  member: Member,
  fmt: (d: string | null | undefined) => string | null
): StatusResult {
  if (member.hasMembershipApplication)
    return completedText(
      "Предадена на",
      fmt(member.membershipApplicationHandedAt),
      member.membershipApplicationHandedAt
    );
  if (member.membershipApplicationPrintedAt)
    return printedText(
      "Разпечатана на",
      fmt(member.membershipApplicationPrintedAt)
    );
  return "Основен документ за приемане в клуба.";
}

function getTerminationStatus(
  member: Member,
  fmt: (d: string | null | undefined) => string | null
): StatusResult {
  if (member.hasTerminationRequest)
    return completedText(
      "Предадена на",
      fmt(member.terminationRequestHandedAt),
      member.terminationRequestHandedAt
    );
  if (member.terminationRequestPrintedAt)
    return printedText(
      "Разпечатана на",
      fmt(member.terminationRequestPrintedAt)
    );
  return "Документ за прекратяване на членство.";
}

function getInternalRulesStatus(
  member: Member,
  fmt: (d: string | null | undefined) => string | null
): StatusResult {
  if (member.hasInternalRules)
    return completedText(
      "Приет на",
      fmt(member.internalRulesHandedAt),
      member.internalRulesHandedAt
    );
  if (member.internalRulesPrintedAt)
    return printedText("Разпечатан на", fmt(member.internalRulesPrintedAt));
  return "Правила за работа и етика в клуба.";
}

function getDeclarationStatus(
  member: Member,
  fmt: (d: string | null | undefined) => string | null
): StatusResult {
  if (member.hasSignedDeclaration)
    return completedText(
      "Предадена на",
      fmt(member.signedDeclarationHandedAt),
      member.signedDeclarationHandedAt
    );
  if (member.signedDeclarationPrintedAt)
    return printedText(
      "Разпечатана на",
      fmt(member.signedDeclarationPrintedAt)
    );
  return "Липсва декларация!";
}

function getTravelStatus(
  member: Member,
  fmt: (d: string | null | undefined) => string | null
): StatusResult {
  if (member.hasTravelDeclaration)
    return completedText(
      "Предадено на",
      fmt(member.travelDeclarationHandedAt),
      member.travelDeclarationHandedAt
    );
  if (member.travelDeclarationPrintedAt)
    return printedText(
      "Разпечатано на",
      fmt(member.travelDeclarationPrintedAt)
    );
  return "Съгласие за транспорт и спортни събития.";
}

function getSafetyStatus(
  member: Member,
  fmt: (d: string | null | undefined) => string | null
): StatusResult {
  if (member.hasSafetyInstruction)
    return completedText(
      "Предаден на",
      fmt(member.safetyInstructionHandedAt),
      member.safetyInstructionHandedAt
    );
  if (member.safetyInstructionPrintedAt)
    return printedText("Разпечатан на", fmt(member.safetyInstructionPrintedAt));
  return "Правила за пътуване и състезания.";
}

function getLicenseStatus(
  member: Member,
  fmt: (d: string | null | undefined) => string | null
): StatusResult {
  if (member.isLicensed)
    return completedText(
      "Активна от",
      fmt(member.isLicensedHandedAt),
      member.isLicensedHandedAt
    );
  if (member.isLicensedPrintedAt)
    return printedText("Разпечатана на", fmt(member.isLicensedPrintedAt));
  return "Няма активна картотека.";
}

function getMedicalStatus(
  member: Member,
  fmt: (d: string | null | undefined) => string | null
): StatusResult {
  if (member.hasMedicalCertificate) {
    const isPendingReview =
      member.medicalCertificateStatus === "pending_review";
    return (
      <div className="space-y-1">
        {completedText(
          "Предадено на",
          fmt(
            member.medicalCertificateHandedAt || member.medicalCertificateDate
          ),
          member.medicalCertificateDate || member.medicalCertificateHandedAt
        )}
        {member.medicalCertificateDate && (
          <div className="text-[11px] text-muted-foreground">
            Дата на преглед:{" "}
            <b>
              {new Date(member.medicalCertificateDate).toLocaleDateString(
                "bg-BG"
              )}{" "}
              г.
            </b>
          </div>
        )}
        {member.medicalCertificateUrl && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 dark:bg-sky-950/40 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60">
              📎 Прикачен скан/файл
            </span>
            {isPendingReview && (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                ⏳ Качен от родител (очаква преглед)
              </span>
            )}
          </div>
        )}
      </div>
    );
  }
  if (member.medicalCertificatePrintedAt)
    return printedText(
      "Разпечатано на",
      fmt(member.medicalCertificatePrintedAt)
    );
  return "Липсва медицинско свидетелство!";
}

function getAmateurContractStatus(
  member: Member,
  fmt: (d: string | null | undefined) => string | null
): StatusResult {
  if (member.hasAmateurContract)
    return completedText(
      "Подписан на",
      fmt(member.amateurContractHandedAt),
      member.amateurContractHandedAt
    );
  if (member.amateurContractPrintedAt)
    return printedText("Разпечатан на", fmt(member.amateurContractPrintedAt));
  return "Едногодишен договор за спортисти с аматьорски статут.";
}

function getLicenseApplicationStatus(
  member: Member,
  fmt: (d: string | null | undefined) => string | null
): StatusResult {
  if (member.hasLicenseApplication)
    return completedText(
      "Подадена на",
      fmt(member.licenseApplicationHandedAt),
      member.licenseApplicationHandedAt
    );
  if (member.licenseApplicationPrintedAt)
    return printedText(
      "Разпечатана на",
      fmt(member.licenseApplicationPrintedAt)
    );
  return "Официална молба за картотекиране в БФБадминтон.";
}

// ── Main component ────────────────────────────────────────────────────────────

export const MemberDocumentsTab = ({
  member,
  formatDocDate,
  updateDocumentStatus,
  onRefresh,
}: MemberDocumentsTabProps) => {
  const { idToken, getFreshToken } = useAuth();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const urlAction = searchParams?.get("action");
  const urlDocType = searchParams?.get("generateLink") as DocumentType | null;
  const urlPreviewId = searchParams?.get("previewDoc");

  const { feeOptions } = useClubFeeServices();
  const [declarations, setDeclarations] = useState<SignedDeclaration[]>([]);
  const [templates, setTemplates] = useState<DocumentTemplate[]>([]);
  const [mountNow] = useState(() => Date.now());
  const [requests, setRequests] = useState<DocumentRequest[]>([]);
  const [previewRequest, setPreviewRequest] = useState<DocumentRequest | null>(
    null
  );
  const [previewTemplate, setPreviewTemplate] =
    useState<DocumentTemplate | null>(null);
  const [fridayCompetitions, setFridayCompetitions] = useState<ScheduleEvent[]>(
    []
  );
  const [internalLinkDialogOpen, setInternalLinkDialogOpen] = useState(false);
  const isLinkDialogOpen = Boolean(urlDocType) || internalLinkDialogOpen;

  const [selectedDocType, setSelectedDocType] = useState<DocumentType>(
    urlDocType || "membershipApplication"
  );
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  // Medical Certificate Upload Modal State
  const [internalMedicalModalOpen, setInternalMedicalModalOpen] =
    useState(false);
  const isMedicalModalOpen =
    urlAction === "upload-medical" || internalMedicalModalOpen;

  const [medicalCertDate, setMedicalCertDate] = useState(
    member.medicalCertificateDate || new Date().toISOString().split("T")[0]
  );
  const [medicalFileBase64, setMedicalFileBase64] = useState<string | null>(
    null
  );
  const [medicalFileName, setMedicalFileName] = useState("");
  const [isUploadingMedical, setIsUploadingMedical] = useState(false);

  const handleOpenLinkDialog = (docType: DocumentType) => {
    setSelectedDocType(docType);
    setInternalLinkDialogOpen(true);
    const params = new URLSearchParams(searchParams?.toString() || "");
    params.set("generateLink", docType);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const handleLinkDialogChange = (open: boolean) => {
    setInternalLinkDialogOpen(open);
    if (!open) {
      const params = new URLSearchParams(searchParams?.toString() || "");
      params.delete("generateLink");
      const q = params.toString() ? `?${params.toString()}` : "";
      router.replace(`${pathname}${q}`, { scroll: false });
    }
  };

  const handleOpenMedicalModal = () => {
    setInternalMedicalModalOpen(true);
    const params = new URLSearchParams(searchParams?.toString() || "");
    params.set("action", "upload-medical");
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const handleMedicalModalChange = (open: boolean) => {
    setInternalMedicalModalOpen(open);
    if (!open) {
      const params = new URLSearchParams(searchParams?.toString() || "");
      params.delete("action");
      const q = params.toString() ? `?${params.toString()}` : "";
      router.replace(`${pathname}${q}`, { scroll: false });
    }
  };

  const handleOpenPreview = (req: DocumentRequest) => {
    setPreviewRequest(req);
    const params = new URLSearchParams(searchParams?.toString() || "");
    params.set("previewDoc", req.id);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const handlePreviewChange = (open: boolean) => {
    if (!open) {
      setPreviewRequest(null);
      const params = new URLSearchParams(searchParams?.toString() || "");
      params.delete("previewDoc");
      const q = params.toString() ? `?${params.toString()}` : "";
      router.replace(`${pathname}${q}`, { scroll: false });
    }
  };

  const fetchRequests = useCallback(async () => {
    try {
      const token = idToken || (await getFreshToken());
      if (!token) return;
      const res = await getMemberDocumentRequestsAction({
        memberId: member.id,
        idToken: token,
      });
      if (res.success && res.data) {
        setRequests(res.data);
      }
    } catch (err) {
      console.error("Error fetching requests:", err);
    }
  }, [idToken, getFreshToken, member.id]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests, historyRefreshKey]);

  useEffect(() => {
    if (urlPreviewId && requests.length > 0 && !previewRequest) {
      const found = requests.find((r) => r.id === urlPreviewId);
      if (found) {
        setPreviewRequest(found);
      }
    }
  }, [urlPreviewId, requests, previewRequest]);

  useEffect(() => {
    if (urlDocType && urlDocType !== selectedDocType) {
      setSelectedDocType(urlDocType);
    }
  }, [urlDocType, selectedDocType]);

  useEffect(() => {
    async function loadTemplates() {
      try {
        const res = await getDocumentTemplatesAction();
        if (res.success && res.data) {
          setTemplates(res.data);
        }
      } catch (err) {
        console.error("Error loading templates:", err);
      }
    }
    loadTemplates();
  }, []);

  useEffect(() => {
    async function fetchDeclarations() {
      try {
        const res = await getMemberDeclarationsAction(member.id);
        if (res.success && res.data) {
          setDeclarations(res.data);
        }
      } catch (err) {
        console.error("Error fetching declarations for member:", err);
      }
    }
    fetchDeclarations();
  }, [member.id]);

  useEffect(() => {
    let active = true;
    const siteId =
      typeof member.siteId === "string" && member.siteId
        ? member.siteId
        : "bkgalabovo";

    const isFridayInSofia = (isoStr?: string) => {
      if (!isoStr) return false;
      const d = new Date(isoStr);
      if (Number.isNaN(d.getTime())) return false;
      const weekday = new Intl.DateTimeFormat("en-US", {
        timeZone: "Europe/Sofia",
        weekday: "short",
      }).format(d);
      return weekday === "Fri";
    };

    getEventsFeedAction({ siteId, timeframe: "all" })
      .then((res) => {
        if (!active || !res.success || !Array.isArray(res.events)) return;
        const now = Date.now();
        const matches = (res.events as ScheduleEvent[]).filter((ev) => {
          if (ev.isCancelled || ev.clubNotParticipating) return false;
          if (
            ev.type !== "competition" &&
            ev.type !== "camp" &&
            ev.type !== "event"
          ) {
            return false;
          }
          const isParticipant =
            (Array.isArray(ev.attendeeMemberIds) &&
              ev.attendeeMemberIds.includes(member.id)) ||
            (Array.isArray(ev.attendees) &&
              ev.attendees.some((a) => a.memberId === member.id));
          if (!isParticipant) return false;
          return isFridayInSofia(ev.startDate);
        });

        matches.sort((a, b) => {
          const aUpcoming =
            new Date(a.endDate || a.startDate).getTime() >= now - 86400000
              ? 0
              : 1;
          const bUpcoming =
            new Date(b.endDate || b.startDate).getTime() >= now - 86400000
              ? 0
              : 1;
          if (aUpcoming !== bUpcoming) return aUpcoming - bUpcoming;
          if (aUpcoming === 0) {
            return (
              new Date(a.startDate).getTime() - new Date(b.startDate).getTime()
            );
          }
          return (
            new Date(b.startDate).getTime() - new Date(a.startDate).getTime()
          );
        });

        setFridayCompetitions(matches);
      })
      .catch((err) =>
        console.error("Error fetching member competitions for absence:", err)
      );

    return () => {
      active = false;
    };
  }, [member.id, member.siteId]);

  const handleMedicalFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMedicalFileName(file.name);
    const reader = new FileReader();
    reader.onloadend = () => {
      setMedicalFileBase64(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveMedicalCertificate = async () => {
    if (!medicalFileBase64) {
      toast.error("Моля, изберете файл (снимка или PDF).");
      return;
    }
    const token = idToken || (await getFreshToken());
    if (!token) {
      toast.error("Не сте оторизиран.");
      return;
    }

    setIsUploadingMedical(true);
    try {
      const res = await uploadAdminMedicalCertificateAction({
        memberId: member.id,
        fileBase64: medicalFileBase64,
        fileName: medicalFileName,
        certificateDate: medicalCertDate,
        idToken: token,
      });
      if (res.success) {
        toast.success("Медицинското свидетелство е качено успешно!");
        handleMedicalModalChange(false);
        setMedicalFileBase64(null);
        setMedicalFileName("");
        if (onRefresh) {
          await onRefresh();
        } else {
          router.refresh();
        }
      } else {
        toast.error(res.error || "Грешка при качване на медицинско.");
      }
    } catch (err) {
      console.error("Medical upload error:", err);
      toast.error("Възникна грешка при качването на файла.");
    } finally {
      setIsUploadingMedical(false);
    }
  };

  const toggle = (field: DocumentField, isCompleted: boolean) =>
    updateDocumentStatus(field, isCompleted ? "cancel" : "submit");

  const handleDeleteDeclaration = async (id: string) => {
    if (
      await confirmDialog(
        "Сигурни ли сте, че искате да изтриете тази декларация?"
      )
    ) {
      try {
        const res = await deleteDeclarationAction(id);
        if (res.success) {
          setDeclarations((prev) => prev.filter((d) => d.id !== id));
        } else {
          toast.error(res.message || "Грешка при изтриването.");
        }
      } catch (error) {
        console.error("Error deleting declaration:", error);
        toast.error("Възникна грешка при изтриването.");
      }
    }
  };

  const membershipTpl = templates.find((t) => t.id === "membershipApplication");
  const terminationTpl = templates.find((t) => t.id === "terminationRequest");
  const internalRulesTpl = templates.find((t) => t.id === "internalRules");
  const declarationTpl = templates.find((t) => t.id === "signedDeclaration");
  const travelTpl = templates.find((t) => t.id === "travelDeclaration");
  const safetyTpl = templates.find((t) => t.id === "safetyInstruction");
  const amateurContractTpl = templates.find((t) => t.id === "amateurContract");
  const isMemberMinor = (() => {
    if (!member.dateOfBirth) return false;
    const birth = new Date(member.dateOfBirth);
    if (Number.isNaN(birth.getTime())) return false;
    return (mountNow - birth.getTime()) / (1000 * 60 * 60 * 24 * 365.25) < 18;
  })();
  const licenseApplicationTpl = templates.find(
    (t) =>
      t.id ===
      (isMemberMinor ? "licenseApplicationMinor" : "licenseApplicationAdult")
  );
  const athleteCardTpl = templates.find((t) => t.id === "athleteCard");
  const medicalCertificateTpl = templates.find(
    (t) => t.id === "medicalCertificate"
  );
  const schoolLetters = [
    {
      id: "schoolRelease",
      path: "school-release",
      purpose:
        "За по-рано тръгване от училище за тренировка (освобождаване от занималня).",
    },
    {
      id: "schoolAbsence",
      path: "school-absence",
      purpose:
        "За отсъствие от училище при участие в състезание (освобождаване от учебни занятия).",
    },
  ]
    .map((l) => ({
      ...l,
      tpl: templates.find((t) => t.id === l.id && t.isActive),
    }))
    .filter((l) => !!l.tpl);

  const customTemplates = templates.filter(
    (t) =>
      t.isActive &&
      t.isRequiredForMember &&
      ![
        "membershipApplication",
        "internalRules",
        "signedDeclaration",
        "travelDeclaration",
        "safetyInstruction",
        "terminationRequest",
        "schoolRelease",
        "schoolAbsence",
        "amateurContract",
        "licenseApplicationAdult",
        "licenseApplicationMinor",
        "athleteCard",
      ].includes(t.id)
  );

  const handlePrintDocumentTemplate = (
    tpl: DocumentTemplate | undefined,
    field: DocumentField | null,
    fallbackPath: string
  ) => {
    if (field) {
      updateDocumentStatus(field, "print");
    }

    if (!tpl) {
      window.open(fallbackPath, "_blank");
      return;
    }

    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    const matchingReq = requests.find(
      (r) => r.documentType === tpl.id && r.status === "completed"
    );
    const signatureUrl =
      matchingReq?.signatureUrl ||
      (field
        ? ((member as Record<string, unknown>)[
            `${field}SignatureUrl`
          ] as string) ||
          ((member as Record<string, unknown>)[`${field}Url`] as string)
        : null) ||
      null;
    const secondParentSigUrl = matchingReq?.secondParentSignatureUrl || null;
    const memberSigUrl = matchingReq?.memberSignatureUrl || null;

    const secondParentName =
      (member as Record<string, unknown>).secondParentName ||
      matchingReq?.parentData?.secondParentName ||
      "";
    const secondParentPhone =
      (member as Record<string, unknown>).secondParentPhone ||
      matchingReq?.parentData?.secondParentPhone ||
      "";

    const memberBirthStr = member.dateOfBirth
      ? new Date(member.dateOfBirth).toLocaleDateString("bg-BG")
      : "";

    const printCheckboxes =
      (tpl.id === "internalRules" || tpl.id === "membershipApplication") &&
      feeOptions.length > 0
        ? feeOptions.map((f) => ({
            id: f.id,
            label: `${f.name} ( ${f.price} ${f.currency} )`,
          }))
        : tpl.checkboxes || [];

    const participationType = matchingReq?.parentData?.participationType || "";
    const renderedCheckboxesHtml =
      printCheckboxes.length > 0
        ? `
          <div class="checkboxes-box">
            <div style="font-weight: bold; margin-bottom: 6px;">ИЗБИРАМ/Е СЛЕДНАТА ФОРМА НА УЧАСТИЕ:</div>
            ${printCheckboxes
              .map((c) => {
                const isSelected =
                  Boolean(participationType) &&
                  isMatchingParticipation(participationType, c.label);
                return `<div class="chk-row">${isSelected ? "☑ <b>" : "☐ "}${c.label}${isSelected ? "</b>" : ""}</div>`;
              })
              .join("")}
          </div>
        `
        : "";

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="bg">
      <head>
        <meta charset="utf-8">
        <title>${tpl.title} — ${member.name}</title>
        <style>
          @page { size: A4 portrait; margin: 12mm 15mm 12mm 15mm; }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #fff;
            color: #0f172a;
            font-family: 'Times New Roman', Times, serif;
          }
          .header-box {
            display: flex;
            align-items: center;
            justify-content: space-between;
            border-bottom: 2px solid #0f172a;
            padding-bottom: 10px;
            margin-bottom: 20px;
          }
          .logo-group {
            display: flex;
            align-items: center;
            gap: 12px;
          }
          .logo-img {
            width: 70px;
            height: 70px;
            object-fit: contain;
          }
          .header-text {
            font-size: 8.5pt;
            line-height: 1.3;
          }
          .title {
            text-align: center;
            font-size: 14pt;
            font-weight: bold;
            text-transform: uppercase;
            margin: 15px 0 10px 0;
            letter-spacing: 1px;
          }
          .addressee {
            display: flex;
            justify-content: flex-end;
            margin-bottom: 15px;
          }
          .addressee-inner {
            width: 50%;
            text-align: left;
            font-size: 10pt;
            white-space: pre-line;
            font-weight: bold;
          }
          .applicant-box {
            border: 1px solid #cbd5e1;
            background: #f8fafc;
            padding: 8px 12px;
            font-size: 9.5pt;
            margin-bottom: 15px;
            line-height: 1.4;
          }
          .body-content {
            font-size: 10pt;
            line-height: 1.5;
            text-align: justify;
            white-space: pre-line;
            margin: 15px 0;
          }
          .checkboxes-box {
            margin: 15px 0;
            font-size: 9.5pt;
          }
          .chk-row {
            margin: 4px 0;
          }
          .footer-box {
            margin-top: 30px;
            padding-top: 15px;
            border-top: 1px solid #cbd5e1;
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            font-size: 10pt;
          }
          .sig-img {
            height: 44px;
            max-width: 160px;
            object-fit: contain;
            display: block;
            margin-bottom: 4px;
          }
        </style>
      </head>
      <body>
        ${
          tpl.headerType !== "none"
            ? `
          <div class="header-box">
            <div class="logo-group">
              <img src="/icons/LOGO.webp" alt="Лого на БК Гълъбово" class="logo-img" onerror="this.src='/icons/LOGO.jpg'" />
              <div class="header-text">
                <div style="font-weight: bold; font-size: 9.5pt;">СНЦ „БАДМИНТОН КЛУБ ГЪЛЪБОВО“</div>
                <div style="font-style: italic;">гр. Гълъбово, п.к 6280, обл. Стара Загора, ул. "Иван Вазов" №22</div>
                <div>тел: <b>+359 899 82 99 23</b> – Мира Георгиева</div>
                <div>e-mail: bk_galabovo@abv.bg</div>
              </div>
            </div>
          </div>
        `
            : ""
        }
        
        <div class="title">${tpl.title}</div>
        
        ${
          tpl.addressee
            ? `
          <div class="addressee">
            <div class="addressee-inner">${tpl.addressee}</div>
          </div>
        `
            : ""
        }

        <div class="applicant-box">
          <div><b>Състезател / Член:</b> ${member.name} ${
            memberBirthStr ? `(роден/а на: ${memberBirthStr} г.)` : ""
          }</div>
          ${member.egn ? `<div><b>ЕГН:</b> ${member.egn}</div>` : ""}
          ${
            member.parentName
              ? `<div><b>Родител / Настойник 1:</b> ${member.parentName} ${
                  member.parentPhone ? `(тел: ${member.parentPhone})` : ""
                }</div>`
              : member.phone
                ? `<div><b>Тел. за връзка:</b> ${member.phone}</div>`
                : ""
          }
          ${
            secondParentName
              ? `<div><b>Втори родител:</b> ${secondParentName} ${
                  secondParentPhone ? `(тел: ${secondParentPhone})` : ""
                }</div>`
              : ""
          }
          ${member.address ? `<div><b>Адрес:</b> ${member.address}</div>` : ""}
        </div>

        <div class="body-content">
          ${tpl.content}
        </div>

        ${renderedCheckboxesHtml}

        <div class="footer-box">
          <div>
            <div>${tpl.closingLocation || "спортна зала „Енергетик“, град Гълъбово"}</div>
            <div style="margin-top: 5px;">Дата: ${new Date().toLocaleDateString("bg-BG")} г.</div>
          </div>
          <div style="text-align: right;">
            ${
              signatureUrl
                ? `<img src="${signatureUrl}" class="sig-img" alt="Подпис" />`
                : `<div style="border-bottom: 1px solid #0f172a; width: 180px; margin-bottom: 4px; display: inline-block;"></div>`
            }
            <div>(Подпис на родител / настойник 1)</div>
            ${
              secondParentSigUrl
                ? `
              <div style="margin-top: 10px;">
                <img src="${secondParentSigUrl}" class="sig-img" alt="Подпис втори родител" />
                <div>(Подпис на втори родител)</div>
              </div>
            `
                : ""
            }
            ${
              memberSigUrl
                ? `
              <div style="margin-top: 10px;">
                <img src="${memberSigUrl}" class="sig-img" alt="Подпис състезател" />
                <div>(Подпис на състезател)</div>
              </div>
            `
                : ""
            }
            ${
              tpl.signatures?.requirePresident
                ? `
              <div style="margin-top: 12px; font-weight: bold;">Председател: ${tpl.signatures.presidentName}</div>
            `
                : ""
            }
          </div>
        </div>

        <script>
          window.onload = function() { window.print(); }
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const membershipStatus = getMembershipStatus(member, formatDocDate);
  const terminationStatus = getTerminationStatus(member, formatDocDate);
  const internalRulesStatus = getInternalRulesStatus(member, formatDocDate);
  const declarationStatus = getDeclarationStatus(member, formatDocDate);
  const travelStatus = getTravelStatus(member, formatDocDate);
  const safetyStatus = getSafetyStatus(member, formatDocDate);
  const licenseStatus = getLicenseStatus(member, formatDocDate);
  const medicalStatus = getMedicalStatus(member, formatDocDate);
  const amateurContractStatus = getAmateurContractStatus(member, formatDocDate);
  const licenseApplicationStatus = getLicenseApplicationStatus(
    member,
    formatDocDate
  );

  // Find completed requests with signatures for direct 1-click preview
  const membershipReq = requests.find(
    (r) =>
      r.documentType === "membershipApplication" && r.status === "completed"
  );
  const terminationReq = requests.find(
    (r) => r.documentType === "terminationRequest" && r.status === "completed"
  );
  const internalRulesReq = requests.find(
    (r) => r.documentType === "internalRules" && r.status === "completed"
  );
  const declarationReq = requests.find(
    (r) => r.documentType === "signedDeclaration" && r.status === "completed"
  );
  const travelReq = requests.find(
    (r) => r.documentType === "travelDeclaration" && r.status === "completed"
  );
  const safetyReq = requests.find(
    (r) => r.documentType === "safetyInstruction" && r.status === "completed"
  );
  const amateurContractReq = requests.find(
    (r) => r.documentType === "amateurContract" && r.status === "completed"
  );
  const licenseApplicationReq = requests.find(
    (r) => r.documentType === "licenseApplication" && r.status === "completed"
  );

  // Document readiness summary
  const coreDocsCompleted = [
    !!member.hasMembershipApplication,
    !!member.hasSignedDeclaration,
    !!member.hasInternalRules,
    !!member.hasTravelDeclaration,
    !!member.hasSafetyInstruction,
    !!member.hasMedicalCertificate,
  ].filter(Boolean).length;
  const coreDocsTotal = 6;
  const medicalValidity = member.hasMedicalCertificate
    ? getCalendarYearValidity(
        member.medicalCertificateDate || member.medicalCertificateHandedAt
      )
    : null;
  const isMedicalMissingOrExpired =
    !member.hasMedicalCertificate || !!medicalValidity?.isExpired;

  return (
    <div className="space-y-4 rounded-3xl border border-border/60 bg-background p-4 sm:space-y-6 sm:rounded-4xl sm:p-8 lg:rounded-5xl lg:p-10">
      {/* Compact Readiness Summary & Quick Links */}
      <div className="flex flex-col gap-4 rounded-2xl border border-border/60 bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-foreground">
              Готовност на документите: {coreDocsCompleted} / {coreDocsTotal}
            </span>
            {isMedicalMissingOrExpired && (
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                <AlertTriangle className="size-3" />
                {!member.hasMedicalCertificate
                  ? "Липсва медицинско свидетелство"
                  : `Изтекло медицинско (${medicalValidity?.currentYear} г.)`}
              </span>
            )}
          </div>
          <div className="h-2 w-full max-w-sm overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                ["w-0", "w-1/6", "w-2/6", "w-3/6", "w-4/6", "w-5/6", "w-full"][
                  Math.min(Math.max(coreDocsCompleted, 0), 6)
                ],
                coreDocsCompleted === coreDocsTotal
                  ? "bg-emerald-500"
                  : "bg-indigo-600 dark:bg-indigo-500"
              )}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/documents/templates"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground/85 transition-colors hover:bg-muted"
          >
            <FileText className="size-3.5" />
            Шаблони
          </Link>
          <Link
            href="/documents/signed"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground/85 transition-colors hover:bg-muted"
          >
            <ScrollText className="size-3.5" />
            Подписани
          </Link>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div>
          <h3 className="text-sm font-bold text-foreground">
            1. Задължителни клубни документи
          </h3>
          <p className="text-xs text-muted-foreground">
            Свързани директно с шаблоните в /documents/templates. Всяка промяна
            в шаблона се отразява тук.
          </p>
        </div>
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-foreground">
          {
            [
              member.hasMembershipApplication,
              member.hasInternalRules,
              member.hasSignedDeclaration,
              member.hasTravelDeclaration,
              member.hasSafetyInstruction,
              member.hasAmateurContract,
            ].filter(Boolean).length
          }{" "}
          / 6 готови
        </span>
      </div>

      <DocumentRow
        icon={FileText}
        isCompleted={!!member.hasMembershipApplication}
        title={membershipTpl ? membershipTpl.title : "Молба за членство"}
        version={membershipTpl?.version}
        statusText={membershipStatus}
        submitLabel="Отбележи предадена"
        onViewSignature={
          membershipReq ? () => handleOpenPreview(membershipReq) : undefined
        }
        onGenerateLink={() => handleOpenLinkDialog("membershipApplication")}
        onPreviewTemplate={
          membershipTpl ? () => setPreviewTemplate(membershipTpl) : undefined
        }
        templateHref={
          membershipTpl
            ? `/documents/templates?template=${membershipTpl.id}`
            : undefined
        }
        onPrint={() =>
          handlePrintDocumentTemplate(
            membershipTpl,
            "membershipApplication",
            `/members/${member.id}/membership-application`
          )
        }
        onToggle={() =>
          toggle("membershipApplication", !!member.hasMembershipApplication)
        }
      />

      <DocumentRow
        icon={ScrollText}
        isCompleted={!!member.hasInternalRules}
        title={internalRulesTpl ? internalRulesTpl.title : "Вътрешен правилник"}
        version={internalRulesTpl?.version}
        statusText={internalRulesStatus}
        submitLabel="Отбележи приет"
        onViewSignature={
          internalRulesReq
            ? () => handleOpenPreview(internalRulesReq)
            : undefined
        }
        onGenerateLink={() => handleOpenLinkDialog("internalRules")}
        onPreviewTemplate={
          internalRulesTpl
            ? () => setPreviewTemplate(internalRulesTpl)
            : undefined
        }
        templateHref={
          internalRulesTpl
            ? `/documents/templates?template=${internalRulesTpl.id}`
            : undefined
        }
        onPrint={() =>
          handlePrintDocumentTemplate(
            internalRulesTpl,
            "internalRules",
            `/members/${member.id}/internal-rules`
          )
        }
        onToggle={() => toggle("internalRules", !!member.hasInternalRules)}
      />

      <DocumentRow
        icon={CheckCircle}
        altIcon={AlertTriangle}
        isCompleted={!!member.hasSignedDeclaration}
        title={
          declarationTpl
            ? declarationTpl.title
            : "Декларация за информирано съгласие"
        }
        version={declarationTpl?.version}
        statusText={declarationStatus}
        submitLabel="Отбележи предадена"
        onViewSignature={
          declarationReq ? () => handleOpenPreview(declarationReq) : undefined
        }
        onGenerateLink={() => handleOpenLinkDialog("signedDeclaration")}
        onPreviewTemplate={
          declarationTpl ? () => setPreviewTemplate(declarationTpl) : undefined
        }
        templateHref={
          declarationTpl
            ? `/documents/templates?template=${declarationTpl.id}`
            : undefined
        }
        onPrint={() =>
          handlePrintDocumentTemplate(
            declarationTpl,
            "signedDeclaration",
            `/members/${member.id}/declaration`
          )
        }
        onToggle={() =>
          toggle("signedDeclaration", !!member.hasSignedDeclaration)
        }
      />

      <DocumentRow
        icon={ShieldCheck}
        isCompleted={!!member.hasTravelDeclaration}
        title={travelTpl ? travelTpl.title : "Съгласие за участие и пътуване"}
        version={travelTpl?.version}
        statusText={travelStatus}
        submitLabel="Отбележи предадено"
        onViewSignature={
          travelReq ? () => handleOpenPreview(travelReq) : undefined
        }
        onGenerateLink={() => handleOpenLinkDialog("travelDeclaration")}
        onPreviewTemplate={
          travelTpl ? () => setPreviewTemplate(travelTpl) : undefined
        }
        templateHref={
          travelTpl
            ? `/documents/templates?template=${travelTpl.id}`
            : undefined
        }
        onPrint={() =>
          handlePrintDocumentTemplate(
            travelTpl,
            "travelDeclaration",
            `/members/${member.id}/participation-travel`
          )
        }
        onToggle={() =>
          toggle("travelDeclaration", !!member.hasTravelDeclaration)
        }
      />

      <DocumentRow
        icon={ClipboardCheck}
        isCompleted={!!member.hasSafetyInstruction}
        title={safetyTpl ? safetyTpl.title : "Инструктаж за безопасност"}
        version={safetyTpl?.version}
        statusText={safetyStatus}
        submitLabel="Отбележи предаден"
        onViewSignature={
          safetyReq ? () => handleOpenPreview(safetyReq) : undefined
        }
        onGenerateLink={() => handleOpenLinkDialog("safetyInstruction")}
        onPreviewTemplate={
          safetyTpl ? () => setPreviewTemplate(safetyTpl) : undefined
        }
        templateHref={
          safetyTpl
            ? `/documents/templates?template=${safetyTpl.id}`
            : undefined
        }
        onPrint={() =>
          handlePrintDocumentTemplate(
            safetyTpl,
            "safetyInstruction",
            `/members/${member.id}/safety-instruction`
          )
        }
        onToggle={() =>
          toggle("safetyInstruction", !!member.hasSafetyInstruction)
        }
      />

      <DocumentRow
        icon={FileText}
        isCompleted={!!member.hasAmateurContract}
        title={
          amateurContractTpl
            ? amateurContractTpl.title
            : "Договор за аматьорски статут"
        }
        version={amateurContractTpl?.version}
        statusText={amateurContractStatus}
        submitLabel="Отбележи подписан"
        onViewSignature={
          amateurContractReq
            ? () => handleOpenPreview(amateurContractReq)
            : undefined
        }
        onGenerateLink={() => handleOpenLinkDialog("amateurContract")}
        onPreviewTemplate={
          amateurContractTpl
            ? () => setPreviewTemplate(amateurContractTpl)
            : undefined
        }
        templateHref={
          amateurContractTpl
            ? `/documents/templates?template=${amateurContractTpl.id}`
            : undefined
        }
        onPrint={() =>
          handlePrintDocumentTemplate(
            amateurContractTpl,
            "amateurContract",
            `/members/${member.id}/amateur-contract`
          )
        }
        onToggle={() => toggle("amateurContract", !!member.hasAmateurContract)}
      />

      <div className="mt-8 mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div>
          <h3 className="text-sm font-bold text-foreground">
            2. Картотека и медицинско (БФБ)
          </h3>
          <p className="text-xs text-muted-foreground">
            Молба за картотекиране, картон на състезателя и медицинско
            свидетелство (свързани с шаблоните).
          </p>
        </div>
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-foreground">
          {
            [
              member.hasLicenseApplication,
              member.isLicensed,
              member.hasMedicalCertificate,
            ].filter(Boolean).length
          }{" "}
          / 3 готови
        </span>
      </div>

      <DocumentRow
        icon={ClipboardCheck}
        isCompleted={!!member.hasLicenseApplication}
        title={
          licenseApplicationTpl
            ? licenseApplicationTpl.title
            : "Молба за картотекиране в БФБ"
        }
        version={licenseApplicationTpl?.version}
        statusText={licenseApplicationStatus}
        submitLabel="Отбележи подадена"
        onViewSignature={
          licenseApplicationReq
            ? () => handleOpenPreview(licenseApplicationReq)
            : undefined
        }
        onGenerateLink={() => handleOpenLinkDialog("licenseApplication")}
        onPreviewTemplate={
          licenseApplicationTpl
            ? () => setPreviewTemplate(licenseApplicationTpl)
            : undefined
        }
        templateHref={
          licenseApplicationTpl
            ? `/documents/templates?template=${licenseApplicationTpl.id}`
            : undefined
        }
        onPrint={() =>
          handlePrintDocumentTemplate(
            licenseApplicationTpl,
            "licenseApplication",
            `/members/${member.id}/license-application`
          )
        }
        onToggle={() =>
          toggle("licenseApplication", !!member.hasLicenseApplication)
        }
      />

      <DocumentRow
        icon={Contact}
        isCompleted={!!member.isLicensed}
        title={
          athleteCardTpl ? athleteCardTpl.title : "Картон на състезателя (БФБ)"
        }
        version={athleteCardTpl?.version}
        statusText={licenseStatus}
        submitLabel="Активирай"
        onPreviewTemplate={
          athleteCardTpl ? () => setPreviewTemplate(athleteCardTpl) : undefined
        }
        templateHref={
          athleteCardTpl
            ? `/documents/templates?template=${athleteCardTpl.id}`
            : undefined
        }
        onPrint={() =>
          handlePrintDocumentTemplate(
            athleteCardTpl,
            "isLicensed",
            `/members/${member.id}/athlete-card`
          )
        }
        onToggle={() => toggle("isLicensed", !!member.isLicensed)}
      />

      <DocumentRow
        icon={Stethoscope}
        isCompleted={!!member.hasMedicalCertificate}
        title={
          medicalCertificateTpl
            ? medicalCertificateTpl.title
            : "Медицинско свидетелство"
        }
        version={medicalCertificateTpl?.version}
        statusText={
          medicalCertificateTpl ? (
            medicalStatus
          ) : (
            <span>
              {medicalStatus}
              <span className="ml-1.5 text-[11px] text-muted-foreground/80">
                · Външен документ от лекар (качете скан/PDF)
              </span>
            </span>
          )
        }
        submitLabel="Отбележи предадено"
        pendingVariant="danger"
        onViewFile={
          member.medicalCertificateUrl
            ? () => window.open(member.medicalCertificateUrl!, "_blank")
            : undefined
        }
        onUploadFile={handleOpenMedicalModal}
        onPreviewTemplate={
          medicalCertificateTpl
            ? () => setPreviewTemplate(medicalCertificateTpl)
            : undefined
        }
        templateHref={
          medicalCertificateTpl
            ? `/documents/templates?template=${medicalCertificateTpl.id}`
            : undefined
        }
        onPrint={() =>
          handlePrintDocumentTemplate(
            medicalCertificateTpl,
            "medicalCertificate",
            `/members/${member.id}/medical-certificate`
          )
        }
        onToggle={() =>
          toggle("medicalCertificate", !!member.hasMedicalCertificate)
        }
      />

      <div className="mt-8 mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div>
          <h3 className="text-sm font-bold text-foreground">
            3. Бланки за печат при нужда (без задължителен статус)
          </h3>
          <p className="text-xs text-muted-foreground">
            Училищни писма, молба за прекратяване и допълнителни шаблони от
            /documents. Не се отчитат като липсващи документи.
          </p>
        </div>
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
          {1 + schoolLetters.length + customTemplates.length} бланки
        </span>
      </div>

      <DocumentRow
        icon={UserMinus}
        isCompleted={!!member.hasTerminationRequest}
        title={terminationTpl ? terminationTpl.title : "Молба за прекратяване"}
        version={terminationTpl?.version}
        statusText={terminationStatus}
        submitLabel="Отбележи предадена"
        onViewSignature={
          terminationReq ? () => handleOpenPreview(terminationReq) : undefined
        }
        onGenerateLink={() => handleOpenLinkDialog("terminationRequest")}
        onPreviewTemplate={
          terminationTpl ? () => setPreviewTemplate(terminationTpl) : undefined
        }
        templateHref={
          terminationTpl
            ? `/documents/templates?template=${terminationTpl.id}`
            : undefined
        }
        onPrint={() =>
          handlePrintDocumentTemplate(
            terminationTpl,
            "terminationRequest",
            `/members/${member.id}/termination-request`
          )
        }
        onToggle={() =>
          toggle("terminationRequest", !!member.hasTerminationRequest)
        }
      />

      {schoolLetters.map(({ id, path, purpose, tpl }) => (
        <div key={id} className="space-y-2">
          <DocumentRow
            icon={GraduationCap}
            isCompleted={false}
            title={tpl!.title}
            version={tpl!.version}
            statusText={
              member.educationInstitution
                ? `${purpose} Училище: ${member.educationInstitution}`
                : purpose
            }
            submitLabel="Печат"
            onPreviewTemplate={() => setPreviewTemplate(tpl!)}
            templateHref={`/documents/templates?template=${tpl!.id}`}
            onPrint={() =>
              window.open(`/members/${member.id}/${path}`, "_blank")
            }
          />
          {id === "schoolAbsence" && fridayCompetitions.length > 0 && (
            <div className="ml-4 sm:ml-10 rounded-xl border border-amber-200/80 bg-amber-50/60 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                <Calendar className="size-3.5" />
                Състезания от петък с отбелязан {member.firstName} (
                {fridayCompetitions.length})
              </div>
              <div className="space-y-1.5">
                {fridayCompetitions.map((ev) => {
                  const fmt = (iso?: string) => {
                    if (!iso) return "";
                    const d = new Date(iso);
                    if (Number.isNaN(d.getTime())) return "";
                    return new Intl.DateTimeFormat("bg-BG", {
                      timeZone: "Europe/Sofia",
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                    }).format(d);
                  };
                  const fromStr = fmt(ev.startDate);
                  const toStr = fmt(ev.endDate) || fromStr;
                  const dateRange =
                    fromStr === toStr ? fromStr : `${fromStr} – ${toStr}`;
                  return (
                    <div
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/70 bg-card/80 px-3 py-2 text-xs dark:border-amber-900/50"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold text-foreground">
                          {ev.title}
                        </span>
                        <span className="ml-2 text-muted-foreground">
                          Петък, {dateRange}
                          {ev.location ? ` • ${ev.location}` : ""}
                        </span>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 rounded-lg border-amber-300 bg-background px-2.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:text-amber-200 dark:hover:bg-amber-950/60"
                        onClick={() =>
                          window.open(
                            `/members/${member.id}/school-absence?eventId=${encodeURIComponent(ev.id)}`,
                            "_blank"
                          )
                        }
                      >
                        <Printer className="mr-1 size-3" />
                        Издай бележка
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ))}

      {/* Dynamic Custom Templates configured in /documents */}
      {customTemplates.map((tpl) => (
        <DocumentRow
          key={tpl.id}
          icon={FileText}
          isCompleted={false}
          title={tpl.title}
          version={tpl.version}
          statusText={tpl.description || "Официален клубен образец"}
          submitLabel="Печат"
          onPreviewTemplate={() => setPreviewTemplate(tpl)}
          templateHref={`/documents/templates?template=${tpl.id}`}
          onPrint={() =>
            handlePrintDocumentTemplate(tpl, null, `/members/${member.id}`)
          }
        />
      ))}

      {declarations.length > 0 && (
        <div className="mt-12 border-t border-border/60 pt-8">
          <h3 className="mb-6 text-lg font-bold text-foreground">
            Подписани Декларации (Recovery Zone)
          </h3>
          <div className="space-y-4">
            {declarations.map((decl) => (
              <div
                key={decl.id}
                className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-zinc-100/50 bg-muted/30 p-5 sm:flex-row sm:items-center sm:p-6"
              >
                <div className="flex items-center gap-4">
                  <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 p-3 text-blue-600 dark:text-blue-400">
                    <CheckCircle className="size-5" strokeWidth={1.5} />
                  </div>
                  <div>
                    <h4 className="mb-1 text-sm font-bold text-foreground">
                      Декларация за информирано съгласие
                    </h4>
                    <p className="text-xs text-muted-foreground">
                      Подписана на:{" "}
                      {new Date(decl.signedAt).toLocaleDateString("bg-BG")} в{" "}
                      {new Date(decl.signedAt).toLocaleTimeString("bg-BG", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                </div>
                <div className="flex w-full shrink-0 gap-2 sm:w-auto">
                  <Button
                    variant="outline"
                    className="h-10 flex-1 rounded-xl border-border px-6 text-xs font-medium transition-all hover:bg-zinc-950 hover:text-white dark:hover:bg-zinc-100 dark:hover:text-zinc-950 sm:flex-none"
                    onClick={() =>
                      window.open(`/print-declaration/${decl.id}`, "_blank")
                    }
                  >
                    <Printer className="mr-2 size-4" strokeWidth={1.5} />
                    Печат
                  </Button>
                  <Button
                    variant="ghost"
                    className="h-10 shrink-0 rounded-xl border border-transparent px-3 text-red-500 transition-all hover:border-red-100 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600"
                    onClick={() => handleDeleteDeclaration(decl.id)}
                  >
                    <Trash2 className="size-4" strokeWidth={1.5} />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Document Requests History */}
      <DocumentRequestsHistory
        memberId={member.id}
        refreshKey={historyRefreshKey}
        onRefresh={() => setHistoryRefreshKey((k) => k + 1)}
      />

      {/* Generate Link Dialog */}
      <GenerateDocumentLinkDialog
        member={member}
        documentType={selectedDocType}
        open={isLinkDialogOpen}
        onOpenChange={handleLinkDialogChange}
        onGenerated={() => setHistoryRefreshKey((k) => k + 1)}
      />

      {/* View Signed Document Modal */}
      <ViewSignedDocumentDialog
        request={previewRequest}
        open={!!previewRequest}
        onOpenChange={handlePreviewChange}
        onUpdated={fetchRequests}
      />

      {/* Quick Template Preview Modal (stays inside member dossier) */}
      <Dialog
        open={!!previewTemplate}
        onOpenChange={(open) => {
          if (!open) setPreviewTemplate(null);
        }}
      >
        <DialogContent className="max-w-4xl rounded-3xl p-5 sm:p-6 bg-background border border-border shadow-xl">
          <DialogHeader className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <div>
                <DialogTitle className="text-base sm:text-lg font-bold text-foreground">
                  {previewTemplate?.title}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Бърз преглед на шаблона с данните на {member.name} (Версия v
                  {previewTemplate?.version})
                </DialogDescription>
              </div>
              {previewTemplate && (
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                  v{previewTemplate.version}
                </span>
              )}
            </div>
          </DialogHeader>

          <div className="mt-3 max-h-[65vh] overflow-y-auto rounded-2xl border border-border bg-muted/40 p-3 sm:p-4">
            {previewTemplate && (
              <OfficialDocumentRenderer
                slug={previewTemplate.slug}
                title={previewTemplate.title}
                headerType={previewTemplate.headerType}
                addressee={previewTemplate.addressee}
                salutation={previewTemplate.salutation}
                applicantLayout={previewTemplate.applicantLayout}
                bodyText={previewTemplate.content}
                closingLocation={previewTemplate.closingLocation}
                pageCount={previewTemplate.pageCount}
                memberName={member.name}
                memberBirthDate={member.dateOfBirth || null}
                memberSchool={member.educationInstitution || null}
                parentName={member.parentName || null}
                parentPhone={member.phone || null}
                parentEmail={member.email || null}
                isPrintMode={false}
              />
            )}
          </div>

          <DialogFooter className="mt-3 flex flex-wrap items-center justify-end gap-2">
            {previewTemplate && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-9 rounded-xl text-xs"
              >
                <Link
                  href={`/documents/templates?template=${previewTemplate.id}`}
                >
                  <ExternalLink className="mr-1.5 size-3.5" />
                  Редактирай в шаблони
                </Link>
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => setPreviewTemplate(null)}
              className="h-9 rounded-xl bg-zinc-950 px-5 text-xs text-white dark:bg-zinc-100 dark:text-zinc-950"
            >
              Затвори
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Admin Medical Certificate Upload Modal */}
      <Dialog open={isMedicalModalOpen} onOpenChange={handleMedicalModalChange}>
        <DialogContent className="max-w-md rounded-3xl p-5 sm:p-6 bg-background dark:border-zinc-800 shadow-xl">
          <DialogHeader className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400">
                <Stethoscope className="size-4" />
              </span>
              <DialogTitle className="text-base sm:text-lg font-bold text-foreground">
                Прикачи медицинско свидетелство
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              Качете скан или снимка на издаденото от лекар медицинско
              удостоверение за {member.name}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-foreground">
                Дата на медицинския преглед (по печат):
              </span>
              <Input
                type="date"
                value={medicalCertDate}
                onChange={(e) => setMedicalCertDate(e.target.value)}
                className="h-10 rounded-xl text-xs font-medium"
              />
              <p className="text-[10px] text-muted-foreground">
                Валидността е 6 месеца (180 дни) от тази дата.
              </p>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-bold text-foreground">
                Файл (снимка или PDF):
              </span>
              <Input
                type="file"
                accept="image/*,application/pdf"
                onChange={handleMedicalFileChange}
                className="h-10 rounded-xl text-xs cursor-pointer file:rounded-lg file:border-0 file:bg-zinc-100 dark:file:bg-zinc-800 file:px-3 file:py-1 file:text-xs file:font-semibold"
              />
              {medicalFileName && (
                <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 truncate">
                  ✓ Избран: {medicalFileName}
                </p>
              )}
            </div>

            <DialogFooter className="gap-2 sm:gap-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleMedicalModalChange(false)}
                className="h-10 rounded-xl text-xs"
              >
                Отказ
              </Button>
              <Button
                type="button"
                disabled={!medicalFileBase64 || isUploadingMedical}
                onClick={handleSaveMedicalCertificate}
                className="h-10 rounded-xl bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-bold hover:bg-zinc-800 dark:hover:bg-zinc-200"
              >
                {isUploadingMedical ? (
                  <>
                    <Loader2 className="mr-2 size-3.5 animate-spin" />
                    Качване...
                  </>
                ) : (
                  <>
                    <Upload className="mr-1.5 size-3.5 text-emerald-400" />
                    Запази и прикачи
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
