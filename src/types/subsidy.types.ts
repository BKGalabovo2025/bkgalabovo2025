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
  documentKind?: "invoice" | "payment_order";
  category: SubsidyExternalCategory;
  description: string;
  amountEUR: number;
  documentNumber?: string;
  documentDate?: string;
  invoiceId?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  subsidyPoint?: string;
}

export interface SubsidyCapSettings {
  enabled: boolean;
  recoveryMaxPercent: number;
  mtoMaxPercent: number;
  salaryMaxPercent: number;
  orgMaxPercent: number;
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
  capSettings?: SubsidyCapSettings;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubsidyTripExpenseRef {
  id: string;
  expenseType: string;
  documentNumber?: string;
  documentDate?: string;
  supplierName?: string;
  amountEUR: number;
  attachmentUrl?: string;
  attachmentName?: string;
}

export interface SubsidyTripOption {
  id: string;
  orderNumber: string;
  decisionNumber?: string;
  protocolNumber?: string;
  statementNumber?: string;
  fuelNumber?: string;
  reportNumber?: string;
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  perDiemTotal: number;
  accomTotal: number;
  fuelTotal: number;
  fuelDistanceKm?: number;
  entryTotal: number;
  otherTotal: number;
  totalEUR: number;
  expenses?: SubsidyTripExpenseRef[];
}
