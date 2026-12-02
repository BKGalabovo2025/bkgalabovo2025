"use client";

import {
  Check,
  CheckCircle2,
  FileText,
  Pencil,
  PenTool,
  Sparkles,
  Users,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import React, { useState } from "react";
import { toast } from "sonner";

import { useTripDetails } from "@/components/business-trips/details/TripDetailsContext";
import { SignaturePadDialog } from "@/components/business-trips/SignaturePadDialog";
import { TripAthletesSignaturesDialog } from "@/components/business-trips/TripAthletesSignaturesDialog";
import { BentoCard } from "@/components/ui/bento-card";
import { Button } from "@/components/ui/button";
import { useDeepLinkHighlight } from "@/hooks/useDeepLinkHighlight";
import { saveDirectAthleteSignatureAction } from "@/lib/actions/trip-signatures";
import { businessTripService } from "@/services/business-trip-service";

export function TripAthletesView() {
  const {
    trip,
    membersDict,
    refreshData,
    isLocked,
    activeDialog,
    openDialog,
    closeDialog,
  } = useTripDetails();
  const [isApplyingStored, setIsApplyingStored] = useState(false);
  const [directSignMember, setDirectSignMember] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const participantIds = trip.participantsIds || [];
  useDeepLinkHighlight("athlete", participantIds.length > 0, "memberId");
  const athleteSignatures = trip.signatures?.athletes || {};
  const athleteIds = participantIds.filter((id) => !membersDict[id]?.isCoach);
  const signedCount = athleteIds.filter((id) =>
    Boolean(athleteSignatures[id])
  ).length;

  const missingAthletesWithStoredSig = athleteIds.filter(
    (id) => !athleteSignatures[id] && Boolean(membersDict[id]?.signature)
  );

  const handleSaveAthleteSignature = async (base64: string) => {
    if (!directSignMember || !trip.id) return;
    try {
      const res = await saveDirectAthleteSignatureAction({
        tripId: trip.id,
        memberId: directSignMember.id,
        signatureBase64: base64,
        siteId: trip.siteId,
        propagateAll: true,
      });

      if (res.success) {
        toast.success(
          res.message ||
            `Подписът за ${directSignMember.name} е запазен успешно!`
        );
      } else {
        const currentAthletes = trip.signatures?.athletes || {};
        const newSignatures = {
          ...trip.signatures,
          athletes: {
            ...currentAthletes,
            [directSignMember.id]: base64,
          },
        };
        await businessTripService.updateTrip(trip.id, {
          signatures: newSignatures,
        });
        toast.success(
          `Подписът за ${directSignMember.name} е запазен за тази командировка!`
        );
      }
      setDirectSignMember(null);
      await refreshData();
    } catch (e) {
      console.error(e);
      toast.error("Грешка при запазване на подписа.");
    }
  };

  const handleApplyStoredSignature = async (
    memberId: string,
    memberName: string,
    signatureBase64: string
  ) => {
    if (!trip.id) return;
    try {
      const res = await saveDirectAthleteSignatureAction({
        tripId: trip.id,
        memberId,
        signatureBase64,
        siteId: trip.siteId,
        propagateAll: true,
      });
      if (res.success) {
        toast.success(`Съхраненият подпис за ${memberName} беше приложен!`);
        await refreshData();
      } else {
        toast.error(res.error || "Грешка при прилагане на подписа.");
      }
    } catch (e) {
      console.error(e);
      toast.error("Грешка при прилагане на подписа.");
    }
  };

  const handleBatchApplyStoredSignatures = async () => {
    if (!trip.id || missingAthletesWithStoredSig.length === 0) return;
    try {
      setIsApplyingStored(true);
      let successCount = 0;
      for (const id of missingAthletesWithStoredSig) {
        const m = membersDict[id];
        if (m?.signature) {
          const res = await saveDirectAthleteSignatureAction({
            tripId: trip.id,
            memberId: id,
            signatureBase64: m.signature,
            siteId: trip.siteId,
            propagateAll: true,
          });
          if (res.success) {
            successCount++;
          }
        }
      }
      toast.success(
        `Успешно бяха приложени ${successCount} съхранени подписа!`
      );
      await refreshData();
    } catch (err) {
      console.error(err);
      toast.error("Грешка при прилагане на съхранените подписи.");
    } finally {
      setIsApplyingStored(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-zinc-900 dark:text-white">
            Участващи състезатели и подписи ({signedCount}/{athleteIds.length})
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Списък на картотекираните състезатели и статус на електронните им
            подписи за пътуването
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {missingAthletesWithStoredSig.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLocked || isApplyingStored}
              onClick={handleBatchApplyStoredSignatures}
              className="rounded-xl border-emerald-300 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/60"
              title={
                isLocked
                  ? "Командировката е заключена. Отключете я за корекции."
                  : "Приложи съхранените подписи от профилите на състезателите"
              }
            >
              <Sparkles className="mr-1.5 size-3.5 text-emerald-600 dark:text-emerald-400" />
              {isApplyingStored
                ? "Прилагане..."
                : `Приложи съхранени (${missingAthletesWithStoredSig.length})`}
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => openDialog("manager")}
            className="rounded-xl border-zinc-200 text-xs font-semibold dark:border-zinc-800"
            title="Отвори Пълен мениджър за PDF и Word експорт на Ведомост и Присъствен лист"
          >
            <FileText className="mr-1.5 size-3.5 text-blue-600 dark:text-blue-400" />
            Експорт (PDF / Word)
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLocked}
            onClick={() => openDialog("statement")}
            className="rounded-xl border-zinc-200 text-xs font-semibold dark:border-zinc-800"
            title={
              isLocked
                ? "Командировката е заключена. Отключете я за корекции."
                : "Корекция на присъствени дни или отпадане на състезатели от ведомостта"
            }
          >
            <Pencil className="mr-1.5 size-3.5 text-zinc-600 dark:text-zinc-400" />
            Корекция дни / ведомост
          </Button>

          <Button
            disabled={isLocked}
            onClick={() => openDialog("signatures")}
            className="rounded-xl bg-blue-600 text-xs font-bold text-white hover:bg-blue-700"
          >
            <PenTool className="mr-1.5 size-3.5" />
            Управление на подписи
          </Button>
        </div>
      </div>

      {trip.coachIsAthlete && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold text-sm">
              {trip.coachName?.charAt(0) || "Р"}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold text-zinc-900 dark:text-white">
                  {trip.coachName || "Ръководител"}
                </p>
                <span className="inline-flex items-center rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                  Ръководител & Състезател
                </span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Вписана като състезател в официалната клубна делегация •
                Единично финансово начисление (без дублиране)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {trip.signatures?.coach ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="size-4" />
                Подписан (Ръководител)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-zinc-400">
                <XCircle className="size-4" />
                Чака подпис
              </span>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {participantIds.length === 0 ? (
          <div className="col-span-full rounded-2xl border border-zinc-200 bg-white p-12 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
            <Users className="mx-auto mb-2 size-8 text-zinc-300 dark:text-zinc-700" />
            Няма избрани състезатели за тази командировка.
          </div>
        ) : (
          participantIds.map((id) => {
            const member = membersDict[id];
            const name = member
              ? `${member.firstName} ${member.lastName}`
              : "Неизвестен състезател";
            const isSigned = Boolean(athleteSignatures[id]);

            return (
              <BentoCard
                key={id}
                id={`athlete-${id}`}
                className="flex items-center justify-between rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-none dark:border-zinc-800 dark:bg-zinc-950"
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-xs font-bold text-zinc-900 dark:text-white">
                      {member ? (
                        <Link
                          href={`/members/${id}`}
                          title="Профил на състезателя"
                          className="hover:text-blue-600 hover:underline dark:hover:text-blue-400"
                        >
                          {name}
                        </Link>
                      ) : (
                        name
                      )}
                    </h4>
                    <Link
                      href={`/accounting/trips/${trip.id}/athletes?id=${id}`}
                      title="Директен линк към картата на състезателя"
                      className="text-[11px] font-mono text-zinc-400 hover:text-blue-500 dark:text-zinc-500 dark:hover:text-blue-400"
                    >
                      #
                    </Link>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {member?.ageGroup
                      ? `Възраст: ${member.ageGroup}`
                      : "Състезател"}
                  </p>
                  {member && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {(!member.hasMedicalCertificate ||
                        member.medicalCertificateStatus === "expired" ||
                        member.medicalCertificateStatus === "rejected") && (
                        <span
                          title="Липсва или е изтекъл медицински преглед в профила на състезателя"
                          className="rounded bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-medium text-rose-600 dark:text-rose-400"
                        >
                          Мед. преглед!
                        </span>
                      )}
                      {!member.hasTravelDeclaration && (
                        <span
                          title="Липсва декларация за пътуване от родител"
                          className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400"
                        >
                          Декларация!
                        </span>
                      )}
                      {!member.isLicensed && (
                        <span
                          title="Няма отбелязана активна картотека"
                          className="rounded bg-zinc-500/10 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:text-zinc-400"
                        >
                          Без картотека
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {isSigned ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                      <CheckCircle2 className="size-3" />
                      Подписан
                    </span>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      {Boolean(member?.signature) && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isLocked}
                          onClick={() =>
                            handleApplyStoredSignature(
                              id,
                              name,
                              member!.signature!
                            )
                          }
                          className="h-7 px-2 text-[10px] font-semibold text-emerald-700 border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
                          title="Приложи съхранения подпис от профила на състезателя"
                        >
                          <Check className="mr-1 size-3 text-emerald-600 dark:text-emerald-400" />
                          От профила
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isLocked}
                        onClick={() => setDirectSignMember({ id, name })}
                        className="h-7 px-2 text-[10px] text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                        title="Положи подпис на екрана"
                      >
                        <XCircle className="mr-1 size-3 text-zinc-400" />
                        Подпиши
                      </Button>
                    </div>
                  )}
                </div>
              </BentoCard>
            );
          })
        )}
      </div>

      {!isLocked && activeDialog === "signatures" && (
        <TripAthletesSignaturesDialog
          open={true}
          onOpenChange={(open) => {
            if (!open) closeDialog();
          }}
          trip={trip}
          membersDict={membersDict}
          onRefresh={refreshData}
          onOpenDirectSign={(_tripId, memberId, memberName) => {
            closeDialog();
            setDirectSignMember({ id: memberId, name: memberName });
          }}
        />
      )}

      {!isLocked && directSignMember && (
        <SignaturePadDialog
          open={Boolean(directSignMember)}
          onOpenChange={(open) => {
            if (!open) setDirectSignMember(null);
          }}
          title={`Електронен подпис: ${directSignMember.name}`}
          onSave={handleSaveAthleteSignature}
        />
      )}
    </div>
  );
}
