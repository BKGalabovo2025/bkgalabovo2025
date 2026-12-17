"use client";

import {
  BarChart2,
  Building,
  Calendar,
  Contact,
  FileText,
  Home,
  Loader2,
  Mail,
  Phone,
  PhoneCall,
  RefreshCw,
  Stethoscope,
  Trophy,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import React, { useState } from "react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn, formatFullName, getInitials } from "@/lib/utils";
import { evaluateMemberSkillLevel } from "@/services/skill-evaluation-service";
import { Member } from "@/types";

interface MemberPersonalTabProps {
  member: Member;
  familyMembers: Member[];
  ageGroup: string | null;
  formattedBirthDate: string | null;
  formattedRegistrationDate: string | null;
  formatPhoneType: (phoneType: string | null | undefined) => string | null;
}

// ── Pure label helpers (no nested ternaries) ──────────────────────────────────────

function getMemberTypeLabel(member: {
  memberType?: string | null;
  isClubMember?: boolean;
  isRecoveryMember?: boolean;
  isGuest?: boolean;
}): string {
  const roles: string[] = [];
  if (member.isClubMember) roles.push("Клубен член");
  if (member.isRecoveryMember) roles.push("Член на зоната");
  if (member.isGuest) roles.push("Външен / Гост");
  if (roles.length > 0) return roles.join(" + ");
  // Fallback to old memberType
  if (member.memberType === "guest") return "Външен / Гост";
  if (member.memberType === "recovery") return "Клиент Възстановяване";
  return "Клубен член";
}

function getGenderLabel(gender: string | null | undefined): string | null {
  if (gender === "male") return "Мъж";
  if (gender === "female") return "Жена";
  return null;
}

function getSkillLevelLabel(
  skillLevel: string | null | undefined
): string | null {
  if (skillLevel === "beginner") return "Начинаещ";
  if (skillLevel === "intermediate") return "Средно напреднал";
  if (skillLevel === "advanced") return "Напреднал";
  if (skillLevel === "professional") return "Професионалист";
  return null;
}

function getFamilyMemberStatusLabel(status: string | null | undefined): string {
  return status === "active" ? "Активен" : "Неактивен";
}

const InfoRow = ({
  icon: Icon,
  label,
  value,
  isBlock = false,
}: {
  icon: React.ElementType;
  label: string;
  value: React.ReactNode | string | null | undefined;
  isBlock?: boolean;
}) => {
  if (value === null || value === undefined || value === "") return null;

  return (
    <div
      className={cn(
        "flex border-b border-zinc-50 dark:border-zinc-800/60 py-4 last:border-0 sm:py-6",
        isBlock
          ? "flex-col items-start gap-3 sm:gap-4"
          : "flex-col items-start justify-between gap-2 sm:flex-row sm:items-center sm:gap-4"
      )}
    >
      <div className="flex items-center gap-4">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-zinc-50 dark:bg-zinc-900">
          <Icon className="size-3.5 text-zinc-400" strokeWidth={1.5} />
        </div>
        <span className="tracking-widest2 text-[10px] font-medium text-zinc-400 uppercase">
          {label}
        </span>
      </div>
      {!isBlock ? (
        <span className="w-full pl-12 text-sm font-light text-zinc-900 dark:text-zinc-100 sm:w-auto sm:pl-0 sm:text-right">
          {value}
        </span>
      ) : (
        <span className="max-w-xl pl-12 text-sm leading-relaxed font-light text-zinc-400">
          {value}
        </span>
      )}
    </div>
  );
};

export const MemberPersonalTab = ({
  member,
  familyMembers,
  ageGroup,
  formattedBirthDate,
  formattedRegistrationDate,
  formatPhoneType,
}: MemberPersonalTabProps) => {
  const router = useRouter();
  const [isCalculating, setIsCalculating] = useState(false);

  const handleCalculateSkill = async () => {
    setIsCalculating(true);
    try {
      await evaluateMemberSkillLevel(member.id);
      router.refresh();
    } catch (e) {
      console.error(e);
    } finally {
      setIsCalculating(false);
    }
  };

  return (
    <div className="rounded-3xl border border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 sm:rounded-4xl sm:p-8 lg:rounded-5xl lg:p-10">
      <div className="grid grid-cols-1 gap-x-16 gap-y-2 md:grid-cols-2">
        <InfoRow
          icon={Contact}
          label="Тип клиент"
          value={getMemberTypeLabel(member)}
        />
        <InfoRow icon={Mail} label="Имейл" value={member.email} />
        <InfoRow icon={Phone} label="Телефон" value={member.phone} />
        <InfoRow
          icon={PhoneCall}
          label="Тип на телефона"
          value={formatPhoneType(member.phoneType)}
        />
        <InfoRow
          icon={Phone}
          label="Спешен контакт"
          value={
            member.emergencyContactName
              ? `${member.emergencyContactName}${
                  member.emergencyContactRole === "mother"
                    ? " (Майка)"
                    : member.emergencyContactRole === "father"
                      ? " (Баща)"
                      : member.emergencyContactRole
                        ? ` (${member.emergencyContactRole})`
                        : ""
                }${member.emergencyContactPhone ? ` (${member.emergencyContactPhone})` : ""}`
              : null
          }
        />
        <InfoRow
          icon={Calendar}
          label="Дата на раждане"
          value={formattedBirthDate}
        />
        <InfoRow
          icon={BarChart2}
          label="Възрастова група"
          value={member.ageGroup || ageGroup}
        />
        <InfoRow
          icon={Users}
          label="Пол"
          value={getGenderLabel(member.gender)}
        />
        <InfoRow
          icon={Trophy}
          label="Ниво на умения"
          value={
            <div className="flex items-center gap-2">
              <span>{getSkillLevelLabel(member.skillLevel)}</span>
              {member.skillLevel ? (
                <span
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                    member.isSkillLevelAutoCalculated
                      ? "border-green-200 dark:border-green-900/50 bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-300"
                      : "border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400"
                  )}
                >
                  {member.isSkillLevelAutoCalculated
                    ? `Автоматично (${member.skillLevelPoints || 0} т.)`
                    : "Ръчно"}
                </span>
              ) : null}
              {!member.isSkillLevelAutoCalculated && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-6 rounded-full px-2 text-[10px]"
                  onClick={handleCalculateSkill}
                  disabled={isCalculating}
                >
                  {isCalculating ? (
                    <Loader2 className="mr-1 size-3 animate-spin" />
                  ) : (
                    <RefreshCw className="mr-1 size-3" />
                  )}
                  Изчисли
                </Button>
              )}
            </div>
          }
        />
        <div className="md:col-span-2">
          <div className="my-6 h-px bg-zinc-50 dark:bg-zinc-800/60" />
        </div>
        <InfoRow
          icon={Calendar}
          label="Регистрация"
          value={formattedRegistrationDate}
        />
        <InfoRow
          icon={Building}
          label="Училище"
          value={member.educationInstitution}
        />
        <InfoRow icon={Users} label="Екипировка" value={member.apparelSize} />
        {member.isNationalTeamAthlete && (
          <InfoRow
            icon={Trophy}
            label="Национален състезател"
            value={
              member.nationalTeamYear ? `Да (${member.nationalTeamYear})` : "Да"
            }
          />
        )}
        {member.enteredSportsSchool && (
          <InfoRow
            icon={Building}
            label="Спортно училище"
            value={
              member.sportsSchoolYear
                ? `Постъпил (${member.sportsSchoolYear})`
                : "Постъпил"
            }
          />
        )}
        <InfoRow icon={Home} label="Адрес" value={member.address} />
        {member.egn && (
          <InfoRow
            icon={Contact}
            label="ЕГН"
            value={
              <span className="font-mono text-xs font-semibold tracking-wider text-slate-800 dark:text-slate-200">
                {member.egn}
              </span>
            }
          />
        )}
        {member.birthPlace && (
          <InfoRow
            icon={Home}
            label="Месторождение"
            value={member.birthPlace}
          />
        )}
        {(() => {
          const displayParentName =
            member.parentName || member.motherName || member.fatherName;
          const displayParentPhone =
            member.parentPhone || member.motherPhone || member.fatherPhone;
          if (!displayParentName && !displayParentPhone) return null;
          return (
            <InfoRow
              icon={Users}
              label="Родител / Настойник"
              value={`${displayParentName || ""}${displayParentPhone ? ` (${displayParentPhone})` : ""}`.trim()}
            />
          );
        })()}
        {member.parentEmail && (
          <InfoRow
            icon={Mail}
            label="Имейл на родител"
            value={member.parentEmail}
          />
        )}

        {member.healthConditionNotes && (
          <div className="mt-4 md:col-span-2">
            <InfoRow
              icon={Stethoscope}
              label="Здравно състояние / Травми"
              value={member.healthConditionNotes}
              isBlock={true}
            />
          </div>
        )}

        <div className="md:col-span-2">
          <InfoRow
            icon={FileText}
            label="Бележки"
            value={member.notes}
            isBlock={true}
          />
        </div>
      </div>

      {familyMembers && familyMembers.length > 0 && (
        <div className="mt-16">
          <h3 className="tracking-widest3 mb-8 flex items-center gap-3 text-[11px] font-medium text-zinc-400 uppercase">
            <Users className="size-4" strokeWidth={1.5} />
            Членове на семейството
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {familyMembers.map((familyMember) => (
              <div
                key={familyMember.id}
                className="group flex cursor-pointer items-center gap-4 rounded-2xl border border-zinc-100 dark:border-zinc-800 p-4 transition-all hover:bg-zinc-50 dark:hover:bg-zinc-900"
                onClick={() => router.push(`/members/${familyMember.id}`)}
              >
                <Avatar className="size-12 rounded-xl ring-1 ring-zinc-100 dark:ring-zinc-800">
                  <AvatarImage
                    src={familyMember.avatarUrl ?? undefined}
                    alt={formatFullName(familyMember)}
                  />
                  <AvatarFallback className="bg-zinc-50 dark:bg-zinc-900 text-zinc-400">
                    {getInitials(formatFullName(familyMember))}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {formatFullName(familyMember)}
                  </p>
                  <p className="mt-1 truncate text-[10px] font-light tracking-widest text-zinc-400 uppercase">
                    {getFamilyMemberStatusLabel(familyMember.status)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
