import { z } from "zod";

import { BusinessTripSchema } from "@/types/business-trip.types";

export const ROUTE_PRESETS = [
  { label: "София", destination: "гр. София", roundTripKm: 520 },
  { label: "Пловдив", destination: "гр. Пловдив", roundTripKm: 210 },
  { label: "Стара Загора", destination: "гр. Стара Загора", roundTripKm: 84 },
  { label: "Хасково", destination: "гр. Хасково", roundTripKm: 96 },
  { label: "Първомай", destination: "гр. Първомай", roundTripKm: 140 },
  { label: "Бургас", destination: "гр. Бургас", roundTripKm: 350 },
  { label: "Варна", destination: "гр. Варна", roundTripKm: 590 },
] as const;

// Ние разширяваме базовата схема с полета, които съществуват само в UI формата
export const FormSchema = BusinessTripSchema.extend({
  expensesCoverage: z.enum([
    "transport_only",
    "food_only",
    "sleep_only",
    "food_and_sleep",
    "transport_and_food",
    "transport_food_sleep",
  ]),
  hasEntryFee: z.boolean().default(false),
  entryFeePerPersonEUR: z.number().min(0).optional(),
});

export type FormValues = z.infer<typeof FormSchema>;
