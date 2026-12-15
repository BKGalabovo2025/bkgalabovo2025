export type InvoiceCategory =
  | "shuttlecocks"
  | "mto"
  | "rent"
  | "salary"
  | "accommodation"
  | "fuel"
  | "entry_fee"
  | "utility"
  | "other";

export const INVOICE_CATEGORY_LABELS: Record<InvoiceCategory, string> = {
  shuttlecocks: "Пера / Консумативи",
  mto: "МТО / Екипировка",
  rent: "Наем",
  salary: "Заплати / Хонорари",
  accommodation: "Нощувки",
  fuel: "Гориво / Транспорт",
  entry_fee: "Такси участие",
  utility: "Режийни / Комунални",
  other: "Други разходи",
};

export interface InvoiceSubsidyAllocation {
  subsidyId: string;
  subsidyTitle: string;
  subsidyGrantor: string;
  subsidyPoint: string;
}

export interface WarehouseInvoice {
  id: string;
  siteId: string;
  year: number;
  source: "manual" | "trip";
  category: InvoiceCategory;
  description: string;
  supplierName?: string;
  documentNumber?: string;
  documentDate?: string;
  amountEUR: number;
  attachmentUrl?: string;
  attachmentName?: string;
  tripId?: string;
  tripOrderNumber?: string;
  tripTitle?: string;
  allocations: InvoiceSubsidyAllocation[];
  createdAt?: string;
}
