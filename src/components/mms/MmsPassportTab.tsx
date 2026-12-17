"use client";

import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Globe,
  Landmark,
  Plus,
  Save,
  Trash2,
  UserCheck,
  Wallet,
} from "lucide-react";
import React, { useState } from "react";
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
import { saveMmsPassportAction } from "@/lib/actions/mms";
import { toBgn } from "@/lib/mms-export";
import type {
  MmsClubPassport,
  MmsCoachRecord,
  MmsFacilityContract,
  MmsPreviousFundingRow,
} from "@/types/mms.types";

interface MmsPassportTabProps {
  siteId: string;
  passport: MmsClubPassport;
  onPassportSaved: (updated: MmsClubPassport) => void;
}

export function MmsPassportTab({
  siteId,
  passport,
  onPassportSaved,
}: MmsPassportTabProps) {
  const [form, setForm] = useState<MmsClubPassport>(passport);
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await saveMmsPassportAction(siteId, form);
      if (res.success && res.passport) {
        onPassportSaved(res.passport);
        toast.success("Паспортът на клуба за ММС е запазен успешно.");
      } else {
        toast.error(res.error || "Грешка при запис на Паспорта.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const addCoach = () => {
    const next: MmsCoachRecord = {
      id: `coach_${Date.now()}`,
      name: "",
      role: "Треньор",
      zfvsRegNumber: "",
      qualification: "",
      ageGroups: "",
      contractType: "граждански",
      contractNumber: "",
      contractDate: "",
      monthlyGrossEur: 0,
      months: 12,
    };
    setForm((prev) => ({ ...prev, coaches: [...prev.coaches, next] }));
  };

  const updateCoach = (id: string, patch: Partial<MmsCoachRecord>) => {
    setForm((prev) => ({
      ...prev,
      coaches: prev.coaches.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const removeCoach = (id: string) => {
    setForm((prev) => ({
      ...prev,
      coaches: prev.coaches.filter((c) => c.id !== id),
    }));
  };

  const addFacilityContract = (isAnnex = false) => {
    const next: MmsFacilityContract = {
      id: `fac_${Date.now()}`,
      facilityName: "Спортна зала „Енергетик“",
      location: "гр. Гълъбово",
      ownership: "Общинска",
      contractNumber: "",
      contractDate: "",
      validFrom: "",
      validTo: "",
      landlord: "Община Гълъбово",
      isAnnex,
    };
    setForm((prev) => ({
      ...prev,
      facilityContracts: [...prev.facilityContracts, next],
    }));
  };

  const updateFacility = (id: string, patch: Partial<MmsFacilityContract>) => {
    setForm((prev) => ({
      ...prev,
      facilityContracts: prev.facilityContracts.map((f) =>
        f.id === id ? { ...f, ...patch } : f
      ),
    }));
  };

  const removeFacility = (id: string) => {
    setForm((prev) => ({
      ...prev,
      facilityContracts: prev.facilityContracts.filter((f) => f.id !== id),
    }));
  };

  const addFundingYear = () => {
    const maxYear = form.previousFunding.reduce(
      (max, r) => Math.max(max, r.year),
      2023
    );
    const next: MmsPreviousFundingRow = {
      id: `fund_${Date.now()}`,
      year: maxYear + 1,
      mmsAmountEur: 0,
      municipalityAmountEur: 0,
      federationAmountEur: 0,
      sponsorsAmountEur: 0,
      isManual: true,
    };
    setForm((prev) => ({
      ...prev,
      previousFunding: [...prev.previousFunding, next],
    }));
  };

  const updateFunding = (id: string, patch: Partial<MmsPreviousFundingRow>) => {
    setForm((prev) => ({
      ...prev,
      previousFunding: prev.previousFunding.map((r) =>
        r.id === id ? { ...r, ...patch } : r
      ),
    }));
  };

  const removeFunding = (id: string) => {
    setForm((prev) => ({
      ...prev,
      previousFunding: prev.previousFunding.filter((r) => r.id !== id),
    }));
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
            Паспорт на клуба за ММС и предходно финансиране
          </h2>
          <p className="text-xs text-zinc-500">
            Тези данни се помнят постоянно и се използват автоматично при всяко
            кандидатстване и отчитане.
          </p>
        </div>
        <Button
          onClick={handleSave}
          disabled={isSaving}
          className="gap-2 bg-indigo-600 text-white hover:bg-indigo-700"
        >
          <Save className="size-4" />
          {isSaving ? "Записване..." : "Запази Паспорта"}
        </Button>
      </div>

      {/* 1. Основни регистрационни и банкови данни */}
      <BentoCard className="rounded-2xl border border-zinc-200/80 p-5 dark:border-zinc-800">
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
          <Landmark className="size-4 text-indigo-600" />
          Идентификация, ръководство и банкова сметка
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="mms-club-name" className="text-xs">
              Наименование на спортния клуб
            </Label>
            <Input
              id="mms-club-name"
              name="clubName"
              value={form.clubName}
              onChange={(e) => setForm({ ...form, clubName: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="mms-eik" className="text-xs">
              ЕИК
            </Label>
            <Input
              id="mms-eik"
              name="eik"
              value={form.eik}
              onChange={(e) => setForm({ ...form, eik: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="mms-zfvs" className="text-xs">
              Рег. № по чл. 9, ал. 1, т. 1 ЗФВС
            </Label>
            <Input
              id="mms-zfvs"
              name="zfvsRegNumber"
              value={form.zfvsRegNumber}
              onChange={(e) =>
                setForm({ ...form, zfvsRegNumber: e.target.value })
              }
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="mms-address" className="text-xs">
              Адрес за кореспонденция
            </Label>
            <Input
              id="mms-address"
              name="address"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="mms-sport" className="text-xs">
              Спорт / Федерация
            </Label>
            <Input
              id="mms-sport"
              name="sport"
              value={`${form.sport} / ${form.federation}`}
              onChange={(e) => {
                const [s, f] = e.target.value.split("/").map((x) => x.trim());
                setForm({
                  ...form,
                  sport: s || form.sport,
                  federation: f ?? form.federation,
                });
              }}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="mms-rep-name" className="text-xs">
              Представляващ (име и длъжност)
            </Label>
            <Input
              id="mms-rep-name"
              name="representativeName"
              value={form.representativeName}
              onChange={(e) =>
                setForm({ ...form, representativeName: e.target.value })
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="mms-rep-contact" className="text-xs">
              Телефон / Имейл (представляващ)
            </Label>
            <Input
              id="mms-rep-contact"
              name="representativeContact"
              value={`${form.representativePhone} · ${form.representativeEmail}`}
              onChange={(e) => {
                const [p, em] = e.target.value.split("·").map((x) => x.trim());
                setForm({
                  ...form,
                  representativePhone: p || "",
                  representativeEmail: em || "",
                });
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="mms-coord" className="text-xs">
              Координатор на проекта
            </Label>
            <Input
              id="mms-coord"
              name="coordinatorName"
              value={`${form.coordinatorName} (${form.coordinatorPhone})`}
              onChange={(e) =>
                setForm({ ...form, coordinatorName: e.target.value })
              }
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="mms-bank" className="text-xs">
              Банка
            </Label>
            <Input
              id="mms-bank"
              name="bankName"
              value={form.bankName}
              onChange={(e) => setForm({ ...form, bankName: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="mms-iban" className="text-xs">
              IBAN
            </Label>
            <Input
              id="mms-iban"
              name="iban"
              value={form.iban}
              onChange={(e) => setForm({ ...form, iban: e.target.value })}
              className="font-mono"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="mms-bic" className="text-xs">
              BIC
            </Label>
            <Input
              id="mms-bic"
              name="bic"
              value={form.bic}
              onChange={(e) => setForm({ ...form, bic: e.target.value })}
              className="font-mono"
            />
          </div>
        </div>
      </BentoCard>

      {/* 2. Треньорски кадри и Рег. № по ЗФВС */}
      <BentoCard className="rounded-2xl border border-zinc-200/80 p-5 dark:border-zinc-800">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            <UserCheck className="size-4 text-emerald-600" />
            Треньорски кадри (Рег. № ЗФВС чл. 9, ал. 1, т. 4 и договори)
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={addCoach}
            className="gap-1.5"
          >
            <Plus className="size-3.5" /> Добави треньор / дл. лице
          </Button>
        </div>

        {form.coaches.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-200 p-4 text-center text-xs text-zinc-500 dark:border-zinc-800">
            Няма въведени треньори. Натиснете „Добави треньор / дл. лице“, за да
            въведете Рег. № по ЗФВС и данните на договора (системата ще ги
            помни).
          </p>
        ) : (
          <div className="space-y-3">
            {form.coaches.map((c) => (
              <div
                key={c.id}
                className="grid grid-cols-1 gap-3 rounded-xl border border-zinc-200/70 bg-zinc-50/40 p-3 sm:grid-cols-2 lg:grid-cols-5 dark:border-zinc-800 dark:bg-zinc-900/30"
              >
                <div className="space-y-1">
                  <Label className="text-[11px]">Име и фамилия</Label>
                  <Input
                    value={c.name}
                    onChange={(e) =>
                      updateCoach(c.id, { name: e.target.value })
                    }
                    placeholder="Мира Петрова Георгиева"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Рег. № ЗФВС (чл. 9)</Label>
                  <Input
                    value={c.zfvsRegNumber}
                    onChange={(e) =>
                      updateCoach(c.id, { zfvsRegNumber: e.target.value })
                    }
                    placeholder="напр. 12345"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Вид и № договор</Label>
                  <div className="flex gap-1.5">
                    <Select
                      value={c.contractType}
                      onValueChange={(v) =>
                        updateCoach(c.id, {
                          contractType: v as "трудов" | "граждански",
                        })
                      }
                    >
                      <SelectTrigger className="h-9 w-28 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="трудов">Трудов</SelectItem>
                        <SelectItem value="граждански">Граждански</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      value={c.contractNumber}
                      onChange={(e) =>
                        updateCoach(c.id, { contractNumber: e.target.value })
                      }
                      placeholder="№"
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Дата договор / Квалиф.</Label>
                  <div className="flex gap-1.5">
                    <Input
                      type="date"
                      value={c.contractDate}
                      onChange={(e) =>
                        updateCoach(c.id, { contractDate: e.target.value })
                      }
                      className="h-9 text-xs"
                    />
                    <Input
                      value={c.qualification}
                      onChange={(e) =>
                        updateCoach(c.id, { qualification: e.target.value })
                      }
                      placeholder="НСА"
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
                <div className="flex items-end gap-2">
                  <div className="flex-1 space-y-1">
                    <Label className="text-[11px]">Мес. EUR × мес.</Label>
                    <div className="flex gap-1">
                      <Input
                        type="number"
                        value={c.monthlyGrossEur}
                        onChange={(e) =>
                          updateCoach(c.id, {
                            monthlyGrossEur: Number(e.target.value || 0),
                          })
                        }
                        className="h-9 text-xs"
                      />
                      <Input
                        type="number"
                        value={c.months}
                        onChange={(e) =>
                          updateCoach(c.id, {
                            months: Number(e.target.value || 0),
                          })
                        }
                        className="h-9 w-16 text-xs"
                      />
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => removeCoach(c.id)}
                    className="size-9 text-rose-600"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </BentoCard>

      {/* 3. Договори и анекси за спортна база */}
      <BentoCard className="rounded-2xl border border-zinc-200/80 p-5 dark:border-zinc-800">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            <Building2 className="size-4 text-amber-600" />
            Договори и анекси за спортна база (следене на срок)
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => addFacilityContract(false)}
              className="gap-1.5"
            >
              <Plus className="size-3.5" /> Нов договор
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => addFacilityContract(true)}
              className="gap-1.5"
            >
              <Plus className="size-3.5" /> Добави анекс
            </Button>
          </div>
        </div>

        <div className="space-y-3">
          {form.facilityContracts.map((fac) => {
            const isExpired = Boolean(fac.validTo && fac.validTo < todayIso);
            return (
              <div
                key={fac.id}
                className="rounded-xl border border-zinc-200/70 bg-zinc-50/40 p-3 dark:border-zinc-800 dark:bg-zinc-900/30"
              >
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Badge variant={fac.isAnnex ? "secondary" : "outline"}>
                      {fac.isAnnex ? "Анекс" : "Основен договор"}
                    </Badge>
                    {fac.validTo ? (
                      isExpired ? (
                        <Badge className="gap-1 bg-rose-100 text-rose-800">
                          <AlertTriangle className="size-3" /> Изтекъл (
                          {fac.validTo})
                        </Badge>
                      ) : (
                        <Badge className="gap-1 bg-emerald-100 text-emerald-800">
                          <CheckCircle2 className="size-3" /> Валиден до{" "}
                          {fac.validTo}
                        </Badge>
                      )
                    ) : (
                      <Badge variant="outline" className="text-amber-600">
                        Въведете срок на договора
                      </Badge>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => removeFacility(fac.id)}
                    className="size-7 text-rose-600"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
                  <div className="space-y-1 lg:col-span-2">
                    <Label className="text-[11px]">Спортна база</Label>
                    <Input
                      value={fac.facilityName}
                      onChange={(e) =>
                        updateFacility(fac.id, { facilityName: e.target.value })
                      }
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">№ договор / анекс</Label>
                    <Input
                      value={fac.contractNumber}
                      onChange={(e) =>
                        updateFacility(fac.id, {
                          contractNumber: e.target.value,
                        })
                      }
                      placeholder="№ ..."
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Дата сключване</Label>
                    <Input
                      type="date"
                      value={fac.contractDate}
                      onChange={(e) =>
                        updateFacility(fac.id, { contractDate: e.target.value })
                      }
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Валиден от</Label>
                    <Input
                      type="date"
                      value={fac.validFrom}
                      onChange={(e) =>
                        updateFacility(fac.id, { validFrom: e.target.value })
                      }
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Валиден до</Label>
                    <Input
                      type="date"
                      value={fac.validTo}
                      onChange={(e) =>
                        updateFacility(fac.id, { validTo: e.target.value })
                      }
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </BentoCard>

      {/* 4. Предходно финансиране (Таблица № 9) */}
      <BentoCard className="rounded-2xl border border-zinc-200/80 p-5 dark:border-zinc-800">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            <Wallet className="size-4 text-indigo-600" />
            Предходно финансиране (за Таблица № 9 при Кандидатстване)
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={addFundingYear}
            className="gap-1.5"
          >
            <Plus className="size-3.5" /> Добави година
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-50 text-[11px] font-semibold uppercase text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300">
              <tr>
                <th className="px-3 py-2">Година</th>
                <th className="px-3 py-2">ММС (EUR)</th>
                <th className="px-3 py-2">Община (EUR)</th>
                <th className="px-3 py-2">БФ Бадминтон (EUR)</th>
                <th className="px-3 py-2">Спонсори / др. (EUR)</th>
                <th className="px-3 py-2 text-right">Общо EUR (BGN)</th>
                <th className="px-3 py-2 text-right">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {form.previousFunding.map((row) => {
                const total =
                  Number(row.mmsAmountEur || 0) +
                  Number(row.municipalityAmountEur || 0) +
                  Number(row.federationAmountEur || 0) +
                  Number(row.sponsorsAmountEur || 0);
                return (
                  <tr key={row.id}>
                    <td className="px-3 py-2">
                      <Input
                        type="number"
                        value={row.year}
                        onChange={(e) =>
                          updateFunding(row.id, {
                            year: Number(e.target.value || 2025),
                          })
                        }
                        className="h-8 w-20 text-xs font-semibold"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        type="number"
                        step="0.01"
                        value={row.mmsAmountEur}
                        onChange={(e) =>
                          updateFunding(row.id, {
                            mmsAmountEur: Number(e.target.value || 0),
                          })
                        }
                        className="h-8 w-28 text-xs"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        type="number"
                        step="0.01"
                        value={row.municipalityAmountEur}
                        onChange={(e) =>
                          updateFunding(row.id, {
                            municipalityAmountEur: Number(e.target.value || 0),
                          })
                        }
                        className="h-8 w-28 text-xs"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        type="number"
                        step="0.01"
                        value={row.federationAmountEur}
                        onChange={(e) =>
                          updateFunding(row.id, {
                            federationAmountEur: Number(e.target.value || 0),
                          })
                        }
                        className="h-8 w-28 text-xs"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        type="number"
                        step="0.01"
                        value={row.sponsorsAmountEur}
                        onChange={(e) =>
                          updateFunding(row.id, {
                            sponsorsAmountEur: Number(e.target.value || 0),
                          })
                        }
                        className="h-8 w-28 text-xs"
                      />
                    </td>
                    <td className="px-3 py-2 text-right font-semibold">
                      {total.toFixed(2)} €{" "}
                      <span className="text-[10px] font-normal text-zinc-500">
                        ({toBgn(total).toFixed(2)} лв.)
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => removeFunding(row.id)}
                        className="size-7 text-rose-600"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </BentoCard>

      {/* 5. Публичност и комуникационни канали */}
      <BentoCard className="rounded-2xl border border-zinc-200/80 p-5 dark:border-zinc-800">
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
          <Globe className="size-4 text-blue-600" />
          Публичност и комуникационни канали на клуба
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="mms-pub-site" className="text-xs">
              Официален сайт
            </Label>
            <Input
              id="mms-pub-site"
              name="websiteUrl"
              value={form.publicityChannels?.websiteUrl || ""}
              onChange={(e) =>
                setForm({
                  ...form,
                  publicityChannels: {
                    websiteUrl: e.target.value,
                    facebookUrl: form.publicityChannels?.facebookUrl || "",
                    instagramUrl: form.publicityChannels?.instagramUrl || "",
                    youtubeUrl: form.publicityChannels?.youtubeUrl || "",
                    mediaAndEventsNotes:
                      form.publicityChannels?.mediaAndEventsNotes || "",
                  },
                })
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="mms-pub-fb" className="text-xs">
              Facebook страница
            </Label>
            <Input
              id="mms-pub-fb"
              name="facebookUrl"
              value={form.publicityChannels?.facebookUrl || ""}
              onChange={(e) =>
                setForm({
                  ...form,
                  publicityChannels: {
                    websiteUrl: form.publicityChannels?.websiteUrl || "",
                    facebookUrl: e.target.value,
                    instagramUrl: form.publicityChannels?.instagramUrl || "",
                    youtubeUrl: form.publicityChannels?.youtubeUrl || "",
                    mediaAndEventsNotes:
                      form.publicityChannels?.mediaAndEventsNotes || "",
                  },
                })
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="mms-pub-ig" className="text-xs">
              Instagram профил
            </Label>
            <Input
              id="mms-pub-ig"
              name="instagramUrl"
              value={form.publicityChannels?.instagramUrl || ""}
              onChange={(e) =>
                setForm({
                  ...form,
                  publicityChannels: {
                    websiteUrl: form.publicityChannels?.websiteUrl || "",
                    facebookUrl: form.publicityChannels?.facebookUrl || "",
                    instagramUrl: e.target.value,
                    youtubeUrl: form.publicityChannels?.youtubeUrl || "",
                    mediaAndEventsNotes:
                      form.publicityChannels?.mediaAndEventsNotes || "",
                  },
                })
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="mms-pub-yt" className="text-xs">
              YouTube канал
            </Label>
            <Input
              id="mms-pub-yt"
              name="youtubeUrl"
              value={form.publicityChannels?.youtubeUrl || ""}
              onChange={(e) =>
                setForm({
                  ...form,
                  publicityChannels: {
                    websiteUrl: form.publicityChannels?.websiteUrl || "",
                    facebookUrl: form.publicityChannels?.facebookUrl || "",
                    instagramUrl: form.publicityChannels?.instagramUrl || "",
                    youtubeUrl: e.target.value,
                    mediaAndEventsNotes:
                      form.publicityChannels?.mediaAndEventsNotes || "",
                  },
                })
              }
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="mms-pub-notes" className="text-xs">
              Допълнителни публикации / медии / демонстрации (по избор)
            </Label>
            <Textarea
              id="mms-pub-notes"
              name="mediaAndEventsNotes"
              rows={3}
              value={form.publicityChannels?.mediaAndEventsNotes || ""}
              onChange={(e) =>
                setForm({
                  ...form,
                  publicityChannels: {
                    websiteUrl: form.publicityChannels?.websiteUrl || "",
                    facebookUrl: form.publicityChannels?.facebookUrl || "",
                    instagramUrl: form.publicityChannels?.instagramUrl || "",
                    youtubeUrl: form.publicityChannels?.youtubeUrl || "",
                    mediaAndEventsNotes: e.target.value,
                  },
                })
              }
              placeholder="напр. Европейски ден на спорта, партньорства с училища, публикации в местни медии..."
              className="text-xs"
            />
          </div>
        </div>
      </BentoCard>
    </div>
  );
}
