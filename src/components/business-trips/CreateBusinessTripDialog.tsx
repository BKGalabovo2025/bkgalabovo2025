"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { zodResolver } from "@hookform/resolvers/zod";
import { differenceInCalendarDays, format } from "date-fns";
import {
  AlertTriangle,
  Car,
  FileText,
  MapPin,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";

import { BoardMembersInput } from "@/components/business-trips/BoardMembersInput";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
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
  getTripVehiclePresetsAction,
  saveTripVehiclePresetAction,
  type VehiclePreset,
} from "@/lib/actions/business-trips";
import { COACH_ORIGIN_ROUND_TRIP_KM } from "@/lib/business-trip-calc";
import { DEFAULT_BOARD_MEMBERS_TEXT } from "@/lib/business-trip-protocol";
import { updateReportTextStaySection } from "@/lib/business-trip-report";
import { businessTripService } from "@/services/business-trip-service";
import { BusinessTrip, TripExpense } from "@/types/business-trip.types";
import { ScheduleEvent } from "@/types/index";
import { Member } from "@/types/member.types";

import {
  FormSchema,
  type FormValues,
  ROUTE_PRESETS,
} from "./create-trip-schema";

export interface CreateBusinessTripDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event: ScheduleEvent;
  membersDict: Record<string, Member>;
  onSuccess?: () => void;
  /** Ако е подадено, диалогът работи в режим „Редактиране“ */
  initialData?: BusinessTrip;
}

