export type SubsidyExternalCategory =
  "rent" | "mto" | "salary" | "utility" | "other";

export const SUBSIDY_CATEGORY_LABELS: Record<SubsidyExternalCategory, string> =
  {
    rent: "Наем",
    mto: "МТО",
    salary: "Заплати / Хонорари",
    utility: "Режийни / Комунални",
    other: "Други разходи",
  };

export interface SubsidyExpenseItem {
  id: string;
  category: SubsidyExternalCategory;
  description: string;
  amountEUR: number;
  documentNumber?: string;
  documentDate?: string;
}

export interface SubsidyReport {
  id: string;
  siteId: string;
  year: number;
  title: string;
  grantor: string;
  totalAmountEUR: number;
  externalExpenses: SubsidyExpenseItem[];
  selectedTripIds: string[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubsidyTripOption {
  id: string;
  orderNumber: string;
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  perDiemTotal: number;
  accomTotal: number;
  fuelTotal: number;
  entryTotal: number;
  otherTotal: number;
  totalEUR: number;
}
