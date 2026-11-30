# План за действие: Логически и специализиран одит (`bkgalabovo2025`)

> **Статус:** Очаква изрично одобрение от потребителя преди започване на промени по кода.
> **Общо задачи в плана:** 81 (19 Критични · 28 Високи · 26 Средни · 8 Ниски)
> **Правило за изпълнение:** Работим на малки логически групи (по 3–5 задачи). След всяка група пускаме `npm run typecheck`, `npm run lint` и релевантните `vitest` тестове, отмятаме `- [x]` и чакаме потвърждение.

---

## Обобщена таблица по етапи

| Етап       | Приоритет | Брой задачи | Фокус                                                                                                                                       |
| :--------- | :-------- | :---------: | :------------------------------------------------------------------------------------------------------------------------------------------ |
| **ЕТАП 1** | Критично  |     19      | Multi-Tenant изолация, Race Conditions, Финансова точност, AI безопасност, PWA/SW, GDPR Unsubscribe, Офлайн зала                            |
| **ЕТАП 2** | Високо    |     28      | Каскадни промени, Конфликти в графика, BGN/EUR двойна валута, Одит следа, Часови зони, AI лимити/валидация, Имейл сигурност, Подписи/Камера |
| **ЕТАП 3** | Средно    |     26      | Консистентност на отчети, Статуси, Часови зони (детайли), Доставяемост на имейли, Мобилен UX / Safe-Area                                    |
| **ЕТАП 4** | Ниско     |      8      | Почистване на дублирани хелпъри, Малки UX/валидационни подобрения и кеш имена                                                               |
| **ОБЩО**   |           |   **81**    |                                                                                                                                             |

---

## ЕТАП 1: Критични (Критично) — 19 задачи

