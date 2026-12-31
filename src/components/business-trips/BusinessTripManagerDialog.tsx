"use client";

import { format } from "date-fns";
import {
  ExternalLink,
  Eye,
  FileDown,
  Mail,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  BusinessTripPdfTemplates,
  type DocPrintOptions,
  type TripDocPrintKey,
} from "@/components/business-trips/BusinessTripPdfTemplates";
import { CreateBusinessTripDialog } from "@/components/business-trips/CreateBusinessTripDialog";
import { SignaturePadDialog } from "@/components/business-trips/SignaturePadDialog";
import { TripAthletesSignaturesDialog } from "@/components/business-trips/TripAthletesSignaturesDialog";
import { TripExpenseDialog } from "@/components/business-trips/TripExpenseDialog";
import { TripProtocolDialog } from "@/components/business-trips/TripProtocolDialog";
import { TripReportDialog } from "@/components/business-trips/TripReportDialog";
import { TripStatementEditDialog } from "@/components/business-trips/TripStatementEditDialog";
import {
  type DocumentAttachmentType,
  DocumentViewerDialog,
} from "@/components/schedule/DocumentViewerDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/context/auth-context";
import { getChairpersonSignatureAction } from "@/lib/actions/chairperson-signature";
import { getClubOfficialAssetsAction } from "@/lib/actions/official-stamp";
import { saveDirectAthleteSignatureAction } from "@/lib/actions/trip-signatures";
import {
  calculateTripEarlyReturnCorrection,
  calculateTripTransportTotals,
} from "@/lib/business-trip-calc";
import {
  getTripAttendanceNumber,
  getTripCorrectionProtocolNumber,
  getTripDecisionNumber,
  getTripFuelNumber,
  getTripOrderNumber,
  getTripProtocolNumber,
  getTripReportNumber,
  getTripStatementNumber,
} from "@/lib/business-trip-numbers";
import { confirmDialog } from "@/lib/confirm-dialog";
import { formatDateShort } from "@/lib/date-utils";
import { businessTripService } from "@/services/business-trip-service";
import { getAllMembers } from "@/services/member-service";
import { BusinessTrip, TripExpense } from "@/types/business-trip.types";
import { ScheduleEvent } from "@/types/index";
import { Member } from "@/types/member.types";

import { TripChecklistPanel } from "./TripChecklistPanel";

// ─────────────────────────────────────────────────────────────────────────────

