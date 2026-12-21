"use client";

import {
  Check,
  FileText,
  Hotel,
  Loader2,
  Pill,
  Plus,
  Search,
  Tent,
} from "lucide-react";
import Link from "next/link";
import React, { useEffect, useId, useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useAuth } from "@/context/auth-context";
import { formatFullName, handleKeyboardClick } from "@/lib/utils";
import { Attendee, Member, ScheduleEvent } from "@/types";

interface CampManagerDialogProps {
  isOpen: boolean;
  onClose: () => void;
  event: ScheduleEvent | null;
  members: Member[];
  onUpdateEvent: (
    eventId: string,
    data: Partial<ScheduleEvent>
  ) => Promise<void>;
  onUpdateAttendees: (eventId: string, attendees: Attendee[]) => Promise<void>;
}

export const CampManagerDialog: React.FC<CampManagerDialogProps> = ({
  isOpen,
  onClose,
  event,
  members,
  onUpdateEvent,
  onUpdateAttendees,
}) => {
  const { user } = useAuth();
  const [searchTerm, setSearchTerm] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [attendeesMap, setAttendeesMap] = useState<Record<string, Attendee>>(
    {}
  );
  const [totalCampPrice, setTotalCampPrice] = useState<number>(0);
  const [campInsurancePrice, setCampInsurancePrice] = useState<number>(0);
  const [guestNameInput, setGuestNameInput] = useState("");

  useEffect(() => {
    if (event && isOpen) {
      const map: Record<string, Attendee> = {};
      (event.attendees || [])
        .filter((a) => a.attended)
        .forEach((a) => {
          const key = a.memberId || `guest_${Date.now()}_${Math.random()}`;
          map[key] = { ...a, memberId: a.memberId || key };
        });
      setAttendeesMap(map);
      setTotalCampPrice(event.totalCampPrice || 0);
      setCampInsurancePrice(event.campInsurancePrice || 0);
    }
  }, [event, isOpen]);

  const handleToggleMember = (member: Member) => {
    setAttendeesMap((prev) => {
      const next = { ...prev };
      if (next[member.id]) {
        delete next[member.id];
      } else {
        next[member.id] = {
          memberId: member.id,
          name: formatFullName(member),
          attended: true,
          ...(member.isGuest && { isGuest: true }),
        };
      }
      return next;
    });
  };

  const handleAddGuest = () => {
    if (!guestNameInput.trim()) return;
    const guestId = `guest_${Date.now()}`;
    setAttendeesMap((prev) => ({
      ...prev,
      [guestId]: {
        memberId: guestId,
        name: guestNameInput.trim(),
        attended: true,
        isGuest: true,
        guestName: guestNameInput.trim(),
      },
    }));
    setGuestNameInput("");
  };

  const updateAttendeeField = <K extends keyof Attendee>(
    id: string,
    field: K,
    value: Attendee[K]
  ) => {
    setAttendeesMap((prev) => {
      const attendee = prev[id];
      if (!attendee) return prev;
      return {
        ...prev,
        [id]: { ...attendee, [field]: value },
      };
    });
  };

  const updateAttendeeFieldAndSave = async <K extends keyof Attendee>(
    id: string,
    field: K,
    value: Attendee[K]
  ) => {
    if (!event) return;
    const attendee = attendeesMap[id];
    if (!attendee) return;

    const newAttendee = { ...attendee, [field]: value };
    const newMap = { ...attendeesMap, [id]: newAttendee };

    setAttendeesMap(newMap);

    try {
      await onUpdateAttendees(event.id, Object.values(newMap));
    } catch (err) {
      console.error("Failed to auto-save attendee update:", err);
      toast.error("Възникна грешка при автоматичното запазване");
    }
  };

  const handleDepositPayment = async (id: string, amount: number) => {
    if (!event || !user) return;
    const attendee = attendeesMap[id];
    if (!attendee) return;

    const currentDeposit = attendee.campDepositPaid || 0;
    await updateAttendeeFieldAndSave(
      id,
      "campDepositPaid",
      currentDeposit + amount
    );
    toast.success("Капарото е маркирано като платено");
  };

  const handleRemainderPayment = async (id: string) => {
    if (!event || !user) return;
    const attendee = attendeesMap[id];
    if (!attendee) return;

    const attendeePrice = attendee.campPriceOverride ?? totalCampPrice;
    const deposit = attendee.campDepositPaid || 0;
    const remainder = attendeePrice - deposit;
    if (remainder <= 0) return;

    const currentRemainder = attendee.campRemainderPaid || 0;
    await updateAttendeeFieldAndSave(
      id,
      "campRemainderPaid",
      currentRemainder + remainder
    );
    toast.success("Остатъкът е маркиран като платен");
  };

  const handleInsurancePayment = async (id: string) => {
    if (!event || !user) return;
    const attendee = attendeesMap[id];
    if (!attendee) return;

    if (campInsurancePrice <= 0) return;

    const currentInsurance = attendee.campInsurancePaid || 0;
    await updateAttendeeFieldAndSave(
      id,
      "campInsurancePaid",
      currentInsurance + campInsurancePrice
    );
    toast.success("Застраховката е маркирана като платена");
  };

  const handleIssueDocument = async (
    id: string,
    type: "deposit" | "remainder" | "insurance"
  ) => {
    if (!event || !user) return;
    const attendee = attendeesMap[id];
    if (!attendee) return;

    setIsSubmitting(true);
    let amount = 0;
    let label = "";

    if (type === "deposit") {
      amount = attendee.campDepositPaid || 0;
      label = "Капаро";
    } else if (type === "remainder") {
      amount = attendee.campRemainderPaid || 0;
      label = "Остатък";
    } else if (type === "insurance") {
      amount = attendee.campInsurancePaid || 0;
      label = "Застраховка";
    }

    if (amount <= 0) {
      setIsSubmitting(false);
      return;
    }

    try {
      const { createCampFeeSaleAction } = await import("@/lib/actions/sales");
      const res = await createCampFeeSaleAction(
        event.id,
        event.title || "Лагер",
        attendee.memberId,
        attendee.name,
        amount,
        label
      );

      if (res.success && res.saleId) {
        if (type === "deposit")
          await updateAttendeeFieldAndSave(id, "campDepositSaleId", res.saleId);
        else if (type === "remainder")
          await updateAttendeeFieldAndSave(
            id,
            "campRemainderSaleId",
            res.saleId
          );
        else if (type === "insurance")
          await updateAttendeeFieldAndSave(
            id,
            "campInsuranceSaleId",
            res.saleId
          );

        toast.success(`Документът за ${label.toLowerCase()} е издаден`);
      } else {
        toast.error(res.error || "Грешка при издаване на документ");
      }
    } catch (error) {
      console.error("Error issuing document:", error);
      toast.error("Неочаквана грешка");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async () => {
    if (!event) return;
    setIsSubmitting(true);
    try {
      if (
        totalCampPrice !== (event.totalCampPrice || 0) ||
        campInsurancePrice !== (event.campInsurancePrice || 0)
      ) {
        await onUpdateEvent(event.id, { totalCampPrice, campInsurancePrice });
      }

      const attendeesList = Object.values(attendeesMap);
      await onUpdateAttendees(event.id, attendeesList);
      onClose();
    } catch (error) {
      console.error("Failed to update camp", error);
      toast.error("Грешка при запазване");
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredMembers = useMemo(() => {
    const search = searchTerm.toLowerCase().trim();
    if (!search) return members;
    return members.filter((m) =>
      formatFullName(m).toLowerCase().includes(search)
    );
  }, [members, searchTerm]);

  const attendeesList = Object.values(attendeesMap);
  const descriptionId = useId();

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        key={event?.id}
        className="flex max-h-[90dvh] sm:max-h-[85vh] h-[85vh] w-[calc(100%-1.25rem)] sm:w-full sm:max-w-4xl flex-col gap-0 overflow-hidden rounded-2xl border border-border/80 bg-card p-0 shadow-2xl [&>button:last-child]:top-3.5 [&>button:last-child]:right-3.5"
        aria-describedby={descriptionId}
      >
        <div className="shrink-0 border-b border-border/70 bg-muted/40 px-4 py-3 sm:px-5 sm:py-3.5 dark:bg-zinc-900/40">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-emerald-100 p-2 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400">
                <Tent className="size-5" />
              </div>
              <div>
                <DialogTitle className="text-base sm:text-lg font-bold text-foreground">
                  Управление на Лагер
                </DialogTitle>
                <DialogDescription
                  id={descriptionId}
                  className="mt-0.5 line-clamp-1 text-xs text-muted-foreground"
                >
                  {event?.title || "Лагер"}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="mt-3 flex flex-col items-end justify-between gap-3 sm:flex-row">
            <div className="w-full space-y-1.5 sm:w-1/3">
              <span className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
                Обща цена / Застраховка
              </span>
              <div className="flex gap-2">
                <Input
                  type="number"
                  placeholder="Цена"
                  value={totalCampPrice || ""}
                  onChange={(e) => setTotalCampPrice(Number(e.target.value))}
                  className="w-1/2 font-mono"
                  title="Обща цена (EUR)"
                />
                <Input
                  type="number"
                  placeholder="Застраховка"
                  value={campInsurancePrice || ""}
                  onChange={(e) =>
                    setCampInsurancePrice(Number(e.target.value))
                  }
                  className="w-1/2 font-mono"
                  title="Цена Застраховка (EUR)"
                />
              </div>
            </div>

            <div className="flex w-full gap-2 sm:w-2/3">
              <div className="relative flex-1">
                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Търсене на член..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              <div className="flex items-center gap-2">
                <Input
                  placeholder="Име на гост..."
                  value={guestNameInput}
                  onChange={(e) => setGuestNameInput(e.target.value)}
                  className="w-40"
                />
                <Button
                  variant="outline"
                  size="icon"
                  onClick={handleAddGuest}
                  title="Добави гост"
                  aria-label="Добави гост"
                >
                  <Plus className="size-4" />
                </Button>
              </div>
            </div>
          </div>
        </div>

        <ScrollArea className="flex-1">
          <div className="space-y-4 p-3.5 sm:p-4.5">
            {/* Members Search Results (to add to camp) */}
            {searchTerm && (
              <div className="border-b border-border/70 pb-4 dark:border-zinc-900">
                <h3 className="mb-4 text-sm font-semibold text-foreground">
                  Резултати от търсенето
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredMembers.slice(0, 10).map((member) => {
                    const isPresent = !!attendeesMap[member.id];
                    return (
                      <div
                        key={member.id}
                        role="button"
                        tabIndex={0}
                        onKeyDown={handleKeyboardClick}
                        onClick={() => handleToggleMember(member)}
                        className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 transition-colors ${
                          isPresent
                            ? "border-emerald-200 bg-emerald-50 dark:border-emerald-900/30 dark:bg-emerald-900/10"
                            : "border-border/70 hover:bg-muted/60"
                        }`}
                      >
                        <span className="text-sm font-medium">
                          {formatFullName(member)}
                        </span>
                        {isPresent ? (
                          <Check className="size-4 text-emerald-500" />
                        ) : (
                          <Plus className="size-4 text-muted-foreground" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Attendees Section */}
            <div>
              <h3 className="mb-4 text-sm font-semibold text-foreground">
                Участници ({attendeesList.length})
              </h3>
              <div className="space-y-3">
                {attendeesList.map((attendee) => {
                  const attendeePrice =
                    attendee.campPriceOverride ?? totalCampPrice;
                  const deposit = attendee.campDepositPaid || 0;
                  const remainderPaid = attendee.campRemainderPaid || 0;
                  const remainderToPay = attendeePrice - deposit;
                  const isFullyPaid =
                    deposit > 0 && remainderPaid >= remainderToPay;

                  return (
                    <div
                      key={attendee.memberId}
                      className="flex flex-col items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-4 shadow-sm sm:flex-row"
                    >
                      {/* Info & Medical */}
                      <div className="flex w-full flex-1 items-center gap-4 sm:w-auto">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 text-rose-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                          onClick={() => {
                            setAttendeesMap((prev) => {
                              const next = { ...prev };
                              delete next[attendee.memberId];
                              return next;
                            });
                          }}
                        >
                          &times;
                        </Button>
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold">
                              {attendee.name}
                            </span>
                            {(attendee.isGuest ||
                              attendee.memberId?.startsWith("guest_")) && (
                              <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                                Гост
                              </span>
                            )}
                          </div>

                          <div className="mt-2 flex items-center gap-4">
                            <label className="group flex cursor-pointer items-center gap-2 text-xs">
                              <Checkbox
                                checked={!!attendee.campMedicalProvided}
                                onCheckedChange={(val) =>
                                  updateAttendeeField(
                                    attendee.memberId,
                                    "campMedicalProvided",
                                    !!val
                                  )
                                }
                              />
                              <span
                                className={`font-medium ${attendee.campMedicalProvided ? "text-emerald-600" : "text-rose-500 group-hover:text-rose-600"}`}
                              >
                                <Pill className="mr-1 inline size-3" />{" "}
                                Медицинско
                              </span>
                            </label>

                            <label className="group flex cursor-pointer items-center gap-2 text-xs">
                              <Checkbox
                                checked={!!attendee.isCampLeader}
                                onCheckedChange={(val) =>
                                  updateAttendeeField(
                                    attendee.memberId,
                                    "isCampLeader",
                                    !!val
                                  )
                                }
                              />
                              <span
                                className={`font-medium ${attendee.isCampLeader ? "text-amber-600" : "text-muted-foreground"}`}
                              >
                                Ръководител
                              </span>
                            </label>

                            <div className="flex items-center gap-2">
                              <Hotel className="size-3 text-muted-foreground" />
                              <Input
                                placeholder="Стая №"
                                value={attendee.campRoom || ""}
                                onChange={(e) =>
                                  updateAttendeeField(
                                    attendee.memberId,
                                    "campRoom",
                                    e.target.value
                                  )
                                }
                                className="h-6 w-20 px-2 py-0 text-xs"
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Finances */}
                      <div className="mt-4 flex w-full flex-col items-end gap-2 border-t border-border/70 pt-4 sm:mt-0 sm:w-auto sm:border-t-0 sm:pt-0">
                        {/* Custom Price */}
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-muted-foreground">
                            Цена:
                          </span>
                          <Input
                            type="number"
                            placeholder={totalCampPrice.toString()}
                            value={attendee.campPriceOverride ?? ""}
                            onChange={(e) =>
                              updateAttendeeField(
                                attendee.memberId,
                                "campPriceOverride",
                                e.target.value
                                  ? Number(e.target.value)
                                  : undefined
                              )
                            }
                            className="h-7 w-16 text-right font-mono text-xs"
                          />
                        </div>

                        {/* Deposit */}
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-muted-foreground">
                            Капаро:
                          </span>
                          {deposit > 0 ? (
                            <div className="flex items-center gap-1">
                              <span className="font-mono text-sm font-medium text-emerald-600">
                                {deposit} €
                              </span>
                              {attendee.campDepositSaleId ? (
                                <Link
                                  href={`/sales/${attendee.campDepositSaleId}/receipt`}
                                  target="_blank"
                                  className="ml-2 text-blue-500 hover:text-blue-600"
                                  title="Виж разписка"
                                  aria-label="Виж разписка"
                                >
                                  <FileText className="size-4" />
                                </Link>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="ml-2 size-5 rounded-full text-blue-400 hover:bg-blue-50 hover:text-blue-600"
                                  onClick={() =>
                                    handleIssueDocument(
                                      attendee.memberId,
                                      "deposit"
                                    )
                                  }
                                  title="Издай разписка"
                                  aria-label="Издай разписка"
                                >
                                  <FileText className="size-3" />
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-5 rounded-full text-rose-400 hover:bg-rose-50 hover:text-rose-600"
                                onClick={() =>
                                  updateAttendeeField(
                                    attendee.memberId,
                                    "campDepositPaid",
                                    0
                                  )
                                }
                                title="Изчисти капарото (Внимание: Не изтрива плащането от Отчети)"
                                aria-label="Изчисти капарото"
                              >
                                &times;
                              </Button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <Input
                                type="number"
                                placeholder="0"
                                className="h-7 w-16 text-right font-mono text-xs"
                                onKeyDown={(e) => {
                                  if (
                                    e.key === "Enter" &&
                                    !e.nativeEvent.isComposing
                                  ) {
                                    handleDepositPayment(
                                      attendee.memberId,
                                      Number(e.currentTarget.value)
                                    );
                                  }
                                }}
                                onBlur={(e) => {
                                  if (e.target.value) {
                                    handleDepositPayment(
                                      attendee.memberId,
                                      Number(e.target.value)
                                    );
                                  }
                                }}
                              />
                            </div>
                          )}
                        </div>

                        {/* Remainder */}
                        {deposit > 0 && attendeePrice > 0 && (
                          <div className="flex items-center gap-3">
                            <span className="text-xs text-muted-foreground">
                              Остатък:
                            </span>
                            {isFullyPaid ? (
                              <div className="flex items-center gap-1">
                                <span className="font-mono text-sm font-medium text-emerald-600">
                                  Платен
                                </span>
                                {attendee.campRemainderSaleId ? (
                                  <Link
                                    href={`/sales/${attendee.campRemainderSaleId}/receipt`}
                                    target="_blank"
                                    className="ml-2 text-blue-500 hover:text-blue-600"
                                    title="Виж разписка"
                                    aria-label="Виж разписка"
                                  >
                                    <FileText className="size-4" />
                                  </Link>
                                ) : (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="ml-2 size-5 rounded-full text-blue-400 hover:bg-blue-50 hover:text-blue-600"
                                    onClick={() =>
                                      handleIssueDocument(
                                        attendee.memberId,
                                        "remainder"
                                      )
                                    }
                                    title="Издай разписка"
                                    aria-label="Издай разписка"
                                  >
                                    <FileText className="size-3" />
                                  </Button>
                                )}
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-5 rounded-full text-rose-400 hover:bg-rose-50 hover:text-rose-600"
                                  onClick={() =>
                                    updateAttendeeField(
                                      attendee.memberId,
                                      "campRemainderPaid",
                                      0
                                    )
                                  }
                                  title="Изчисти остатъка (Внимание: Не изтрива плащането от Отчети)"
                                  aria-label="Изчисти остатъка"
                                >
                                  &times;
                                </Button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-sm font-medium text-rose-500">
                                  {remainderToPay} €
                                </span>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-6 px-2 text-[10px]"
                                  onClick={() =>
                                    handleRemainderPayment(attendee.memberId)
                                  }
                                >
                                  Доплати
                                </Button>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Insurance */}
                        {campInsurancePrice > 0 && (
                          <div className="flex items-center gap-3">
                            <span className="text-xs text-muted-foreground">
                              Застраховка:
                            </span>
                            {attendee.campInsurancePaid &&
                            attendee.campInsurancePaid > 0 ? (
                              <div className="flex items-center gap-1">
                                <span className="font-mono text-sm font-medium text-emerald-600">
                                  Платена
                                </span>
                                {attendee.campInsuranceSaleId ? (
                                  <Link
                                    href={`/sales/${attendee.campInsuranceSaleId}/receipt`}
                                    target="_blank"
                                    className="ml-2 text-blue-500 hover:text-blue-600"
                                    title="Виж разписка"
                                    aria-label="Виж разписка"
                                  >
                                    <FileText className="size-4" />
                                  </Link>
                                ) : (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="ml-2 size-5 rounded-full text-blue-400 hover:bg-blue-50 hover:text-blue-600"
                                    onClick={() =>
                                      handleIssueDocument(
                                        attendee.memberId,
                                        "insurance"
                                      )
                                    }
                                    title="Издай разписка"
                                    aria-label="Издай разписка"
                                  >
                                    <FileText className="size-3" />
                                  </Button>
                                )}
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-5 rounded-full text-rose-400 hover:bg-rose-50 hover:text-rose-600"
                                  onClick={() =>
                                    updateAttendeeField(
                                      attendee.memberId,
                                      "campInsurancePaid",
                                      0
                                    )
                                  }
                                  title="Изчисти застраховката (Внимание: Не изтрива плащането от Отчети)"
                                  aria-label="Изчисти застраховката"
                                >
                                  &times;
                                </Button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-sm font-medium text-rose-500">
                                  {campInsurancePrice} €
                                </span>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-6 px-2 text-[10px]"
                                  onClick={() =>
                                    handleInsurancePayment(attendee.memberId)
                                  }
                                >
                                  Доплати
                                </Button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {attendeesList.length === 0 && (
                  <div className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground dark:border-zinc-800">
                    Няма добавени участници. Изберете от списъка долу или
                    добавете гост.
                  </div>
                )}
              </div>
            </div>
          </div>
        </ScrollArea>

        <div className="shrink-0 border-t border-border/70 bg-muted/50 px-4 py-3 sm:px-6 sm:py-3.5">
          <div className="flex w-full items-center justify-between">
            <div className="text-xs font-medium text-muted-foreground">
              <span className="font-bold text-foreground">
                {attendeesList.length}
              </span>{" "}
              участници
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={onClose}
                disabled={isSubmitting}
                className="h-8.5 sm:h-9 rounded-xl px-4 text-xs font-medium"
              >
                Отказ
              </Button>
              <Button
                size="sm"
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="h-8.5 sm:h-9 rounded-xl bg-zinc-900 px-5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                {isSubmitting ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  "Запази"
                )}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