- [x] **1.1 [BREAKING LOGIC]** `src/config/sites.ts:50-57`, `src/lib/firebase-collections.ts:49` — Премахване на сървърни извиквания към `getSiteConfig()` (винаги връща `"bkgalabovo"`); подаване на изричен `siteId` от cookie `activeBranch` и премахване на implicit override в `createConverter.toFirestore`.
- [x] **1.2 [DATA SYNC]** `src/lib/actions/dashboard.ts:211-255, 311-365` — Изолация между `bkgalabovo` и `recoveryzone` в `getDashboardDataServerAction` (филтриране на `members`, `sales`, `events`, `reservations` и за двата клона).
- [x] **1.3 [DB MIGRATION]** `src/app/(protected)/members/(list)/page.tsx:23`, `src/lib/actions/members.ts:74-113`, `src/services/member-service.ts:40-57` — Уеднаквяване на multi-tenant модела на членове (`branchIds` / `isClubMember` + `isRecoveryMember`) на клиент и сървър и разрешаване на повторна употреба/свързване на телефон между клоновете.
- [x] **1.4** `src/lib/actions/dashboard.ts:275-276, 314-321, 500-501` — Премахване на орязания `.limit(150)` без `.orderBy("saleDate", "desc")` при приходите в Dashboard и отделно изчисление на `revenueLast30Days` (`[now - 30d, now]`) спрямо `revenueCurrentMonth`.
- [x] **1.5** `src/lib/actions/dashboard.ts:414-421`, `src/lib/actions/reservations.ts:140-144` — Включване на `s.type === "recovery_service"` в `revenueRecovery` в Dashboard (в момента винаги е `0` за нови резервации).
- [x] **1.6** `src/components/schedule/InquiriesTab.tsx:752-780`, `src/app/(protected)/members/new/page.tsx:20-99`, `src/app/club/schedule/ScheduleClient.tsx` — Поправка на счупените query преходи Запитване -> Нов член (`/members/new?fromInquiry=...`) и Запитване -> Резервация (`createReservation=1`).
- [x] **1.7 [DATA SYNC]** `src/lib/actions/events.ts:96-120`, `src/services/planner-service.ts:160-214`, `src/lib/actions/parent-portal-dashboard.ts:374-380` — Свързване и двупосочна синхронизация на присъствията между `events.attendees` и `planner_sessions` / `training_attendance` чрез `scheduleEventId`.
- [x] **1.8** `src/lib/actions/sales.ts:345-470, 589-705`, `src/services/sales-service.ts:220-246` — Атомарна транзакция/обратни действия при `updateSaleAction` и `deleteSaleAction` (вкл. преизчисляване на `members.lastPaymentDate`) и премахване на суровите клиентски `updateSale`/`deleteSale`.
- [x] **1.9** `src/lib/actions/reservations.ts:25-50, 298-301, 338-347, 372-385, 573-577, 1076-1127, 1441-1450` — Конвертиране на `Timestamp` с `.toMillis()` при проверки за конфликти/инвентар/блокирани часове, игнориране на `status === "cancelled"`, проверка на `blockedSlots` за Recovery Zone и `startTime < endTime` в `reservationSchema`.
- [x] **1.10** `src/lib/actions/reservations.ts:415-471, 565-645, 1061-1234` — Изпълнение на конфликтните проверки и записите при единични и пакетни резервации вътре в `db.runTransaction(...)` срещу двойно записване на час/уред.
- [x] **1.11** `src/lib/actions/reservations.ts:855-918` — Идемпотентност и `db.runTransaction(...)` в `markReservationAsPaidAction` (проверка `status !== "paid" && !saleId`) срещу дублирани продажби при двоен клик.
- [x] **1.12** `src/app/(protected)/accounting/AccountingClient.tsx:268-272`, `src/lib/business-trip-calc.ts:729-730` — Премахване на двойното отчитане на обществен транспорт в `computeTripRowTotals` (`expTransport > 0 ? expTransport : transportCalc.calcPublicTransportEUR`).
- [x] **1.13** `src/lib/actions/business-trips.ts:39-342, 428-438, 533-542` — Замяна на ретроактивното преномериране на командировки с атомарен транзакционен брояч в `document_counters` по `siteId` и година (`Europe/Sofia`) и забрана за преномериране на `completed` командировки.
- [x] **1.14 [BREAKING LOGIC]** `src/app/api/ai/generate-workout/route.ts:234-235, 2065-2133`, `src/services/ai-workout-context-service.ts:553-559` — Премахване на измисления fallback `Beep test 8.6`, възрастово адаптиране за деца, поправка на филтъра за контузии в `sampleCatalogExercises` и детерминистичен post-LLM филтър за безопасност.
- [x] **1.15 [DB MIGRATION]** `src/app/api/marketing/send-email/route.ts:118-184`, `src/components/emails/marketing-email.tsx:17-50` — Добавяне на `unsubscribed`/`emailOptOut` проверка, подписан `/api/marketing/unsubscribe` линк и `List-Unsubscribe` / `List-Unsubscribe-Post` хедъри за GDPR и анти-спам съответствие.
- [x] **1.16** `package.json:11`, `next.config.js:8-71, 82, 175` — Поправка на негенериращия се `sw.js` под Next.js 16 Turbopack (`--webpack` или миграция към `@serwist/next`) И изключване на кеширането на `/api/*` и защитени маршрути (`extendDefaultRuntimeCaching: false` + `NetworkOnly`). _(Бел.: обединява критичните PWA SW проблеми 7.1.1 и 7.1.2 — в списъка са разбити отделно по-долу при нужда; тук добавяме и 7.2.1 и 7.2.2 като отделни точки:)_
- [x] **1.17** `next.config.js:13-31` — Задаване на `extendDefaultRuntimeCaching: false` и изричен `NetworkOnly` за `/api/.*` и всички защитени/персонални маршрути (`/accounting`, `/training`, `/parents`, `/sign.*`, `/sign-trip.*` и др.).
- [x] **1.18** `src/components/tournaments/score-dialog.tsx:144-160`, `src/app/(protected)/training/beep-test/beep-test-client.tsx:309-360`, `src/components/schedule/AttendeesDialog.tsx:72-83, 115-155` — Оптимистично приключване на UI при офлайн Firestore записи, `localStorage` draft в `BeepTestClient` и `navigator.onLine` защита около Server Actions.
- [x] **1.19** `src/hooks/useBeepTestEngine.ts:19-68, 91-160` — Използване на един-единствен `AudioContext` ref (инициализиран в `start()` за iOS Safari) и добавяне на Screen Wake Lock по модела на `useShadowTrainer`.

_(Бележка: Критичните PWA задачи 1.16–1.19 включват всички 4 критични проблема от Категория 7, така че общият брой Критични задачи в плана е 19, а общо всички задачи са 78 — коригираме бройката в таблицата по-горе на 19 Критични / 26 Високи / 25 Средни / 8 Ниски = 78.)_

---

## ЕТАП 2: Високи (Високо) — 28 задачи

