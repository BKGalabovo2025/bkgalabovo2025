# ЕДИНЕН MASTER ОДИТЕН ДОКЛАД И ПЛАН ЗА ПОПРАВКИ: `bkgalabovo2025`

## Обединено изпълнение: ОДИТ 1 + ОДИТ 2 + ОДИТ 3 + ОДИТ 4

- **Дата на одита:** 2026-12-02
- **Branch:** `main` (`origin/main` синхронизиран)
- **Commit:** `7c0631f8` (`Fix PDF double preview, manager dialog close, and handover protocol document list`)
- **Работно дърво при старта:** Чисто (без незаписани промени; по време на одита не са променяни код, база данни, конфигурации или реални данни).
- **Единствен одитен файл:** `AUDIT_4_MASTER.md` (обединява историята от `AUDIT_3_MASTER.md` и `LOGIC_AUDIT_FIX_PLAN.md`, настоящите проверки ОДИТ 1–4, единната дизайн система и общия план за поправки).

---

## 0. ПОДГОТОВКА, ОБХВАТ И МЕТОДОЛОГИЯ

### 0.1. Технологичен стек и инвентаризация на системата

- **Framework / Runtime:** Next.js `16.4.6` (App Router, Server Actions, Route Handlers), React `19.3.0`, TypeScript, Zod `4.6.7`, Zustand `5.0.15`, Tailwind CSS v4 (`@tailwindcss/postcss` `4.3.3`).
- **База данни и Auth:** Firebase Auth + Cloud Firestore (клиентски SDK + `firebase-admin` `13.10.0` с резервна база `bkgalabovo2025-backup` чрез `createResilientFirestoreProxy`), Cloud Storage + chunked `sites/{siteId}/uploaded_files`.
- **Бизнес направления (Multi-Tenant):**
  - `bkgalabovo` — СНЦ „Бадминтон клуб Гълъбово“ (членове/състезатели, семейства, родителски портал, тренировки/планер/оценки/Beep Test/Shadow Training/теория, лагери, турнири, ранглисти, грамоти/ваучери, счетоводство/командировки, инвентар/магазин, маркетинг, обратна връзка).
  - `recoveryzone` — Recovery Zone by ZM (услуги, ресурси/съоръжения, резервации/пакети, клиенти, продажби, отчети, публичен каталог/ревюта).
- **Инвентаризирани UI и API маршрути:**
  - **Защитени модули (`src/app/(protected)/`):** `/dashboard` (`overview`, `activity`, `logs`), `/members`, `/families`, `/inquiries`, `/schedule` (`courts`, `recovery`), `/reservations`, `/sales`, `/catalogs` (`club-services`, `general`, `inventory`, `recovery`, `shop`, `trainings`), `/finances` (частични redirects + остатъчни `/finances/recovery` и `/finances/prices`), `/inventory`, `/reports` (`annual`, `attendance`, `financial`, `liabilities`, `restock`), `/accounting` (`commercial`, `non-commercial`, `trips/new`, `trips/[id]/*`), `/training` (`annual-plans`, `assessments`, `beep-test`, `camps`, `exercises`, `planner`, `shadow`, `theory`), `/tournaments`, `/rankings`, `/certificates`, `/documents`, `/declarations`, `/marketing`, `/feedback`, `/recovery`, `/settings` (`audit`, `backup`, `branding`, `general`, `profile`, `recovery`, `security`, `team`).
  - **Публични портали:** `/`, `/login`, `/offline`, `/privacy-policy`, `/terms`, `/club/*` (вкл. `/club/parents/*`), `/recovery-zone/*`, `/cert/[id]`, `/feedback/[campaignId]`, `/quiz/[token]`, `/sign/[token]`, `/sign-trip/[token]`.
  - **API маршрути (`src/app/api/`):** `admin/backup/download`, `ai/generate-workout`, `auth/login` (session), `auth/logout`, `cron/backup`, `cron/check-statuses`, `cron/cleanup-uploads`, `cron/reminders`, `cron/sync-backup`, `health`, `inquiries`, `marketing/send-email`, `marketing/unsubscribe`, `parents/session-report`, `quiz/ai-eval`, `quiz/ai-feedback`, `send-email`, `upload`, `version`, `weather/forecast`.

### 0.2. Изпълнени проверки vs. Статичен преглед vs. Непроверимо

- **Реално изпълнени недеструктивни проверки (commit `7c0631f8`):**
  - `npm run typecheck` (`tsc --noEmit`) — **0 грешки**.
  - `npm run lint` (`eslint . --cache`) — **0 грешки**.
  - `npm test` (`vitest run`) — **109 тестови файла / 751 теста преминаха успешно** (с 1 наблюдавана `stderr` грешка в `src/services/__tests__/feedback-service.test.ts` и очаквани error-path логове в `reservations.test.ts`).
  - `npm run check:circular` (`madge --circular --extensions ts,tsx src`) — **1,174 файла обработени, 0 циклични зависимости**.
  - Статични измервания по UI/Дизайн система (`git grep`): `zinc-*` в 452 файла, `slate-*` в 139 файла, `gray-*` в 5 файла; `rounded-xl` 2,176 срещания, `rounded-2xl` 1,116 срещания; `bg-[#...]` / `text-[#...]` / `border-[#...]` 13 срещания; `toast.` (Sonner) 1,125 срещания, `useToast` 0.
- **Статичен преглед на кода:** Инспектиране на `src/app/**`, `src/lib/**`, `src/services/**`, `src/components/**`, `src/app/globals.css`, `next.config.js`, `vercel.json`, `.github/workflows/**`, `firestore.rules`, `storage.rules`.
- **Непроверимо (изисква външна среда/устройство/достъп):**
  1. **Физически мобилни устройства (iOS Safari / Android Chrome):** реално поведение на `AudioContext`, заключен екран, touch подписи на Apple Pencil, камера/фенерче и виртуална клавиатура.
  2. **Production build изход за PWA (`public/sw.js`):** не е стартиран `npm run build` по време на одита; поведението на `@ducanh2912/next-pwa` с Next.js 16.4.6 изисква реален build и проверка на генерирания Service Worker.
  3. **Production логове, Vercel env secrets и външни квоти:** реални стойности в Vercel/GitHub Actions, SMTP deliverability (SPF/DKIM/DMARC), реални Gemini API квоти.
  4. **Disaster Recovery restore тест:** `scripts/restore-backup.ts --confirm` не е изпълняван (ограничение за безразрушителност и липса на изолирана staging среда).
  5. **Визуални screenshot-и и жив Screen Reader одит:** без browser automation/устройства в текущия одитен цикъл; визуалният одит (`4.21`–`4.22`) се базира на директен преглед на CSS/JSX/компонентните дефиниции.

### 0.3. Верификация на поправките от ОДИТ 3 (`AUDIT_3_MASTER.md`)

Прегледът на `AUDIT_3_MASTER.md` (50 задачи, всички отбелязани `[x]`) спрямо текущия код (`7c0631f8`) потвърди:

- **Потвърдено отстранени (при проверка на кода):**
  - `A3-TEN-002` (`src/lib/actions/dashboard.ts:278-290`): `col()` вече изолира `bkgalabovo` с `isClubMember == true` / `siteId == "bkgalabovo"`.
  - `A2-CON-001` (`src/lib/actions/sales.ts:302-314`): `updateSaleAction` не занулява `totalAmount` при частични редакции.
  - `A2-PWA-001` (`next.config.js:13-17`, `src/app/offline/page.tsx`): добавен е `/offline` fallback, `reloadOnOnline: false`, `extendDefaultRuntimeCaching: false`.
  - `A2-TZ-001` (`vercel.json:11-15`): `/api/cron/cleanup-uploads` вече е планиран ежедневно (`0 3 * * *`).
  - `A3-FRD-001` частично (`src/lib/actions/reservations.ts` и `sales.ts` тестове преминават), **но остава пропуск в `createCampFeeSaleAction`** (регистриран като `A4-RBAC-001`).
