import type {
  SubsidyCapSettings,
  SubsidyExpenseItem,
  SubsidyExternalCategory,
} from "@/types/subsidy.types";

export type SubsidyPointGroupId =
  "4.1" | "4.2" | "4.3" | "4.4" | "4.5" | "4.6" | "4.7";

export interface SubsidyPointOption {
  code: string;
  group: SubsidyPointGroupId;
  groupTitle: string;
  label: string;
  shortLabel: string;
  category: SubsidyExternalCategory;
}

export const SUBSIDY_POINT_GROUPS: Record<SubsidyPointGroupId, string> = {
  "4.1": "4.1. Подготовка и възстановяване",
  "4.2": "4.2. Международен спортен календар (МСК)",
  "4.3": "4.3. Държавен спортен календар (ДСК)",
  "4.4": "4.4. Материално-техническо осигуряване (МТО)",
  "4.5": "4.5. Наеми и консумативи за спортни обекти",
  "4.6": "4.6. Възнаграждения на треньорски кадри и длъжностни лица",
  "4.7": "4.7. Организационни разходи",
};

export const SUBSIDY_POINTS: readonly SubsidyPointOption[] = [
  // 4.1 Подготовка и възстановяване
  {
    code: "4.1.1",
    group: "4.1",
    groupTitle: SUBSIDY_POINT_GROUPS["4.1"],
    shortLabel: "4.1.1. Пансионат (подготовка)",
    label:
      "4.1.1. Пансионат за спортисти, треньорски кадри и длъжностни лица (за периода на подготовката)",
    category: "other",
  },
  {
    code: "4.1.2",
    group: "4.1",
    groupTitle: SUBSIDY_POINT_GROUPS["4.1"],
    shortLabel: "4.1.2. Транспортни разходи (подготовка)",
    label:
      "4.1.2. Транспортни разходи за спортистите, треньорските кадри и длъжностните лица (за периода на подготовката)",
    category: "other",
  },
  {
    code: "4.1.3",
    group: "4.1",
    groupTitle: SUBSIDY_POINT_GROUPS["4.1"],
    shortLabel: "4.1.3. Транспорт уреди и пособия (подготовка)",
    label:
      "4.1.3. Транспортни разходи спортни уреди и пособия (за периода на подготовката)",
    category: "other",
  },
  {
    code: "4.1.4",
    group: "4.1",
    groupTitle: SUBSIDY_POINT_GROUPS["4.1"],
    shortLabel: "4.1.4. Мед. застраховки (лагери чужбина)",
    label: "4.1.4. Медицински застраховки за тренировъчни лагери в чужбина",
    category: "other",
  },
  {
    code: "4.1.5",
    group: "4.1",
    groupTitle: SUBSIDY_POINT_GROUPS["4.1"],
    shortLabel: "4.1.5. Наеми и консумативи (подготовка)",
    label:
      "4.1.5. Наеми и консумативи на спортни обекти и съоръжения за периода на подготовката",
    category: "rent",
  },
  {
    // eslint-disable-next-line sonarjs/no-hardcoded-ip
    code: "4.1.6.1",
    group: "4.1",
    groupTitle: SUBSIDY_POINT_GROUPS["4.1"],
    shortLabel: "4.1.6.1. Медикаменти и добавки (до 10%)",
    label:
      "4.1.6.1. Медикаменти, хранителни добавки и средства за възстановяване (извън WADA списъка, до 10%)",
    category: "other",
  },
  {
    // eslint-disable-next-line sonarjs/no-hardcoded-ip
    code: "4.1.6.2",
    group: "4.1",
    groupTitle: SUBSIDY_POINT_GROUPS["4.1"],
    shortLabel: "4.1.6.2. Физиотерапия и диагностика (до 10%)",
    label:
      "4.1.6.2. Средства за физиотерапевтично възстановяване, консултация и диагностика на травми (до 10%)",
    category: "other",
  },
  {
    code: "4.1.7",
    group: "4.1",
    groupTitle: SUBSIDY_POINT_GROUPS["4.1"],
    shortLabel: "4.1.7. Подготовка по договор спортист–клуб",
    label:
      "4.1.7. Средства за дейности по подготовка и възстановяване при договор между спортиста и клуба",
    category: "other",
  },

  // 4.2 Международен спортен календар (МСК)
  {
    code: "4.2.1",
    group: "4.2",
    groupTitle: SUBSIDY_POINT_GROUPS["4.2"],
    shortLabel: "4.2.1. Такса правоучастие (МСК)",
    label: "4.2.1. Такса правоучастие за спортисти съгласно регламента (МСК)",
    category: "other",
  },
  {
    code: "4.2.2",
    group: "4.2",
    groupTitle: SUBSIDY_POINT_GROUPS["4.2"],
    shortLabel: "4.2.2. Пансионат, транспорт, командировъчни (МСК)",
    label:
      "4.2.2. Пансионат и транспортни разходи или командировъчни за храна, спане и транспорт (МСК)",
    category: "other",
  },
  {
    code: "4.2.3",
    group: "4.2",
    groupTitle: SUBSIDY_POINT_GROUPS["4.2"],
    shortLabel: "4.2.3. Транспорт уреди и пособия (МСК)",
    label: "4.2.3. Транспортни разходи спортни уреди и пособия (МСК)",
    category: "other",
  },
  {
    code: "4.2.4",
    group: "4.2",
    groupTitle: SUBSIDY_POINT_GROUPS["4.2"],
    shortLabel: "4.2.4. Медицински застраховки (МСК)",
    label: "4.2.4. Медицински застраховки (МСК)",
    category: "other",
  },

  // 4.3 Държавен спортен календар (ДСК)
  {
    code: "4.3.1",
    group: "4.3",
    groupTitle: SUBSIDY_POINT_GROUPS["4.3"],
    shortLabel: "4.3.1. Такса правоучастие (ДСК)",
    label:
      "4.3.1. Такса правоучастие за спортисти според регламента на състезанието (ДСК)",
    category: "other",
  },
  {
    code: "4.3.2",
    group: "4.3",
    groupTitle: SUBSIDY_POINT_GROUPS["4.3"],
    shortLabel: "4.3.2. Пансионат, транспорт, командировъчни (ДСК)",
    label:
      "4.3.2. Пансионат и транспортни разходи или командировъчни за храна, спане и транспорт (ДСК)",
    category: "other",
  },
  {
    code: "4.3.3",
    group: "4.3",
    groupTitle: SUBSIDY_POINT_GROUPS["4.3"],
    shortLabel: "4.3.3. Транспорт уреди и пособия (ДСК)",
    label: "4.3.3. Транспортни разходи спортни уреди и пособия (ДСК)",
    category: "other",
  },
  {
    code: "4.3.4",
    group: "4.3",
    groupTitle: SUBSIDY_POINT_GROUPS["4.3"],
    shortLabel: "4.3.4. Медицинска застраховка (ДСК)",
    label: "4.3.4. Медицинска застраховка (ДСК)",
    category: "other",
  },

  // 4.4 МТО
  {
    code: "4.4.1",
    group: "4.4",
    groupTitle: SUBSIDY_POINT_GROUPS["4.4"],
    shortLabel: "4.4.1. Спортни уреди, пособия и консумативи (МТО)",
    label:
      "4.4.1. Закупуване на специфични спортни уреди, пособия и консумативи (пера и др.)",
    category: "mto",
  },
  {
    code: "4.4.2",
    group: "4.4",
    groupTitle: SUBSIDY_POINT_GROUPS["4.4"],
    shortLabel: "4.4.2. Спортна екипировка и брандиране (МТО)",
    label:
      "4.4.2. Закупуване на спортна екипировка и брандиране, съотносими с лицата по проекта",
    category: "mto",
  },

  // 4.5 Наеми и консумативи
  {
    code: "4.5",
    group: "4.5",
    groupTitle: SUBSIDY_POINT_GROUPS["4.5"],
    shortLabel: "4.5. Наеми и консумативи за спортни обекти",
    label:
      "4.5. Наеми и консумативи за спортни обекти, пряко свързани с проекта (по договор)",
    category: "rent",
  },

  // 4.6 Възнаграждения
  {
    code: "4.6",
    group: "4.6",
    groupTitle: SUBSIDY_POINT_GROUPS["4.6"],
    shortLabel: "4.6. Възнаграждения на треньори и осигуровки",
    label:
      "4.6. Възнаграждения на треньорски кадри и длъжностни лица по трудов/граждански договор и осигуровки",
    category: "salary",
  },

  // 4.7 Организационни разходи
  {
    code: "4.7",
    group: "4.7",
    groupTitle: SUBSIDY_POINT_GROUPS["4.7"],
    shortLabel: "4.7. Организационни разходи (до 10%)",
    label:
      "4.7. Организационни разходи по проекта (картотека, членски внос и др., до 10%)",
    category: "utility",
  },
] as const;

