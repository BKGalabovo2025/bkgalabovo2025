import { z } from "zod";

/**
 * Currency utilities (Bulgaria uses EUR in 2026)
 * Fixed exchange rate: 1 EUR = 1.95583 BGN
 */
const EUR_BGN_EXCHANGE_RATE = 1.95583;

export const convertEurToBgn = (eur: number): number => {
  return Number((eur * EUR_BGN_EXCHANGE_RATE).toFixed(2));
};

export const convertBgnToEur = (bgn: number): number => {
  return Number((bgn / EUR_BGN_EXCHANGE_RATE).toFixed(2));
};

// ---------------------------------------------------------
// Енумерации (Enums)
// ---------------------------------------------------------

/**
 * Вид на транспорта
 */
const TransportTypeEnum = z.enum([
  "club_paid", // Клубен/Нает транспорт (с фактура на името на клуба)
  "free", // Безплатен (напр. от организатор, спонсор, родител)
  "fuel_only", // Лично МПС, плаща се само гориво (по Пътен лист)
  "public", // Обществен транспорт (влак/автобус)
]);

/**
 * Вид на разхода (Фактура/Касов бон)
 */
const ExpenseTypeEnum = z.enum([
  "fuel", // Гориво
  "transport", // Транспорт (билети, такси)
  "accommodation", // Нощувки (Квартирни)
  "food", // Храна (допълнителна извън дневните)
  "entry_fee", // Входна такса за турнир
  "other", // Други (материали, екипировка)
]);

/**
 * Статус на командировката
 */
const BusinessTripStatusEnum = z.enum([
  "draft", // Чернова (в процес на създаване/одобрение)
  "approved", // Одобрена и активна
  "completed", // Приключена и отчетена към счетоводството
]);

// ---------------------------------------------------------
// Схеми (Schemas)
// ---------------------------------------------------------

/**
 * Информация за МПС (използва се за Пътен лист)
 */
const VehicleInfoSchema = z.object({
  brand: z.string().optional(),
  regNumber: z.string().optional(),
  fuelNorm: z.number().min(0).optional(), // Разходна норма (л/100 км)
  distanceKm: z.number().min(0).optional(), // Общо разстояние в км
  fuelType: z.string().optional(), // Вид гориво (напр. бензин А-95, дизелово гориво, газ)
  /** Режим на пътуване: "single" = еднократно с престой на място; "daily_commute" = ежедневно прибиране без преспиване */
  commuteMode: z.enum(["single", "daily_commute"]).optional(),
  /** Разстояние за 1 пълен курс отиване и връщане (км) */
  singleRoundTripKm: z.number().min(0).optional(),
  /** Първоначално планиран брой курсове (отиване + връщане) */
  plannedTripsCount: z.number().min(0).optional(),
  /** Реално осъществен брой курсове (отиване + връщане) след корекция */
  actualTripsCount: z.number().min(0).optional(),
  /** Изрична бележка за броя пътувания (напр. "2 курса поради отпадане на ден 2") */
  commuteNote: z.string().optional(),
  /** Дали маршрутът с лично МПС включва начална/крайна точка от града на треньора (Хасково ↔ Гълъбово СЗ „Енергетик“) */
  includeCoachOriginLeg: z.boolean().optional(),
  /** Начален/краен град на треньора при лично МПС (по подразбиране гр. Хасково) */
  coachOriginCity: z.string().optional(),
  /** Пункт за качване/слизане на състезателите (по подразбиране гр. Гълъбово, СЗ „Енергетик“) */
  pickupPoint: z.string().optional(),
  /** Избрана фактура за гориво за основния автомобил (ID от trip_expenses) */
  fuelExpenseId: z.string().optional(),
});

/**
 * Допълнителен автомобил (2-ри / 3-ти автомобил при > 6 състезатели или по преценка)
 */
export const AdditionalVehicleSchema = z.object({
  driverId: z.string().optional(),
  driverName: z.string().optional(),
  driverRole: z.string().optional(),
  brand: z.string().optional(),
  regNumber: z.string().optional(),
  fuelNorm: z.number().min(0).optional(),
  distanceKm: z.number().min(0).optional(),
  /** Разстояние за 1 пълен курс (отиване + връщане в км) при ежедневно пътуване */
  singleRoundTripKm: z.number().min(0).optional(),
  /** Брой дни / курсове за този автомобил (напр. 2 от 3 дни) */
  actualTripsCount: z.number().min(0).optional(),
  fuelType: z.string().optional(),
  /** Избрана фактура за гориво за този автомобил (ID от trip_expenses) */
  fuelExpenseId: z.string().optional(),
  /** Дали и този автомобил тръгва от гр. Хасково през СЗ „Енергетик“ гр. Гълъбово (+96 км / курс) */
  includeCoachOriginLeg: z.boolean().optional(),
});

