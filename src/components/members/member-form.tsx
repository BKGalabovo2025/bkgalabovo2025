"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, Save, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { FieldErrors, useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { useAppStore } from "@/store/use-app-store";
import { Member } from "@/types/member.types";

import { MemberFormSchema, MemberFormValues } from "./member-form-types";
import { MemberFormStep1 } from "./MemberFormStep1";
import { MemberFormStep2 } from "./MemberFormStep2";
import { MemberFormStep3 } from "./MemberFormStep3";

interface MemberFormProps {
  onSave: (data: MemberFormValues) => Promise<void>;
  onClose: () => void;
  initialData?: Partial<Member>;
}

const formatLocalDate = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const ensureDateString = (val: unknown): string | undefined => {
  if (!val) return undefined;
  if (typeof val === "string") return val.split("T")[0];
  if (typeof (val as { toDate?: () => Date })?.toDate === "function") {
    return formatLocalDate((val as { toDate: () => Date }).toDate());
  }
  if (val instanceof Date) return formatLocalDate(val);
  return String(val);
};

const STEP_1_FIELDS = new Set([
  "firstName",
  "lastName",
  "middleName",
  "gender",
  "dateOfBirth",
  "registrationDate",
  "egn",
  "birthPlace",
  "avatarUrl",
  "showOnPublicTeam",
  "isClubMember",
  "isRecoveryMember",
  "isGuest",
  "isCoach",
  "siteId",
  "memberType",
]);

const STEP_2_FIELDS = new Set([
  "phone",
  "email",
  "address",
  "parentName",
  "parentPhone",
  "parentEmail",
  "hasEmergencyContact",
  "emergencyContactRole",
  "emergencyContactName",
  "emergencyContactPhone",
]);