export function CreateBusinessTripDialog({
  open,
  onOpenChange,
  event,
  membersDict,
  onSuccess,
  initialData,
}: CreateBusinessTripDialogProps) {
  const { user } = useAuth();
  const isEditMode = !!initialData;
  const submitLockRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [vehiclePresets, setVehiclePresets] = useState<VehiclePreset[]>([]);
  const [isSavingPreset, setIsSavingPreset] = useState(false);
  const [tripFuelExpenses, setTripFuelExpenses] = useState<TripExpense[]>([]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    getTripVehiclePresetsAction()
      .then((res) => {
        if (!cancelled && res.success) {
          setVehiclePresets(res.presets);
        }
      })
      .catch(() => {});
    if (initialData?.id) {
      businessTripService
        .getExpensesByTrip(initialData.id)
        .then((exps) => {
          if (!cancelled) {
            setTripFuelExpenses(exps.filter((e) => e.expenseType === "fuel"));
          }
        })
        .catch(() => {
          if (!cancelled) setTripFuelExpenses([]);
        });
    } else {
      setTripFuelExpenses([]);
    }
    return () => {
      cancelled = true;
    };
  }, [open, initialData?.id]);

  const [coachOriginKmApplied, setCoachOriginKmApplied] = useState(
    Boolean(initialData?.vehicle?.includeCoachOriginLeg)
  );

  // Намираме всички деца/състезатели, които участват (изключваме треньорите)
  const participantIds = event.attendees
    .map((e) => e.memberId)
    .filter((id) => {
      const member = membersDict[id];
      return member && !member.isCoach;
    });
  const initialParticipantsCount = (
    initialData?.participantsIds && initialData.participantsIds.length > 0
      ? initialData.participantsIds
      : participantIds
  ).length;

  const coachOptions: Member[] = Object.values(membersDict).filter(
    (m: Member) => m.isCoach
  );

  const getInitialExpensesCoverage = () => {
    if (!initialData) return "food_and_sleep";
    const rate = initialData.financials.perDiemRateEUR ?? 0;
    if (rate > 15) return "food_and_sleep";
    if (rate > 0) return "food_only";
    return "transport_only";
  };

  const form = useForm<any>({
    resolver: zodResolver(FormSchema) as any,
    defaultValues: initialData
      ? {
          // Режим Редактиране — презареждаме съществуващите стойности
          ...initialData,
          coachIsAthlete: initialData.coachIsAthlete ?? false,
          participantsIds:
            initialData.participantsIds &&
            initialData.participantsIds.length > 0
              ? initialData.participantsIds
              : participantIds,
          usDecision: initialData.usDecision || "",
          usDecisionDate: initialData.usDecisionDate || "",
          usProtocolNumber: initialData.usProtocolNumber || "",
          usDecisionNotes: initialData.usDecisionNotes || "",
          usMeetingLocation: initialData.usMeetingLocation || "",
          usMeetingTime: initialData.usMeetingTime || "",
          usBoardMembers:
            initialData.usBoardMembers || DEFAULT_BOARD_MEMBERS_TEXT,
          usMeetingChair: initialData.usMeetingChair || "",
          usMeetingSecretary: initialData.usMeetingSecretary || "",
          protocolText: initialData.protocolText || "",
          reportText: initialData.reportText || "",
          additionalVehicles: initialData.additionalVehicles || [],
          attachMatchProtocols: initialData.attachMatchProtocols ?? false,
          expensesCoverage:
            initialData.expensesCoverage || getInitialExpensesCoverage(),
          hasEntryFee:
            initialData.financials.hasEntryFee ??
            Boolean(
              initialData.financials.entryFeeEUR &&
              initialData.financials.entryFeeEUR > 0
            ),
          entryFeePerPersonEUR:
            initialData.financials.entryFeeEUR && initialParticipantsCount > 0
              ? initialData.financials.entryFeeEUR / initialParticipantsCount
              : initialData.financials.entryFeeEUR || 0,
        }
      : {
          siteId: "bkgalabovo",
          eventId: event.id,
          title: `Командировка: ${event.title}`,
          destination: event.location || "",
          startDate: event.startDate,
          endDate: event.endDate,
          coachId: user?.uid || "",
          coachIsAthlete: false,
          participantsIds: participantIds,
          transportType: "club_paid",
          expensesCoverage: "food_and_sleep",
          financials: {
            perDiemRateEUR: 22,
            accommodationRateEUR: 0,
            entryFeeEUR: 0,
            hasEntryFee: false,
            isCommercialActivity: false,
          },
          vehicle: {
            distanceKm: 0,
          },
          additionalVehicles: [],
          status: "draft",
          orderDate: new Date().toISOString(),
          usDecision: "",
          usDecisionDate: new Date().toISOString().split("T")[0],
          usProtocolNumber: "",
          usDecisionNotes: "",
          usMeetingLocation: "",
          usMeetingTime: "",
          usBoardMembers: DEFAULT_BOARD_MEMBERS_TEXT,
          usMeetingChair: "",
          usMeetingSecretary: "",
          protocolText: "",
          reportText: "",
          attachMatchProtocols: false,
          hasEntryFee: false,
          entryFeePerPersonEUR: 0,
        },
  });

  // Наблюдаваме промяната във "Покрити разходи", за да преизчислим дневните пари
  const coverage = form.watch("expensesCoverage");
  const transportType = form.watch("transportType");
  const {
    fields: additionalVehicleFields,
    append: appendAdditionalVehicle,
    remove: removeAdditionalVehicle,
  } = useFieldArray({
    control: form.control,
    name: "additionalVehicles",
  });
  const prevCoverageRef = useRef<string | undefined>(
    initialData?.expensesCoverage || getInitialExpensesCoverage()
  );

  useEffect(() => {
    if (initialData && prevCoverageRef.current === coverage) {
      return;
    }
    prevCoverageRef.current = coverage;

    let baseRate = 0;
    if (coverage === "food_only" || coverage === "transport_and_food") {
      baseRate = 11; // 50% без нощувка (Наредба 2026)
    } else if (
      coverage === "food_and_sleep" ||
      coverage === "transport_food_sleep"
    ) {
      baseRate = 22; // С нощувка (Наредба 2026)
    }
    form.setValue("financials.perDiemRateEUR", baseRate);
    if (coverage === "transport_only" || coverage === "sleep_only") {
      form.setValue("financials.perDiemOverrideEUR", undefined);
    }
    if (coverage === "transport_only") {
      form.setValue("financials.accommodationRateEUR", 0);
    }
  }, [coverage, form, initialData]);

  // Предупреждение: Датата на заповедта трябва да е преди започването на събитието
  const watchedOrderDate = form.watch("orderDate");
  const isOrderDateAfterEvent =
    watchedOrderDate && event.startDate
      ? new Date(watchedOrderDate) > new Date(event.startDate)
      : false;

  const currentParticipantsIds: string[] =
    form.watch("participantsIds") && form.watch("participantsIds").length > 0
      ? form.watch("participantsIds")
      : initialData?.participantsIds && initialData.participantsIds.length > 0
        ? initialData.participantsIds
        : participantIds;

  const effectiveParticipantsList = currentParticipantsIds
    .map((id: string) => membersDict[id])
    .filter(Boolean) as Member[];

  const computeTotalEntryFee = (
    hasEntryFee: boolean,
    perPerson: number | undefined,
    count: number
  ): number => {
    if (!hasEntryFee) return 0;
    const rate = perPerson || 0;
    return count > 0 ? rate * count : rate;
  };

  const onSubmit = async (values: FormValues) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      const selectedCoach = coachOptions.find(
        (c: Member) => c.id === values.coachId
      );
      const coachName = selectedCoach
        ? `${selectedCoach.firstName} ${selectedCoach.lastName}`
        : user?.displayName || "Неизвестен";
      const baseCoachRole = selectedCoach?.isCoach ? "Треньор" : "Ръководител";
      const coachRole = values.coachIsAthlete
        ? `${baseCoachRole} и състезател`
        : baseCoachRole;

      const effectiveParticipantsIds: string[] =
        values.participantsIds && values.participantsIds.length > 0
          ? values.participantsIds
          : initialData?.participantsIds &&
              initialData.participantsIds.length > 0
            ? initialData.participantsIds
            : participantIds;

      const computedEntryFee = computeTotalEntryFee(
        Boolean(values.hasEntryFee),
        values.entryFeePerPersonEUR,
        effectiveParticipantsIds.length
      );

      // Auto-prefill stored athlete signatures from member profiles for all participants
      const athleteSignatures: Record<string, string> = {
        ...(initialData?.signatures?.athletes || {}),
        ...(values.signatures?.athletes || {}),
      };

      for (const pid of effectiveParticipantsIds) {
        if (!athleteSignatures[pid]) {
          const m = membersDict[pid];
          if (m?.signature) {
            athleteSignatures[pid] = m.signature;
          }
        }
      }

      const isTransportOnlyCoverage =
        values.expensesCoverage === "transport_only" ||
        values.expensesCoverage === "sleep_only";
      const rawOverrides =
        values.participantOverrides || initialData?.participantOverrides;
      const cleanedParticipantOverrides =
        isTransportOnlyCoverage && rawOverrides
          ? Object.fromEntries(
              Object.entries(rawOverrides).map(([k, v]) => {
                const rest = { ...(v || {}) } as Record<string, unknown>;
                delete rest.perDiemRateEUR;
                return [k, rest];
              })
            )
          : rawOverrides;

      const rawReportText = values.reportText?.trim() || undefined;
      const baseTripPayload = {
        ...values,
        ...(cleanedParticipantOverrides
          ? { participantOverrides: cleanedParticipantOverrides }
          : {}),
        participantsIds: effectiveParticipantsIds,
        signatures: {
          ...initialData?.signatures,
          ...values.signatures,
          athletes: athleteSignatures,
        },
        coachName,
        coachRole,
        orderDate: values.orderDate,
        usDecision: values.usDecision?.trim() || undefined,
        usDecisionDate: values.usDecisionDate?.trim() || undefined,
        usProtocolNumber: values.usProtocolNumber?.trim() || undefined,
        usDecisionNotes: values.usDecisionNotes?.trim() || undefined,
        reportText: rawReportText,
        additionalVehicles:
          values.transportType === "fuel_only" &&
          Array.isArray(values.additionalVehicles) &&
          values.additionalVehicles.length > 0
            ? values.additionalVehicles.filter(
                (av: any) =>
                  av?.brand?.trim() ||
                  av?.regNumber?.trim() ||
                  Number(av?.fuelNorm) > 0 ||
                  av?.driverId ||
                  av?.driverName?.trim()
              )
            : [],
        attachMatchProtocols: Boolean(values.attachMatchProtocols),
        financials: {
          ...values.financials,
          ...(isTransportOnlyCoverage
            ? {
                perDiemRateEUR: 0,
                perDiemOverrideEUR: undefined,
                accommodationRateEUR: 0,
              }
            : {}),
          hasEntryFee: Boolean(values.hasEntryFee),
          entryFeeEUR: computedEntryFee,
        },
      };

      const docSyncFieldsChanged = (() => {
        if (!isEditMode || !initialData) return false;
        const fields: Array<keyof BusinessTrip> = [
          "startDate",
          "endDate",
          "orderDate",
          "destination",
          "title",
          "organizer",
          "hostClub",
          "participantsIds",
          "coachId",
          "coachName",
          "coachRole",
          "coachIsAthlete",
          "transportType",
          "expensesCoverage",
          "vehicle",
          "additionalVehicles",
          "publicTransportDailyFareEUR",
          "publicTransportDaysCount",
          "financials",
          "participantOverrides",
          "actualDays",
          "usProtocolNumber",
          "usDecision",
          "usDecisionDate",
          "usDecisionNotes",
          "usMeetingLocation",
          "usMeetingTime",
          "usBoardMembers",
          "usMeetingChair",
          "usMeetingSecretary",
          "orderNumber",
          "attachMatchProtocols",
        ];
        return fields.some((field) => {
          const prevVal = (initialData as Record<string, unknown>)[field];
          const nextVal = (baseTripPayload as Record<string, unknown>)[field];
          return (
            JSON.stringify(prevVal ?? null) !== JSON.stringify(nextVal ?? null)
          );
        });
      })();

      const tripPayload = isEditMode
        ? docSyncFieldsChanged
          ? {
              ...baseTripPayload,
              protocolText: "",
              reportText: "",
            }
          : rawReportText
            ? {
                ...baseTripPayload,
                reportText: updateReportTextStaySection(
                  rawReportText,
                  {
                    ...initialData,
                    ...baseTripPayload,
                  } as BusinessTrip,
                  membersDict
                ),
              }
            : baseTripPayload
        : baseTripPayload;

      if (isEditMode && initialData?.id) {
        // Режим Редактиране
        const defaultDecision = values.usDecision?.trim()
          ? values.usDecision.trim()
          : initialData.usDecision;
        await businessTripService.updateTrip(initialData.id, {
          ...tripPayload,
          usDecision: defaultDecision,
        } as any);
        toast.success("Командировката е актуализирана успешно!");
      } else {
        // Режим Създаване
        const newTripId = await businessTripService.createTrip({
          ...tripPayload,
          siteId: values.siteId || "default",
        } as any);

        // Номерът на заповедта/решението се присвоява автоматично от businessTripService.createTrip
        void newTripId;
        toast.success("Командировката е създадена успешно като чернова!");
      }

      onSuccess?.();
      onOpenChange(false);
    } catch (error) {
      console.error(error);
      toast.error("Възникна грешка при запазването.");
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] sm:max-h-[85vh] w-[calc(100%-1.25rem)] sm:w-full sm:max-w-2xl lg:max-w-3xl flex-col gap-0 overflow-hidden rounded-2xl sm:rounded-3xl border border-border/80 bg-card p-0 shadow-2xl [&>button:last-child]:top-3.5 [&>button:last-child]:right-3.5 sm:[&>button:last-child]:top-4 sm:[&>button:last-child]:right-4">
        {/* Fixed Sticky Header */}
        <div className="shrink-0 flex items-center justify-between border-b border-border/60 bg-zinc-50/50 px-4 py-3 sm:px-5 sm:py-3.5 dark:bg-zinc-900/40">
          <div className="flex items-center gap-3 pr-8">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400">
              <FileText className="size-4" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="truncate text-base font-bold text-foreground sm:text-lg">
                {isEditMode
                  ? "Редактиране на Решение на УС и Заповед за командировка"
                  : "Създаване на Решение на УС и Заповед за командировка"}
              </DialogTitle>
              <DialogDescription className="truncate text-xs text-muted-foreground">
                Решение на УС, делегация, финансови параметри и транспорт (в €)
              </DialogDescription>
            </div>
          </div>
        </div>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit as any)}
            className="flex flex-1 flex-col overflow-hidden min-h-0"
          >
            <div className="custom-scrollbar flex-1 overflow-y-auto overscroll-contain p-3.5 sm:p-4.5 space-y-4 min-h-0">
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="title"
                  render={({ field }: any) => (
                    <FormItem className="col-span-2">
                      <FormLabel>Основание за пътуването (Заглавие)</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="destination"
                  render={({ field }: any) => (
                    <FormItem className="col-span-2 sm:col-span-1">
                      <FormLabel>Място на провеждане (Дестинация)</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <div className="flex flex-wrap gap-1 pt-1">
                        {ROUTE_PRESETS.map((rp) => (
                          <button
                            key={rp.label}
                            type="button"
                            onClick={() => {
                              field.onChange(rp.destination);
                              const commuteMode = form.getValues(
                                "vehicle.commuteMode"
                              );
                              const currentTransport =
                                form.getValues("transportType");
                              const includeOrigin =
                                currentTransport === "fuel_only" &&
                                form.getValues(
                                  "vehicle.includeCoachOriginLeg"
                                ) !== false;
                              const effectiveRoundTripKm =
                                rp.roundTripKm +
                                (includeOrigin
                                  ? COACH_ORIGIN_ROUND_TRIP_KM
                                  : 0);
                              form.setValue(
                                "vehicle.singleRoundTripKm",
                                effectiveRoundTripKm
                              );
                              if (commuteMode === "daily_commute") {
                                const plannedDays = Math.max(
                                  1,
                                  differenceInCalendarDays(
                                    new Date(
                                      form.getValues("endDate") || event.endDate
                                    ),
                                    new Date(
                                      form.getValues("startDate") ||
                                        event.startDate
                                    )
                                  ) + 1
                                );
                                const activeTripsCount =
                                  form.getValues("vehicle.actualTripsCount") ??
                                  plannedDays;
                                form.setValue(
                                  "vehicle.plannedTripsCount",
                                  plannedDays
                                );
                                form.setValue(
                                  "vehicle.distanceKm",
                                  Math.round(
                                    effectiveRoundTripKm * activeTripsCount * 10
                                  ) / 10
                                );
                              } else {
                                form.setValue(
                                  "vehicle.distanceKm",
                                  effectiveRoundTripKm
                                );
                              }
                            }}
                            className="inline-flex items-center gap-0.5 rounded-md border border-border bg-muted/50 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:hover:border-blue-700 dark:hover:bg-blue-950/40 dark:hover:text-blue-300"
                            title={`${rp.destination} (${rp.roundTripKm} км двупосочно)`}
                          >
                            <MapPin className="size-2.5" />
                            {rp.label}
                          </button>
                        ))}
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="organizer"
                  render={({ field }: any) => (
                    <FormItem className="col-span-2 sm:col-span-1">
                      <FormLabel>Организатор (напр. БФ Бадминтон)</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Организатор..."
                          {...field}
                          value={field.value || ""}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="hostClub"
                  render={({ field }: any) => (
                    <FormItem className="col-span-2 sm:col-span-1">
                      <FormLabel>Клуб домакин</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Клуб домакин..."
                          {...field}
                          value={field.value || ""}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* ── РЕШЕНИЕ НА УПРАВИТЕЛНИЯ СЪВЕТ (УС) ── */}
                <div className="col-span-2 space-y-4 rounded-xl border border-blue-100 bg-blue-50/40 p-4 dark:border-blue-900/40 dark:bg-blue-950/20">
                  <div className="flex items-center gap-2">
                    <FileText className="size-4 text-blue-600 dark:text-blue-400" />
                    <h4 className="text-sm font-semibold text-blue-950 dark:text-blue-200">
                      Решение на Управителния съвет (УС)
                    </h4>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Данни за заседанието на Управителния съвет, на което е взето
                    решението за одобряване на участието и финансовото
                    обезпечаване.
                  </p>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <FormField
                      control={form.control}
                      name="usDecision"
                      render={({ field }: any) => (
                        <FormItem>
                          <FormLabel>Номер на Решение</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="Напр. 12-УС или № 12"
                              {...field}
                              value={field.value || ""}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="usDecisionDate"
                      render={({ field }: any) => (
                        <FormItem>
                          <FormLabel>Дата на заседание на УС</FormLabel>
                          <FormControl>
                            <Input
                              type="date"
                              {...field}
                              value={field.value || ""}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="usProtocolNumber"
                      render={({ field }: any) => (
                        <FormItem>
                          <FormLabel>Протокол № от заседание</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="Автоматично (напр. 1-ПР) или ръчно"
                              {...field}
                              value={field.value || ""}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <FormField
                      control={form.control}
                      name="usMeetingTime"
                      render={({ field }: any) => (
                        <FormItem>
                          <FormLabel>Час на заседание на УС</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="напр. 18:00 ч."
                              {...field}
                              value={field.value || ""}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="usMeetingLocation"
                      render={({ field }: any) => (
                        <FormItem>
                          <FormLabel>Място на провеждане</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="напр. гр. Гълъбово, в седалището"
                              {...field}
                              value={field.value || ""}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <FormField
                      control={form.control}
                      name="usMeetingChair"
                      render={({ field }: any) => (
                        <FormItem>
                          <FormLabel>Председателстващ заседанието</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="Име на председателя (по подразбиране: МОЛ)"
                              {...field}
                              value={field.value || ""}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="usMeetingSecretary"
                      render={({ field }: any) => (
                        <FormItem>
                          <FormLabel>Протоколчик</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="Име на протоколчика"
                              {...field}
                              value={field.value || ""}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <FormField
                    control={form.control}
                    name="usBoardMembers"
                    render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Присъстващи членове на УС</FormLabel>
                        <FormControl>
                          <BoardMembersInput
                            value={field.value || ""}
                            onChange={field.onChange}
                          />
                        </FormControl>
                        <FormDescription className="text-[11px]">
                          Изберете от официалните членове на УС или допишете
                          допълнителни присъстващи лица.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="usDecisionNotes"
                    render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>
                          Допълнителни решения / бележки на УС (по избор)
                        </FormLabel>
                        <FormControl>
                          <Textarea
                            placeholder="Въведете допълнителни точки от решението или специални указания на УС..."
                            rows={2}
                            {...field}
                            value={field.value || ""}
                          />
                        </FormControl>
                        <FormDescription className="text-[11px]">
                          Ако са въведени, ще се отпечатат като отделна точка в
                          Решението на УС (DOC 0).
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="reportText"
                    render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>
                          Доклад за извършената работа / спортни резултати (по
                          избор)
                        </FormLabel>
                        <FormControl>
                          <Textarea
                            placeholder="По избор въведете текст на доклада (напр. по-ранно отпадане, 1 нощувка вместо 2, постигнати резултати). Ако остане празно, ще се генерира стандартен шаблон..."
                            rows={2}
                            {...field}
                            value={field.value || ""}
                          />
                        </FormControl>
                        <FormDescription className="text-[11px]">
                          Отпечатва се в Доклада за извършената работа (DOC 5).
                          Може да се редактира и по-късно през диалога за
                          управление.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="attachMatchProtocols"
                    render={({ field }: any) => (
                      <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-3">
                        <FormControl>
                          <Checkbox
                            checked={field.value}
                            onCheckedChange={field.onChange}
                          />
                        </FormControl>
                        <div className="space-y-1 leading-none">
                          <FormLabel className="cursor-pointer text-xs font-medium">
                            Прилагам официално класиране от съответното
                            състезание.
                          </FormLabel>
                          <FormDescription className="text-[11px]">
                            Ако е отбелязано, класирането от турнира се описва
                            автоматично като приложение към Доклада за
                            извършената работа.
                          </FormDescription>
                        </div>
                      </FormItem>
                    )}
                  />
                </div>

                <div className="col-span-2 flex flex-col justify-center space-y-2 rounded-md border p-3 bg-muted/20">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Командировани състезатели (
                      {effectiveParticipantsList.length})
                    </span>
                    <Badge variant="outline" className="text-xs">
                      {effectiveParticipantsList.length} състезатели
                    </Badge>
                  </div>
                  {effectiveParticipantsList.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {effectiveParticipantsList.map((m) => (
                        <Badge
                          key={m.id}
                          variant="secondary"
                          className="text-xs font-normal px-2 py-0.5"
                        >
                          {m.firstName} {m.lastName}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground italic">
                      Няма добавени състезатели към събитието.
                    </span>
                  )}
                </div>

                <FormField
                  control={form.control}
                  name="coachId"
                  render={({ field }: any) => (
                    <FormItem className="col-span-2">
                      <FormLabel>Ръководител / Командировано лице</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value || ""}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Изберете треньор/ръководител" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {coachOptions.map((coach: Member) => (
                            <SelectItem key={coach.id} value={coach.id!}>
                              {coach.firstName} {coach.lastName} (
                              {coach.isCoach ? "Треньор" : "Ръководител"})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="coachIsAthlete"
                  render={({ field }: any) => (
                    <FormItem className="col-span-2 flex flex-row items-start space-x-3 space-y-0 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5 dark:border-amber-500/30 dark:bg-amber-500/10 transition-colors">
                      <FormControl>
                        <Checkbox
                          checked={Boolean(field.value)}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <div className="space-y-1 leading-none">
                        <FormLabel className="text-sm font-semibold cursor-pointer text-foreground flex items-center gap-1.5">
                          <span>
                            Лицето участва и като състезател в турнира
                          </span>
                          <Badge
                            variant="outline"
                            className="text-[10px] py-0 px-1.5 font-medium border-amber-500/40 text-amber-600 dark:text-amber-400"
                          >
                            Ръководител & Състезател
                          </Badge>
                        </FormLabel>
                        <FormDescription className="text-xs text-muted-foreground leading-relaxed">
                          Активирайте, ако Мира Георгиева (или назначеният
                          треньор) ще се състезава на турнира. Лицето ще
                          фигурира в състезателния списък и официалните
                          документи (Заповед, Решение на УС, Протокол,
                          Присъствен лист и Доклад).{" "}
                          <strong>
                            Дневните и квартирните пари се начисляват точно за 1
                            човек
                          </strong>{" "}
                          (без дублиране).
                        </FormDescription>
                      </div>
                    </FormItem>
                  )}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 border-t pt-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="transportType"
                  render={({ field }: any) => (
                    <FormItem>
                      <FormLabel>Вид транспорт</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value || ""}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Изберете транспорт" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="fuel_only">
                            🚗 Лично МПС (с разрешение в Заповедта)
                          </SelectItem>
                          <SelectItem value="club_paid">
                            🚌 Клубен / Нает транспорт
                          </SelectItem>
                          <SelectItem value="free">
                            🎫 Безплатен / Организиран транспорт
                          </SelectItem>
                          <SelectItem value="public">
                            🚆 Обществен транспорт (влак, автобус, самолет)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <FormDescription className="mt-2 rounded bg-sky-50 p-2 text-[11px] leading-relaxed text-sky-700 dark:bg-sky-950/30 dark:text-sky-400">
                        {field.value === "fuel_only" && (
                          <>
                            🚗 <strong>Лично МПС:</strong> Избира се при
                            пътуване с личен автомобил. В Заповедта се вписва
                            изрично разрешение за ползване на лично МПС с
                            посочените данни (марка, рег. №, вид гориво и
                            разходна норма). Разходът за гориво се отчита по
                            официални норми срещу представен Пътен лист (Отчет
                            за гориво) и разходооправдателен документ
                            (фактура/касов бон за гориво на името на клуба).
                          </>
                        )}
                        {field.value === "club_paid" && (
                          <>
                            🚌 <strong>Клубен / Нает транспорт:</strong> Избира
                            се, когато клубът използва собствен бус или наема
                            специализиран превозвач. В Заповедта се изписва
                            „клубен транспорт / нает превоз&quot;. Горивото или
                            наемът се отчитат с{" "}
                            <strong>
                              фактура директно към счетоводството на клуба
                            </strong>
                            . Пътните пари на участниците са 0.00 €.
                          </>
                        )}
                        {field.value === "free" && (
                          <>
                            🎫 <strong>Безплатен / Без разход за клуба:</strong>{" "}
                            Избира се, когато транспортът е без разход за клуба
                            (напр. собствен превоз на родители/участници или
                            организиран безплатен превоз). В Заповедта се
                            изписва „Транспортът е без разход за клуба.&quot;
                            Колоната <strong>„Пътни пари&quot; е 0.00 €</strong>{" "}
                            за всички участници.
                          </>
                        )}
                        {field.value === "public" && (
                          <>
                            🚆{" "}
                            <strong>
                              Обществен транспорт (влак, автобус, самолет):
                            </strong>{" "}
                            Избира се при пътуване с обществен транспорт. В
                            Заповедта се разпорежда представяне на оригинални
                            билети за отиване и връщане от командированите лица.
                          </>
                        )}
                        {!field.value && (
                          <>⚠️ Моля, изберете начин на придвижване.</>
                        )}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Режим на пътуване (Ежедневно прибиране без нощувка VS Еднократно с престой) */}
                <div className="col-span-2 rounded-xl border border-amber-200/80 bg-amber-50/50 p-4 space-y-3 dark:border-amber-900/50 dark:bg-amber-950/20">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <FormLabel className="text-sm font-semibold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                        🔄 Режим на пътуване
                      </FormLabel>
                      <p className="text-xs text-amber-800/90 dark:text-amber-300/80">
                        Определя дали отборът пътува всеки състезателен ден (без
                        нощувка) или отива еднократно с преспиване на място.
                      </p>
                    </div>
                  </div>

                  <FormField
                    control={form.control}
                    name="vehicle.commuteMode"
                    render={({ field }: any) => (
                      <FormItem className="space-y-2">
                        <Select
                          value={field.value || "single"}
                          onValueChange={(val) => {
                            field.onChange(val);
                            const singleKm =
                              form.getValues("vehicle.singleRoundTripKm") ||
                              form.getValues("vehicle.distanceKm") ||
                              0;
                            const plannedDays = Math.max(
                              1,
                              differenceInCalendarDays(
                                new Date(
                                  form.getValues("endDate") || event.endDate
                                ),
                                new Date(
                                  form.getValues("startDate") || event.startDate
                                )
                              ) + 1
                            );
                            if (val === "daily_commute") {
                              if (
                                !form.getValues("vehicle.singleRoundTripKm") &&
                                singleKm > 0
                              ) {
                                form.setValue(
                                  "vehicle.singleRoundTripKm",
                                  singleKm
                                );
                              }
                              const existingActual = form.getValues(
                                "vehicle.actualTripsCount"
                              );
                              const effectiveCourses =
                                existingActual != null && existingActual > 1
                                  ? existingActual
                                  : plannedDays;
                              form.setValue(
                                "vehicle.plannedTripsCount",
                                plannedDays
                              );
                              form.setValue(
                                "vehicle.actualTripsCount",
                                effectiveCourses
                              );
                              form.setValue(
                                "vehicle.distanceKm",
                                Math.round(singleKm * effectiveCourses * 10) /
                                  10
                              );
                            } else {
                              form.setValue("vehicle.plannedTripsCount", 1);
                              form.setValue("vehicle.actualTripsCount", 1);
                              form.setValue("vehicle.distanceKm", singleKm);
                            }
                          }}
                        >
                          <FormControl>
                            <SelectTrigger className="bg-card">
                              <SelectValue placeholder="Изберете режим" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="single">
                              🏨 Еднократно пътуване (1 курс с престой /
                              преспиване на място)
                            </SelectItem>
                            <SelectItem value="daily_commute">
                              🚗 Еднодневно пътуване (всеки ден отиване и
                              връщане без нощувка)
                            </SelectItem>
                          </SelectContent>
                        </Select>
                        <FormDescription className="text-[11px] leading-relaxed text-amber-900 dark:text-amber-200">
                          {field.value === "daily_commute" ? (
                            <>
                              ✓ <strong>Еднодневно пътуване:</strong> Отборът се
                              връща в Гълъбово след всеки състезателен ден
                              (напр. турнири в Първомай, Хасково, Казанлък).
                              Въведете разстоянието за{" "}
                              <strong>1 пълен курс (отиване и връщане)</strong>{" "}
                              — системата автоматично го умножава по броя
                              състезателни дни. При по-ранно отпадане, курсовете
                              се коригират лесно в Доклада!
                            </>
                          ) : (
                            <>
                              ✓ <strong>Еднократно пътуване:</strong> Отборът
                              отива в началото и се връща в края на участието
                              (общо 1 курс отиване и връщане, напр. турнир в
                              София или Варна). Дори клубът да не поема нощувки
                              (напр. безплатен хотел или спане при близки),
                              курсът остава точно един.
                            </>
                          )}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Полета за километри според избрания режим */}
                  {form.watch("vehicle.commuteMode") === "daily_commute" ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      <FormField
                        control={form.control}
                        name="vehicle.singleRoundTripKm"
                        render={({ field }: any) => (
                          <FormItem>
                            <FormLabel className="text-xs font-medium">
                              Разстояние за 1 пълен курс (отиване и връщане в
                              км)
                            </FormLabel>
                            <FormControl>
                              <Input
                                type="number"
                                placeholder="Напр. 140 (Гълъбово - Първомай - Гълъбово)"
                                {...field}
                                value={field.value ?? ""}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  field.onChange(val);
                                  const plannedDays = Math.max(
                                    1,
                                    differenceInCalendarDays(
                                      new Date(
                                        form.getValues("endDate") ||
                                          event.endDate
                                      ),
                                      new Date(
                                        form.getValues("startDate") ||
                                          event.startDate
                                      )
                                    ) + 1
                                  );
                                  const effectiveCourses =
                                    form.getValues(
                                      "vehicle.actualTripsCount"
                                    ) ?? plannedDays;
                                  form.setValue(
                                    "vehicle.plannedTripsCount",
                                    plannedDays
                                  );
                                  form.setValue(
                                    "vehicle.distanceKm",
                                    Math.round(val * effectiveCourses * 10) / 10
                                  );
                                }}
                              />
                            </FormControl>
                            <FormDescription className="text-[10px] space-y-1">
                              <span className="block">
                                Въведете общо за 1 ден (отиване до турнира +
                                връщане вкъщи).
                              </span>
                              {form.watch("transportType") === "fuel_only" &&
                                form.watch("vehicle.includeCoachOriginLeg") !==
                                  false && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const curSingle =
                                        Number(field.value) || 0;
                                      const delta = coachOriginKmApplied
                                        ? -COACH_ORIGIN_ROUND_TRIP_KM
                                        : COACH_ORIGIN_ROUND_TRIP_KM;
                                      const nextSingle = Math.max(
                                        0,
                                        curSingle + delta
                                      );
                                      field.onChange(nextSingle);
                                      setCoachOriginKmApplied(
                                        !coachOriginKmApplied
                                      );
                                      const plannedDays = Math.max(
                                        1,
                                        differenceInCalendarDays(
                                          new Date(
                                            form.getValues("endDate") ||
                                              event.endDate
                                          ),
                                          new Date(
                                            form.getValues("startDate") ||
                                              event.startDate
                                          )
                                        ) + 1
                                      );
                                      const effectiveCourses =
                                        form.getValues(
                                          "vehicle.actualTripsCount"
                                        ) ?? plannedDays;
                                      form.setValue(
                                        "vehicle.plannedTripsCount",
                                        plannedDays
                                      );
                                      form.setValue(
                                        "vehicle.distanceKm",
                                        Math.round(
                                          nextSingle * effectiveCourses * 10
                                        ) / 10
                                      );
                                    }}
                                    className={
                                      coachOriginKmApplied
                                        ? "inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                                        : "inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                                    }
                                  >
                                    {coachOriginKmApplied
                                      ? `✓ Добавени +${COACH_ORIGIN_ROUND_TRIP_KM} км (Извади)`
                                      : `+ Добави ${COACH_ORIGIN_ROUND_TRIP_KM} км (Хасково ↔ Гълъбово)`}
                                  </button>
                                )}
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="vehicle.distanceKm"
                        render={({ field }: any) => {
                          const plannedDays = Math.max(
                            1,
                            differenceInCalendarDays(
                              new Date(
                                form.getValues("endDate") || event.endDate
                              ),
                              new Date(
                                form.getValues("startDate") || event.startDate
                              )
                            ) + 1
                          );
                          return (
                            <FormItem>
                              <FormLabel className="text-xs font-medium">
                                Общо планирани км ({plannedDays}{" "}
                                {plannedDays === 1 ? "курс" : "курса"})
                              </FormLabel>
                              <FormControl>
                                <Input
                                  type="number"
                                  readOnly
                                  className="bg-muted font-semibold"
                                  {...field}
                                  value={field.value ?? ""}
                                />
                              </FormControl>
                              <FormDescription className="text-[10px]">
                                Изчислява се автоматично: {plannedDays} дни × 1
                                курс.
                              </FormDescription>
                              <FormMessage />
                            </FormItem>
                          );
                        }}
                      />
                    </div>
                  ) : (
                    <FormField
                      control={form.control}
                      name="vehicle.distanceKm"
                      render={({ field }: any) => (
                        <FormItem>
                          <FormLabel className="text-xs font-medium">
                            Общо разстояние (в двете посоки в км)
                          </FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              placeholder="Напр. 500 (Гълъбово - София - Гълъбово)"
                              {...field}
                              value={field.value ?? ""}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                field.onChange(val);
                                form.setValue("vehicle.singleRoundTripKm", val);
                                form.setValue("vehicle.plannedTripsCount", 1);
                                form.setValue("vehicle.actualTripsCount", 1);
                              }}
                            />
                          </FormControl>
                          <FormDescription className="text-[10px] space-y-1">
                            <span className="block">
                              Въведете общите километри за целия турнир (отиване
                              в началото + прибиране в края).
                            </span>
                            {form.watch("transportType") === "fuel_only" &&
                              form.watch("vehicle.includeCoachOriginLeg") !==
                                false && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const cur = Number(field.value) || 0;
                                    const delta = coachOriginKmApplied
                                      ? -COACH_ORIGIN_ROUND_TRIP_KM
                                      : COACH_ORIGIN_ROUND_TRIP_KM;
                                    const next = Math.max(0, cur + delta);
                                    field.onChange(next);
                                    setCoachOriginKmApplied(
                                      !coachOriginKmApplied
                                    );
                                    form.setValue(
                                      "vehicle.singleRoundTripKm",
                                      next
                                    );
                                    form.setValue(
                                      "vehicle.plannedTripsCount",
                                      1
                                    );
                                    form.setValue(
                                      "vehicle.actualTripsCount",
                                      1
                                    );
                                  }}
                                  className={
                                    coachOriginKmApplied
                                      ? "inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                                      : "inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                                  }
                                >
                                  {coachOriginKmApplied
                                    ? `✓ Добавени +${COACH_ORIGIN_ROUND_TRIP_KM} км (Извади)`
                                    : `+ Добави ${COACH_ORIGIN_ROUND_TRIP_KM} км (Хасково ↔ Гълъбово)`}
                                </button>
                              )}
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </div>

                {transportType === "public" && (
                  <div className="col-span-2 rounded-xl border border-sky-200 bg-sky-50/70 p-4 space-y-3 dark:border-sky-900/50 dark:bg-sky-950/20">
                    <FormLabel className="text-sm font-semibold text-sky-950 dark:text-sky-200 flex items-center gap-1.5">
                      🚆 Обществен транспорт — билети
                    </FormLabel>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <FormField
                        control={form.control}
                        name="publicTransportDailyFareEUR"
                        render={({ field }: any) => (
                          <FormItem>
                            <FormLabel className="text-xs font-medium">
                              Цена на двупосочен билет за 1 човек за 1 ден (€)
                            </FormLabel>
                            <FormControl>
                              <Input
                                type="number"
                                step="0.5"
                                placeholder="Напр. 8.00"
                                {...field}
                                value={field.value ?? ""}
                                onChange={(e) =>
                                  field.onChange(Number(e.target.value))
                                }
                              />
                            </FormControl>
                            <FormDescription className="text-[10px]">
                              Стойност на билета за отиване и връщане на 1
                              състезател/треньор.
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  </div>
                )}

                {transportType === "fuel_only" && (
                  <>
                    <div className="col-span-2 rounded-lg border border-sky-200 bg-sky-50/80 p-3 text-xs text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/20 dark:text-sky-200">
                      <p className="font-semibold">
                        ✓ Изрично разрешение за лично МПС в Заповедта:
                      </p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-sky-800 dark:text-sky-300">
                        В Заповедта за командировка ще бъде вписано изрично
                        разрешение за използване на лично МПС с посочените
                        данни. Разходът за гориво се отчита по официални
                        разходни норми срещу пътен лист и разходооправдателен
                        документ.
                      </p>
                    </div>
                    <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-zinc-50/70 p-2.5 dark:bg-zinc-900/50">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                          <Car className="size-3.5 text-blue-600 dark:text-blue-400" />
                          Запазени МПС:
                        </span>
                        {vehiclePresets.length === 0 ? (
                          <span className="text-[11px] text-muted-foreground">
                            Няма запазени шаблони
                          </span>
                        ) : (
                          vehiclePresets.map((vp) => (
                            <Button
                              key={vp.id}
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                const normalizedFuelType =
                                  vp.fuelType === "бензин"
                                    ? "бензин А-95"
                                    : vp.fuelType === "дизел"
                                      ? "дизелово гориво"
                                      : vp.fuelType;
                                form.setValue("vehicle.brand", vp.brand);
                                form.setValue(
                                  "vehicle.regNumber",
                                  vp.regNumber
                                );
                                form.setValue(
                                  "vehicle.fuelType",
                                  normalizedFuelType
                                );
                                form.setValue("vehicle.fuelNorm", vp.fuelNorm);
                                toast.success(`Приложено МПС: ${vp.label}`);
                              }}
                              className="h-6 rounded-md px-2 text-[11px]"
                            >
                              {vp.brand} ({vp.regNumber})
                            </Button>
                          ))
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={isSavingPreset}
                        onClick={async () => {
                          const brand = (
                            form.getValues("vehicle.brand") || ""
                          ).trim();
                          const regNumber = (
                            form.getValues("vehicle.regNumber") || ""
                          ).trim();
                          const fuelType =
                            (form.getValues("vehicle.fuelType") as
                              "бензин" | "дизел" | "газ") || "бензин";
                          const fuelNorm =
                            Number(form.getValues("vehicle.fuelNorm")) || 0;
                          if (!brand || !regNumber || fuelNorm <= 0) {
                            toast.error(
                              "Попълнете марка, рег. номер и разходна норма, за да запазите МПС шаблон."
                            );
                            return;
                          }
                          setIsSavingPreset(true);
                          try {
                            const res = await saveTripVehiclePresetAction({
                              label: `${brand} (${regNumber})`,
                              brand,
                              regNumber,
                              fuelType,
                              fuelNorm,
                            });
                            if (res.success && res.presets) {
                              setVehiclePresets(res.presets);
                              toast.success("МПС шаблонът е запазен.");
                            } else {
                              toast.error(
                                res.error || "Грешка при запазване на шаблона."
                              );
                            }
                          } finally {
                            setIsSavingPreset(false);
                          }
                        }}
                        className="h-6 px-2 text-[11px] text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
                      >
                        <Save className="mr-1 size-3" />
                        Запази това МПС
                      </Button>
                    </div>
                    <FormField
                      control={form.control}
                      name="vehicle.includeCoachOriginLeg"
                      render={({ field }: any) => {
                        const checked = field.value !== false;
                        return (
                          <FormItem className="col-span-2 flex flex-row items-start space-x-2.5 space-y-0 rounded-lg border border-amber-200/80 bg-amber-50/50 p-3 dark:border-amber-900/50 dark:bg-amber-950/20">
                            <FormControl>
                              <Checkbox
                                checked={checked}
                                onCheckedChange={(val) => {
                                  const nextChecked = Boolean(val);
                                  field.onChange(nextChecked);
                                  const delta = nextChecked
                                    ? COACH_ORIGIN_ROUND_TRIP_KM
                                    : -COACH_ORIGIN_ROUND_TRIP_KM;
                                  const curSingle =
                                    Number(
                                      form.getValues(
                                        "vehicle.singleRoundTripKm"
                                      )
                                    ) || 0;
                                  const curDist =
                                    Number(
                                      form.getValues("vehicle.distanceKm")
                                    ) || 0;
                                  const isDaily =
                                    form.getValues("vehicle.commuteMode") ===
                                    "daily_commute";
                                  const courses = isDaily
                                    ? Math.max(
                                        1,
                                        Number(
                                          form.getValues(
                                            "vehicle.actualTripsCount"
                                          ) ??
                                            form.getValues(
                                              "vehicle.plannedTripsCount"
                                            )
                                        ) || 1
                                      )
                                    : 1;
                                  if (curSingle > 0) {
                                    form.setValue(
                                      "vehicle.singleRoundTripKm",
                                      Math.max(0, curSingle + delta)
                                    );
                                  }
                                  if (curDist > 0) {
                                    form.setValue(
                                      "vehicle.distanceKm",
                                      Math.max(0, curDist + delta * courses)
                                    );
                                  }
                                }}
                              />
                            </FormControl>
                            <div className="space-y-0.5 leading-snug">
                              <FormLabel className="text-xs font-semibold text-amber-950 dark:text-amber-200 cursor-pointer">
                                Маршрут от гр. Хасково през СЗ „Енергетик“ гр.
                                Гълъбово (+{COACH_ORIGIN_ROUND_TRIP_KM} км /
                                курс)
                              </FormLabel>
                              <FormDescription className="text-[11px] text-amber-800/90 dark:text-amber-300/80">
                                Мира Георгиева тръгва от гр. Хасково до гр.
                                Гълъбово (Спортна зала „Енергетик“, 48 км) за
                                вземане на състезателите, пътува до
                                състезанието, връща ги в Гълъбово и се прибира в
                                Хасково (+48 км). Важи само при лично МПС.
                              </FormDescription>
                            </div>
                          </FormItem>
                        );
                      }}
                    />
                    <FormField
                      control={form.control}
                      name="vehicle.brand"
                      render={({ field }: any) => (
                        <FormItem>
                          <FormLabel>Марка МПС</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="Напр. Toyota"
                              {...field}
                              value={field.value || ""}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="vehicle.regNumber"
                      render={({ field }: any) => (
                        <FormItem>
                          <FormLabel>Рег. номер</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="Напр. CB1234AB"
                              {...field}
                              value={field.value || ""}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="vehicle.fuelNorm"
                      render={({ field }: any) => (
                        <FormItem>
                          <FormLabel>Разход (л/100км)</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              step="0.1"
                              placeholder="Напр. 6.5"
                              {...field}
                              value={field.value ?? ""}
                              onChange={(e) =>
                                field.onChange(Number(e.target.value))
                              }
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="vehicle.fuelType"
                      render={({ field }: any) => (
                        <FormItem>
                          <FormLabel>Вид гориво</FormLabel>
                          <Select
                            onValueChange={field.onChange}
                            value={field.value || ""}
                          >
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="Изберете" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="бензин А-95">
                                бензин А-95
                              </SelectItem>
                              <SelectItem value="дизелово гориво">
                                дизелово гориво
                              </SelectItem>
                              <SelectItem value="газ">газ (LPG)</SelectItem>
                              <SelectItem value="метан">метан (CNG)</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    {tripFuelExpenses.length > 0 && (
                      <FormField
                        control={form.control}
                        name="vehicle.fuelExpenseId"
                        render={({ field }: any) => (
                          <FormItem className="col-span-2">
                            <FormLabel>
                              Фактура за гориво (Основен автомобил)
                            </FormLabel>
                            <Select
                              value={field.value || "__auto__"}
                              onValueChange={(val) =>
                                field.onChange(
                                  val === "__auto__" ? undefined : val
                                )
                              }
                            >
                              <FormControl>
                                <SelectTrigger>
                                  <SelectValue placeholder="Автоматично (средна / обща цена)" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="__auto__">
                                  Автоматично (средна / обща цена)
                                </SelectItem>
                                {tripFuelExpenses.map((exp) => (
                                  <SelectItem
                                    key={exp.id || exp.documentNumber}
                                    value={exp.id || ""}
                                  >
                                    {exp.documentNumber
                                      ? `Фактура/Бон № ${exp.documentNumber}`
                                      : "Фактура за гориво"}{" "}
                                    — {Number(exp.amountEUR || 0).toFixed(2)}{" "}
                                    €/л
                                    {exp.documentDate
                                      ? ` (${format(new Date(exp.documentDate), "dd.MM.yyyy")} г.)`
                                      : ""}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </FormItem>
                        )}
                      />
                    )}

                    {/* Допълнителни автомобили (2-ри / 3-ти автомобил) */}
                    <div className="col-span-2 mt-2 space-y-3 border-t border-border/80 pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-foreground">
                            Допълнителни автомобили (2-ри / 3-ти МПС)
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            При повече участници или обща фактура за гориво
                            добавете втори/трети автомобил и неговия водач.
                          </p>
                        </div>
                        {additionalVehicleFields.length < 2 && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              appendAdditionalVehicle({
                                driverId: "",
                                driverName: "",
                                driverRole: "Водач / Състезател",
                                brand: "",
                                regNumber: "",
                                fuelNorm: 0,
                                distanceKm:
                                  Number(
                                    form.getValues("vehicle.distanceKm")
                                  ) || 0,
                                fuelType:
                                  form.getValues("vehicle.fuelType") ||
                                  "бензин А-95",
                              })
                            }
                            className="h-8 gap-1.5 rounded-lg border-blue-200 bg-blue-50/70 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
                          >
                            <Plus className="size-3.5" />
                            Добави{" "}
                            {additionalVehicleFields.length === 0
                              ? "2-ри"
                              : "3-ти"}{" "}
                            автомобил
                          </Button>
                        )}
                      </div>

                      {effectiveParticipantsList.length > 6 &&
                        additionalVehicleFields.length === 0 && (
                          <div className="flex items-start gap-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
                            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                            <span>
                              В групата има{" "}
                              <strong>
                                {effectiveParticipantsList.length} състезатели
                              </strong>{" "}
                              (повече от 6). Препоръчително е да добавите 2-ри
                              (и при нужда 3-ти) автомобил и водач, за да се
                              отразят в Заповедта, Пътния лист и Доклада.
                            </span>
                          </div>
                        )}

                      {additionalVehicleFields.map((avField, avIndex) => {
                        const driverOptionsList = Object.values(membersDict)
                          .filter((m) => m.id !== form.watch("coachId"))
                          .sort((a, b) =>
                            `${a.firstName} ${a.lastName}`.localeCompare(
                              `${b.firstName} ${b.lastName}`,
                              "bg"
                            )
                          );

                        return (
                          <div
                            key={avField.id}
                            className="space-y-3 rounded-xl border border-border bg-zinc-50/60 p-3 dark:bg-zinc-900/50"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-foreground">
                                Автомобил {avIndex + 2}
                              </span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => removeAdditionalVehicle(avIndex)}
                                className="h-7 gap-1 px-2 text-xs text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/30"
                              >
                                <Trash2 className="size-3.5" />
                                Премахни
                              </Button>
                            </div>

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <FormField
                                control={form.control}
                                name={`additionalVehicles.${avIndex}.driverId`}
                                render={({ field: dField }: any) => (
                                  <FormItem className="sm:col-span-2">
                                    <FormLabel>
                                      Водач / отговорник (треньор или
                                      състезател)
                                    </FormLabel>
                                    <Select
                                      value={dField.value || ""}
                                      onValueChange={(val) => {
                                        dField.onChange(val);
                                        const m = membersDict[val];
                                        if (m) {
                                          form.setValue(
                                            `additionalVehicles.${avIndex}.driverName`,
                                            `${m.firstName} ${m.lastName}`
                                          );
                                          form.setValue(
                                            `additionalVehicles.${avIndex}.driverRole`,
                                            m.isCoach
                                              ? "Водач / Треньор"
                                              : "Водач / Състезател"
                                          );
                                        }
                                      }}
                                    >
                                      <FormControl>
                                        <SelectTrigger>
                                          <SelectValue placeholder="Изберете водач от картотеката" />
                                        </SelectTrigger>
                                      </FormControl>
                                      <SelectContent>
                                        {driverOptionsList.map((m) => (
                                          <SelectItem key={m.id} value={m.id}>
                                            {m.firstName} {m.lastName}{" "}
                                            {m.isCoach
                                              ? "(Треньор)"
                                              : currentParticipantsIds.includes(
                                                    m.id
                                                  )
                                                ? "(Състезател в отбора)"
                                                : "(Член)"}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />

                              <FormField
                                control={form.control}
                                name={`additionalVehicles.${avIndex}.brand`}
                                render={({ field: bField }: any) => (
                                  <FormItem>
                                    <FormLabel>Марка МПС</FormLabel>
                                    <FormControl>
                                      <Input
                                        placeholder="Напр. VW Golf"
                                        {...bField}
                                        value={bField.value || ""}
                                      />
                                    </FormControl>
                                  </FormItem>
                                )}
                              />

                              <FormField
                                control={form.control}
                                name={`additionalVehicles.${avIndex}.regNumber`}
                                render={({ field: rField }: any) => (
                                  <FormItem>
                                    <FormLabel>Рег. номер</FormLabel>
                                    <FormControl>
                                      <Input
                                        placeholder="Напр. CT1234AB"
                                        {...rField}
                                        value={rField.value || ""}
                                      />
                                    </FormControl>
                                  </FormItem>
                                )}
                              />

                              <FormField
                                control={form.control}
                                name={`additionalVehicles.${avIndex}.fuelNorm`}
                                render={({ field: fnField }: any) => (
                                  <FormItem>
                                    <FormLabel>Разход (л/100км)</FormLabel>
                                    <FormControl>
                                      <Input
                                        type="number"
                                        step="0.1"
                                        placeholder="Напр. 6.5"
                                        {...fnField}
                                        value={fnField.value ?? ""}
                                        onChange={(e) =>
                                          fnField.onChange(
                                            Number(e.target.value)
                                          )
                                        }
                                      />
                                    </FormControl>
                                  </FormItem>
                                )}
                              />

                              {form.watch("vehicle.commuteMode") ===
                              "daily_commute" ? (
                                (() => {
                                  const maxTripDays = Math.max(
                                    1,
                                    Number(
                                      form.watch("vehicle.plannedTripsCount") ||
                                        form.watch(
                                          "vehicle.actualTripsCount"
                                        ) ||
                                        1
                                    )
                                  );
                                  const avSingleKm = Number(
                                    form.watch(
                                      `additionalVehicles.${avIndex}.singleRoundTripKm`
                                    ) || 0
                                  );
                                  const avTripsVal = Math.max(
                                    1,
                                    Number(
                                      form.watch(
                                        `additionalVehicles.${avIndex}.actualTripsCount`
                                      ) || maxTripDays
                                    )
                                  );
                                  const legacyTotalKm = Number(
                                    form.watch(
                                      `additionalVehicles.${avIndex}.distanceKm`
                                    ) || 0
                                  );
                                  const effectiveSingleKm =
                                    avSingleKm > 0
                                      ? avSingleKm
                                      : legacyTotalKm > 0
                                        ? Math.round(
                                            (legacyTotalKm / avTripsVal) * 100
                                          ) / 100
                                        : 0;
                                  const computedTotalKm =
                                    Math.round(
                                      effectiveSingleKm * avTripsVal * 100
                                    ) / 100;
                                  const syncAvDaily = (
                                    nextSingle: number,
                                    nextTrips: number
                                  ) => {
                                    const safeSingle = Math.max(0, nextSingle);
                                    const safeTrips = Math.max(1, nextTrips);
                                    form.setValue(
                                      `additionalVehicles.${avIndex}.singleRoundTripKm`,
                                      safeSingle
                                    );
                                    form.setValue(
                                      `additionalVehicles.${avIndex}.actualTripsCount`,
                                      safeTrips
                                    );
                                    form.setValue(
                                      `additionalVehicles.${avIndex}.distanceKm`,
                                      Math.round(safeSingle * safeTrips * 100) /
                                        100
                                    );
                                  };
                                  const dayButtons = Array.from(
                                    { length: Math.min(maxTripDays, 7) },
                                    (_, i) => i + 1
                                  );
                                  return (
                                    <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border border-indigo-200/70 bg-indigo-50/30 p-3 dark:border-indigo-900/50 dark:bg-indigo-950/20">
                                      <FormItem>
                                        <FormLabel className="text-xs">
                                          1 курс (отиване + връщане км)
                                        </FormLabel>
                                        <FormControl>
                                          <Input
                                            type="number"
                                            step="0.01"
                                            placeholder="Напр. 105"
                                            value={
                                              avSingleKm > 0
                                                ? avSingleKm
                                                : legacyTotalKm > 0
                                                  ? effectiveSingleKm
                                                  : ""
                                            }
                                            onChange={(e) =>
                                              syncAvDaily(
                                                Number(e.target.value) || 0,
                                                avTripsVal
                                              )
                                            }
                                          />
                                        </FormControl>
                                      </FormItem>

                                      <FormItem>
                                        <FormLabel className="text-xs">
                                          Дни / курсове (от {maxTripDays})
                                        </FormLabel>
                                        <div className="flex items-center gap-1.5">
                                          <Input
                                            type="number"
                                            min="1"
                                            max={Math.max(maxTripDays, 14)}
                                            step="1"
                                            value={avTripsVal}
                                            onChange={(e) =>
                                              syncAvDaily(
                                                effectiveSingleKm,
                                                Number(e.target.value) || 1
                                              )
                                            }
                                            className="w-16 text-center font-semibold"
                                          />
                                          {dayButtons.length > 1 && (
                                            <div className="flex flex-wrap gap-1">
                                              {dayButtons.map((d) => (
                                                <Button
                                                  key={d}
                                                  type="button"
                                                  size="sm"
                                                  variant={
                                                    avTripsVal === d
                                                      ? "default"
                                                      : "outline"
                                                  }
                                                  className="p-0 text-xs font-semibold size-8"
                                                  onClick={() =>
                                                    syncAvDaily(
                                                      effectiveSingleKm,
                                                      d
                                                    )
                                                  }
                                                  title={`Пътува ${d} от ${maxTripDays} дни`}
                                                >
                                                  {d}
                                                </Button>
                                              ))}
                                            </div>
                                          )}
                                        </div>
                                      </FormItem>

                                      <FormItem>
                                        <FormLabel className="text-xs">
                                          Общо км ({avTripsVal}{" "}
                                          {avTripsVal === 1 ? "курс" : "курса"})
                                        </FormLabel>
                                        <div className="flex h-10 items-center rounded-md border border-border bg-background px-3 text-sm font-bold tabular-nums text-foreground">
                                          {computedTotalKm > 0
                                            ? `${computedTotalKm} км`
                                            : "0 км"}
                                        </div>
                                        {effectiveSingleKm > 0 && (
                                          <p className="text-[10px] text-muted-foreground tabular-nums">
                                            {avTripsVal} × {effectiveSingleKm}{" "}
                                            км
                                          </p>
                                        )}
                                      </FormItem>
                                    </div>
                                  );
                                })()
                              ) : (
                                <FormField
                                  control={form.control}
                                  name={`additionalVehicles.${avIndex}.distanceKm`}
                                  render={({ field: kmField }: any) => (
                                    <FormItem>
                                      <FormLabel>Пробег (км общо)</FormLabel>
                                      <FormControl>
                                        <Input
                                          type="number"
                                          step="0.01"
                                          placeholder="Напр. 140"
                                          {...kmField}
                                          value={kmField.value ?? ""}
                                          onChange={(e) =>
                                            kmField.onChange(
                                              Number(e.target.value)
                                            )
                                          }
                                        />
                                      </FormControl>
                                    </FormItem>
                                  )}
                                />
                              )}

                              <FormField
                                control={form.control}
                                name={`additionalVehicles.${avIndex}.includeCoachOriginLeg`}
                                render={({ field: origField }: any) => (
                                  <FormItem className="sm:col-span-2 flex flex-row items-center gap-2 space-y-0 rounded-lg border border-border/60 bg-muted/30 px-3 py-2">
                                    <FormControl>
                                      <input
                                        type="checkbox"
                                        checked={Boolean(origField.value)}
                                        onChange={(e) => {
                                          const nextChecked = e.target.checked;
                                          origField.onChange(nextChecked);
                                          const isAvDaily =
                                            form.getValues(
                                              "vehicle.commuteMode"
                                            ) === "daily_commute";
                                          const maxDays = Math.max(
                                            1,
                                            Number(
                                              form.getValues(
                                                "vehicle.plannedTripsCount"
                                              ) ||
                                                form.getValues(
                                                  "vehicle.actualTripsCount"
                                                ) ||
                                                1
                                            )
                                          );
                                          const avTrips = Math.max(
                                            1,
                                            Number(
                                              form.getValues(
                                                `additionalVehicles.${avIndex}.actualTripsCount`
                                              ) || maxDays
                                            )
                                          );
                                          const sign = nextChecked ? 1 : -1;
                                          if (isAvDaily) {
                                            const curSingle = Number(
                                              form.getValues(
                                                `additionalVehicles.${avIndex}.singleRoundTripKm`
                                              ) || 0
                                            );
                                            const curTotal = Number(
                                              form.getValues(
                                                `additionalVehicles.${avIndex}.distanceKm`
                                              ) || 0
                                            );
                                            const baseSingle =
                                              curSingle > 0
                                                ? curSingle
                                                : curTotal > 0
                                                  ? curTotal / avTrips
                                                  : 0;
                                            const nextSingle = Math.max(
                                              0,
                                              Math.round(
                                                (baseSingle + 96 * sign) * 100
                                              ) / 100
                                            );
                                            form.setValue(
                                              `additionalVehicles.${avIndex}.singleRoundTripKm`,
                                              nextSingle
                                            );
                                            form.setValue(
                                              `additionalVehicles.${avIndex}.actualTripsCount`,
                                              avTrips
                                            );
                                            form.setValue(
                                              `additionalVehicles.${avIndex}.distanceKm`,
                                              Math.round(
                                                nextSingle * avTrips * 100
                                              ) / 100
                                            );
                                          } else {
                                            const cur = Number(
                                              form.getValues(
                                                `additionalVehicles.${avIndex}.distanceKm`
                                              ) || 0
                                            );
                                            if (
                                              cur > 0 &&
                                              cur + 96 * sign >= 0
                                            ) {
                                              form.setValue(
                                                `additionalVehicles.${avIndex}.distanceKm`,
                                                Math.round(
                                                  (cur + 96 * sign) * 100
                                                ) / 100
                                              );
                                            }
                                          }
                                        }}
                                        className="size-4 rounded border-zinc-300 text-indigo-600"
                                      />
                                    </FormControl>
                                    <FormLabel className="text-xs font-normal text-muted-foreground cursor-pointer">
                                      Тръгва от гр. Хасково през СЗ „Енергетик“
                                      гр. Гълъбово (+96 км / курс) — само ако
                                      важи и за този автомобил
                                    </FormLabel>
                                  </FormItem>
                                )}
                              />

                              <FormField
                                control={form.control}
                                name={`additionalVehicles.${avIndex}.fuelType`}
                                render={({ field: ftField }: any) => (
                                  <FormItem className="sm:col-span-2">
                                    <FormLabel>Вид гориво</FormLabel>
                                    <Select
                                      onValueChange={ftField.onChange}
                                      value={ftField.value || ""}
                                    >
                                      <FormControl>
                                        <SelectTrigger>
                                          <SelectValue placeholder="Изберете" />
                                        </SelectTrigger>
                                      </FormControl>
                                      <SelectContent>
                                        <SelectItem value="бензин А-95">
                                          бензин А-95
                                        </SelectItem>
                                        <SelectItem value="дизелово гориво">
                                          дизелово гориво
                                        </SelectItem>
                                        <SelectItem value="газ">
                                          газ (LPG)
                                        </SelectItem>
                                        <SelectItem value="метан">
                                          метан (CNG)
                                        </SelectItem>
                                      </SelectContent>
                                    </Select>
                                  </FormItem>
                                )}
                              />

                              <FormField
                                control={form.control}
                                name={`additionalVehicles.${avIndex}.fuelExpenseId`}
                                render={({ field: feField }: any) => (
                                  <FormItem className="sm:col-span-2">
                                    <FormLabel>
                                      Фактура за гориво (за Автомобил{" "}
                                      {avIndex + 2})
                                    </FormLabel>
                                    {tripFuelExpenses.length > 0 ? (
                                      <Select
                                        value={feField.value || "__auto__"}
                                        onValueChange={(val) =>
                                          feField.onChange(
                                            val === "__auto__" ? undefined : val
                                          )
                                        }
                                      >
                                        <FormControl>
                                          <SelectTrigger>
                                            <SelectValue placeholder="Автоматично (средна / обща цена)" />
                                          </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                          <SelectItem value="__auto__">
                                            Автоматично (средна / обща цена)
                                          </SelectItem>
                                          {tripFuelExpenses.map((exp) => (
                                            <SelectItem
                                              key={exp.id || exp.documentNumber}
                                              value={exp.id || ""}
                                            >
                                              {exp.documentNumber
                                                ? `Фактура/Бон № ${exp.documentNumber}`
                                                : "Фактура за гориво"}{" "}
                                              —{" "}
                                              {Number(
                                                exp.amountEUR || 0
                                              ).toFixed(2)}{" "}
                                              €/л
                                              {exp.documentDate
                                                ? ` (${exp.documentDate})`
                                                : ""}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    ) : (
                                      <p className="text-[11px] text-muted-foreground">
                                        Добавете фактури за гориво в раздел
                                        „Разходи“, за да изберете конкретна
                                        фактура за този автомобил (иначе се
                                        ползва общата/средната цена).
                                      </p>
                                    )}
                                  </FormItem>
                                )}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 border-t pt-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="expensesCoverage"
                  render={({ field }: any) => (
                    <FormItem>
                      <FormLabel>Покрити разходи</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value || ""}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Покрити разходи" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="transport_only">
                            Само транспорт
                          </SelectItem>
                          <SelectItem value="food_only">
                            Само дневни пари
                          </SelectItem>
                          <SelectItem value="sleep_only">
                            Само нощувки
                          </SelectItem>
                          <SelectItem value="food_and_sleep">
                            Дневни пари + Нощувки
                          </SelectItem>
                          <SelectItem value="transport_and_food">
                            Транспорт + Дневни пари
                          </SelectItem>
                          <SelectItem value="transport_food_sleep">
                            Транспорт + Дневни пари + Нощувки
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <FormDescription className="mt-2 rounded bg-amber-50 p-2 text-[11px] leading-relaxed text-amber-700 dark:bg-amber-950/30 dark:text-amber-400">
                        {field.value === "transport_only" && (
                          <>
                            🚗 <strong>Само транспорт:</strong> Клубът поема
                            единствено разходите за гориво или пътни билети.
                            Дневни и квартирни пари{" "}
                            <strong>НЕ се изплащат</strong>. Избира се за
                            еднодневен турнир наблизо, когато храната и
                            нощувките са за сметка на участниците.
                          </>
                        )}
                        {field.value === "food_only" && (
                          <>
                            🍽️ <strong>Само дневни пари:</strong> Клубът поема
                            дневните пари (€{" "}
                            {form.watch("financials.perDiemRateEUR")} / лице /
                            ден).{" "}
                            {form.watch("transportType") === "free" ? (
                              <>
                                Транспортът{" "}
                                <strong>е без разход за клуба</strong> (според
                                избрания вид транспорт горе — без пътни пари за
                                участниците).
                              </>
                            ) : form.watch("transportType") === "club_paid" ? (
                              <>
                                Транспортът е с клубен/нает превоз (без пътни
                                пари за участниците).
                              </>
                            ) : (
                              <>
                                Транспортът{" "}
                                <strong>е без разход за клуба</strong>.
                              </>
                            )}{" "}
                            Нощувки не се поемат.
                          </>
                        )}
                        {field.value === "sleep_only" && (
                          <>
                            🛏️ <strong>Само нощувки:</strong> Клубът поема
                            единствено квартирните разходи срещу фактура.
                            Транспортът <strong>е без разход за клуба</strong> и
                            дневни пари <strong>НЕ се начисляват</strong> (0.00
                            €).
                          </>
                        )}
                        {field.value === "food_and_sleep" && (
                          <>
                            🛏️ <strong>Дневни пари + Нощувки:</strong> Клубът
                            поема дневните пари и квартирните разходи срещу
                            фактура. Транспортът{" "}
                            <strong>е без разход за клуба</strong> и{" "}
                            <strong>не се начислява</strong>. Пътните пари във
                            Ведомостта са 0.00 €.
                          </>
                        )}
                        {field.value === "transport_and_food" && (
                          <>
                            🚗🍽️ <strong>Транспорт + Дневни пари:</strong>{" "}
                            Клубът поема гориво/пътни и дневни пари за храна.
                            Нощувки
                            <strong> не се поемат</strong> – напр. еднодневно
                            или с нощувка при роднини/приятели без хотелски
                            разход. Колоната „Квартирни&quot; е 0.00 €.
                          </>
                        )}
                        {field.value === "transport_food_sleep" && (
                          <>
                            ✅ <strong>Пълен пакет:</strong> Клубът поема всички
                            командировъчни разходи – транспорт, дневни пари и
                            квартирни (нощувки). Стандартен избор за многодневен
                            държавен или международен турнир с хотел и пътуване
                            с МПС. Ведомостта съдържа всички колони попълнени.
                          </>
                        )}
                        {!field.value && (
                          <>⚠️ Моля, изберете какви разходи поема клубът.</>
                        )}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="financials.perDiemOverrideEUR"
                  render={({ field }: any) => (
                    <FormItem>
                      <FormLabel>Дневни пари (EUR)</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          step="0.01"
                          placeholder={`По закон: €${form.watch("financials.perDiemRateEUR")}`}
                          {...field}
                          value={field.value ?? ""}
                          onChange={(e) =>
                            field.onChange(
                              e.target.value
                                ? Number(e.target.value)
                                : undefined
                            )
                          }
                        />
                      </FormControl>
                      <FormDescription className="mt-2 rounded bg-blue-50 p-2 text-[11px] leading-tight text-blue-600 dark:bg-blue-950/30 dark:text-blue-400">
                        💡 Оставете празно, за да се ползва сумата по закон (€
                        {form.watch("financials.perDiemRateEUR")}). Това е
                        сумата <strong>НА ЧОВЕК за 1 ДЕН</strong>.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="financials.accommodationRateEUR"
                  render={({ field }: any) => (
                    <FormItem>
                      <FormLabel>Квартирни пари (за 1 нощувка в EUR)</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          step="0.01"
                          placeholder="Напр. 15.00"
                          {...field}
                          value={field.value || ""}
                          onChange={(e) =>
                            field.onChange(
                              e.target.value ? Number(e.target.value) : 0
                            )
                          }
                        />
                      </FormControl>
                      <FormDescription className="mt-2 rounded bg-blue-50 p-2 text-[11px] leading-tight text-blue-600 dark:bg-blue-950/30 dark:text-blue-400">
                        💡 Тук се въвежда цена{" "}
                        <strong>НА ЧОВЕК за 1 нощувка</strong>. Ако знаете само
                        общата сума за всички, най-лесно е да въведете{" "}
                        <strong>0</strong> тук, а да добавите общата сума накрая
                        като &quot;Разход&quot; (Фактура).
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="hasEntryFee"
                  render={({ field }: any) => (
                    <FormItem className="col-span-2 flex flex-row items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base">
                          Входна такса
                        </FormLabel>
                        <FormDescription>
                          Маркирайте, ако клубът поема таксите за участие
                        </FormDescription>
                      </div>
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                {form.watch("hasEntryFee") && (
                  <FormField
                    control={form.control}
                    name="entryFeePerPersonEUR"
                    render={({ field }: any) => (
                      <FormItem className="col-span-2">
                        <FormLabel>
                          Входна такса за 1 състезател (EUR)
                        </FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            step="0.01"
                            placeholder="Напр. 15.00"
                            {...field}
                            value={field.value || ""}
                            onChange={(e) =>
                              field.onChange(
                                e.target.value ? Number(e.target.value) : 0
                              )
                            }
                          />
                        </FormControl>
                        <FormDescription className="text-[11px]">
                          Смята се автоматично: {field.value || 0} EUR ×{" "}
                          {effectiveParticipantsList.length} състезатели =
                          <strong className="ml-1 text-emerald-600">
                            Общо{" "}
                            {(
                              (field.value || 0) *
                              effectiveParticipantsList.length
                            ).toFixed(2)}{" "}
                            EUR
                          </strong>
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="financials.isCommercialActivity"
                  render={({ field }: any) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base">
                          Стопанска дейност
                        </FormLabel>
                        <FormDescription>
                          Отбележете, ако събитието е свързано с реклама, наеми
                          или друга стопанска дейност.
                        </FormDescription>
                      </div>
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="status"
                  render={({ field }: any) => (
                    <FormItem className="rounded-lg border p-4">
                      <div className="mb-2 space-y-0.5">
                        <FormLabel className="text-base">
                          Статус на командировката
                        </FormLabel>
                        <FormDescription>
                          За вътрешно проследяване
                        </FormDescription>
                      </div>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value || ""}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Изберете статус" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="draft">Чернова</SelectItem>
                          <SelectItem value="approved">Одобрена</SelectItem>
                          <SelectItem value="completed">Отчетена</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* ── Дата на Заповедта ── */}
              <div className="space-y-3 rounded-lg border border-dashed p-4">
                <FormField
                  control={form.control}
                  name="orderDate"
                  render={({ field }: any) => (
                    <FormItem>
                      <FormLabel className="flex items-center gap-2">
                        Дата на Заповедта
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          за PDF документа
                        </span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          type="date"
                          value={(() => {
                            if (!field.value) return "";
                            const parsed = new Date(field.value);
                            return isNaN(parsed.getTime())
                              ? ""
                              : parsed.toISOString().split("T")[0];
                          })()}
                          onChange={(e) => {
                            const d = e.target.value;
                            if (!d) {
                              field.onChange(undefined);
                              return;
                            }
                            const parsed = new Date(d);
                            if (!isNaN(parsed.getTime())) {
                              field.onChange(parsed.toISOString());
                            }
                          }}
                        />
                      </FormControl>
                      <FormDescription className="text-[10px]">
                        Тази дата ще се отпечата в заглавието «ЗАПОВЕД № ... /
                        дата». По закон тя трябва да е ПРЕДИ събитието.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Предупреждение — показва се динамично */}
                {isOrderDateAfterEvent && (
                  <div className="flex items-start gap-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    <div className="space-y-1 text-xs">
                      <p className="font-semibold">
                        Юридическо несъответствие!
                      </p>
                      <p>
                        Датата на заповедта (
                        {watchedOrderDate
                          ? new Date(watchedOrderDate).toLocaleDateString(
                              "bg-BG"
                            )
                          : "—"}
                        ) е СЛЕД датата на събитието (
                        {new Date(event.startDate).toLocaleDateString("bg-BG")})
                        . По Наредбата за командировките, заповедта трябва да
                        бъде издадена <strong>преди</strong> започването на
                        пътуването.
                      </p>
                      <p className="text-amber-600 dark:text-amber-400">
                        Можете да продължите запазването, но документът за тази
                        командировка може да не бъде приет от счетоводството.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Fixed Sticky Footer */}
            <div className="shrink-0 flex items-center justify-end gap-2 border-t border-border/60 bg-zinc-50/80 px-4 py-2.5 sm:px-5 sm:py-3 dark:bg-zinc-900/60">
              <Button
                type="button"
                variant="ghost"
                className="h-9 rounded-xl px-4 text-xs font-bold text-muted-foreground hover:text-foreground"
                onClick={() => onOpenChange(false)}
              >
                Отказ
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="h-9 rounded-xl bg-zinc-900 px-5 text-xs font-bold text-white shadow-sm transition-all hover:bg-zinc-800 disabled:opacity-60 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100"
              >
                <Save className="mr-1.5 size-3.5" />
                {isSubmitting
                  ? "Запазване..."
                  : isEditMode
                    ? "Запази промените"
                    : "Създай Чернова"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