/**
 * Финансови параметри (Законови ставки за дневни и квартирни в EUR)
 */
const TripFinancialsSchema = z.object({
  perDiemRateEUR: z.number().min(0), // Стандартни дневни пари (по закон)
  perDiemOverrideEUR: z.number().min(0).optional(), // Ръчна корекция (хибриден подход) - ако клубът реши друга сума
  accommodationRateEUR: z.number().min(0), // Квартирни пари в Евро
  entryFeeEUR: z.number().min(0).optional(), // Входна такса за турнир
  hasEntryFee: z.boolean().optional(), // Поемане на входна такса от клуба
  isCommercialActivity: z.boolean(), // Стопанска (true) или Нестопанска (false) дейност
});

/**
 * Модел за прикачен протокол от състезание/срещи
 */
export const TripProtocolAttachmentSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  size: z.number().optional(),
  contentType: z.string().optional(),
  downloadedAt: z.string().datetime().optional(),
  createdAt: z.string().datetime().optional(),
});

export const BusinessTripHistoryEntrySchema = z.object({
  at: z.string(),
  by: z.string(),
  fields: z.array(z.string()),
  summary: z.string().optional(),
});

/**
 * Основен модел за Командировка / Пътуване
 */
export const BusinessTripSchema = z.object({
  id: z.string().optional(),
  siteId: z.string().min(1, "Site ID е задължително"),
  eventId: z.string().optional(), // Връзка с турнира/събитието от Графика (ако има такова)
  title: z.string().min(2, "Заглавието трябва да е поне 2 символа"),
  destination: z.string().min(2, "Дестинацията е задължителна"),
  startDate: z.string().datetime({ message: "Невалидна начална дата" }),
  endDate: z.string().datetime({ message: "Невалидна крайна дата" }),
  coachId: z
    .string()
    .min(1, "Изберете командировано лице (треньор/ръководител)"),
  organizer: z.string().optional(),
  hostClub: z.string().optional(),
  coachName: z.string().optional(),
  coachRole: z.string().optional(),
  /**
   * Указва дали треньорът/ръководителят (напр. Мира Георгиева) участва и като състезател в състезанието.
   * Важно: Финансово дневните и нощувките се начисляват за 1 физическо лице (без дублиране).
   * Името фигурира в състезателните списъци и официалните протоколи/документи.
   */
  coachIsAthlete: z.boolean().default(false).optional(),
  participantsIds: z.array(z.string()).default([]), // Списък с IDs на избраните състезатели
  transportType: TransportTypeEnum,
  expensesCoverage: z.string().optional(),
  vehicle: VehicleInfoSchema.optional(),
  additionalVehicles: z.array(AdditionalVehicleSchema).max(2).optional(),
  /** Цена на двупосочен билет за 1 човек на ден (в EUR) при обществен транспорт */
  publicTransportDailyFareEUR: z.number().min(0).optional(),
  /** Брой дни/пътувания с обществен транспорт */
  publicTransportDaysCount: z.number().min(0).optional(),
  financials: TripFinancialsSchema,
  status: BusinessTripStatusEnum.default("draft"),
  /** Официална дата на Заповедта (може да се редактира ръчно в диалога) */
  orderDate: z.string().datetime().optional(),
  /** Автоматичен пореден номер на Заповедта (по година), присвоява се от системата */
  orderNumber: z.number().int().positive().optional(),
  usDecision: z.string().optional(), // Решение на УС № ...
  usDecisionDate: z.string().optional(), // Дата на заседанието на УС
  usProtocolNumber: z.string().optional(), // Номер на Протокол от заседание на УС
  usDecisionNotes: z.string().optional(), // Допълнителни решения / бележки на УС
  usMeetingLocation: z.string().optional(), // Място на провеждане на заседанието на УС
  usMeetingTime: z.string().optional(), // Час на провеждане на заседанието на УС
  usBoardMembers: z.string().optional(), // Членове на УС / присъстващи
  usMeetingChair: z.string().optional(), // Председателстващ заседанието
  usMeetingSecretary: z.string().optional(), // Протоколчик
  protocolText: z.string().optional(), // Редактиран или персонализиран пълен текст на Протокола
  signatures: z
    .object({
      coach: z.string().optional(), // Base64 PNG image
      chairman: z.string().optional(), // Base64 PNG image
      athletes: z.record(z.string(), z.string()).optional(), // memberId -> Base64 PNG image
    })
    .passthrough()
    .optional(),
  signingTokens: z
    .record(
      z.string(),
      z.object({
        token: z.string(),
        memberId: z.string(),
        memberName: z.string(),
        role: z.string().optional(),
        createdAt: z.string().optional(),
      })
    )
    .optional(),
  protocolDownloadedAt: z.string().datetime().optional(),
  decisionDownloadedAt: z.string().datetime().optional(),
  orderDownloadedAt: z.string().datetime().optional(),
  statementDownloadedAt: z.string().datetime().optional(),
  fuelDownloadedAt: z.string().datetime().optional(),
  attendanceDownloadedAt: z.string().datetime().optional(),
  reportDownloadedAt: z.string().datetime().optional(),
  reportText: z.string().optional(),
  attachMatchProtocols: z.boolean().optional(),
  matchProtocols: z.array(TripProtocolAttachmentSchema).optional(),
  matchProtocolDownloadedAt: z.string().datetime().optional(),
  /** Реално изкарани дни (ако се различава от планираните, за ведомост) */
  actualDays: z.number().min(0).optional(),
  /** Реално изкарани нощи (ако се различава от планираните, за ведомост) */
  actualNights: z.number().min(0).optional(),
  /**
   * Индивидуални корекции на дни/нощи по участник (ключ = ID на участника или "coach").
   * Ако липсват — използват се глобалните actualDays/actualNights.
   */
  participantOverrides: z
    .record(
      z.string(),
      z.object({
        actualDays: z.number().min(0).optional(),
        actualNights: z.number().min(0).optional(),
        stayedOvernight: z.boolean().optional(), // дали лицето е нощувало
        perDiemRateEUR: z.number().min(0).optional(), // дневна ставка за лицето (напр. 50% без нощувка)
        note: z.string().optional(), // напр. "Отпаднал на ден 1", "Контузия", "Без нощувка"
        excluded: z.boolean().optional(), // true = лицето не участва в ведомостта
      })
    )
    .optional(),
  editHistory: z.array(BusinessTripHistoryEntrySchema).optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

/**
 * Модел за Разход / Фактура към командировка
 */
export const TripExpenseSchema = z.object({
  id: z.string().optional(),
  tripId: z.string().min(1, "ID на командировката е задължително"),
  siteId: z.string().min(1, "Site ID е задължително"),
  expenseType: ExpenseTypeEnum,
  amountEUR: z.number().min(0, "Сумата трябва да е положителна (в EUR)"),
  documentNumber: z.string().optional(), // № на фактура / касов бон
  documentDate: z.string().datetime().optional(),
  supplierName: z.string().optional(), // Име на доставчик (напр. бензиностанция, хотел)
  stayDate: z.string().optional(), // Дата или нощ на състезанието (напр. за нощувка)
  notes: z.string().optional(), // Допълнителни бележки
  attachmentUrl: z.string().optional(), // URL към снимката/скана на документа
  attachmentName: z.string().optional(), // Име на прикачения файл
  attachmentDownloadedAt: z.string().datetime().optional(), // Дата/час на последно сваляне
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

// ---------------------------------------------------------
// TypeScript Типове (Types)
// ---------------------------------------------------------

export type BusinessTripHistoryEntry = z.infer<
  typeof BusinessTripHistoryEntrySchema
>;
export type BusinessTrip = z.infer<typeof BusinessTripSchema>;
export type AdditionalVehicle = z.infer<typeof AdditionalVehicleSchema>;
export type TripExpense = z.infer<typeof TripExpenseSchema>;
export type TripProtocolAttachment = z.infer<
  typeof TripProtocolAttachmentSchema
>;

export interface PublicTripSignDataDTO {
  token: string;
  isProfileWide?: boolean;
  tripId: string;
  memberId: string;
  memberName: string;
  role?: string;
  tripTitle: string;
  destination: string;
  startDate: string;
  endDate: string;
  organizer?: string;
  hostClub?: string;
  coachName?: string;
  siteId: string;
  existingSignature?: string | null;
  signedAt?: string | null;
}