export const MemberForm = ({
  onSave,
  onClose,
  initialData,
}: MemberFormProps) => {
  const [step, setStep] = useState(1);
  const { activeBranch } = useAppStore();

  const safeInitialData = { ...initialData } as Record<string, unknown>;

  if (safeInitialData.dateOfBirth) {
    safeInitialData.dateOfBirth = ensureDateString(safeInitialData.dateOfBirth);
  }
  if (safeInitialData.registrationDate) {
    safeInitialData.registrationDate = ensureDateString(
      safeInitialData.registrationDate
    );
  }
  if (safeInitialData.siteId === "Зала Гълъбово") {
    safeInitialData.siteId = "bkgalabovo";
  }

  const form = useForm<MemberFormValues>({
    resolver: zodResolver(MemberFormSchema),
    defaultValues: {
      siteId: activeBranch,
      firstName: "",
      middleName: "",
      lastName: "",
      educationInstitution: "",
      dateOfBirth: undefined,
      registrationDate: undefined,
      gender: "male",
      phone: "",
      email: "",
      address: "",
      hasEmergencyContact: Boolean(
        safeInitialData.hasEmergencyContact ||
        safeInitialData.emergencyContactName ||
        safeInitialData.emergencyContactPhone ||
        safeInitialData.emergencyContactRole
      ),
      emergencyContactRole:
        (safeInitialData.emergencyContactRole as string) || "mother",
      emergencyContactName:
        (safeInitialData.emergencyContactName as string) || "",
      emergencyContactPhone:
        (safeInitialData.emergencyContactPhone as string) || "",
      apparelSize: "",
      status: "active",
      notes: "",
      healthConditionNotes: "",
      avatarUrl: "",
      showOnPublicTeam: false,
      familyId: undefined,
      skillLevel: undefined,
      parentName: (safeInitialData.parentName as string) || "",
      parentPhone: (safeInitialData.parentPhone as string) || "",
      parentEmail: (safeInitialData.parentEmail as string) || "",
      fatherName: (safeInitialData.fatherName as string) || "",
      fatherPhone: (safeInitialData.fatherPhone as string) || "",
      fatherEGN: (safeInitialData.fatherEGN as string) || "",
      fatherCity: (safeInitialData.fatherCity as string) || "",
      motherName: (safeInitialData.motherName as string) || "",
      motherPhone: (safeInitialData.motherPhone as string) || "",
      motherEGN: (safeInitialData.motherEGN as string) || "",
      motherCity: (safeInitialData.motherCity as string) || "",
      hasSignedDeclaration: false,
      hasMedicalCertificate: false,
      isLicensed: false,
      isNationalTeamAthlete: false,
      nationalTeamYear: "",
      enteredSportsSchool: false,
      sportsSchoolYear: "",
      isClubMember:
        (safeInitialData.isClubMember as boolean | undefined) ??
        safeInitialData.memberType === "regular",
      isRecoveryMember:
        (safeInitialData.isRecoveryMember as boolean | undefined) ??
        (safeInitialData.memberType === "recovery" ||
          activeBranch === "recoveryzone"),
      isGuest:
        (safeInitialData.isGuest as boolean | undefined) ??
        safeInitialData.memberType === "guest",
      memberType: activeBranch === "recoveryzone" ? "recovery" : "regular",
      ...safeInitialData,
    },
  });

  const {
    formState: { isSubmitting },
    trigger,
    watch,
    reset,
  } = form;
  const submitLockRef = useRef(false);

  // Re-sync form if initialData loads asynchronously
  useEffect(() => {
    if (initialData && Object.keys(initialData).length > 0) {
      const formatted = { ...initialData } as Record<string, unknown>;
      if (formatted.dateOfBirth) {
        formatted.dateOfBirth = ensureDateString(formatted.dateOfBirth);
      }
      if (formatted.registrationDate) {
        formatted.registrationDate = ensureDateString(
          formatted.registrationDate
        );
      }
      if (formatted.siteId === "Зала Гълъбово") {
        formatted.siteId = "bkgalabovo";
      }
      reset((prev) => ({
        ...prev,
        ...formatted,
        isClubMember:
          (formatted.isClubMember as boolean | undefined) ??
          formatted.memberType === "regular",
        isRecoveryMember:
          (formatted.isRecoveryMember as boolean | undefined) ??
          (formatted.memberType === "recovery" ||
            activeBranch === "recoveryzone"),
        isGuest:
          (formatted.isGuest as boolean | undefined) ??
          formatted.memberType === "guest",
      }));
    }
  }, [initialData, reset, activeBranch]);

  const isClubMember = watch("isClubMember");
  const isRecoveryMember = watch("isRecoveryMember");
  const isGuest = watch("isGuest");
  const isCoach = watch("isCoach");
  const isRecoveryBranch = activeBranch === "recoveryzone";

  const isGuestOnly = isGuest && !isClubMember && !isRecoveryMember && !isCoach;

  // Calculate total steps
  const totalSteps = isGuestOnly ? 2 : 3;

  const handleNextStep = async () => {
    let isValid = false;

    if (step === 1) {
      isValid = await trigger([
        "firstName",
        "middleName",
        "lastName",
        "dateOfBirth",
        "gender",
      ]);
    } else if (step === 2) {
      const hasEmergency = form.getValues("hasEmergencyContact");
      if (hasEmergency) {
        const contactName = (
          form.getValues("emergencyContactName") || ""
        ).trim();
        const contactPhone = (
          form.getValues("emergencyContactPhone") || ""
        ).trim();
        let emergencyHasError = false;

        if (!contactName) {
          form.setError("emergencyContactName", {
            type: "manual",
            message: "Моля, въведете име на контакт.",
          });
          emergencyHasError = true;
        } else {
          form.clearErrors("emergencyContactName");
        }

        if (!contactPhone) {
          form.setError("emergencyContactPhone", {
            type: "manual",
            message: "Моля, въведете телефон на контакт.",
          });
          emergencyHasError = true;
        } else {
          form.clearErrors("emergencyContactPhone");
        }

        if (emergencyHasError) {
          return;
        }
      } else {
        form.clearErrors(["emergencyContactName", "emergencyContactPhone"]);
      }

      isValid = await trigger([
        "phone",
        "email",
        "address",
        "parentName",
        "parentPhone",
        "parentEmail",
      ]);
    }

    if (isValid) {
      setStep((prev) => prev + 1);
    }
  };

  const handlePrevStep = () => {
    setStep((prev) => prev - 1);
  };

  const onSubmit = async (data: MemberFormValues) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    try {
      // If emergency contact is not checked, clear its values
      if (!data.hasEmergencyContact) {
        data.emergencyContactName = "";
        data.emergencyContactPhone = "";
        data.emergencyContactRole = null;
      }

      // Determine primary memberType for backward compatibility
      if (data.isClubMember) {
        data.memberType = "regular";
      } else if (data.isRecoveryMember) {
        data.memberType = "recovery";
      } else if (data.isGuest) {
        data.memberType = "guest";
      }

      await onSave(data);
    } finally {
      submitLockRef.current = false;
    }
  };

  const onInvalid = (errors: FieldErrors<MemberFormValues>) => {
    const firstErrorKey = Object.keys(errors)[0];
    if (!firstErrorKey) return;
    if (STEP_1_FIELDS.has(firstErrorKey)) {
      setStep(1);
    } else if (STEP_2_FIELDS.has(firstErrorKey)) {
      setStep(2);
    } else {
      setStep(Math.min(3, totalSteps));
    }
  };

  return (
    <Form {...form}>
      <form
        aria-label="member-form"
        onSubmit={form.handleSubmit(onSubmit, onInvalid)}
        className="flex h-full flex-col"
      >
        {/* STEP PROGRESS BAR */}
        <div className="mb-8 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-900">
          <div
            className="h-full bg-zinc-950 transition-all duration-300 dark:bg-zinc-50"
            // eslint-disable-next-line react/forbid-dom-props
            style={{ width: `${(step / totalSteps) * 100}%` }}
          />
        </div>

        <div className="min-h-100 flex-1 space-y-6 sm:space-y-8">
          <MemberFormStep1
            form={form}
            isActive={step === 1}
            isRecoveryBranch={isRecoveryBranch}
          />
          <MemberFormStep2 form={form} isActive={step === 2} />
          <MemberFormStep3 form={form} isActive={step === 3} />
        </div>

        {/* НАВИГАЦИОННИ БУТОНИ */}
        <div className="mt-6 flex items-center justify-between border-t border-zinc-100 pt-6 dark:border-zinc-900">
          <div>
            {step > 1 ? (
              <Button
                type="button"
                variant="outline"
                onClick={handlePrevStep}
                disabled={isSubmitting}
                className="flex h-11 items-center gap-2 rounded-xl border-zinc-200 dark:border-zinc-800 px-6 text-[10px] font-medium tracking-[0.2em] text-zinc-500 dark:text-zinc-400 uppercase hover:bg-zinc-50 dark:hover:bg-zinc-900 sm:h-12 sm:text-[11px]"
              >
                <ArrowLeft className="size-4" strokeWidth={1.5} /> Назад
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isSubmitting}
                className="flex h-11 items-center gap-2 rounded-xl border-zinc-200 dark:border-zinc-800 px-6 text-[10px] font-medium tracking-[0.2em] text-zinc-500 dark:text-zinc-400 uppercase hover:bg-zinc-50 dark:hover:bg-zinc-900 sm:h-12 sm:text-[11px]"
              >
                <X className="size-4" strokeWidth={1.5} /> Отказ
              </Button>
            )}
          </div>

          <div>
            {step < totalSteps ? (
              <Button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  handleNextStep();
                }}
                disabled={isSubmitting}
                className="flex h-11 items-center gap-2 rounded-xl bg-zinc-950 dark:bg-zinc-100 px-8 text-[10px] font-medium tracking-[0.2em] text-white dark:text-zinc-950 uppercase hover:bg-zinc-900 dark:hover:bg-zinc-200 sm:h-12 sm:text-[11px]"
              >
                Напред <ArrowRight className="size-4" strokeWidth={1.5} />
              </Button>
            ) : (
              <Button
                type="submit"
                disabled={isSubmitting}
                className="flex h-11 items-center gap-2 rounded-xl bg-emerald-500 px-8 text-[10px] font-medium tracking-[0.2em] text-white uppercase hover:bg-emerald-600 sm:h-12 sm:text-[11px]"
              >
                <Save className="size-4" strokeWidth={1.5} />{" "}
                {initialData && Object.keys(initialData).length > 0
                  ? "Запазване"
                  : "Създаване"}
              </Button>
            )}
          </div>
        </div>
      </form>
    </Form>
  );
};