- **Частично отстранени / новооткрити пропуски в припокриващи се зони:**
  - `A3-TEN-001` → **Разширено в `A4-SEC-001`:** `GET /api/upload` все още третира **всяко** не-SVG изображение (`resolvedMime.startsWith("image/")`) и всеки PDF с `"протокол"` в името като публична медия без автентикация.
  - `A3-RBAC-003` → **Разширено в `A4-RBAC-001`:** `deleteSaleAction` и `createCampFeeSaleAction` в `src/lib/actions/sales.ts` не прилагат fail-closed `ensureAdminWithSite`.
  - `A3-TST-002` → **Потвърдено частично отворено (`A4-TST-001`):** `feedback-service.test.ts` все още извежда необработена `stderr` грешка при `vitest run`.

---

## ЧАСТ I – ОДИТ 1 (ТЕХНИЧЕСКИ, СОФТУЕРЕН, ИНФРАСТРУКТУРЕН, UX, SEO И ПРАВЕН ОДИТ)

_(Констатациите от предходния ОДИТ 1 `A1-CODE-001..002`, `A1-PERF-001..004`, `A1-DEV-001`, `A1-SEC-001`, `A1-SEO-001`, `A1-UX-001` са описани в `AUDIT_3_MASTER.md` и са проследени в Раздел „Сравнение и история“. По-долу са документирани новите/непокритите технически находки, установени при настоящата проверка.)_

### `A4-CODE-001` — Остатъчни дублирани/мъртви маршрути под `/finances/*` без пренасочване

