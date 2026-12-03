import type { Sale } from "@/types";

export type RevenueCategory =
  "trainings" | "courts" | "recovery" | "services" | "shop";

export function roundCurrency(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/**
 * Single Source of Truth: Recognized Revenue Sale
 * Must be completed, explicitly paid, and not a camp fee (camps are tracked separately).
 */
export function isRecognizedRevenueSale(
  sale: Partial<Sale> | null | undefined
): boolean {
  if (!sale) return false;
  return (
    sale.status === "completed" &&
    sale.isPaid === true &&
    sale.type !== "camp_fee"
  );
}

/**
 * Single Source of Truth: Unpaid / Pending Sale
 */
export function isUnpaidSale(sale: Partial<Sale> | null | undefined): boolean {
  if (!sale || sale.status === "cancelled") return false;
  return sale.status === "pending" || sale.isPaid === false;
}

/**
 * Single Source of Truth: Revenue Category Classification
 */
export function classifySaleRevenueCategory(
  sale: Partial<Sale> | null | undefined
): RevenueCategory {
  if (!sale) return "shop";
  if (sale.type === "training_service") return "trainings";
  if (sale.type === "recovery_service") return "recovery";
  if (sale.type === "general_service") {
    if (sale.items?.some((i) => i.productId?.startsWith("recovery_session_"))) {
      return "recovery";
    }
    if (sale.items?.some((i) => i.productId?.startsWith("court_rental_"))) {
      return "courts";
    }
    return "services";
  }
  return "shop";
}