export function getSubsidyPointByCode(
  code?: string
): SubsidyPointOption | undefined {
  if (!code) return undefined;
  return SUBSIDY_POINTS.find((p) => p.code === code);
}

export function getDefaultPointCodeForCategory(category: string): string {
  if (category === "shuttlecocks" || category === "mto") return "4.4.1";
  if (category === "rent") return "4.5";
  if (category === "salary") return "4.6";
  if (category === "utility") return "4.7";
  if (category === "accommodation" || category === "fuel") return "4.3.2";
  if (category === "entry_fee") return "4.3.1";
  return "4.7";
}

export interface SubsidyCapStatus {
  id: string;
  label: string;
  maxPercent: number;
  maxAmountEUR: number;
  usedAmountEUR: number;
  usedPercent: number;
  exceeded: boolean;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Изчислява контролните лимити по правилата на ММС:
 * - т. 4.1.6 (възстановяване): до 10%
 * - т. 4.4 (МТО): до 20% (субсидия <= 25 000 €) или до 30% (> 25 000 €)
 * - т. 4.6 (възнаграждения): до 20% (субсидия <= 25 000 €) или до 30% (> 25 000 €)
 * - т. 4.7 (организационни разходи): до 10%
 */
export function getDefaultCapSettings(
  totalAmountEUR: number,
  grantor?: string
): SubsidyCapSettings {
  const isOver25k = (Number(totalAmountEUR) || 0) > 25000;
  const grantorLower = (grantor || "").toLowerCase();
  const isMms =
    grantorLower.includes("ммс") || grantorLower.includes("министерство");
  return {
    enabled: isMms,
    recoveryMaxPercent: 10,
    mtoMaxPercent: isOver25k ? 30 : 20,
    salaryMaxPercent: isOver25k ? 30 : 20,
    orgMaxPercent: 10,
  };
}

export function computeSubsidyPointLimits(
  totalAmountEUR: number,
  externalExpenses: SubsidyExpenseItem[],
  customCaps?: Partial<SubsidyCapSettings>
): SubsidyCapStatus[] {
  const subsidy = Number(totalAmountEUR) || 0;
  if (subsidy <= 0) return [];

  const isOver25k = subsidy > 25000;
  const recoveryMaxPct = customCaps?.recoveryMaxPercent ?? 10;
  const mtoMaxPct = customCaps?.mtoMaxPercent ?? (isOver25k ? 30 : 20);
  const salaryMaxPct = customCaps?.salaryMaxPercent ?? (isOver25k ? 30 : 20);
  const orgMaxPct = customCaps?.orgMaxPercent ?? 10;

  let recoveryUsed = 0;
  let mtoUsed = 0;
  let salaryUsed = 0;
  let orgUsed = 0;

  for (const exp of externalExpenses) {
    const amt = Number(exp.amountEUR) || 0;
    const pt = exp.subsidyPoint || "";
    if (pt.startsWith("4.1.6")) {
      recoveryUsed += amt;
    } else if (pt.startsWith("4.4") || (!pt && exp.category === "mto")) {
      mtoUsed += amt;
    } else if (pt.startsWith("4.6") || (!pt && exp.category === "salary")) {
      salaryUsed += amt;
    } else if (pt.startsWith("4.7") || (!pt && exp.category === "utility")) {
      orgUsed += amt;
    }
  }

  const build = (
    id: string,
    label: string,
    maxPercent: number,
    used: number
  ): SubsidyCapStatus => {
    const maxAmountEUR = round2((subsidy * maxPercent) / 100);
    const usedAmountEUR = round2(used);
    const usedPercent = round2((usedAmountEUR / subsidy) * 100);
    return {
      id,
      label,
      maxPercent,
      maxAmountEUR,
      usedAmountEUR,
      usedPercent,
      exceeded: usedAmountEUR - maxAmountEUR > 0.01,
    };
  };

  return [
    build(
      "4.1.6",
      `т. 4.1.6 Възстановяване (до ${recoveryMaxPct}%)`,
      recoveryMaxPct,
      recoveryUsed
    ),
    build("4.4", `т. 4.4 МТО (до ${mtoMaxPct}%)`, mtoMaxPct, mtoUsed),
    build(
      "4.6",
      `т. 4.6 Възнаграждения (до ${salaryMaxPct}%)`,
      salaryMaxPct,
      salaryUsed
    ),
    build(
      "4.7",
      `т. 4.7 Организационни разходи (до ${orgMaxPct}%)`,
      orgMaxPct,
      orgUsed
    ),
  ];
}