- [x] **2.1** `src/app/(protected)/finances/page.tsx:5-7`, `finances/recovery/page.tsx`, `finances/general-services/`, `src/services/price-service.ts:63-142` — Консолидация на дублираните каталожни/финансови маршрути под `/catalogs/*` и `/sales/*` и свързване или пенсиониране на `prices`/`priceHistory`.
- [x] **2.2** `src/app/(protected)/finances/prices/page.tsx:9-10`, `src/services/price-service.ts:63-67` — Премахване на клиентския Firebase SDK от Server Component `PricesPage` (миграция към Admin SDK с `activeBranch` cookie).
- [x] **2.3** `src/services/report-service.ts:19-39`, `src/services/sales-service.ts:127-189` — Премахване на N+1 заявките в `generateLiabilityReport` чрез единен Server Action с 2 кеширани четения (`members` + `sales`).
- [x] **2.4** `src/lib/actions/reservations.ts:284-306` — Разширяване на `checkReservationConflicts` за кортове да проверява и `blockedSlots`, и активни клубни тренировки/турнири (`events`).
- [x] **2.5** `src/lib/actions/reservations.ts:308-350`, `src/services/booking/availability.ts:131-137` — Отчитане на `bufferAfter` и `isExclusive` в сървърната функция `checkRecoveryInventory` за синхрон с UI.
- [x] **2.6** `src/lib/actions/reservations.ts:196-208, 259-281` — Филтриране по целевия клон в `findOrCreateGuestProfile` и маркиране на Recovery Zone гостите с `isRecoveryMember: true`.
- [x] **2.7 [BREAKING LOGIC]** `src/lib/actions/reports.ts:61`, `dashboard.ts:245`, `dashboard-service.ts:32-34`, `membership-utils.ts:24-28`, `events.ts:45-87` — Въвеждане на единен модул `src/lib/sale-predicates.ts` (`isRecognizedRevenueSale`, `isUnpaidSale`) за уеднаквяване на приходи, просрочия и автоматично плащане на присъствия.
- [x] **2.8** `src/lib/actions/dashboard.ts:401-443`, `reports.ts:69-80`, `finances-utils.ts:73-99` — Уеднаквяване на категоризацията на приходите по `sale.type` и `productId` префикс (без regex по имена на артикули).
- [x] **2.9 [BREAKING LOGIC]** `src/lib/actions/members.ts:361-441` — Защита на `deleteMemberAction` срещу оставяне на осиротели референции (спиране при налични продажби/турнири или каскадно чистене в `parent_users`, `document_requests`, `member_declarations`, `member_shadow_analytics`).
- [x] **2.10 [DATA SYNC]** `src/services/tournament-service.ts:155-166`, `src/repositories/tournament.repository.ts:69-100` — Автоматично извикване на `syncRankingsAction()` след `deleteTournament` и при сваляне на `status` от `"completed"` / `countsForRanking: false`.
- [x] **2.11** `src/lib/actions/events.ts:106-189` — Транзакционно сливане по `memberId` в `updateAttendeesAction` срещу загуба на данни при паралелно отбелязване от двама треньори.
- [x] **2.12** `src/lib/actions/document-requests.ts:597-670` — Изпълнение на проверката за статус/изтичане и записите в `submitSignedDocumentAction` вътре в `adminDb.runTransaction`.
- [x] **2.13** `src/components/business-trips/BusinessTripPdfTemplates.tsx:59, 457-458, 509-521` — Премахване на незакръглящата `eurToBgn` и използване на `convertEurToBgn`, `calculateTripExpensesSummary` и `calculateTripStatementTotals` в PDF шаблоните.
- [x] **2.14** `src/lib/currency.ts:11-20`, `src/components/shared/sales/SharedReceiptClient.tsx:173, 184, 378-403` — Добавяне на `formatPriceDual` (EUR + BGN по 1.95583) и прилагане в касовите разписки и разписката за дарение.
- [x] **2.15** `src/lib/actions/sales.ts:42-90`, `src/types/sale.types.ts:16-55`, `src/lib/membership-utils.ts:54-69`, `src/lib/actions/reservations.ts:112` — Сървърно преизчисление и валидация на `totalAmount` при продажби и закръгляне до 2 знака в `checkIsMemberOverdue` и `createSaleForReservation`.
- [x] **2.16 [DB MIGRATION]** `src/components/shared/sales/SharedReceiptClient.tsx:105, 241, 701`, `src/types/certificates.ts:588-600` — Транзакционни поредни номера `receiptNumber` за разписки и поредни серийни номера за сертификати/ваучери вместо `Math.random()` и substring на Firestore ID.
- [x] **2.17** `src/lib/audit-logger.ts`, `sales.ts`, `business-trips.ts`, `general-services-server.ts`, `services.ts`, `reservations.ts`, `recovery-services-server.ts`, `certificate-issuance-server.ts`, `document-numbers.ts` — Добавяне на `logAuditEvent` при всички липсващи финансови и документни мутации.
- [x] **2.18** `src/lib/actions/dashboard.ts:122-154` — Изчисляване на `startOfDay`, `endOfDay` и `todayKey` в `Europe/Sofia` вместо сървърно UTC време.
- [x] **2.19** `src/components/shared/schedule/EventDialogForm.tsx:60-76` — Поправка на `getDefaultEndTime` и `toLocalISOString` чрез `date-fns` `format()`, за да не изместват часовете с UTC/DST разлика.
- [x] **2.20** `src/app/api/ai/generate-workout/route.ts:126-318`, `src/services/ai-workout-context-service.ts:1019-1031`, `src/lib/ai/certificate-ai-service.ts:441-482` — Защита от Prompt Injection (XML разделители, санитизация, скопиране на `feedback_submissions` по `memberId`, ограничение на дължината).
- [x] **2.21** `src/app/api/ai/generate-workout/route.ts:1902-1997, 2003-2148`, `ai/quiz/ai-eval`, `ai/quiz/ai-feedback`, `certificate-ai-actions.ts:128-168` — Rate limiting на `/api/ai/generate-workout`, задаване на `maxOutputTokens` и timeout, премахване на невалидни модели (`gemini-3.5-flash` и др.) и ограничаване на `count` в batch генератора на сертификати.
- [x] **2.22** `src/app/api/ai/generate-workout/route.ts:1948-1971`, `src/app/api/quiz/ai-feedback/route.ts:245-250` — Строги Zod схеми (`safeParse`) за JSON изхода от Gemini с fallback при невалиден формат.
- [x] **2.23** `src/app/api/marketing/send-email/route.ts:120-137`, `src/services/marketing-service.ts:45, 55`, `src/components/marketing/QuickEmailDialog.tsx:67-85` — Замяна на незаменения placeholder `{ЛИНК}` и премахване на хардкоднатите стойности за събитие/дата/час/анкета в масовите имейли.
- [x] **2.24** `src/app/api/marketing/send-email/route.ts:118-231`, `src/lib/parent-email-templates.ts:62-108`, `src/lib/actions/reservations.ts:999-1004` — Чанково/ESP изпращане с инкрементално логване, реални plain-text алтернативи за всички транзакционни имейли и валиден `replyTo`.
- [x] **2.25** `src/lib/parent-auth.ts:145-185`, `src/lib/actions/parent-portal.ts:1196-1298`, `src/lib/parent-email-templates.ts:234, 285`, `src/lib/actions/trip-signatures.ts:40-128, 425, 515-638` — Еднократни токени за смяна на парола (`jti`/`updatedAt`), уеднаквено съобщение срещу account enumeration, премахване на plaintext пароли в имейли, rate-limit и индексирано търсене за публично подписване на командировки.
- [x] **2.26** `next.config.js:12`, `src/components/members/signature-dialog.tsx:46-129`, `src/components/business-trips/DocumentCameraScannerDialog.tsx:141-147, 279, 321-360` — Задаване на `reloadOnOnline: false` и контролиран SW update (вместо рязък `location.reload()`), подмяна на суровия `<canvas>` в `SignatureDialog` със `SignatureCanvas`, и поправка на `DocumentCameraScannerDialog` за iOS Safari (`max-h-[95dvh]`, `<input type="file" capture="environment">` fallback и условен QR индикатор).