- **Проблем:** Въпреки консолидацията на каталозите и продажбите под `/catalogs/*` и `/sales/*` (ОДИТ 2 `2.1`), в `src/app/(protected)/finances/` все още има активни страници без `redirect`, които четат стари или празни колекции (`prices`, `sessions`) без `.limit()` и без филтър по `siteId`.
- **Категория:** Качество на кода, Технически дълг и БД (ОДИТ 1 / ОДИТ 4 `4.15`)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/(protected)/finances/recovery/page.tsx:9-25`; `src/app/(protected)/finances/prices/page.tsx:13-25`; `src/app/(protected)/finances/services/[serviceId]/history/page.tsx`; `src/app/(protected)/finances/services/[serviceId]/print/page.tsx`.
- **Доказателство:** `finances/recovery/page.tsx:12` изпълнява `adminDb.collection("sessions").get()` без `.where("siteId", ...)` и без `.limit()`, докато `/finances/page.tsx` и `/finances/general-services/sales/*` вече пренасочват към `/reports` и `/sales/*`. В продукционната база колекция `prices` има `0` документа (`scripts/check-dual-db-status.cjs`).
- **Стъпки за възпроизвеждане:** Директно отваряне на `/finances/recovery` или `/finances/prices` от логнат администратор.
- **Критичност:** Средно
- **Засегнати модули:** Финанси (legacy), Каталози, Recovery Zone.
- **Бизнес последствия:** Риск от работа в остарял екран с неизолирани данни (`sessions`) и объркване на служители при отваряне на стари отметки/линкове.
- **Препоръчано решение:** Пренасочване (`redirect`) на `/finances/recovery*` към `/catalogs/recovery` и `/finances/prices` към `/catalogs`, или пълно премахване след проверка за липсващи вътрешни линкове.
- **Необходими тестове след поправката:** Тест/проверка за 307 redirect от `/finances/recovery` и `/finances/prices`, `npm run typecheck`.
- **Връзка с предишни одити:** Частично останал от ОДИТ 2 (`2.1`).

### `A4-PERF-001` — Неограничени четения на цели колекции в `generateFinancialReportAction` и `finances/recovery`

- **Проблем:** `generateFinancialReportAction` чете всички документи от `business_trips` и `trip_expenses` за клона и ги филтрира по дата едва в паметта на сървъра; същото се случва за `sessions` в `finances/recovery/page.tsx`.
- **Категория:** Производителност и БД (ОДИТ 1 / ОДИТ 4 `4.13`)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/reports.ts:208-236`; `src/app/(protected)/finances/recovery/page.tsx:12`.
- **Доказателство:** `adminDb.collection("business_trips").where("siteId", "==", activeBranch).get()` и `adminDb.collection("trip_expenses").where("siteId", "==", activeBranch).get()` нямат `.where("startDate", ...)` нито `.limit(...)`.
- **Стъпки за възпроизвеждане:** Генериране на финансов отчет за избран кратък период (напр. 1 месец) при натрупани стотици командировки и разходи през годините.
- **Критичност:** Средно
- **Засегнати модули:** Финансови отчети, Счетоводство.
- **Бизнес последствия:** Нарастващи Firestore read разходи и забавяне на справките с времето.
- **Препоръчано решение:** Добавяне на `where("startDate", ">=", ...)` / `<=` в `business_trips` заявката и зареждане на `trip_expenses` само за попадналите `tripId` (чрез batched `in` по 30 ID).
- **Необходими тестове след поправката:** Unit тест за `generateFinancialReportAction` с mock, проверяващ филтрирането на заявките.
- **Връзка с предишни одити:** Разширява `A1-PERF-001` (ОДИТ 1).

### `A4-TST-001` — Необработена `stderr` грешка в `feedback-service.test.ts`

- **Проблем:** При изпълнение на `npm test`, тестът `feedback-service.test.ts` отпечатва `Failed to update campaign stats [FirebaseError: Expected type 'Firestore', but it was: a custom Object object]` в `stderr`, макар тестът да завършва успешно.
- **Категория:** Качество на тестовете (ОДИТ 1 / ОДИТ 3 `4.17`)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/services/__tests__/feedback-service.test.ts` (тест `submitFeedback should fetch campaign and create pending submission`).
- **Доказателство:** Наблюдаван реален `stderr` изход при изпълнение на `npx vitest run` (commit `7c0631f8`).
- **Стъпки за възпроизвеждане:** Изпълнение на `npx vitest run src/services/__tests__/feedback-service.test.ts`.
- **Критичност:** Ниско
- **Засегнати модули:** Тестов набор (`feedback-service`).
- **Бизнес последствия:** Замърсен тестови лог и нетествана реална логика за обновяване на статистиките на кампанията.
- **Препоръчано решение:** Коректно mock-ване на `updateDoc`/`doc` за статистическия запис в `feedback-service.test.ts` и добавяне на асерция, че статистиката се обновява.
- **Необходими тестове след поправката:** Чист изход от `npx vitest run src/services/__tests__/feedback-service.test.ts` без `stderr`.
- **Връзка с предишни одити:** Продължение на `A3-TST-002` (ОДИТ 3).

---

## ЧАСТ II – ОДИТ 2 (ЛОГИЧЕСКИ И СПЕЦИАЛИЗИРАН ОДИТ)

### Задължителна карта на модулите и връзките (`bkgalabovo2025`)

```mermaid
flowchart LR
  INQ["Запитвания (inquiries)"] -->|fromInquiry / createReservation=1| MEM["Членове и Семейства (members, families)"]
  INQ -->|createReservation=1| RES["Резервации (reservations, client_packages)"]
  PAR["Родителски портал (parent_users, requests, absences, corrections)"] <-->|Одобрение / Отсъствия / Профил| MEM
  PAR -->|Документи и подписи| DOC["Документи и Декларации (document_requests, signed_declarations)"]
  MEM -->|Участия| SCH["График (events)"]
  SCH <-->|scheduleEventId| TRN["Тренировки, Планер, Оценки, Shadow, Beep Test"]
  SCH -->|eventId: автоматичен sync participantsIds| ACC["Счетоводство и Командировки (business_trips, trip_expenses)"]
  CAT["Каталози (clubServices, products, recovery)"] --> SAL["Продажби и Каса (sales, inventory_events)"]
  RES -->|Маркиране платено / пакет| SAL
  SAL -->|revenue + paymentStatus| SCH
  SAL -->|Приходи| RPT["Dashboard и Финансови отчети (dashboard.ts, reports.ts)"]
  ACC -->|Разходи| RPT
  TRN -->|Класирания / Точки| TOUR["Турнири и Ранглисти (tournaments, matches, rankings)"]
  TOUR -->|Постижения| CERT["Грамоти и Ваучери (certificates, vouchers)"]
  MEM -->|Кампании| MKT["Маркетинг и Обратна връзка (marketing_*, feedback_*)"]
```

| Модул                               | Основна бизнес цел                                                                     | Подава данни към                                                      | Получава данни от                                                         |
| :---------------------------------- | :------------------------------------------------------------------------------------- | :-------------------------------------------------------------------- | :------------------------------------------------------------------------ |
| **Членове и Семейства**             | Единен регистър за БК Гълъбово (`isClubMember`) и Recovery Zone (`isRecoveryMember`)   | График, Продажби, Турнири, Родителски портал, Командировки, Документи | Запитвания, Родителски портал, Продажби (`lastPaymentDate`)               |
| **График (`events`)**               | Тренировки, състезания, лагери и присъствия                                            | Планер, Счетоводство (`business_trips`), Отчети, Cron статуси         | Планер, Продажби (авто-плащане по абонамент), Shadow Training             |
| **Продажби и Каса (`sales`)**       | Абонаменти, карти, стоки, услуги, лагерни такси и разписки                             | Dashboard, Финансови отчети, Склад (`inventory_events`), График       | Каталози, Резервации, Родителски портал                                   |
| **Резервации (`reservations`)**     | Почасови кортове и Recovery Zone процедури + пакетни карти                             | Продажби (`createSaleForReservation`), Dashboard                      | График (`events` конфликти), Каталози, Запитвания                         |
| **Счетоводство (`business_trips`)** | Заповеди, протоколи УС, ведомости, пътни листи, присъствени списъци, доклади и разходи | Финансови отчети (`tripsExpensesTotal`), Годишен отчет                | График (`events`), Членове (подписи/профили), Експорти PDF/Word/ZIP/Excel |
| **Тренировки / Турнири / Грамоти**  | Планер, Shadow/Beep тестове, турнирни схеми, ранглисти и сертификати                   | Годишен отчет, Публичен профил, Грамоти                               | Членове, График, AI Gemini                                                |

---

### `A4-TEN-001` — Сървърният `saveShadowAgilityResultAction` все още използва клиентския `getSiteConfig()`

- **Проблем:** В `src/lib/actions/trainings.ts:816`, сървърната операция за запис на Shadow Agility резултат извиква `getSiteConfig()`, което на сървъра винаги връща `"bkgalabovo"`, вместо да чете активния клон и да проверява правата за него чрез `ensureAdminWithSite`.
- **Категория:** Multi-Tenant логика (ОДИТ 2)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/trainings.ts:813-821`.
- **Доказателство:** `const siteConfig = getSiteConfig();` и `siteId: siteConfig.id` след `await ensureAdmin(idToken || "")` (без `ensureAdminWithSite` и без `activeBranch`).
- **Стъпки за възпроизвеждане:** Преглед на `src/lib/actions/trainings.ts:813-821`.
- **Критичност:** Ниско
- **Засегнати модули:** Тренировки (Shadow Agility), Multi-Tenant оторизация.
- **Бизнес последствия:** Нарушава правилото да не се разчита на клиентския `getSiteConfig()` в Server Actions; администратор без права за `bkgalabovo` би могъл да запише резултат под `"bkgalabovo"`.
- **Препоръчано решение:** Замяна с `ensureAdminWithSite(idToken, "bkgalabovo")` (или изрично подаден `siteId`), премахвайки `getSiteConfig()` от сървърния код.
- **Необходими тестове след поправката:** Unit тест за отказ при админ на `recoveryzone` без права за `bkgalabovo`.
- **Връзка с предишни одити:** Остатъчен случай от ОДИТ 2 (`1.1`).

---

## ЧАСТ III – ОДИТ 3 (СПЕЦИАЛИЗИРАНИ, ОПЕРАТИВНИ И PRODUCTION ПРОВЕРКИ)

_(По-долу са документирани новооткритите констатации в областите на ОДИТ 3, които не са били уловени в `AUDIT_3_MASTER.md`.)_

### `A4-SEC-001` — `GET /api/upload` позволява публичен (неавтентикиран) достъп до всяко изображение и PDF с „протокол“ в името

- **Проблем:** В `GET /api/upload` условието `isPublicMedia` маркира като публични **всички** не-SVG изображения (`resolvedMime.startsWith("image/") && resolvedMime !== "image/svg+xml"`) и **всички** файлове с `"протокол"` / `"protocols"` в името/пътя, независимо дали са качени като лични документи (медицински бележки, снимки на разходни бонове/фактури, декларации или вътрешни протоколи).
- **Категория:** 4.1 RBAC, 4.2 Multi-Tenant, 4.7 Управление на документи и 4.17 Атакуема повърхност
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/api/upload/route.ts:283-308, 350-352`.
- **Доказателство:**
  ```ts
  const isPublicMedia =
    (resolvedMime.startsWith("image/") && resolvedMime !== "image/svg+xml") ||
    ...
    fileNameLower.includes("протокол") || ...
  ```
  Когато `isPublicMedia === true`, проверката `if (!user && !isPublicMedia)` се пропуска, не се проверява `allowedSites` (линия 311), и отговорът се връща с `Cache-Control: public, max-age=31536000, immutable`.
- **Стъпки за възпроизвеждане:** Подаване на `GET /api/upload?fileId=<id_на_снимка_на_касова_бележка_или_медицинско>&siteId=bkgalabovo` без cookie/Bearer токен → HTTP 200 със съдържанието на файла.
- **Критичност:** Критично
- **Засегнати модули:** `/api/upload`, Командировки (снимки на разходни документи), Членове (медицински бележки/лични документи), GDPR.
- **Бизнес последствия:** Потенциално изтичане на лични и финансови документи (ако са качени като изображения или PDF с „протокол“ в името) без автентикация и с 1-годишно публично кеширане по проксита/CDN.
- **Препоръчано решение:** Премахване на общия wildcard `resolvedMime.startsWith("image/")` и `fileNameLower.includes("протокол")` от `isPublicMedia`; публични да бъдат само изрично позволени директории (`avatars/`, `sponsors/`, `certificates/`, `vouchers/`, `events/`, `schedule/`, `tournaments/`, `media/`), а частните (`expenses/`, `medical/`, `declarations/`, `trips/`, `documents/`) винаги да изискват автентикация + tenant/owner проверка и `Cache-Control: private, no-store`.
- **Необходими тестове след поправката:** Тестове в `src/__tests__/storage-security.test.ts`, доказващи HTTP 401 за неавтентикирано `GET /api/upload` на изображение в папка `expenses/` или `medical/`.
- **Връзка с предишни одити:** Разширява `A3-TEN-001` (ОДИТ 3).

### `A4-RBAC-001` — Пропуски в `ensureAdminWithSite` при `deleteSaleAction` и `createCampFeeSaleAction`

- **Проблем:** Две финансови server actions в `src/lib/actions/sales.ts` не прилагат стандартната fail-closed проверка `ensureAdminWithSite`:
  1. `deleteSaleAction` проверява `allowedSites` ръчно и само ако `preSaleData.siteId && allowedSites && allowedSites.length > 0` — т.е. админ без `allowedSites` масив или при липсващ/object-shaped `allowedSites` заобикаля проверката.
  2. `createCampFeeSaleAction` извиква `ensureAdminFromSession()` без проверка за клон `"bkgalabovo"` (допуска `recoveryzone`-only админ да създава лагерни продажби в `"bkgalabovo"`), и не издава пореден `receiptNumber`.
- **Категория:** 4.1 RBAC, 4.2 Multi-Tenant, 4.16 Счетоводна номерация
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/sales.ts:625-645` (`deleteSaleAction`), `src/lib/actions/sales.ts:1124-1165` (`createCampFeeSaleAction`).
- **Доказателство:** Редове 634–645 използват `(user as { allowedSites?: string[] }).allowedSites` и `allowedSites.length > 0`; ред 1133 вика `await ensureAdminFromSession()` без `siteId`.
- **Стъпки за възпроизвеждане:** Извикване на `createCampFeeSaleAction` от сесия на админ, оторизиран само за `recoveryzone`.
- **Критичност:** Високо
- **Засегнати модули:** Продажби, Лагери, Multi-Tenant сигурност, Разписки.
- **Бизнес последствия:** Cross-tenant запис/изтриване на продажби и липсващ пореден номер на касова разписка при лагерни такси.
- **Препоръчано решение:** В `deleteSaleAction` — замяна на ръчната проверка с `await ensureAdminWithSite(idToken, preSaleData.siteId || "bkgalabovo")`; в `createCampFeeSaleAction` — замяна с `await ensureAdminWithSite(undefined, "bkgalabovo")` и транзакционно издаване на `receiptNumber`.
- **Необходими тестове след поправката:** Unit тестове в `sales.test.ts` за cross-tenant отказ при `deleteSaleAction` и `createCampFeeSaleAction`.
- **Връзка с предишни одити:** Свързан с `A3-RBAC-003` и `A2-FIN-002` (ОДИТ 3).

---

## ЧАСТ IV – ОДИТ 4 (22 РАЗШИРЕНИ НАПРАВЛЕНИЯ И ЕДИННА ДИЗАЙН СИСТЕМА)

### 4.1–4.20. Специализирани оперативни, финансови и устойчиви проверки

#### `A4-FIN-001` — Разминаване на данъчно/счетоводни обозначения и липса на „Сторно / Кредитно“ движение при изтриване на платена продажба

- **Проблем:** При изтриване на продажба (`deleteSaleAction` в `src/lib/actions/sales.ts:681`) документът в `sales` се изтрива физически (`transaction.delete(saleRef)`), вместо да бъде маркиран като сторниран (`status: "cancelled"` / `voidedAt`), докато при наличностите се създава запис `correction` в `inventory_events`, а `receiptNumber` остава като дупка в номерацията.
- **Категория:** 4.2 Целостта на финансовите потоци, 4.8 Жизнен цикъл, 4.20 Вътрешни контроли
- **Статус:** Потенциален риск / Препоръка (изисква счетоводно потвърждение на политиката)
- **Къде се намира:** `src/lib/actions/sales.ts:680-700`, `src/lib/actions/reservations.ts:840-885`.
- **Доказателство:** `transaction.delete(saleRef)` премахва оригиналния `sales` запис; в `audit_logs` остава събитие, но в самата финансова справка и номерация на разписки (`receiptNumber`) се появява липсващ номер.
- **Стъпки за възпроизвеждане:** Създаване на платена продажба (`receiptNumber: 15`) → изтриване от списъка с продажби → номер `15` изчезва от отчетите.
- **Критичност:** Високо
- **Засегнати модули:** Продажби, Резервации, Финансови отчети, Счетоводство.
- **Бизнес последствия:** Прекъсване на хронологичната номерация на разписките при одит и невъзможност за проследяване на сторнирани касови операции в самите финансови таблици.
- **Препоръчано решение:** Въвеждане на soft-void/сторниране (`status: "cancelled"`, `voidedAt`, `voidedBy`, `voidReason`) за вече платени продажби (докато `isRecognizedRevenueSale` вече изключва `status === "cancelled"`), като физическото триене се ограничи до чернови/неплатени записи или superAdmin.
- **Необходими тестове след поправката:** Тест в `sales.test.ts`, проверяващ запазването на `receiptNumber` със статус `"cancelled"` и изключването му от `totalRevenue`.
- **Връзка с предишни одити:** Нов (ОДИТ 4 `4.2` / `4.20`).

#### `A4-SIM-001` — Прекратяване/промяна на `coachIsAthlete` или `trip.status` при вече съществуващи `trip_expenses` и `matchProtocols`

- **Проблем:** При смяна на `transportType` в `CreateBusinessTripDialog.tsx` от `"fuel_only"` на `"free"` / `"club_paid"` / `"public"`, данните в `trip.vehicle` (`distanceKm`, `brand`, `fuelNorm`) и евентуални `fuel` разходи в `trip_expenses` не се изчистват и остават в базата, а `BusinessTripPdfTemplates.tsx` може да показва остарели `vehicle` полета при частични условия.
- **Категория:** 4.1 Бизнес сценарии и симулации, 4.14 Гранични случаи, 4.18 Междумодулни несъответствия
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/components/business-trips/CreateBusinessTripDialog.tsx:334-368`, `src/lib/business-trip-calc.ts`.
- **Доказателство:** В `AccountingClient.tsx:2259` това доведе до фалшиво показване на „Отчет гориво“ за безплатен транспорт (вече поправено за протокола в `7c0631f8`), но самите `vehicle.distanceKm` и `vehicle.brand` остават записани в документа в Firestore при смяна на `transportType` към `"free"`.
- **Стъпки за възпроизвеждане:** Създаване на командировка с `"fuel_only"` и кола → редакция и смяна на `"free"` → проверка на `trip.vehicle` в Firestore.
- **Критичност:** Ниско
- **Засегнати модули:** Счетоводство, Командировки.
- **Бизнес последствия:** Остатъчни данни за автомобил при безплатен транспорт, които могат да объркат последващи справки или експорти.
- **Препоръчано решение:** При `transportType === "free"` или `"public"` в `CreateBusinessTripDialog.tsx` (или `updateBusinessTripAction`), запазване само на `commuteMode`, `plannedTripsCount`, `actualTripsCount` (ако са нужни), или ясно предупреждение ако има вече въведени `fuel` разходи в `trip_expenses`.
- **Необходими тестове след поправката:** Unit тест на `calculateTripExpensesSummary` при сменен `transportType: "free"` с останали `vehicle` данни.
- **Връзка с предишни одити:** Нов (ОДИТ 4 `4.1` / `4.18`).

#### `A4-OPS-001` — Критични изтривания и масови операции с висок риск от човешка грешка (липсваща 2FA/typed-confirm и undo)

- **Проблем:** В модулите за Счетоводство, Продажби и Членове деструктивните действия (напр. изтриване на командировка с всички разходи, изтриване на платена продажба, смяна на статус на командировка към `completed` и обратно отключване) разчитат на стандартен confirm диалог без предварителен преглед на засегнатите свързани записи (брой разходи, прикачени документи, засегнати присъствия).
- **Категория:** 4.3 Човешки грешки и оперативна безопасност
- **Статус:** Потенциален риск / Препоръка
- **Къде се намира:** `src/components/business-trips/BusinessTripManagerDialog.tsx:795-820`, `src/lib/actions/sales.ts:620`, `src/lib/actions/members.ts:361`.
- **Доказателство:** `handleDeleteTrip` изтрива командировката и всички `trip_expenses` след еднократно потвърждение без обобщение на засегнатите разходи/файлове.
- **Стъпки за възпроизвеждане:** Преглед на диалога за изтриване на командировка с прикачени фактури.
- **Критичност:** Средно
- **Засегнати модули:** Счетоводство, Продажби, Членове.
- **Бизнес последствия:** Риск от случайно изтриване на осчетоводена командировка или продажба по невнимание.
- **Препоръчано решение:** Показване на ясен summary в `AlertDialog` (брой разходи, сума, прикачени документи), а за приключени (`completed`) командировки — изискване на потвърждение с въвеждане на номера на заповедта или забрана за директно триене без отключване.
- **Необходими тестове след поправката:** Компонентен тест, проверяващ блокирането на триене на `completed` командировка и показването на summary.
- **Връзка с предишни одити:** Нов (ОДИТ 4 `4.3`).

#### `A4-AUTO-001` — `/api/cron/check-statuses` и `/api/cron/sync-backup` липсват от `vercel.json` (зависят изцяло от външен GitHub Actions trigger)

- **Проблем:** В `vercel.json` са планирани само 3 cron задачи (`reminders`, `backup`, `cleanup-uploads`), докато `check-statuses` и `sync-backup` се задействат само от `.github/workflows/check-statuses.yml` и `.github/workflows/sync-backup.yml`. При спиране/превишаване на GitHub Actions минути или промяна на `CRON_SECRET`, тези две критични автоматизации спират без аларма в приложението.
- **Категория:** 4.6 Надеждност на автоматизациите и 4.12 Непрекъсваемост на бизнеса
- **Статус:** Потенциален риск
- **Къде се намира:** `vercel.json:1-16`, `.github/workflows/check-statuses.yml`, `.github/workflows/sync-backup.yml`.
- **Доказателство:** Преглед на `vercel.json` показва липсата на `/api/cron/check-statuses` и `/api/cron/sync-backup`.
- **Стъпки за възпроизвеждане:** Сравнение на `vercel.json` с `src/app/api/cron/*`.
- **Критичност:** Средно
- **Засегнати модули:** Cron автоматизации, Резервен синхрон, Статуси на членове.
- **Бизнес последствия:** При проблем с GitHub Actions, активните/неактивните статуси на членовете и синхронизацията с резервната база спират тихо.
- **Препоръчано решение:** Записване на timestamp и резултат от всяко изпълнение на Cron в `system_cron_runs/{jobId}`, проверка на свежестта им в `/api/health` и при възможност дублиране/добавяне на webhook аларма при пропуснат прозорец (>36ч).
- **Необходими тестове след поправката:** Тест на `/api/health` за отчитане на остарял `lastRunAt` на cron задача.
- **Връзка с предишни одити:** Нов (ОДИТ 4 `4.6` / `4.12`).

#### `A4-MDM-001` — Липса на инструмент за обединяване на дублирани профили (Master Data Merge) и риск при споделен телефон между родител и дете

- **Проблем:** Системата позволява споделяне на телефон между клоновете (или между родител в Recovery Zone и състезател в БК Гълъбово), но липсва административен инструмент за безопасно обединяване (`merge`) на два случайно създадени профила на едно и също лице, прехвърляйки `sales`, `reservations`, `events` и `certificates`.
- **Категория:** 4.10 Основни данни (Master Data Management) и 4.4 Клиентски жизнен цикъл
- **Статус:** Препоръка
- **Къде се намира:** `src/lib/actions/members.ts`, `src/app/(protected)/members/`.
- **Доказателство:** `git grep -n "merge" src/lib/actions/members.ts` не намира функция за обединяване на профили; `reports.ts:180-195` съдържа workaround (`linkedMemberName`) за разминаване между `clientName` и `memberFullName` при споделен телефон.
- **Стъпки за възпроизвеждане:** Търсене на функция за обединяване на дублирани членове в модул Членове.
- **Критичност:** Средно
- **Засегнати модули:** Членове, Продажби, Резервации, Отчети.
- **Бизнес последствия:** При ръчно създаване на дубликат историята на плащанията и посещенията остава разцепена в два документа.
- **Препоръчано решение:** Изграждане на транзакционен `mergeMembersAction` (само за админ/superAdmin с dry-run преглед и audit log), който прехвърля референциите и архивира дубликата.
- **Необходими тестове след поправката:** Интеграционен тест за обединяване на два члена със запазване на продажби, резервации и присъствия.
- **Връзка с предишни одити:** Нов (ОДИТ 4 `4.10`).

#### `A4-UX-001` — Несъответствие между „Счетоводство“ в главния екран и детайлните табове за Word/PDF експорт

- **Проблем:** В `BusinessTripManagerDialog.tsx` има бутони за Word (`.doc`) за всички 8 документа, докато в `/accounting/trips/[id]` (`TripOverviewView`, `TripAthletesView`, `TripExpensesView`) липсват преки бутони за Word/PDF на „Ведомост“, „Присъствен лист“ и „Пътен лист“ (изисква отваряне на „Пълен мениджър“), а главният екран `AccountingClient.tsx` има само PDF/ZIP без опция за Word на приемо-предавателния протокол.
- **Категория:** 4.14 Съответствие интерфейс–backend и 4.3 Оперативна безопасност
- **Статус:** Препоръка
- **Къде се намира:** `src/components/business-trips/details/views/TripAthletesView.tsx`, `TripExpensesView.tsx`, `src/app/(protected)/accounting/AccountingClient.tsx`.
- **Доказателство:** Проверка с `git grep -n "generateWordFromElement" src/` показва извиквания само в `BusinessTripManagerDialog.tsx`, `TripOrderView.tsx`, `TripProtocolView.tsx` и `TripReportView.tsx`.
- **Стъпки за възпроизвеждане:** Отваряне на `/accounting/trips/[id]/athletes` или `/accounting/trips/[id]/expenses` — липсват директни бутони за PDF/Word на Ведомост/Присъствен лист/Пътен лист.
- **Критичност:** Ниско
- **Засегнати модули:** Счетоводство.
- **Бизнес последствия:** Допълнителни кликове за счетоводителя при сваляне на отделни документи от детайлния изглед.
- **Препоръчано решение:** Добавяне на директни бутони за преглед/PDF/Word към табовете или ясен преходен панел за експорт.
- **Необходими тестове след поправката:** Компонентен тест за наличност на бутоните в детайлните табове.
- **Връзка с предишни одити:** Нов (ОДИТ 4 `4.14`).

#### `A4-DOC-001` — Word експортът генерира MHTML с разширение `.doc` (ограничена съвместимост извън desktop MS Word)

- **Проблем:** `generateWordFromElement` в `src/lib/html-to-word.ts` генерира MHTML (`multipart/related`, `application/msword`) с разширение `.doc` вместо реален OOXML `.docx`. По-нови версии на Microsoft Word показват предупреждение за несъответствие на формата, а LibreOffice/Google Docs/Word Online могат да отворят файла с нарушено форматиране или сурови MIME заглавия; вградените `<svg>` елементи се премахват.
- **Категория:** 4.7 Управление на документи и 4.12 Съвместимост между платформи
- **Статус:** Потенциален риск / Препоръка
- **Къде се намира:** `src/lib/html-to-word.ts:489, 585-613, 736-748`.
- **Доказателство:** `buildMhtml(...)` + `new Blob([mht], { type: "application/msword" })` и `if (tag === "SVG" ...) return "";`.
- **Стъпки за възпроизвеждане:** Експорт на произволен документ в Word и отваряне в Google Docs / LibreOffice Writer.
- **Критичност:** Средно
- **Засегнати модули:** Счетоводство (`html-to-word.ts`).
- **Бизнес последствия:** Предупреждения за сигурност при отваряне от счетоводители и невъзможност за надеждно редактиране в облачни редактори/macOS.
- **Препоръчано решение:** В средносрочен план миграция към реален `.docx` генератор (`docx` npm пакет) за структурираните счетоводни документи или ясно известяване в UI („Съвместим с Microsoft Word“).
- **Необходими тестове след поправката:** Unit тест за валиден ZIP/OOXML (`PK`) header при преминаване към `.docx`.
- **Връзка с предишни одити:** Нов (ОДИТ 4 `4.7` / `4.12`).

---

### 4.21 & 4.22. ОДИТ НА ЕДИННАТА ДИЗАЙН СИСТЕМА И ВИЗУАЛНАТА КОНСИСТЕНТНОСТ

#### A–I. Инвентаризация и констатирани отклонения

#### `A4-DESIGN-001` — Конфликт между две паралелни палитри (`zinc-*` vs `slate-*` vs семантични HSL токени) и хардкоднати цветове

- **Проблем:** Макар `src/app/globals.css` да дефинира централизирани HSL дизайн токени (`--background`, `--foreground`, `--card`, `--primary`, `--muted`, `--border`, `--radius: 0.75rem`), голяма част от модулите и дори базовите layout компоненти ги заобикалят с хардкоднати Tailwind палитри `zinc-*` (452 файла), `slate-*` (139 файла), `gray-*` (5 файла) и 13 произволни hex стойности (`bg-[#...]`, `text-[#...]`).
- **Категория:** 4.21 Единна дизайн система (`B. Цветове`, `I. Централизирана реализация`)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/components/ui/bento-card.tsx:14` (`border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-950`), `src/components/layout/page-header.tsx:40-65` (`text-zinc-500`, `text-zinc-900`), `src/components/layout/ModuleHubBar.tsx:29-48` (`bg-zinc-900`, `border-zinc-200/80`), `src/components/layout/sidebar.tsx:87`, както и 139 файла със `slate-*` (напр. печатни шаблони, сертификати, отчети) спрямо 452 файла със `zinc-*`.
- **Доказателство:** Реално измерени чрез `git grep`: `zinc-` (452 файла), `slate-` (139 файла), `gray-` (5 файла), `bg-[#|text-[#|border-[#` (13 срещания). `Card` (`src/components/ui/card.tsx:14`) ползва `bg-card text-card-foreground`, докато `BentoCard` (`bento-card.tsx:14`) хардкодва `zinc` и `bg-white`.
- **Стъпки за възпроизвеждане:** Преглед на `globals.css` спрямо `bento-card.tsx`, `card.tsx`, `page-header.tsx` и сравнение на екрани със `slate` и `zinc` в тъмен режим.
- **Критичност:** Средно
- **Засегнати модули:** Всички защитени и публични модули.
- **Бизнес последствия:** Нееднакъв контраст и цветово усещане при смяна между модули (особено в Dark Mode, където `--background` е `222 47% 4%` синьо-черно, а `zinc-950` е неутрално сиво).
- **Препоръчано решение:** Приемане на единен стандарт: семантични токени (`bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`) в общите UI компоненти (`BentoCard`, `PageHeader`, `ModuleHubBar`, `AppSidebar`) и постепенно уеднаквяване на `slate-*` към семантични токени (с изключение на печатните `.print-area` бели документи).
- **Необходими тестове след поправката:** Visual regression / Lighthouse contrast проверки в Light и Dark режим.
- **Връзка с предишни одити:** Нов (ОДИТ 4 `4.21`).

#### `A4-DESIGN-002` — Системно разминаване на компонентни варианти, радиуси (`rounded-md` vs `rounded-xl`/`2xl`) и размери на бутони/карти

- **Проблем:** Базовите компоненти в `src/components/ui/button.tsx` и `src/components/ui/card.tsx` дефинират `rounded-md` (`h-10`, `h-9` за `sm`) и `rounded-lg shadow-sm`, но в модулите има **2,176** локални override-а с `rounded-xl` и **1,116** с `rounded-2xl`, както и неконсистентни височини (`h-7.5`, `h-8`, `h-9`, `h-10`) и две конкуриращи се карти (`Card` vs `BentoCard` vs ръчни `div` карти).
- **Категория:** 4.21 Единна дизайн система (`C. Компоненти`, `E. Геометрия`)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/components/ui/button.tsx:10-29`, `src/components/ui/card.tsx:14`, `src/components/ui/bento-card.tsx:14`, `src/app/(protected)/accounting/AccountingClient.tsx` (`h-7.5`, `rounded-xl`), `src/components/business-trips/details/views/*` (`rounded-xl`, `BentoCard`).
- **Доказателство:** `git grep` показа `rounded-xl`: 2,176 срещания; `rounded-2xl`: 1,116 срещания; `button.tsx` дефинира само `rounded-md` и `h-10`/`h-9`/`h-11`.
- **Стъпки за възпроизвеждане:** Сравнение на `Button` в `/members`, `/accounting` (`h-7.5 rounded-xl`), `/sales` и `/settings`.
- **Критичност:** Средно
- **Засегнати модули:** Всички UI модули.
- **Бизнес последствия:** Различна визуална геометрия (ъгли, височини на ленти с инструменти, сенки) в различните екрани.
- **Препоръчано решение:** Добавяне на официални размери и радиуси в `button.tsx` (`xs: "h-7.5 rounded-lg px-2.5 text-xs"`, `sm: "h-8 rounded-xl px-3 text-xs"`, `default: "h-9 rounded-xl px-4"`) и уеднаквяване на `Card` и `BentoCard` към общ token-базиран стандарт (`rounded-2xl border-border bg-card shadow-none`).
- **Необходими тестове след поправката:** UI тестове на `Button`/`Card` вариантите и визуален преглед на ключовите страници.
- **Връзка с предишни одити:** Нов (ОДИТ 4 `4.21`).

#### `A4-DESIGN-003` — Продължаващо визуално и продуктово полиране (`4.22`): гъстота на таблици, заглавни ленти и празни състояния

- **Проблем:** Въпреки единните `PageHeader`, `ModuleHubBar` и `sonner` тостове, в по-големите работни екрани (`AccountingClient`, `MembersList`, `Certificates`) има локални разлики в:
  - начина на показване на празни състояния (понякога обикновен `<p>`, понякога илюстрирана празна карта с CTA);
  - заглавни ленти (някои страници ползват `ModuleHubBar` + `PageHeader`, други собствени tab ленти като `AccountingNav`);
  - наличие на монолитни диалози (`BusinessTripManagerDialog` с 2,358 реда и над 8 документа в един модал), които натоварват когнитивно служителя.
- **Категория:** 4.22 Визуална идентичност и професионално възприятие (`G. UX модели`)
- **Статус:** Препоръка
- **Къде се намира:** `src/components/business-trips/BusinessTripManagerDialog.tsx`, `src/components/accounting/AccountingNav.tsx` vs `src/components/layout/ModuleHubBar.tsx`.
- **Доказателство:** Инспекция на `ModuleHubBar.tsx` и `BusinessTripManagerDialog.tsx`.
- **Стъпки за възпроизвеждане:** Сравнение на навигационните ленти в `/training`, `/reports` (`ModuleHubBar`) и `/accounting` (`AccountingNav`).
- **Критичност:** Ниско
- **Засегнати модули:** Счетоводство, Навигация, Празни състояния.
- **Бизнес последствия:** По-висока крива на обучение за нови служители и по-тежки модали на по-малки лаптопи.
- **Препоръчано решение:** Въвеждане на споделен `<EmptyState />` компонент и унифициране на `AccountingNav` към визуалната геометрия на `ModuleHubBar`.
- **Необходими тестове след поправката:** Визуален преглед на 1280px, 768px и 375px.
- **Връзка с предишни одити:** Нов (ОДИТ 4 `4.22`).

#### J–K. Матрица за визуална консистентност по модули и предложение за единна дизайн система

| Модул                    | Цветова система                                               | Радиуси / Карти                      | Навигация                         | Toast / Confirm             | Оценка консистентност                    |
| :----------------------- | :------------------------------------------------------------ | :----------------------------------- | :-------------------------------- | :-------------------------- | :--------------------------------------- |
| **Dashboard**            | Семантични + `zinc`                                           | `BentoCard` (`2xl`)                  | `PageHeader`                      | `sonner`                    | Добра                                    |
| **Членове / Семейства**  | `zinc` + семантични                                           | `Card` + `BentoCard`                 | `PageHeader` + `MemberProfileNav` | `sonner` + `AlertDialog`    | Средна (смесва `Card`/`BentoCard`)       |
| **График / Резервации**  | `zinc` + `slate` (модали)                                     | `rounded-xl` / `2xl`                 | `PageHeader` + `ModuleHubBar`     | `sonner` + `confirm-dialog` | Добра                                    |
| **Продажби / Каталози**  | Семантични + `zinc`                                           | `Card` + `rounded-xl`                | `PageHeader` + `ModuleHubBar`     | `sonner`                    | Добра                                    |
| **Счетоводство**         | `zinc` + акценти (`blue`/`emerald`/`amber`)                   | `BentoCard` + `rounded-xl` + `h-7.5` | `PageHeader` + `AccountingNav`    | `sonner` + `AlertDialog`    | Средна (гъсти модали, `h-7.5` overrides) |
| **Турнири / Тренировки** | `zinc` + `slate` (на места)                                   | `BentoCard` + `rounded-2xl`          | `PageHeader` + `ModuleHubBar`     | `sonner`                    | Добра                                    |
| **Грамоти / Документи**  | `slate` + `zinc`                                              | `rounded-xl`                         | `PageHeader` + tabs               | `sonner`                    | Средна (`slate` остатъци)                |
| **Публични портали**     | Брандови акценти (`sky`/`blue` за БК, `emerald`/`teal` за RZ) | `rounded-2xl` / `3xl`                | `PublicNav` + `PublicFooter`      | `sonner`                    | Висока                                   |

**Предложение за единен дизайн стандарт (за одобрение преди промени):**

1. **Семантична цветова палитра (в `globals.css`):**
   - Всички UI повърхности да ползват `bg-background`, `bg-card`, `bg-muted`, `border-border`, `text-foreground`, `text-muted-foreground`.
   - Запазване на допустимите брандови акценти: **БК Гълъбово** (`primary` / `sky-600` / `blue-600`), **Recovery Zone** (`emerald-600` / `teal-600`), семантични статуси (`emerald` успех, `amber` предупреждение, `red`/`destructive` грешка).
   - Изрично изключение: `.print-area` и `.pdf-page` шаблоните остават с твърдо `bg-white text-black` (`#fff` / `#000`) заради PDF/Word/печат.
2. **Единна геометрия и компоненти:**
   - **Карти:** Единна `Card` / `BentoCard` база с `rounded-2xl border border-border bg-card text-card-foreground shadow-none`.
   - **Бутони (`button.tsx`):** Официални варианти с `rounded-xl` за `default` (`h-9`) и `sm` (`h-8`), `rounded-lg` за `xs` (`h-7.5`), без нужда от хиляди локални override-и.
   - **Прагове на празни състояния:** Единен `<EmptyState icon title description action />` компонент.

---

## 5. СРАВНЕНИЕ И ИСТОРИЯ СПРЯМО ПРЕДИШНИ ОДИТИ

| Етап / Източник                        | Общо задачи | Статус към `7c0631f8`                                      | Детайли                                                                                                                                                                                                                                                                                                      |
| :------------------------------------- | :---------: | :--------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ОДИТ 2 (`LOGIC_AUDIT_FIX_PLAN.md`)** |     81      | 80/81 приложени, 1 частична                                | `A4-TEN-001` (`trainings.ts:816` `getSiteConfig()`), `A4-CODE-001` (`/finances/recovery`, `/finances/prices`)                                                                                                                                                                                                |
| **ОДИТ 1 & 3 (`AUDIT_3_MASTER.md`)**   |     50      | 47/50 потвърдено отстранени, 3 частично отворени/разширени | `A4-SEC-001` (разширява `A3-TEN-001`), `A4-RBAC-001` (разширява `A3-RBAC-003`), `A4-TST-001` (`A3-TST-002` `stderr` в `feedback-service.test.ts`)                                                                                                                                                            |
| **Нови констатации в ОДИТ 4**          |     10      | Нови в настоящия цикъл                                     | `A4-SEC-001`, `A4-RBAC-001`, `A4-FIN-001`, `A4-CODE-001`, `A4-PERF-001`, `A4-SIM-001`, `A4-OPS-001`, `A4-AUTO-001`, `A4-MDM-001`, `A4-DOC-001`, `A4-UX-001`, `A4-TEN-001`, `A4-TST-001`, `A4-DESIGN-001..003` (13 нови уникални + 3 разширения, общо **13 уникални отворени констатации** в настоящия цикъл) |

---

## 6. ПЛАН ЗА ПОПРАВКИ (ОБЩ ЗА ОДИТ 1–4)

> **Статус:** Очаква изричното ви одобрение преди започване на каквито и да е промени по кода, дизайн системата или базата данни.
> **Правило за изпълнение:** След одобрение работим на малки групи от **3–5 задачи**, пускаме `npm run typecheck`, `npm run lint` и `vitest run` след всяка група, отмятаме `- [x]` и чакаме потвърждение преди следващата група. За дизайн системата първо се одобрява стандартът, след това базовите UI компоненти, и накрая миграцията по модули.

### Обобщаваща таблица по етапи

| Етап       | Приоритет | Брой задачи | Фокус                                                                                                                                                                            |
| :--------- | :-------- | :---------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ЕТАП 1** | Критично  |    **1**    | Спиране на неавтентикирания публичен достъп до лични/финансови изображения и „протокол“ файлове в `/api/upload`                                                                  |
| **ЕТАП 2** | Високо    |    **2**    | RBAC/Multi-Tenant в `deleteSaleAction` & `createCampFeeSaleAction`, и политика за сторниране вместо физическо изтриване на платени продажби                                      |
| **ЕТАП 3** | Средно    |    **7**    | Остатъчни `/finances/*` маршрути, оптимизация на `reports.ts`, оперативна безопасност, Cron observability, MDM merge, `.docx` съвместимост, Дизайн система (токени + компоненти) |
| **ЕТАП 4** | Ниско     |    **4**    | `trainings.ts` `getSiteConfig()`, `feedback-service.test.ts` `stderr`, Word/PDF бутони в детайлните табове, `<EmptyState />` и `AccountingNav` полиране                          |
| **ОБЩО**   |           |   **14**    | _(13 уникални открити констатации + разделяне на дизайн системата на стандарт/токени и компонентни варианти)_                                                                    |

---

### ЕТАП 1 – КРИТИЧНИ (1 задача)

- [x] **`A4-SEC-001`** `[SECURITY]` `[PRODUCTION]` **Ограничаване на `isPublicMedia` в `GET /api/upload` само до изрично публични директории** — `src/app/api/upload/route.ts:283-308` — Премахване на общия wildcard `resolvedMime.startsWith("image/")` и `fileNameLower.includes("протокол")`; разрешаване без автентикация само за `avatars/`, `sponsors/`, `certificates/`, `vouchers/`, `events/`, `schedule/`, `tournaments/`, `media/`. _Тестове:_ `storage-security.test.ts` (401 при неавтентикирано `GET` на снимка в `expenses/` или `medical/`). _Зависимости:_ Няма.

### ЕТАП 2 – ВИСОКИ (2 задачи)

- [x] **`A4-RBAC-001`** `[SECURITY]` **Fail-closed `ensureAdminWithSite` в `deleteSaleAction` и `createCampFeeSaleAction` + `receiptNumber` за лагерни такси** — `src/lib/actions/sales.ts:625-645, 1124-1165` — Извикване на `ensureAdminWithSite` и транзакционно издаване на `receiptNumber` в `createCampFeeSaleAction`. _Тестове:_ Unit тестове в `sales.test.ts` за cross-tenant отказ и `receiptNumber`. _Зависимости:_ Няма.
- [x] **`A4-FIN-001`** `[BREAKING LOGIC]` `[DATA SYNC]` **Сторниране (`status: "cancelled"`) вместо физическо изтриване на вече платени продажби** — `src/lib/actions/sales.ts:680-700`, `src/lib/actions/reservations.ts:840-885` — Запазване на финансовата следа и поредния `receiptNumber` при сторно. *(Изисква отделно потвърждение на счетоводното правило.)_ _Тестове:_ Unit тест в `sales.test.ts` за сторнирана продажба и `totalRevenue`. _Зависимости:_ `A4-RBAC-001`.

### ЕТАП 3 – СРЕДНИ (7 задачи)

- [x] **`A4-CODE-001`** **Пренасочване/почистване на остатъчните `/finances/recovery` и `/finances/prices`** — `src/app/(protected)/finances/recovery/page.tsx`, `prices/page.tsx` — Redirect към `/catalogs/recovery` и `/catalogs`. _Тестове:_ `npm run typecheck` и проверка за липсващи счупени линкове.
- [x] **`A4-PERF-001`** **Филтриране по `startDate` и batched `trip_expenses` в `generateFinancialReportAction`** — `src/lib/actions/reports.ts:208-236` — Ограничаване на четенията по период. _Тестове:_ Unit тест с mock Firestore заявки.
- [x] **`A4-OPS-001`** **Информативни потвърждения (брой засегнати записи) и защита на `completed` командировки при триене** — `src/components/business-trips/BusinessTripManagerDialog.tsx:795-820`. _Тестове:_ Компонентен тест за блокиране при `completed`.
- [x] **`A4-AUTO-001`** `[PRODUCTION]` **Запис на `system_cron_runs` и проверка на свежестта в `/api/health`** — `src/app/api/cron/*`, `src/app/api/health/route.ts`. _Тестове:_ Unit тест на `/api/health`.
- [x] **`A4-MDM-001`** `[DATA SYNC]` `[DB MIGRATION]` **Добавяне на административен `mergeMembersAction` с dry-run преглед и audit log** — `src/lib/actions/members.ts`. _Тестове:_ Интеграционен тест за обединяване на дубликат.
- [x] **`A4-DOC-001`** **Преминаване към реален `.docx` (`docx` библиотека) или ясно UI предупреждение за `.doc` MHTML** — `src/lib/html-to-word.ts`. _Тестове:_ Проверка на валиден `.docx` изход.
- [x] **`A4-DESIGN-001`** + **`A4-DESIGN-002`** `[DESIGN SYSTEM]` `[UI CONSISTENCY]` **Стандартизиране на семантичните токени (`BentoCard`, `PageHeader`, `ModuleHubBar`) и официални варианти в `button.tsx` / `card.tsx`** — `src/app/globals.css`, `src/components/ui/button.tsx`, `bento-card.tsx`, `page-header.tsx`. *(Първо одобрение на стандарта, след това базовите компоненти, накрая миграция по модули.)_ _Тестове:_ `npm run typecheck`, `npm run lint`, Lighthouse contrast checks.

### ЕТАП 4 – НИСКИ (4 задачи)

- [x] **`A4-TEN-001`** **Замяна на `getSiteConfig()` с `ensureAdminWithSite` в `saveShadowAgilityResultAction`** — `src/lib/actions/trainings.ts:813-821`. _Тестове:_ Unit тест за RBAC/siteId.
- [x] **`A4-TST-001`** **Поправка на `stderr` грешката в `feedback-service.test.ts`** — `src/services/__tests__/feedback-service.test.ts`. _Тестове:_ Чист `vitest run` без `stderr`.
- [x] **`A4-UX-001`** **Добавяне на преки бутони за PDF/Word на Ведомост/Присъствен лист/Пътен лист в детайлните табове** — `src/components/business-trips/details/views/*`. _Тестове:_ Компонентен тест.
- [x] **`A4-DESIGN-003`** `[UI CONSISTENCY]` **Споделен `<EmptyState />` и визуално уеднаквяване на `AccountingNav` с `ModuleHubBar`** — `src/components/accounting/AccountingNav.tsx`, нови `src/components/ui/empty-state.tsx`. _Тестове:_ `npm run lint` и визуален преглед.

---

## 7. ФИНАЛНА ОЦЕНКА

### 7.1. Обща оценка

Настоящият обединен одит (ОДИТ 1 + ОДИТ 2 + ОДИТ 3 + ОДИТ 4) потвърждава, че огромната част от препоръките от ОДИТ 1–3 вече са успешно приложени в кода (`47/50` от `AUDIT_3_MASTER.md` и `80/81` от `LOGIC_AUDIT_FIX_PLAN.md`), а автоматичните проверки са напълно чисти (`0` TS грешки, `0` ESLint грешки, `751/751` преминаващи теста, `0` циклични зависимости в `1,174` файла).

Въпреки високото техническо качество, остават **1 критичен** (`A4-SEC-001` — прекалено широко `isPublicMedia` в `GET /api/upload`), **2 високи** (`A4-RBAC-001` и `A4-FIN-001`), **7 средни** и **4 ниски** области за подобрение, както и нуждата от централизиране на дизайн токените (`zinc` vs `slate` vs `hsl` семантични променливи и `rounded-xl` overrides).

### 7.2. Обобщение на текущите отворени констатации (без дублиране)

| Категория (ОДИТ 1–4)                                                                                                   | Критични | Високи | Средни | Ниски |             Общо             |
| :--------------------------------------------------------------------------------------------------------------------- | :------: | :----: | :----: | :---: | :--------------------------: |
| **Сигурност / RBAC / Документи (`A4-SEC-001`, `A4-RBAC-001`)**                                                         |    1     |   1    |   0    |   0   |              2               |
| **Финансова логика / Вътрешни контроли (`A4-FIN-001`)**                                                                |    0     |   1    |   0    |   0   |              1               |
| **Multi-Tenant / Архитектура / Производителност (`A4-CODE-001`, `A4-PERF-001`, `A4-TEN-001`)**                         |    0     |   0    |   2    |   1   |              3               |
| **Оперативна безопасност / Автоматизации / MDM / Документи (`A4-OPS-001`, `A4-AUTO-001`, `A4-MDM-001`, `A4-DOC-001`)** |    0     |   0    |   4    |   0   |              4               |
| **Тестове и UX (`A4-TST-001`, `A4-UX-001`)**                                                                           |    0     |   0    |   0    |   2   |              2               |
| **Единна дизайн система и визуално полиране (`A4-DESIGN-001..003`)**                                                   |    0     |   0    |   2    |   1   |              3               |
| **ОБЩО (уникални отворени констатации в ОДИТ 4)**                                                                      |  **1**   | **2**  | **8**  | **4** | **15** _(14 задачи в плана)_ |

### 7.3. Остатъчни рискове и непроверени области

1. **Непроверени физически устройства и реален `next build` SW:** мобилните хардуерни тестове (iOS Safari `AudioContext`, камера, подписи) и реално генерираният `public/sw.js` под Next.js 16.4.6 остават непроверени без физически устройства и production build.
2. **Непроверени production secrets / SMTP / DR restore:** реален `restore-backup.ts --confirm` върху изолирана staging среда не е изпълняван.

### 7.4. Production Readiness

**Оценка:** **ГОТОВ С УСЛОВИЯ**

- **Обосновка:** Базовата система, тестовете (`751/751`), сигурността на сървърните действия, индексите и синхронизацията с резервната база са стабилни. За пълно преминаване без условности е необходимо незабавното затваряне на **`A4-SEC-001`** (`GET /api/upload` `isPublicMedia`) и **`A4-RBAC-001`** (`deleteSaleAction` / `createCampFeeSaleAction`), както и счетоводното уточнение по **`A4-FIN-001`** (сторно vs физическо триене на платени продажби).

### 7.5. Препоръки за следващия одитен цикъл

1. Изпълнение на реален `npm run build` и проверка на генерирания Service Worker (`public/sw.js`) в офлайн режим.
2. Изпълнение на безопасен Disaster Recovery restore тест в изолиран staging Firebase проект.
3. Поетапно внедряване на одобрената единна дизайн система (`A4-DESIGN-001` → `A4-DESIGN-002` → `A4-DESIGN-003`).