export function BusinessTripManagerDialog({
  open,
  onOpenChange,
  event,
  initialTripId,
  initialTrip,
  initialMembersDict,
  initialExpenses,
  onTripDeleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event: ScheduleEvent;
  initialTripId?: string;
  initialTrip?: BusinessTrip;
  initialMembersDict?: Record<string, Member>;
  initialExpenses?: TripExpense[];
  onTripDeleted?: (tripId: string) => void;
}) {
  const [businessTrips, setBusinessTrips] = useState<BusinessTrip[]>(() =>
    initialTrip ? [initialTrip] : []
  );
  const [membersDict, setMembersDict] = useState<Record<string, Member>>(
    () => initialMembersDict || {}
  );
  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [showBgnInPdf] = useState(false);
  const { user } = useAuth();

  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isExpenseDialogOpen, setIsExpenseDialogOpen] = useState(false);
  const [isProtocolDialogOpen, setIsProtocolDialogOpen] = useState(false);
  const [selectedTripForProtocol, setSelectedTripForProtocol] =
    useState<BusinessTrip | null>(null);
  const [isReportDialogOpen, setIsReportDialogOpen] = useState(false);
  const [selectedTripForReport, setSelectedTripForReport] =
    useState<BusinessTrip | null>(null);

  const [isStatementEditOpen, setIsStatementEditOpen] = useState(false);
  const [selectedTripForStatement, setSelectedTripForStatement] =
    useState<BusinessTrip | null>(null);

  // Редакция
  const [tripToEdit, setTripToEdit] = useState<BusinessTrip | null>(null);
  // Изтриване — ид на командировката, която чака потвърждение
  const [tripPendingDelete, setTripPendingDelete] = useState<string | null>(
    null
  );
  const [isDeleting, setIsDeleting] = useState(false);

  const [selectedTripForPdf, setSelectedTripForPdf] =
    useState<BusinessTrip | null>(null);
  const [stampAssets, setStampAssets] = useState<{
    stampDataUrl: string | null;
    chairmanSigUrl: string | null;
    boardSignatures: Record<string, string>;
  }>({
    stampDataUrl: null,
    chairmanSigUrl: null,
    boardSignatures: {},
  });
  const [assetsLoaded, setAssetsLoaded] = useState(false);
  const [perDocPrintOptions, setPerDocPrintOptions] = useState<
    Partial<Record<TripDocPrintKey, DocPrintOptions>>
  >({});
  const [pendingPrintPrompt, setPendingPrintPrompt] = useState<{
    docKey: TripDocPrintKey;
    label: string;
    run: () => void;
    draft: DocPrintOptions;
  } | null>(null);
  const [selectedTripForExpense, setSelectedTripForExpense] = useState<
    string | null
  >(null);
  const [expensesMap, setExpensesMap] = useState<Record<string, TripExpense[]>>(
    () =>
      initialTrip?.id && initialExpenses
        ? { [initialTrip.id]: initialExpenses }
        : {}
  );
  const [expenseToEdit, setExpenseToEdit] = useState<TripExpense | null>(null);

  // Viewer за прикачени документи към разходи и протоколи
  const [expenseViewerDoc, setExpenseViewerDoc] = useState<{
    url: string;
    name?: string;
    type?: DocumentAttachmentType;
    expenseId?: string;
    protocolId?: string;
    tripId?: string;
  } | null>(null);

  // Digital Signatures
  const [signaturePadOpen, setSignaturePadOpen] = useState(false);
  const [signatureRole, setSignatureRole] = useState<string | null>(null);
  const [signatureAthleteName, setSignatureAthleteName] = useState<
    string | null
  >(null);
  const [signatureTripId, setSignatureTripId] = useState<string | null>(null);
  const [
    selectedTripForAthletesSignatures,
    setSelectedTripForAthletesSignatures,
  ] = useState<BusinessTrip | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    try {
      // Автоматично присвояване на поредни номера на заповедите (за всички документи)
      try {
        const sid = (event as { siteId?: string })?.siteId || "bkgalabovo";
        await businessTripService.assignMissingNumbers(sid);
      } catch (e) {
        console.warn("Пропускане на присвояване на номера на командировки:", e);
      }
      const [tripsByEvent, membersData] = await Promise.all([
        businessTripService.getTripsByEventId(event.id),
        getAllMembers(),
      ]);
      let tripsData = tripsByEvent;
      if (tripsData.length === 0) {
        const fallbackId = initialTripId || initialTrip?.id || event.id;
        if (fallbackId) {
          const singleTrip = await businessTripService.getTripById(fallbackId);
          if (singleTrip) {
            tripsData = [singleTrip];
          }
        }
      }
      if (tripsData.length === 0 && initialTrip) {
        tripsData = [initialTrip];
      }
      setBusinessTrips(tripsData);

      const dict: Record<string, Member> = { ...(initialMembersDict || {}) };
      membersData.forEach((m) => {
        if (m.id) dict[m.id] = m;
      });
      setMembersDict(dict);

      const expMap: Record<string, TripExpense[]> = {};
      await Promise.all(
        tripsData.map(async (trip) => {
          if (trip.id) {
            expMap[trip.id] = await businessTripService.getExpensesByTrip(
              trip.id,
              trip.siteId
            );
          }
        })
      );
      setExpensesMap(expMap);
    } catch {
      toast.error("Грешка при зареждане на данните");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (initialTrip) {
      setBusinessTrips((prev) => (prev.length === 0 ? [initialTrip] : prev));
    }
  }, [initialTrip]);

  useEffect(() => {
    if (open) {
      loadData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, event.id, initialTripId]);

  const requestPrintWithOptions = (
    docKey: TripDocPrintKey,
    label: string,
    run: () => void
  ) => {
    const existing = perDocPrintOptions[docKey] || {
      showStamp: false,
      showChairmanSig: false,
      showBoardSigs: false,
    };
    setPendingPrintPrompt({
      docKey,
      label,
      run,
      draft: { ...existing },
    });
  };

  const recolorSignatureToPureBlack = (
    src: string | null
  ): Promise<string | null> => {
    if (!src) return Promise.resolve(null);
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth || img.width || 300;
          canvas.height = img.naturalHeight || img.height || 120;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(src);
            return;
          }
          ctx.drawImage(img, 0, 0);
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const d = imgData.data;
          for (let i = 0; i < d.length; i += 4) {
            const a = d[i + 3];
            if (a > 12) {
              // Check if pixel is non-white ink
              const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
              if (lum < 235) {
                d[i] = 0;
                d[i + 1] = 0;
                d[i + 2] = 0;
                d[i + 3] = Math.min(255, Math.round(a * 1.15));
              } else {
                d[i + 3] = 0;
              }
            }
          }
          ctx.putImageData(imgData, 0, 0);
          resolve(canvas.toDataURL("image/png"));
        } catch {
          resolve(src);
        }
      };
      img.onerror = () => resolve(src);
      img.src = src;
    });
  };

  useEffect(() => {
    if (!open || assetsLoaded) return;
    let active = true;
    Promise.all([
      getClubOfficialAssetsAction(),
      getChairpersonSignatureAction(),
    ])
      .then(async ([officialRes, chairRes]) => {
        if (!active) return;
        const rawChair = chairRes.success
          ? chairRes.data?.signatureUrl || null
          : null;
        const blackChair = await recolorSignatureToPureBlack(rawChair);
        if (!active) return;
        setStampAssets({
          stampDataUrl: officialRes.success
            ? officialRes.data?.stampDataUrl || null
            : null,
          boardSignatures: officialRes.success
            ? officialRes.data?.boardSignatures || {}
            : {},
          chairmanSigUrl: blackChair,
        });
        setAssetsLoaded(true);
      })
      .catch((err) => {
        console.warn("Could not load official print assets:", err);
      });
    return () => {
      active = false;
    };
  }, [open, assetsLoaded]);

  const executePrintOrder = (trip: BusinessTrip) => {
    setIsGeneratingPdf(true);
    setSelectedTripForPdf(trip);
    setTimeout(() => {
      const el = document.getElementById("pdf-order-template-manager");
      if (el) {
        import("@/lib/html-to-pdf").then((m) => {
          const num = getTripOrderNumber(trip);
          m.generatePdfFromElement(el, `Нареждане_${num}_${trip.title}`)
            .then(() => {
              // Записваме дата на изтегляне
              businessTripService
                .updateTrip(trip.id!, {
                  orderDownloadedAt: new Date().toISOString(),
                })
                .then(loadData)
                .catch(console.error);
            })
            .catch((e) => {
              console.error(e);
              toast.error("Грешка при генериране на PDF документ.");
            })
            .finally(() => {
              setIsGeneratingPdf(false);
            });
        });
      } else {
        setIsGeneratingPdf(false);
      }
    }, 100);
  };

  const handlePrintOrder = (trip: BusinessTrip) =>
    requestPrintWithOptions("order", "Нареждане / Заповед", () =>
      executePrintOrder(trip)
    );

  const executePrintProtocol = (trip: BusinessTrip) => {
    setIsGeneratingPdf(true);
    setSelectedTripForPdf(trip);
    setTimeout(() => {
      const el = document.getElementById("pdf-board-protocol-template-manager");
      if (el) {
        import("@/lib/html-to-pdf").then((m) => {
          const num = getTripProtocolNumber(trip);
          m.generatePdfFromElement(
            el,
            `Протокол_УС_${num}_${trip.title}`,
            "portrait"
          )
            .then(() => {
              businessTripService
                .updateTrip(trip.id!, {
                  protocolDownloadedAt: new Date().toISOString(),
                })
                .then(loadData)
                .catch(console.error);
            })
            .catch((e) => {
              console.error(e);
              toast.error("Грешка при генериране на PDF документ.");
            })
            .finally(() => {
              setIsGeneratingPdf(false);
            });
        });
      } else {
        setIsGeneratingPdf(false);
      }
    }, 100);
  };

  const handlePrintProtocol = (trip: BusinessTrip) =>
    requestPrintWithOptions("protocol", "Протокол от заседание на УС", () =>
      executePrintProtocol(trip)
    );

  const executePrintDecision = (trip: BusinessTrip) => {
    setIsGeneratingPdf(true);
    setSelectedTripForPdf(trip);
    setTimeout(() => {
      const el = document.getElementById("pdf-board-decision-template-manager");
      if (el) {
        import("@/lib/html-to-pdf").then((m) => {
          const num = getTripDecisionNumber(trip);
          m.generatePdfFromElement(
            el,
            `Решение_УС_${num}_${trip.title}`,
            "portrait"
          )
            .then(() => {
              businessTripService
                .updateTrip(trip.id!, {
                  decisionDownloadedAt: new Date().toISOString(),
                })
                .then(loadData)
                .catch(console.error);
            })
            .catch((e) => {
              console.error(e);
              toast.error("Грешка при генериране на PDF документ.");
            })
            .finally(() => {
              setIsGeneratingPdf(false);
            });
        });
      } else {
        setIsGeneratingPdf(false);
      }
    }, 100);
  };

  const handlePrintDecision = (trip: BusinessTrip) =>
    requestPrintWithOptions("decision", "Решение на УС", () =>
      executePrintDecision(trip)
    );

  const executePrintStatement = (trip: BusinessTrip) => {
    setIsGeneratingPdf(true);
    setSelectedTripForPdf(trip);
    setTimeout(() => {
      const el = document.getElementById("pdf-statement-template-manager");
      if (el) {
        import("@/lib/html-to-pdf").then((m) => {
          const num = getTripStatementNumber(trip);
          m.generatePdfFromElement(
            el,
            `Ведомост_${num}_${trip.title}`,
            "landscape"
          )
            .then(() => {
              // Записваме дата на изтегляне
              businessTripService
                .updateTrip(trip.id!, {
                  statementDownloadedAt: new Date().toISOString(),
                })
                .then(loadData)
                .catch(console.error);
            })
            .catch((e) => {
              console.error(e);
              toast.error("Грешка при генериране на PDF документ.");
            })
            .finally(() => {
              setIsGeneratingPdf(false);
            });
        });
      } else {
        setIsGeneratingPdf(false);
      }
    }, 100);
  };

  type PreviewPdfType =
    | "protocol"
    | "decision"
    | "order"
    | "statement"
    | "fuel"
    | "attendance"
    | "report"
    | "correction";

  const handlePreviewPdf = (trip: BusinessTrip, type: PreviewPdfType) => {
    setIsGeneratingPdf(true);
    setSelectedTripForPdf(trip);

    setTimeout(() => {
      let elId = "pdf-fuel-report-template-manager";
      if (type === "protocol") elId = "pdf-board-protocol-template-manager";
      else if (type === "decision")
        elId = "pdf-board-decision-template-manager";
      else if (type === "order") elId = "pdf-order-template-manager";
      else if (type === "statement") elId = "pdf-statement-template-manager";
      else if (type === "attendance") elId = "pdf-attendance-template-manager";
      else if (type === "report") elId = "pdf-report-template-manager";
      else if (type === "correction")
        elId = "pdf-correction-protocol-template-manager";

      const el = document.getElementById(elId);
      if (el) {
        import("@/lib/html-to-pdf").then((m) => {
          const orientation =
            type === "statement" || type === "fuel" ? "landscape" : "portrait";
          m.previewPdfFromElement(el, orientation)
            .catch((e) => {
              console.error(e);
              toast.error("Грешка при генериране на PDF документ.");
            })
            .finally(() => setIsGeneratingPdf(false));
        });
      } else {
        setIsGeneratingPdf(false);
      }
    }, 100);
  };

  const handleDownloadWord = (
    trip: BusinessTrip,
    type:
      | "protocol"
      | "decision"
      | "order"
      | "statement"
      | "fuel"
      | "attendance"
      | "report"
      | "correction"
  ) => {
    setIsGeneratingPdf(true);
    setSelectedTripForPdf(trip);

    setTimeout(() => {
      const configMap: Record<
        typeof type,
        {
          elId: string;
          filename: string;
          orientation: "portrait" | "landscape";
        }
      > = {
        protocol: {
          elId: "pdf-board-protocol-template-manager",
          filename: `Протокол_УС_${getTripProtocolNumber(trip)}_${trip.title}`,
          orientation: "portrait",
        },
        decision: {
          elId: "pdf-board-decision-template-manager",
          filename: `Решение_УС_${getTripDecisionNumber(trip)}_${trip.title}`,
          orientation: "portrait",
        },
        order: {
          elId: "pdf-order-template-manager",
          filename: `Нареждане_${getTripOrderNumber(trip)}_${trip.title}`,
          orientation: "portrait",
        },
        statement: {
          elId: "word-statement-template-manager",
          filename: `Ведомост_${getTripStatementNumber(trip)}_${trip.title}`,
          orientation: "landscape",
        },
        fuel: {
          elId: "pdf-fuel-report-template-manager",
          filename: `Отчет_Гориво_${getTripFuelNumber(trip)}_${trip.title}`,
          orientation: "landscape",
        },
        attendance: {
          elId: "pdf-attendance-template-manager",
          filename: `Присъствен_Лист_${getTripAttendanceNumber(trip)}_${trip.title}`,
          orientation: "portrait",
        },
        report: {
          elId: "pdf-report-template-manager",
          filename: `Доклад_Отчет_${getTripReportNumber(trip)}_${trip.title}`,
          orientation: "portrait",
        },
        correction: {
          elId: "pdf-correction-protocol-template-manager",
          filename: `Протокол_Корекция_${getTripCorrectionProtocolNumber(trip)}_${trip.title}`,
          orientation: "portrait",
        },
      };

      const { elId, filename, orientation } = configMap[type];
      const el = document.getElementById(elId);
      if (el) {
        import("@/lib/html-to-word")
          .then((m) => m.generateWordFromElement(el, filename, orientation))
          .catch((e) => {
            console.error(e);
            toast.error("Грешка при генериране на Word документ.");
          })
          .finally(() => setIsGeneratingPdf(false));
      } else {
        setIsGeneratingPdf(false);
        toast.error("Шаблонът за Word документ не бе намерен.");
      }
    }, 100);
  };

  const handlePrintStatement = (trip: BusinessTrip) =>
    requestPrintWithOptions("statement", "Обща ведомост", () =>
      executePrintStatement(trip)
    );

  const executePrintFuelReport = (trip: BusinessTrip) => {
    setIsGeneratingPdf(true);
    setSelectedTripForPdf(trip);

    setTimeout(() => {
      const el = document.getElementById("pdf-fuel-report-template-manager");
      if (el) {
        import("@/lib/html-to-pdf").then((m) => {
          const num = getTripFuelNumber(trip);
          m.generatePdfFromElement(
            el,
            `Отчет_Гориво_${num}_${trip.title}`,
            "landscape"
          )
            .then(() => {
              businessTripService
                .updateTrip(trip.id!, {
                  fuelDownloadedAt: new Date().toISOString(),
                })
                .then(() => loadData())
                .catch(console.error);
            })
            .catch((e) => {
              console.error(e);
              toast.error("Грешка при генериране на PDF документ.");
            })
            .finally(() => {
              setIsGeneratingPdf(false);
            });
        });
      } else {
        setIsGeneratingPdf(false);
      }
    }, 100);
  };

  const handlePrintAttendance = (trip: BusinessTrip) => {
    setIsGeneratingPdf(true);
    setSelectedTripForPdf(trip);
    setTimeout(() => {
      const el = document.getElementById("pdf-attendance-template-manager");
      if (el) {
        import("@/lib/html-to-pdf").then((m) => {
          const num = getTripAttendanceNumber(trip);
          m.generatePdfFromElement(el, `Присъствен_Лист_${num}_${trip.title}`)
            .then(() => {
              businessTripService
                .updateTrip(trip.id!, {
                  attendanceDownloadedAt: new Date().toISOString(),
                })
                .then(loadData)
                .catch(console.error);
            })
            .catch((e) => {
              console.error(e);
              toast.error("Грешка при генериране на PDF документ.");
            })
            .finally(() => {
              setIsGeneratingPdf(false);
            });
        });
      } else {
        setIsGeneratingPdf(false);
      }
    }, 100);
  };

  const handlePrintFuelReport = (trip: BusinessTrip) =>
    requestPrintWithOptions("fuel", "Пътен лист (Отчет за гориво)", () =>
      executePrintFuelReport(trip)
    );

  const executePrintReport = (trip: BusinessTrip) => {
    setIsGeneratingPdf(true);
    setSelectedTripForPdf(trip);
    setTimeout(() => {
      const el = document.getElementById("pdf-report-template-manager");
      if (el) {
        import("@/lib/html-to-pdf").then((m) => {
          const num = getTripReportNumber(trip);
          m.generatePdfFromElement(
            el,
            `Доклад_Отчет_${num}_${trip.title}`,
            "portrait"
          )
            .then(() => {
              businessTripService
                .updateTrip(trip.id!, {
                  reportDownloadedAt: new Date().toISOString(),
                })
                .then(loadData)
                .catch(console.error);
            })
            .catch((e) => {
              console.error(e);
              toast.error("Грешка при генериране на PDF документ.");
            })
            .finally(() => {
              setIsGeneratingPdf(false);
            });
        });
      } else {
        setIsGeneratingPdf(false);
      }
    }, 100);
  };

  const handlePrintReport = (trip: BusinessTrip) =>
    requestPrintWithOptions("report", "Доклад за извършената работа", () =>
      executePrintReport(trip)
    );

  const handlePrintCorrectionProtocol = (trip: BusinessTrip) => {
    setIsGeneratingPdf(true);
    setSelectedTripForPdf(trip);
    setTimeout(() => {
      const el = document.getElementById(
        "pdf-correction-protocol-template-manager"
      );
      if (el) {
        import("@/lib/html-to-pdf").then((m) => {
          const num = getTripCorrectionProtocolNumber(trip);
          m.generatePdfFromElement(
            el,
            `Протокол_Корекция_${num}_${trip.title}`,
            "portrait"
          )
            .catch((e) => {
              console.error(e);
              toast.error("Грешка при генериране на PDF документ.");
            })
            .finally(() => {
              setIsGeneratingPdf(false);
            });
        });
      } else {
        setIsGeneratingPdf(false);
      }
    }, 100);
  };

  const handleEmailPdf = (
    trip: BusinessTrip,
    type:
      | "protocol"
      | "decision"
      | "order"
      | "statement"
      | "fuel"
      | "attendance"
      | "report"
      | "correction"
  ) => {
    const email = window.prompt(
      "Моля, въведете имейл адрес, на който да изпратим документа:",
      user?.email || "bkgalabovo2014@gmail.com"
    );
    if (!email) return;
    const trimmedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      toast.error("Моля, въведете валиден имейл адрес.");
      return;
    }

    setIsSendingEmail(true);
    setSelectedTripForPdf(trip);

    setTimeout(() => {
      let elId = "pdf-fuel-report-template-manager";
      if (type === "protocol") elId = "pdf-board-protocol-template-manager";
      else if (type === "decision")
        elId = "pdf-board-decision-template-manager";
      else if (type === "order") elId = "pdf-order-template-manager";
      else if (type === "statement") elId = "pdf-statement-template-manager";
      else if (type === "attendance") elId = "pdf-attendance-template-manager";
      else if (type === "report") elId = "pdf-report-template-manager";
      else if (type === "correction")
        elId = "pdf-correction-protocol-template-manager";

      const el = document.getElementById(elId);
      if (el) {
        import("@/lib/html-to-pdf").then((m) => {
          const orientation =
            type === "statement" || type === "fuel" ? "landscape" : "portrait";
          m.getPdfBase64FromElement(el, orientation)
            .then(async (base64Data) => {
              let filename = `Отчет_Гориво_${trip.title}.pdf`;
              if (type === "protocol")
                filename = `Протокол_УС_${trip.title}.pdf`;
              else if (type === "decision")
                filename = `Решение_УС_${trip.title}.pdf`;
              else if (type === "order")
                filename = `Нареждане_${trip.title}.pdf`;
              else if (type === "statement")
                filename = `Ведомост_${trip.title}.pdf`;
              else if (type === "attendance")
                filename = `Присъствен_Лист_${trip.title}.pdf`;
              else if (type === "report")
                filename = `Доклад_Отчет_${trip.title}.pdf`;
              else if (type === "correction")
                filename = `Протокол_Корекция_${trip.title}.pdf`;

              const attachmentContent = base64Data.split(",")[1] || base64Data; // Extract pure base64

              const token = await user?.getIdToken();

              const res = await fetch("/api/send-email", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                  to: trimmedEmail,
                  subject: `Документ за командировка: ${trip.title}`,
                  template: "marketing",
                  data: {
                    messageText: `Прикачен е вашият документ за командировка (${filename}) от БК Гълъбово.`,
                  },
                  attachments: [
                    {
                      filename,
                      content: attachmentContent,
                      encoding: "base64",
                    },
                  ],
                }),
              });

              if (!res.ok) throw new Error("Failed to send email");
              toast.success("Имейлът е изпратен успешно!");
            })
            .catch((err) => {
              console.error(err);
              toast.error("Възникна грешка при изпращането на имейла.");
            })
            .finally(() => setIsSendingEmail(false));
        });
      } else {
        setIsSendingEmail(false);
      }
    }, 100);
  };

  const handleDelete = async (tripId: string) => {
    const targetTrip = businessTrips.find((t) => t.id === tripId);
    if (targetTrip?.status === "completed") {
      toast.error(
        "Приключена командировка не може да бъде изтрита преди отключване."
      );
      setTripPendingDelete(null);
      return;
    }
    setIsDeleting(true);
    try {
      await businessTripService.deleteTrip(tripId);
      toast.success("Командировката е изтрита успешно.");
      onTripDeleted?.(tripId);
      loadData();
    } catch {
      toast.error("Възникна грешка при изтриването.");
    } finally {
      setIsDeleting(false);
      setTripPendingDelete(null);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (
      !(await confirmDialog(
        "Сигурни ли сте, че искате да изтриете този разход?"
      ))
    )
      return;
    try {
      await businessTripService.deleteExpense(expenseId);
      toast.success("Разходът е изтрит успешно.");
      loadData();
    } catch {
      toast.error("Възникна грешка при изтриването на разхода.");
    }
  };

  const handleSaveSignature = async (base64: string) => {
    if (!signatureTripId || !signatureRole) return;
    try {
      const trip = businessTrips.find((t) => t.id === signatureTripId);
      if (!trip) return;

      if (signatureRole === "coach" || signatureRole === "chairman") {
        const newSignatures = { ...trip.signatures, [signatureRole]: base64 };
        await businessTripService.updateTrip(signatureTripId, {
          signatures: newSignatures,
        });
        toast.success("Подписът е запазен успешно!");
      } else {
        // Direct athlete signature: save to profile and propagate across all trips
        const res = await saveDirectAthleteSignatureAction({
          tripId: signatureTripId,
          memberId: signatureRole,
          signatureBase64: base64,
          siteId: trip.siteId,
          propagateAll: true,
        });

        if (res.success) {
          toast.success(
            res.message || "Подписът е запазен и приложен към ведомостите!"
          );
        } else {
          // Fallback to local trip update
          const existingAthletes = { ...(trip.signatures?.athletes || {}) };
          existingAthletes[signatureRole] = base64;
          await businessTripService.updateTrip(signatureTripId, {
            signatures: { ...trip.signatures, athletes: existingAthletes },
          });
          toast.success("Подписът е запазен за тази командировка!");
        }
      }

      setSignatureAthleteName(null);
      loadData();
    } catch (e) {
      console.error(e);
      toast.error("Грешка при запазване на подписа.");
    }
  };

  const handleClearSignature = async (
    tripId: string,
    roleOrMemberId: string
  ) => {
    try {
      const trip = businessTrips.find((t) => t.id === tripId);
      if (!trip) return;

      let newSignatures = { ...trip.signatures };
      if (roleOrMemberId === "coach" || roleOrMemberId === "chairman") {
        delete (newSignatures as Record<string, unknown>)[roleOrMemberId];
      } else {
        const existingAthletes = { ...(trip.signatures?.athletes || {}) };
        delete existingAthletes[roleOrMemberId];
        newSignatures = {
          ...newSignatures,
          athletes: existingAthletes,
        };
      }

      await businessTripService.updateTrip(tripId, {
        signatures: newSignatures,
      });

      toast.success("Подписът е изчистен успешно!");
      loadData();
    } catch (e) {
      console.error(e);
      toast.error("Грешка при изчистване на подписа.");
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[92dvh] sm:max-h-[85vh] w-[calc(100%-1.25rem)] sm:w-full sm:max-w-3xl lg:max-w-4xl flex-col gap-0 overflow-hidden rounded-2xl border border-border/80 bg-card p-0 shadow-2xl [&>button:last-child]:top-3.5 [&>button:last-child]:right-3.5">
          <div className="shrink-0 border-b border-border/60 bg-zinc-50/50 px-4 py-3 sm:px-5 sm:py-3.5 pr-10 dark:bg-zinc-900/40">
            <DialogTitle className="text-base sm:text-lg font-bold text-foreground">
              Решения на УС и Командировки: {event.title}
            </DialogTitle>
          </div>

          <div className="custom-scrollbar flex-1 overflow-y-auto overscroll-contain p-3.5 sm:p-4.5 space-y-3 min-h-0">
            <div className="flex flex-col items-start justify-between gap-3 rounded-xl bg-zinc-50/50 p-4 sm:flex-row sm:items-center sm:p-6 dark:bg-zinc-900/50">
              <div>
                <p className="text-sm font-light text-zinc-400">
                  Управление на Решения на УС, Заповеди и финансово отчитане за
                  това събитие
                </p>
              </div>
              <Button
                onClick={() => setIsCreateDialogOpen(true)}
                className="rounded-xl bg-blue-600 text-white shadow-none hover:bg-blue-700"
              >
                <UserPlus className="mr-2 size-4" /> + Ново Решение на УС /
                Заповед
              </Button>
            </div>

            <div className="mt-4">
              {businessTrips.length === 0 && isLoading ? (
                <div className="py-12 text-center text-muted-foreground">
                  <p className="text-sm font-medium animate-pulse">
                    Зареждане на данни за командировката...
                  </p>
                </div>
              ) : businessTrips.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground">
                  <ShieldAlert className="mx-auto mb-3 size-8 opacity-50" />
                  <p>
                    Няма създадени Решения на УС или командировки за това
                    събитие.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {businessTrips.map((trip) => {
                    const isTripLocked = trip.status === "completed";
                    return (
                      <div
                        key={trip.id}
                        className="flex flex-col gap-3 rounded-xl border border-border/60 p-5"
                      >
                        {/* Trip title + info */}
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-semibold text-foreground">
                                {trip.title}
                              </p>
                              {trip.orderNumber ? (
                                <span className="inline-flex items-center rounded-md bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                                  Командировка № {trip.orderNumber}
                                </span>
                              ) : null}
                            </div>

                            {trip.id && (
                              <Button
                                asChild
                                variant="outline"
                                size="sm"
                                className="h-7 text-xs border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-900/60 dark:text-blue-300"
                              >
                                <Link href={`/accounting/trips/${trip.id}`}>
                                  Детайли &amp; Счетоводство
                                  <ExternalLink className="ml-1 size-3 opacity-60" />
                                </Link>
                              </Button>
                            )}
                          </div>
                          <p className="text-sm text-zinc-500">
                            До: {trip.destination} (
                            {formatDateShort(trip.startDate)} -{" "}
                            {formatDateShort(trip.endDate)})
                          </p>

                          {/* Номера на съпътстващите документи */}
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                            <span className="rounded bg-muted px-1.5 py-0.5">
                              Протокол:{" "}
                              <strong className="text-foreground">
                                {getTripProtocolNumber(trip)}
                              </strong>
                            </span>
                            <span className="rounded bg-muted px-1.5 py-0.5">
                              Решение:{" "}
                              <strong className="text-foreground">
                                {getTripDecisionNumber(trip)}
                              </strong>
                            </span>
                            <span className="rounded bg-muted px-1.5 py-0.5">
                              Заповед:{" "}
                              <strong className="text-foreground">
                                {getTripOrderNumber(trip)}
                              </strong>
                            </span>
                            <span className="rounded bg-muted px-1.5 py-0.5">
                              Ведомост:{" "}
                              <strong className="text-foreground">
                                {getTripStatementNumber(trip)}
                              </strong>
                            </span>
                            {trip.transportType === "fuel_only" && (
                              <span className="rounded bg-muted px-1.5 py-0.5">
                                Пътен лист:{" "}
                                <strong className="text-foreground">
                                  {getTripFuelNumber(trip)}
                                </strong>
                              </span>
                            )}
                            <span className="rounded bg-muted px-1.5 py-0.5">
                              Списък:{" "}
                              <strong className="text-foreground">
                                {getTripAttendanceNumber(trip)}
                              </strong>
                            </span>
                            <span className="rounded bg-muted px-1.5 py-0.5">
                              Доклад:{" "}
                              <strong className="text-foreground">
                                {getTripReportNumber(trip)}
                              </strong>
                            </span>
                            {calculateTripEarlyReturnCorrection(trip)
                              .hasCorrection && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                Корекция:{" "}
                                <strong>
                                  {getTripCorrectionProtocolNumber(trip)}
                                </strong>
                              </span>
                            )}
                          </div>
                          {/* ── Checklist panel ── */}
                          <TripChecklistPanel
                            trip={trip}
                            expenses={expensesMap[trip.id!] || []}
                          />

                          {/* ── Подсказка за отпадане / съкратен престой / ежедневно пътуване ── */}
                          <div className="mt-2.5 rounded-lg border border-blue-200/80 bg-blue-50/60 p-2.5 text-xs dark:border-blue-900/50 dark:bg-blue-950/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-blue-950 dark:text-blue-200">
                              <span className="text-sm">💡</span>
                              <div>
                                <span className="font-semibold">
                                  {trip.vehicle?.commuteMode === "daily_commute"
                                    ? "Еднодневно пътуване (без нощувка): "
                                    : "Отпадане на състезатели по-рано? "}
                                </span>
                                <span className="text-[11px] text-blue-800 dark:text-blue-300">
                                  {trip.vehicle?.commuteMode === "daily_commute"
                                    ? `При отпадане курсовете и дневните се преизчисляват автоматично (текущо: ${trip.vehicle.actualTripsCount ?? trip.actualDays ?? 1} курса = ${calculateTripTransportTotals(trip).effectiveDistanceKm} км).`
                                    : "Коригирайте присъствените дни във ведомостта — системата автоматично актуализира доклада и сумите."}
                                </span>
                              </div>
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isTripLocked}
                              className="h-7 text-[11px] font-medium border-blue-300 bg-card hover:bg-blue-100 text-blue-800 dark:border-blue-800 dark:text-blue-300 shrink-0"
                              onClick={() => {
                                setSelectedTripForStatement(trip);
                                setIsStatementEditOpen(true);
                              }}
                            >
                              ✏️ Корекция дни / курсове
                            </Button>
                          </div>
                        </div>

                        {/* Action buttons */}
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isTripLocked}
                            onClick={() => {
                              setExpenseToEdit(null);
                              setSelectedTripForExpense(trip.id!);
                              setIsExpenseDialogOpen(true);
                            }}
                          >
                            <Plus className="mr-2 size-4" /> Разход
                          </Button>

                          {/* Протокол от заседание на УС */}
                          <div className="flex items-center">
                            <Button
                              variant={
                                trip.protocolDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="icon"
                              title="Преглед на Протокол от заседание на УС"
                              className={
                                trip.protocolDownloadedAt
                                  ? "size-8 rounded-r-none border-r-0 border-emerald-200 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "size-8 rounded-r-none border-r-0 px-0"
                              }
                              onClick={() => handlePreviewPdf(trip, "protocol")}
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              <Eye className="size-4" />
                            </Button>
                            <Button
                              variant={
                                trip.protocolDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="sm"
                              onClick={() => handlePrintProtocol(trip)}
                              disabled={isGeneratingPdf || isSendingEmail}
                              className={
                                trip.protocolDownloadedAt
                                  ? "rounded-none border-x-0 border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "rounded-none border-x-0"
                              }
                            >
                              <FileDown className="mr-2 size-4" />
                              {trip.protocolDownloadedAt
                                ? `Протокол ${getTripProtocolNumber(trip)} (Изтеглен ${format(new Date(trip.protocolDownloadedAt), "dd.MM.yyyy, HH:mm")})`
                                : `Протокол ${getTripProtocolNumber(trip)} (PDF)`}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              title="Свали за Microsoft Word (.doc) — препоръчва се отваряне с MS Word"
                              className="h-8 rounded-none border-r-0 px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/30"
                              onClick={() =>
                                handleDownloadWord(trip, "protocol")
                              }
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              Word
                            </Button>
                            <Button
                              variant="outline"
                              size="icon"
                              disabled={isTripLocked}
                              title="Редактирай протокола (дата, членове, място, текст)"
                              className="size-8 rounded-none border-r-0 px-0 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/30"
                              onClick={() => {
                                setSelectedTripForProtocol(trip);
                                setIsProtocolDialogOpen(true);
                              }}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              variant={
                                trip.protocolDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="icon"
                              title="Изпрати по имейл"
                              className={
                                trip.protocolDownloadedAt
                                  ? "size-8 rounded-l-none border-l border-emerald-200 border-l-emerald-300 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:border-l-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "size-8 rounded-l-none px-0"
                              }
                              onClick={() => handleEmailPdf(trip, "protocol")}
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              <Mail className="size-4" />
                            </Button>
                          </div>

                          {/* Решение на УС */}
                          <div className="flex items-center">
                            <Button
                              variant={
                                trip.decisionDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="icon"
                              title="Преглед на Решение на УС"
                              className={
                                trip.decisionDownloadedAt
                                  ? "size-8 rounded-r-none border-r-0 border-emerald-200 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "size-8 rounded-r-none border-r-0 px-0"
                              }
                              onClick={() => handlePreviewPdf(trip, "decision")}
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              <Eye className="size-4" />
                            </Button>
                            <Button
                              variant={
                                trip.decisionDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="sm"
                              onClick={() => handlePrintDecision(trip)}
                              disabled={isGeneratingPdf || isSendingEmail}
                              className={
                                trip.decisionDownloadedAt
                                  ? "rounded-none border-x-0 border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "rounded-none border-x-0"
                              }
                            >
                              <FileDown className="mr-2 size-4" />
                              {trip.decisionDownloadedAt
                                ? `Решение ${getTripDecisionNumber(trip)} (Изтеглено ${format(new Date(trip.decisionDownloadedAt), "dd.MM.yyyy, HH:mm")})`
                                : `Решение ${getTripDecisionNumber(trip)} (PDF)`}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              title="Свали за Microsoft Word (.doc) — препоръчва се отваряне с MS Word"
                              className="h-8 rounded-none border-r-0 px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/30"
                              onClick={() =>
                                handleDownloadWord(trip, "decision")
                              }
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              Word
                            </Button>
                            <Button
                              variant="outline"
                              size="icon"
                              disabled={isTripLocked}
                              title="Редактирай Решение на УС (мотиви, решение, дата)"
                              className="size-8 rounded-none border-r-0 px-0 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/30"
                              onClick={() => {
                                setSelectedTripForProtocol(trip);
                                setIsProtocolDialogOpen(true);
                              }}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              variant={
                                trip.decisionDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="icon"
                              title="Изпрати по имейл"
                              className={
                                trip.decisionDownloadedAt
                                  ? "size-8 rounded-l-none border-l border-emerald-200 border-l-emerald-300 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:border-l-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "size-8 rounded-l-none px-0"
                              }
                              onClick={() => handleEmailPdf(trip, "decision")}
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              <Mail className="size-4" />
                            </Button>
                          </div>

                          <div className="flex items-center">
                            <Button
                              variant={
                                trip.orderDownloadedAt ? "secondary" : "outline"
                              }
                              size="icon"
                              title="Преглед"
                              className={
                                trip.orderDownloadedAt
                                  ? "size-8 rounded-r-none border-r-0 border-emerald-200 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "size-8 rounded-r-none border-r-0 px-0"
                              }
                              onClick={() => handlePreviewPdf(trip, "order")}
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              <Eye className="size-4" />
                            </Button>
                            <Button
                              variant={
                                trip.orderDownloadedAt ? "secondary" : "outline"
                              }
                              size="sm"
                              onClick={() => handlePrintOrder(trip)}
                              disabled={isGeneratingPdf || isSendingEmail}
                              className={
                                trip.orderDownloadedAt
                                  ? "rounded-none border-x-0 border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "rounded-none border-x-0"
                              }
                            >
                              <FileDown className="mr-2 size-4" />
                              {trip.orderDownloadedAt
                                ? `Нареждане ${getTripOrderNumber(trip)} (Изтеглено ${format(new Date(trip.orderDownloadedAt), "dd.MM.yyyy, HH:mm")})`
                                : `Нареждане ${getTripOrderNumber(trip)} (PDF)`}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              title="Свали за Microsoft Word (.doc) — препоръчва се отваряне с MS Word"
                              className="h-8 rounded-none border-r-0 px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/30"
                              onClick={() => handleDownloadWord(trip, "order")}
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              Word
                            </Button>
                            <Button
                              variant="outline"
                              size="icon"
                              disabled={isTripLocked}
                              title="Редактирай нареждането (събитие, дати, командирован, транспорт)"
                              className="size-8 rounded-none border-r-0 px-0 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/30"
                              onClick={() => {
                                setTripToEdit(trip);
                              }}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              variant={
                                trip.orderDownloadedAt ? "secondary" : "outline"
                              }
                              size="icon"
                              title="Изпрати по имейл"
                              className={
                                trip.orderDownloadedAt
                                  ? "size-8 rounded-l-none border-l border-emerald-200 border-l-emerald-300 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:border-l-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "size-8 rounded-l-none px-0"
                              }
                              onClick={() => handleEmailPdf(trip, "order")}
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              <Mail className="size-4" />
                            </Button>
                          </div>

                          <div className="flex items-center">
                            <Button
                              variant={
                                trip.statementDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="icon"
                              title="Преглед"
                              className={
                                trip.statementDownloadedAt
                                  ? "size-8 rounded-r-none border-r-0 border-emerald-200 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "size-8 rounded-r-none border-r-0 px-0"
                              }
                              onClick={() =>
                                handlePreviewPdf(trip, "statement")
                              }
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              <Eye className="size-4" />
                            </Button>
                            <Button
                              variant={
                                trip.statementDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="sm"
                              onClick={() => handlePrintStatement(trip)}
                              disabled={isGeneratingPdf || isSendingEmail}
                              className={
                                trip.statementDownloadedAt
                                  ? "rounded-none border-x-0 border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "rounded-none border-x-0"
                              }
                            >
                              <FileDown className="mr-2 size-4" />
                              {trip.statementDownloadedAt
                                ? `Ведомост ${getTripStatementNumber(trip)} (Изтеглено ${format(new Date(trip.statementDownloadedAt), "dd.MM.yyyy, HH:mm")})`
                                : `Ведомост ${getTripStatementNumber(trip)} (PDF)`}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              title="Свали за Microsoft Word (.doc) — препоръчва се отваряне с MS Word"
                              className="h-8 rounded-none border-r-0 px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/30"
                              onClick={() =>
                                handleDownloadWord(trip, "statement")
                              }
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              Word
                            </Button>
                            <Button
                              variant={
                                trip.statementDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="icon"
                              disabled={isTripLocked}
                              title="Редактирай ведомост (реални дни/нощи)"
                              className={
                                trip.statementDownloadedAt
                                  ? "size-8 rounded-none border-r-0 border-emerald-200 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "size-8 rounded-none border-r-0 px-0"
                              }
                              onClick={() => {
                                setSelectedTripForStatement(trip);
                                setIsStatementEditOpen(true);
                              }}
                            >
                              <Pencil className="size-4" />
                            </Button>
                            <Button
                              variant={
                                trip.statementDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="icon"
                              title="Изпрати по имейл"
                              className={
                                trip.statementDownloadedAt
                                  ? "size-8 rounded-l-none border-l border-emerald-200 border-l-emerald-300 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:border-l-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "size-8 rounded-l-none px-0"
                              }
                              onClick={() => handleEmailPdf(trip, "statement")}
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              <Mail className="size-4" />
                            </Button>
                          </div>

                          {/* Присъствен лист */}
                          <div className="flex items-center">
                            <Button
                              variant={
                                trip.attendanceDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="icon"
                              title="Преглед"
                              className={
                                trip.attendanceDownloadedAt
                                  ? "size-8 rounded-r-none border-r-0 border-emerald-200 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "size-8 rounded-r-none border-r-0 px-0"
                              }
                              onClick={() =>
                                handlePreviewPdf(trip, "attendance")
                              }
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              <Eye className="size-4" />
                            </Button>
                            <Button
                              variant={
                                trip.attendanceDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="sm"
                              onClick={() => handlePrintAttendance(trip)}
                              disabled={isGeneratingPdf || isSendingEmail}
                              className={
                                trip.attendanceDownloadedAt
                                  ? "rounded-none border-x-0 border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "rounded-none border-x-0"
                              }
                            >
                              <FileDown className="mr-2 size-4" />
                              {trip.attendanceDownloadedAt
                                ? `Списък ${getTripAttendanceNumber(trip)} (Изтеглено ${format(new Date(trip.attendanceDownloadedAt), "dd.MM.yyyy, HH:mm")})`
                                : `Списък ${getTripAttendanceNumber(trip)} (PDF)`}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              title="Свали за Microsoft Word (.doc) — препоръчва се отваряне с MS Word"
                              className="h-8 rounded-none border-r-0 px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/30"
                              onClick={() =>
                                handleDownloadWord(trip, "attendance")
                              }
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              Word
                            </Button>
                            <Button
                              variant="outline"
                              size="icon"
                              disabled={isTripLocked}
                              title="Редактирай присъствения списък (състезатели)"
                              className="size-8 rounded-none border-r-0 px-0 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/30"
                              onClick={() => {
                                setTripToEdit(trip);
                              }}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              variant={
                                trip.attendanceDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="icon"
                              title="Изпрати по имейл"
                              className={
                                trip.attendanceDownloadedAt
                                  ? "size-8 rounded-l-none border-l border-emerald-200 border-l-emerald-300 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:border-l-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "size-8 rounded-l-none px-0"
                              }
                              onClick={() => handleEmailPdf(trip, "attendance")}
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              <Mail className="size-4" />
                            </Button>
                          </div>

                          {/* Доклад за извършената работа (НКС) */}
                          <div className="flex items-center">
                            <Button
                              variant={
                                trip.reportDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="icon"
                              title="Преглед на Доклад за извършената работа"
                              className={
                                trip.reportDownloadedAt
                                  ? "size-8 rounded-r-none border-r-0 border-emerald-200 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "size-8 rounded-r-none border-r-0 px-0"
                              }
                              onClick={() => handlePreviewPdf(trip, "report")}
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              <Eye className="size-4" />
                            </Button>
                            <Button
                              variant={
                                trip.reportDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="sm"
                              onClick={() => handlePrintReport(trip)}
                              disabled={isGeneratingPdf || isSendingEmail}
                              className={
                                trip.reportDownloadedAt
                                  ? "rounded-none border-x-0 border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "rounded-none border-x-0"
                              }
                            >
                              <FileDown className="mr-2 size-4" />
                              {trip.reportDownloadedAt
                                ? `Доклад ${getTripReportNumber(trip)} (Изтеглен ${format(new Date(trip.reportDownloadedAt), "dd.MM.yyyy, HH:mm")})`
                                : `Доклад ${getTripReportNumber(trip)} (PDF)`}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              title="Свали за Microsoft Word (.doc) — препоръчва се отваряне с MS Word"
                              className="h-8 rounded-none border-r-0 px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/30"
                              onClick={() => handleDownloadWord(trip, "report")}
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              Word
                            </Button>
                            <Button
                              variant="outline"
                              size="icon"
                              disabled={isTripLocked}
                              title="Редактирай текст на Доклада"
                              className="size-8 rounded-none border-r-0 px-0 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/30"
                              onClick={() => {
                                setSelectedTripForReport(trip);
                                setIsReportDialogOpen(true);
                              }}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              variant={
                                trip.reportDownloadedAt
                                  ? "secondary"
                                  : "outline"
                              }
                              size="icon"
                              title="Изпрати по имейл"
                              className={
                                trip.reportDownloadedAt
                                  ? "size-8 rounded-l-none border-l border-emerald-200 border-l-emerald-300 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:border-l-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-400"
                                  : "size-8 rounded-l-none px-0"
                              }
                              onClick={() => handleEmailPdf(trip, "report")}
                              disabled={isGeneratingPdf || isSendingEmail}
                            >
                              <Mail className="size-4" />
                            </Button>
                          </div>

                          {/* Констативен протокол за предсрочно приключване и корекция */}
                          {calculateTripEarlyReturnCorrection(trip)
                            .hasCorrection && (
                            <div className="flex items-center">
                              <Button
                                variant="outline"
                                size="icon"
                                title="Преглед на Констативен протокол за корекция"
                                className="size-8 rounded-r-none border-r-0 border-amber-300 bg-amber-50 px-0 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
                                onClick={() =>
                                  handlePreviewPdf(trip, "correction")
                                }
                                disabled={isGeneratingPdf || isSendingEmail}
                              >
                                <Eye className="size-4" />
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  handlePrintCorrectionProtocol(trip)
                                }
                                disabled={isGeneratingPdf || isSendingEmail}
                                className="rounded-none border-x-0 border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
                              >
                                <FileDown className="mr-2 size-4" />
                                Протокол корекция{" "}
                                {getTripCorrectionProtocolNumber(trip)} (PDF)
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                title="Свали за Microsoft Word (.doc) — препоръчва се отваряне с MS Word"
                                className="h-8 rounded-none border-r-0 border-amber-300 bg-amber-50 px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-amber-800 dark:bg-amber-950/30 dark:text-blue-300"
                                onClick={() =>
                                  handleDownloadWord(trip, "correction")
                                }
                                disabled={isGeneratingPdf || isSendingEmail}
                              >
                                Word
                              </Button>
                              <Button
                                variant="outline"
                                size="icon"
                                title="Изпрати по имейл"
                                className="size-8 rounded-l-none border-l border-amber-300 bg-amber-50 px-0 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
                                onClick={() =>
                                  handleEmailPdf(trip, "correction")
                                }
                                disabled={isGeneratingPdf || isSendingEmail}
                              >
                                <Mail className="size-4" />
                              </Button>
                            </div>
                          )}

                          {/* Официално класиране от състезанието */}
                          {trip.attachMatchProtocols &&
                            trip.matchProtocols &&
                            trip.matchProtocols.length > 0 &&
                            trip.matchProtocols.map((proto, pIdx) => {
                              const isProtoDownloaded = Boolean(
                                proto.downloadedAt
                              );
                              const baseName =
                                proto.name.length > 18
                                  ? `${proto.name.slice(0, 18)}...`
                                  : proto.name;
                              let protoLabel = `Класиране (${baseName})`;
                              if (isProtoDownloaded && proto.downloadedAt) {
                                protoLabel += ` (Изтеглен ${format(new Date(proto.downloadedAt), "dd.MM, HH:mm")})`;
                              }

                              return (
                                <div
                                  key={proto.id || pIdx}
                                  className="flex items-center"
                                >
                                  <Button
                                    variant={
                                      isProtoDownloaded
                                        ? "secondary"
                                        : "outline"
                                    }
                                    size="icon"
                                    title={`Преглед на протокол: ${proto.name}`}
                                    className={
                                      isProtoDownloaded
                                        ? "size-8 rounded-r-none border-r-0 border-emerald-200 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                        : "size-8 rounded-r-none border-r-0 px-0 text-indigo-600 hover:text-indigo-700"
                                    }
                                    onClick={() => {
                                      const isPdf =
                                        proto.url
                                          .toLowerCase()
                                          .includes(".pdf") ||
                                        proto.name
                                          .toLowerCase()
                                          .endsWith(".pdf");
                                      const isImg =
                                        /\.(png|jpe?g|webp|gif|svg|bmp|avif)(\?.*)?$/i.test(
                                          proto.url
                                        ) ||
                                        /\.(png|jpe?g|webp|gif|svg|bmp|avif)$/i.test(
                                          proto.name
                                        );
                                      const isWord =
                                        /\.(docx?|rtf|odt|txt)$/i.test(
                                          proto.name
                                        ) ||
                                        /\.(docx?|rtf|odt|txt)(\?.*)?$/i.test(
                                          proto.url
                                        );
                                      const isExcel =
                                        /\.(xlsx?|csv)$/i.test(proto.name) ||
                                        /\.(xlsx?|csv)(\?.*)?$/i.test(
                                          proto.url
                                        );
                                      let docType:
                                        DocumentAttachmentType | undefined;
                                      if (isPdf) {
                                        docType = "pdf";
                                      } else if (isWord) {
                                        docType = "word";
                                      } else if (isExcel) {
                                        docType = "excel";
                                      } else if (isImg) {
                                        docType = "image";
                                      }
                                      setExpenseViewerDoc({
                                        url: proto.url,
                                        name: proto.name,
                                        type: docType,
                                        protocolId: proto.id,
                                        tripId: trip.id,
                                      });
                                    }}
                                  >
                                    <Eye className="size-4" />
                                  </Button>
                                  <Button
                                    variant={
                                      isProtoDownloaded
                                        ? "secondary"
                                        : "outline"
                                    }
                                    size="sm"
                                    onClick={async () => {
                                      if (trip.id && proto.id) {
                                        try {
                                          await businessTripService.logTripProtocolDownload(
                                            trip.id,
                                            proto.id
                                          );
                                          loadData();
                                        } catch {
                                          // non-critical
                                        }
                                      }
                                      const a = document.createElement("a");
                                      a.href = proto.url;
                                      a.download = proto.name;
                                      a.target = "_blank";
                                      a.rel = "noopener noreferrer";
                                      document.body.appendChild(a);
                                      a.click();
                                      document.body.removeChild(a);
                                    }}
                                    className={
                                      isProtoDownloaded
                                        ? "rounded-l-none border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                        : "rounded-l-none text-indigo-700 hover:text-indigo-800"
                                    }
                                  >
                                    <FileDown className="mr-2 size-4" />
                                    {protoLabel}
                                  </Button>
                                </div>
                              );
                            })}

                          {trip.transportType === "fuel_only" && (
                            <div className="flex items-center">
                              <Button
                                variant={
                                  trip.fuelDownloadedAt
                                    ? "secondary"
                                    : "outline"
                                }
                                size="icon"
                                title="Преглед"
                                className={
                                  trip.fuelDownloadedAt
                                    ? "size-8 rounded-r-none border-r-0 border-emerald-200 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                    : "size-8 rounded-r-none border-r-0 px-0"
                                }
                                onClick={() => handlePreviewPdf(trip, "fuel")}
                                disabled={isGeneratingPdf || isSendingEmail}
                              >
                                <Eye className="size-4" />
                              </Button>
                              <Button
                                variant={
                                  trip.fuelDownloadedAt
                                    ? "secondary"
                                    : "outline"
                                }
                                size="sm"
                                onClick={() => handlePrintFuelReport(trip)}
                                disabled={isGeneratingPdf || isSendingEmail}
                                className={
                                  trip.fuelDownloadedAt
                                    ? "rounded-none border-x-0 border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                                    : "rounded-none border-x-0"
                                }
                              >
                                <FileDown className="mr-2 size-4" />
                                {trip.fuelDownloadedAt
                                  ? `Пътен лист ${getTripFuelNumber(trip)} (Изтеглено ${format(new Date(trip.fuelDownloadedAt), "dd.MM.yyyy, HH:mm")})`
                                  : `Пътен лист ${getTripFuelNumber(trip)} (PDF)`}
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                title="Свали за Microsoft Word (.doc) — препоръчва се отваряне с MS Word"
                                className="h-8 rounded-none border-r-0 px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/30"
                                onClick={() => handleDownloadWord(trip, "fuel")}
                                disabled={isGeneratingPdf || isSendingEmail}
                              >
                                Word
                              </Button>
                              <Button
                                variant="outline"
                                size="icon"
                                disabled={isTripLocked}
                                title="Редактирай пътен лист (курсове, км, разход на гориво)"
                                className="size-8 rounded-none border-r-0 px-0 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/30"
                                onClick={() => {
                                  setSelectedTripForStatement(trip);
                                  setIsStatementEditOpen(true);
                                }}
                              >
                                <Pencil className="size-3.5" />
                              </Button>
                              <Button
                                variant={
                                  trip.fuelDownloadedAt
                                    ? "secondary"
                                    : "outline"
                                }
                                size="icon"
                                title="Изпрати по имейл"
                                className={
                                  trip.fuelDownloadedAt
                                    ? "size-8 rounded-l-none border-l border-emerald-200 border-l-emerald-300 bg-emerald-50 px-0 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:border-l-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-400"
                                    : "size-8 rounded-l-none px-0"
                                }
                                onClick={() => handleEmailPdf(trip, "fuel")}
                                disabled={isGeneratingPdf || isSendingEmail}
                              >
                                <Mail className="size-4" />
                              </Button>
                            </div>
                          )}
                          {/* Подписи */}
                          {trip.signatures?.coach ? (
                            <div className="flex items-center gap-1">
                              <Button
                                variant="secondary"
                                size="sm"
                                className="pointer-events-none border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                              >
                                <Pencil className="mr-2 size-4" /> Подписано
                                (Командирован)
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                disabled={isTripLocked}
                                title="Изчисти подпис"
                                className="size-8 text-red-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950 dark:hover:text-red-400"
                                onClick={() =>
                                  handleClearSignature(trip.id!, "coach")
                                }
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            </div>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isTripLocked}
                              onClick={() => {
                                setSignatureTripId(trip.id!);
                                setSignatureRole("coach");
                                setSignaturePadOpen(true);
                              }}
                            >
                              <Pencil className="mr-2 size-4" /> Подпиши
                              (Командирован)
                            </Button>
                          )}

                          {trip.signatures?.chairman ? (
                            <div className="flex items-center gap-1">
                              <Button
                                variant="secondary"
                                size="sm"
                                className="pointer-events-none border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-400"
                              >
                                <Pencil className="mr-2 size-4" /> Подписано
                                (Председател)
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                disabled={isTripLocked}
                                title="Изчисти подпис"
                                className="size-8 text-red-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950 dark:hover:text-red-400"
                                onClick={() =>
                                  handleClearSignature(trip.id!, "chairman")
                                }
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            </div>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isTripLocked}
                              onClick={() => {
                                setSignatureTripId(trip.id!);
                                setSignatureRole("chairman");
                                setSignaturePadOpen(true);
                              }}
                            >
                              <Pencil className="mr-2 size-4" /> Подпиши
                              (Председател)
                            </Button>
                          )}

                          {/* Подписи на състезатели */}
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isTripLocked}
                            className="border-indigo-200 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-900/60 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
                            onClick={() => {
                              setSelectedTripForAthletesSignatures(trip);
                            }}
                          >
                            <Users className="mr-2 size-4" /> Подписи на
                            състезатели
                            {(() => {
                              const athletesList = (
                                trip.participantsIds || []
                              ).filter((id) => !membersDict[id]?.isCoach);
                              const athleteCount = athletesList.length;
                              const signedCount = athletesList.filter((id) =>
                                Boolean(trip.signatures?.athletes?.[id])
                              ).length;
                              return athleteCount > 0 ? (
                                <Badge
                                  variant="secondary"
                                  className={`ml-2 px-1.5 py-0 text-[10px] font-semibold ${
                                    signedCount === athleteCount
                                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                                      : "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
                                  }`}
                                >
                                  {signedCount}/{athleteCount}
                                </Badge>
                              ) : null;
                            })()}
                          </Button>

                          {/* Редакция */}
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isTripLocked}
                            className="border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-900/60 dark:text-blue-300 dark:hover:bg-blue-950/40"
                            onClick={() => setTripToEdit(trip)}
                          >
                            <Pencil className="mr-2 size-4" /> Редактирай
                            Решение / Заповед
                          </Button>
                          {/* Изтриване */}
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isTripLocked}
                            className="text-red-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950"
                            onClick={() => setTripPendingDelete(trip.id!)}
                          >
                            <Trash2 className="mr-2 size-4" /> Изтрий
                          </Button>
                        </div>

                        {/* Инлайн потвърждение за изтриване */}
                        {tripPendingDelete === trip.id && (
                          <div className="col-span-full flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm dark:border-red-900 dark:bg-red-950">
                            <Trash2 className="size-4 shrink-0 text-red-500" />
                            <p className="flex-1 text-red-700 dark:text-red-300">
                              Сигурни ли сте? Това ще изтрие командировката,{" "}
                              <strong>
                                {(expensesMap[trip.id!] || []).length} разход(а)
                              </strong>{" "}
                              и{" "}
                              <strong>
                                {trip.matchProtocols?.length || 0} прикачени
                                протокола
                              </strong>{" "}
                              завинаги от базата данни.
                            </p>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setTripPendingDelete(null)}
                              disabled={isDeleting}
                            >
                              Отказ
                            </Button>
                            <Button
                              size="sm"
                              className="bg-red-600 text-white hover:bg-red-700"
                              onClick={() => handleDelete(trip.id!)}
                              disabled={isDeleting}
                            >
                              {isDeleting ? "Изтриване..." : "Да, изтрий"}
                            </Button>
                          </div>
                        )}
                        {expensesMap[trip.id!] &&
                          expensesMap[trip.id!].length > 0 && (
                            <div className="mt-4 flex flex-col gap-2 rounded-lg bg-muted/50 p-4">
                              <p className="text-sm font-medium text-zinc-500">
                                Добавени разходи:
                              </p>
                              {expensesMap[trip.id!].map((exp) => (
                                <div
                                  key={exp.id}
                                  className="flex items-center justify-between rounded-md border border-border bg-card px-3 py-2 text-sm"
                                >
                                  <div>
                                    <span className="font-medium">
                                      {(() => {
                                        switch (exp.expenseType) {
                                          case "fuel":
                                            return "Гориво";
                                          case "transport":
                                            return "Транспорт";
                                          case "accommodation":
                                            return "Нощувка";
                                          case "food":
                                            return "Храна";
                                          case "entry_fee":
                                            return "Входна такса";
                                          default:
                                            return "Други";
                                        }
                                      })()}
                                    </span>
                                    <span className="ml-2 text-zinc-500">
                                      {exp.expenseType === "fuel"
                                        ? `Цена/л: ${exp.amountEUR} EUR`
                                        : `${exp.amountEUR} EUR`}
                                    </span>
                                    {exp.documentNumber && (
                                      <span className="ml-2 text-xs text-zinc-400">
                                        Фактура/Бон: {exp.documentNumber}
                                      </span>
                                    )}
                                    {exp.stayDate && (
                                      <span className="ml-2 inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
                                        🌙 {exp.stayDate}
                                      </span>
                                    )}
                                    {exp.notes && (
                                      <span className="ml-2 text-xs text-zinc-500">
                                        ({exp.notes})
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1">
                                    {exp.attachmentUrl && (
                                      <div className="flex flex-col items-end gap-0.5">
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          title="Преглед на прикачен документ"
                                          className="size-7 text-zinc-400 hover:text-emerald-600"
                                          onClick={() => {
                                            const name = exp.documentNumber
                                              ? `Фактура_${exp.documentNumber}`
                                              : `Документ_${exp.expenseType}`;
                                            const url = exp.attachmentUrl!;
                                            const isPdf =
                                              url
                                                .toLowerCase()
                                                .includes(".pdf") ||
                                              Boolean(
                                                exp.attachmentName
                                                  ?.toLowerCase()
                                                  .endsWith(".pdf")
                                              );
                                            const isImg =
                                              /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(
                                                url
                                              ) ||
                                              Boolean(
                                                exp.attachmentName &&
                                                /\.(png|jpe?g|webp|gif|svg)$/i.test(
                                                  exp.attachmentName
                                                )
                                              );
                                            const isWord =
                                              Boolean(
                                                exp.attachmentName &&
                                                /\.(docx?|rtf|odt|txt)$/i.test(
                                                  exp.attachmentName
                                                )
                                              ) ||
                                              /\.(docx?|rtf|odt|txt)(\?.*)?$/i.test(
                                                url
                                              );
                                            const isExcel =
                                              Boolean(
                                                exp.attachmentName &&
                                                /\.(xlsx?|csv)$/i.test(
                                                  exp.attachmentName
                                                )
                                              ) ||
                                              /\.(xlsx?|csv)(\?.*)?$/i.test(
                                                url
                                              );
                                            let docType:
                                              | DocumentAttachmentType
                                              | undefined;
                                            if (isPdf) {
                                              docType = "pdf";
                                            } else if (isWord) {
                                              docType = "word";
                                            } else if (isExcel) {
                                              docType = "excel";
                                            } else if (isImg) {
                                              docType = "image";
                                            }
                                            setExpenseViewerDoc({
                                              url,
                                              name,
                                              type: docType,
                                              expenseId: exp.id,
                                            });
                                          }}
                                        >
                                          <Eye className="size-3" />
                                        </Button>
                                        {exp.attachmentDownloadedAt && (
                                          <span
                                            className="text-[9px] text-zinc-400"
                                            title={`Свалено: ${format(new Date(exp.attachmentDownloadedAt), "dd.MM.yyyy HH:mm")}`}
                                          >
                                            ↓{" "}
                                            {format(
                                              new Date(
                                                exp.attachmentDownloadedAt
                                              ),
                                              "dd.MM HH:mm"
                                            )}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      disabled={isTripLocked}
                                      title="Редактирай разход"
                                      className="size-7 text-zinc-400 hover:text-blue-600"
                                      onClick={() => {
                                        setExpenseToEdit(exp);
                                        setSelectedTripForExpense(trip.id!);
                                        setIsExpenseDialogOpen(true);
                                      }}
                                    >
                                      <Pencil className="size-3" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      disabled={isTripLocked}
                                      title="Изтрий разход"
                                      className="size-7 text-zinc-400 hover:text-red-600"
                                      onClick={() =>
                                        handleDeleteExpense(exp.id!)
                                      }
                                    >
                                      <Trash2 className="size-3" />
                                    </Button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          <div className="shrink-0 flex items-center justify-end gap-2 border-t border-border/60 bg-zinc-50/80 px-4 py-2.5 sm:px-5 sm:py-3 dark:bg-zinc-900/60">
            <Button
              variant="outline"
              size="sm"
              className="h-9 rounded-xl px-4 text-xs"
              onClick={() => onOpenChange(false)}
            >
              Затвори
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {selectedTripForPdf && (
        <BusinessTripPdfTemplates
          trip={selectedTripForPdf}
          event={event}
          membersDict={membersDict}
          expenses={
            selectedTripForPdf.id
              ? expensesMap[selectedTripForPdf.id] || []
              : []
          }
          showBgn={showBgnInPdf}
          idSuffix="-manager"
          printAssets={{
            stampDataUrl: stampAssets.stampDataUrl,
            chairmanSigUrl: stampAssets.chairmanSigUrl,
            boardSignatures: stampAssets.boardSignatures,
            perDoc: perDocPrintOptions,
          }}
        />
      )}

      {pendingPrintPrompt && (
        <Dialog
          open={Boolean(pendingPrintPrompt)}
          onOpenChange={(v) => {
            if (!v) setPendingPrintPrompt(null);
          }}
        >
          <DialogContent className="max-w-sm rounded-2xl p-5">
            <DialogTitle className="pr-6 text-sm font-bold">
              Печат и подписи — {pendingPrintPrompt.label}
            </DialogTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              Изберете какво да се постави върху този документ (черно-бял печат,
              готов за принтер):
            </p>
            <div className="mt-3 space-y-2.5 text-xs">
              <label className="flex items-center gap-2.5 rounded-xl border border-border p-2.5 cursor-pointer hover:bg-muted/40">
                <input
                  type="checkbox"
                  checked={Boolean(pendingPrintPrompt.draft.showStamp)}
                  onChange={(e) =>
                    setPendingPrintPrompt((prev) =>
                      prev
                        ? {
                            ...prev,
                            draft: {
                              ...prev.draft,
                              showStamp: e.target.checked,
                            },
                          }
                        : null
                    )
                  }
                  className="size-4 rounded border-zinc-300"
                />
                <span>
                  <strong>Печат на клуба</strong> (черен кръгъл, -7°)
                </span>
              </label>

              <label className="flex items-center gap-2.5 rounded-xl border border-border p-2.5 cursor-pointer hover:bg-muted/40">
                <input
                  type="checkbox"
                  checked={Boolean(pendingPrintPrompt.draft.showChairmanSig)}
                  onChange={(e) =>
                    setPendingPrintPrompt((prev) =>
                      prev
                        ? {
                            ...prev,
                            draft: {
                              ...prev.draft,
                              showChairmanSig: e.target.checked,
                            },
                          }
                        : null
                    )
                  }
                  className="size-4 rounded border-zinc-300"
                />
                <span>
                  <strong>Подпис на Председателя</strong> (от досието, черен)
                </span>
              </label>

              {(pendingPrintPrompt.docKey === "protocol" ||
                pendingPrintPrompt.docKey === "decision") && (
                <label className="flex items-center gap-2.5 rounded-xl border border-border p-2.5 cursor-pointer hover:bg-muted/40">
                  <input
                    type="checkbox"
                    checked={Boolean(pendingPrintPrompt.draft.showBoardSigs)}
                    onChange={(e) =>
                      setPendingPrintPrompt((prev) =>
                        prev
                          ? {
                              ...prev,
                              draft: {
                                ...prev.draft,
                                showBoardSigs: e.target.checked,
                              },
                            }
                          : null
                      )
                    }
                    className="size-4 rounded border-zinc-300"
                  />
                  <span>
                    <strong>Подписи на УС</strong> (Мира, Невена, Наско)
                  </span>
                </label>
              )}
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPendingPrintPrompt(null)}
              >
                Отказ
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  const chosen = pendingPrintPrompt;
                  setPerDocPrintOptions((prev) => ({
                    ...prev,
                    [chosen.docKey]: chosen.draft,
                  }));
                  setPendingPrintPrompt(null);
                  setTimeout(() => chosen.run(), 80);
                }}
              >
                Генерирай PDF
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {isCreateDialogOpen && (
        <CreateBusinessTripDialog
          open={isCreateDialogOpen}
          onOpenChange={setIsCreateDialogOpen}
          event={event}
          membersDict={membersDict}
          onSuccess={() => {
            setIsCreateDialogOpen(false);
            loadData();
          }}
        />
      )}

      {/* Диалог за Редакция */}
      {tripToEdit && (
        <CreateBusinessTripDialog
          open={!!tripToEdit}
          onOpenChange={(v) => {
            if (!v) setTripToEdit(null);
          }}
          event={event}
          membersDict={membersDict}
          initialData={tripToEdit}
          onSuccess={() => {
            setTripToEdit(null);
            loadData();
          }}
        />
      )}

      {isExpenseDialogOpen && selectedTripForExpense && (
        <TripExpenseDialog
          open={isExpenseDialogOpen}
          onOpenChange={(v) => {
            if (!v) setExpenseToEdit(null);
            setIsExpenseDialogOpen(v);
          }}
          tripId={selectedTripForExpense!}
          siteId={
            businessTrips.find((t) => t.id === selectedTripForExpense)
              ?.siteId ||
            (event as { siteId?: string })?.siteId ||
            "bkgalabovo"
          }
          trip={
            businessTrips.find((t) => t.id === selectedTripForExpense) || null
          }
          expenseToEdit={expenseToEdit || undefined}
          onSuccess={() => {
            setExpenseToEdit(null);
            loadData();
          }}
        />
      )}

      {/* Viewer за прикачени документи към разходи */}
      {expenseViewerDoc && (
        <DocumentViewerDialog
          isOpen={!!expenseViewerDoc}
          onClose={() => setExpenseViewerDoc(null)}
          documentUrl={expenseViewerDoc.url}
          documentName={expenseViewerDoc.name || "Документ"}
          documentType={expenseViewerDoc.type}
          subtitle={
            expenseViewerDoc.protocolId
              ? "Официален съдийски протокол от срещите"
              : "Прикачен документ към разход"
          }
          onDownload={async () => {
            if (expenseViewerDoc?.expenseId) {
              try {
                await businessTripService.logExpenseAttachmentDownload(
                  expenseViewerDoc.expenseId
                );
                loadData();
              } catch {
                // non-critical
              }
            } else if (
              expenseViewerDoc?.protocolId &&
              expenseViewerDoc?.tripId
            ) {
              try {
                await businessTripService.logTripProtocolDownload(
                  expenseViewerDoc.tripId,
                  expenseViewerDoc.protocolId
                );
                loadData();
              } catch {
                // non-critical
              }
            }
          }}
        />
      )}

      {signaturePadOpen && (
        <SignaturePadDialog
          open={signaturePadOpen}
          onOpenChange={(op) => {
            setSignaturePadOpen(op);
            if (!op) setSignatureAthleteName(null);
          }}
          penColor="#1d4ed8"
          title={
            signatureAthleteName
              ? `Подпис: ${signatureAthleteName}`
              : `Подпис: ${signatureRole === "coach" ? "Командирован" : "Председател"}`
          }
          onSave={handleSaveSignature}
        />
      )}

      {Boolean(selectedTripForAthletesSignatures) && (
        <TripAthletesSignaturesDialog
          open={Boolean(selectedTripForAthletesSignatures)}
          onOpenChange={(op) => {
            if (!op) setSelectedTripForAthletesSignatures(null);
          }}
          trip={
            businessTrips.find(
              (t) => t.id === selectedTripForAthletesSignatures?.id
            ) || selectedTripForAthletesSignatures
          }
          membersDict={membersDict}
          onRefresh={loadData}
          onOpenDirectSign={(tripId, memberId, memberName) => {
            setSelectedTripForAthletesSignatures(null);
            setSignatureTripId(tripId);
            setSignatureRole(memberId);
            setSignatureAthleteName(memberName);
            setSignaturePadOpen(true);
          }}
        />
      )}

      {isProtocolDialogOpen && selectedTripForProtocol && (
        <TripProtocolDialog
          open={isProtocolDialogOpen}
          onOpenChange={(v) => {
            if (!v) setSelectedTripForProtocol(null);
            setIsProtocolDialogOpen(v);
          }}
          trip={selectedTripForProtocol}
          membersDict={membersDict}
          onSuccess={(updatedTrip) => {
            setBusinessTrips((prev) =>
              prev.map((t) => (t.id === updatedTrip.id ? updatedTrip : t))
            );
            setSelectedTripForPdf((prev) =>
              prev?.id === updatedTrip.id ? updatedTrip : prev
            );
            setSelectedTripForProtocol(null);
            loadData();
          }}
          onPreview={(trip) => {
            handlePreviewPdf(trip, "protocol");
          }}
        />
      )}

      {isReportDialogOpen && selectedTripForReport && (
        <TripReportDialog
          open={isReportDialogOpen}
          onOpenChange={(v) => {
            if (!v) setSelectedTripForReport(null);
            setIsReportDialogOpen(v);
          }}
          trip={selectedTripForReport}
          membersDict={membersDict}
          expenses={
            selectedTripForReport?.id
              ? expensesMap[selectedTripForReport.id] || []
              : []
          }
          event={event}
          onRefresh={loadData}
          onSuccess={(savedReportText) => {
            if (selectedTripForReport?.id) {
              setBusinessTrips((prev) =>
                prev.map((t) =>
                  t.id === selectedTripForReport.id
                    ? {
                        ...t,
                        reportText: savedReportText ?? t.reportText,
                      }
                    : t
                )
              );
            }
            setSelectedTripForReport(null);
            loadData();
          }}
        />
      )}

      {isStatementEditOpen && selectedTripForStatement && (
        <TripStatementEditDialog
          open={isStatementEditOpen}
          onOpenChange={(v) => {
            if (!v) setSelectedTripForStatement(null);
            setIsStatementEditOpen(v);
          }}
          trip={selectedTripForStatement}
          onSuccess={() => {
            setSelectedTripForStatement(null);
            loadData();
          }}
        />
      )}
    </>
  );
}