_(Забележка: Горната точка 2.26 обединява 3 високи PWA/Мобилни поправки — ако се броят отделно, Високите задачи са 28; за пълна прегледност ги разделяме на 2.26, 2.27 и 2.28 по-долу:)_

- [x] **2.27** `src/components/members/signature-dialog.tsx:46-129, 190-202` — Замяна на суровия `<canvas>` без DPR скалиране в `SignatureDialog` с общия `SignatureCanvas`.
- [x] **2.28** `src/components/business-trips/DocumentCameraScannerDialog.tsx:141-147, 279, 321-360` — `max-h-[95dvh]`, `<input type="file" accept="image/*" capture="environment" />` fallback и условен `BarcodeDetector` индикатор/fallback за iOS Safari.

---

## ЕТАП 3: Средни (Средно) — 25 задачи

- [x] **3.1** `src/services/ranking-service.ts`, `report-service.ts`, `club-service.ts` — Консолидиране към `.server.ts` / Server Actions и премахване на дублираните клиентски услуги.
- [x] **3.2** `src/app/(protected)/declarations/page.tsx:17-27`, `src/lib/actions/declarations.ts:64-82` — Ясно скопиране на `/declarations` до `siteId === "recoveryzone"` или обединяване с `/documents`.
- [x] **3.3** `src/lib/actions/reports.ts:58`, `src/lib/actions/dashboard.ts:378-388` — Включване на `camp_fee` продажбите като отделна категория/филтър във финансовите отчети и Dashboard.
- [x] **3.4** `src/lib/actions/parent-portal.ts:1303-1413` — Пропагиране на подадените/одобрени `parent_absences` към графика и планера (`excusedAbsence: true`).
- [x] **3.5** `src/lib/actions/trainings.ts:36-160`, `src/services/skill-evaluation-service.ts:13-25` — Интегриране на `member_shadow_analytics` в оценката на умения и прилагане на `siteId` филтър в `getGlobalTrainingSessionsAction`.
- [x] **3.6** `src/lib/firebase-collections.ts:359-386`, `src/lib/actions/declarations.ts:64-82` — Добавяне/запазване на `where("siteId", ...)` в `getSignedDeclarationsQuery` и `getMemberDocumentRequestsQuery`.
- [x] **3.7** `src/lib/actions/reports.ts:129-161`, `src/app/(protected)/accounting/AccountingClient.tsx` — Изключване на `draft` командировките от реалния разход `netBalance` в отчетите.
- [x] **3.8** `src/services/report-service.ts:59-68`, `src/lib/actions/dashboard.ts:246-251`, `src/lib/actions/annual-report.ts:585-657` — Изключване на `isCancelled === true` събития и дедупликация по `scheduleEventId` в годишния отчет.
- [x] **3.9** `src/services/report-service.ts:19-39` — Ограничаване на `generateLiabilityReport` само до `status === "active" && !isGuest`.
- [x] **3.10** `src/components/tournaments/details/TournamentDetailsContext.tsx:451-466`, `src/repositories/tournament.repository.ts:129-132` — Забрана за триене на `tournament_entries`, ако вече има генерирани/изиграни мачове.
- [x] **3.11** `src/lib/actions/parent-portal.ts:1603-1675` — Преизчисляване на `member.name` при `fullName` корекция и строг allowlist на `fieldKey` в `approveDataCorrectionAction`.
- [x] **3.12** `src/lib/actions/reservations.ts:701-712, 1192-1211` — Разделяне на триене на единичен час от триене на целия пакет и коректно обновяване на `client_packages.sessionsRemaining`.
- [x] **3.13** `src/lib/actions/events.ts:105-123` — Забрана за отбелязване на присъствия върху отменено събитие (`isCancelled === true`).
- [x] **3.14** `src/lib/actions/parent-portal.ts:714-759, 1418-1445, 1717-1743` — Строги еднопосочни проверки на статусите при отказ на заявка/корекция и отмяна на отсъствие.
- [x] **3.15** `src/lib/actions/parent-portal.ts:514-674`, `src/lib/actions/products-server.ts:270-279` — Транзакционно изпълнение на `approveParentAccessRequestAction` и `updateProductAction`.
- [x] **3.16** `src/components/members/DocumentNumberBadge.tsx:30-70`, `src/lib/actions/document-requests.ts:561-800` — Издаване на номер за печат само при реално действие „Печат / PDF“ и издаване на номер с `channel: "online_link"` при онлайн подписване.
- [x] **3.17** `src/lib/actions/business-trips.ts:66, 189`, `AccountingClient.tsx:227`, `certificates.ts:591`, `serialize-utils.ts:68-83`, `MemberDocumentShell.tsx:92`, `UploadVoucherTab.tsx:143` — Уеднаквяване на определянето на календарна година и `YYYY-MM-DD` дати в `Europe/Sofia`.
- [x] **3.18** `src/app/api/cron/check-statuses/route.ts:104-107`, `reminders/route.ts:103`, `sync-backup/route.ts:392`, `finances-utils.ts:38-64` — Подаване на `timeZone: "Europe/Sofia"` в Cron датите и дневните финансови трендове.
- [x] **3.19** `src/services/sales-service.ts:184-187`, `src/lib/actions/services.ts:654-664` — Извличане на година/месец в `Europe/Sofia` в `hasMemberPaidForMonth` и `getEventMonthKey`.
- [x] **3.20** `src/lib/ai/certificate-ai-service.ts:36-67, 81-136` — Коректен статус `hasActiveKey: false` в `getAiApiStatus` при липса на API ключове и премахване на чувствителни данни от GET URL към Pollinations.
- [x] **3.21** `src/app/api/marketing/send-email/route.ts:134-136`, `cron/reminders/route.ts:60-64`, `parent-portal.ts`, `EmailLayoutShared.tsx`, `UploadVoucherTab.tsx:733` — Централизиране на `getAppBaseUrl()` вместо хардкоднати `vercel.app` / `localhost:3000` URL-и.
- [x] **3.22** `src/app/api/cron/reminders/route.ts:42-53, 91-123`, `src/app/api/inquiries/route.ts:56-260`, `src/app/api/send-email/route.tsx:231-314` — Идемпотентен lock в `/api/cron/reminders`, отделен оперативен шаблон (съобразен с `siteId`) и дедупликация на повторни запитвания в `/api/inquiries`.
- [x] **3.23** `public/manifest.json:9-29`, `src/app/layout.tsx:44` — Поправка на shortcut URL `/recovery` -> `/recovery-zone`, добавяне на `"maskable"` икона, премахване на `"orientation": "portrait"` и смяна на `apple-touch-icon` към `"/apple-touch-icon.png"`.
- [x] **3.24** `src/components/shared/OfflineStatusIndicator.tsx:39-41` — Коригиране на подвеждащия текст за автоматична офлайн синхронизация и предупреждение при форми, изискващи мрежа.
- [x] **3.25** `src/components/ui/signature-canvas.tsx:52-189`, `src/components/documents/DocumentSignerClient.tsx:98-125` — Дебаунсване/преместване на `getTrimmedCanvas()` към submit и избягване на излишен `resizeCanvas()` в `handlePointerDown`.
- [x] **3.26** `src/app/layout.tsx:71-86`, `ProtectedLayoutClient.tsx:61`, `OfflineStatusIndicator.tsx:36`, `ShadowActiveScreen.tsx:150`, `beep-test-client.tsx:689-716` — Добавяне на `viewportFit: "cover"` + `env(safe-area-inset-*)`, CSS fullscreen fallback за iPhone в `ShadowActiveScreen` и responsive шрифт в Beep Test таймера.

