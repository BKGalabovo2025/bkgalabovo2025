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

export type DocumentKind = "invoice" | "payment_order";

export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = {
  invoice: "Фактура / Бон",
  payment_order: "Платежно нареждане / Авизо",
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
  documentKind?: DocumentKind;
  category: InvoiceCategory;
  description: string;
  supplierName?: string;
  documentNumber?: string;
  documentDate?: string;
  amountEUR: number;
  /** За гориво от командировка: единична цена за литър по фактура/бон */
  fuelUnitPriceEUR?: number;
  /** За гориво от командировка: изчислени литри по разходна норма */
  fuelLiters?: number;
  /** За гориво от командировка: изминати километри по пътен лист */
  fuelDistanceKm?: number;
  attachmentUrl?: string;
  attachmentName?: string;
  tripId?: string;
  tripOrderNumber?: string;
  tripTitle?: string;
  allocations: InvoiceSubsidyAllocation[];
  createdAt?: string;
}