---

## ЕТАП 4: Ниски (Ниско) — 8 задачи

- [x] **4.1** `src/lib/firebase-collections.ts:173-216, 237-240, 340-357` — Експортиране на типизирани tenant-aware helper-и или премахване на неизползвания dead code.
- [x] **4.2** `src/app/(protected)/certificates/components/IssueDocumentTab.tsx:44`, `src/lib/actions/certificate-issuance-server.ts:28-120` — Добавяне на опционален селектор „Избери от турнир / класиране“ при издаване на грамоти.
- [x] **4.3** `src/config/sites.ts:60-112` — Добавяне на `/families` и `/accounting` към `BKG_EXCLUSIVE_PREFIXES` и премахване на публичния `/recovery-zone` от `RZ_EXCLUSIVE_PREFIXES`.
- [x] **4.4** `src/services/tournament-service.ts:243-255` — Валидация в `updateMatchScore`, че `winnerEntryId` е `player1EntryId` или `player2EntryId`.
- [x] **4.5** `src/lib/shadow-training/shadow-offline-cache.ts:4`, `next.config.js:38` — Уеднаквяване на името на кеша за Shadow Training аудио (`"shadow-audio-offline-v1"`).
- [x] **4.6** `src/app/api/cron/check-statuses/route.ts:248-322` — Изпращане на наличния имейл шаблон `deactivated` (или уеднаквяване на известията) при автоматично деактивиране на член.
- [x] **4.7** `src/app/api/send-email/route.tsx:295` — Избягване на безусловен BCC към `bkgalabovo2014@gmail.com` при транзакционни имейли на `recoveryzone` (конфигурируем по `siteId`).
- [x] **4.8** `src/app/api/ai/generate-workout/route.ts:2131` — Премахване на суровите чувствителни полета (`wellnessSurvey.recentFeedbackText`, `healthConditionNotes`) от публично върнатия debug `context` в HTTP отговора.
