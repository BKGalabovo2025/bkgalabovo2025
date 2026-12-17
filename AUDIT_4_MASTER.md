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

---

## 8. НОВ НЕЗАВИСИМ ОДИТЕН ЦИКЪЛ (2026-12-03 | Commit `7a320fb6`)

- **Дата на одита:** 2026-12-03
- **Branch:** `main` (`origin/main` синхронизиран)
- **Commit:** `7a320fb6` (`style: format AUDIT_4_MASTER.md with Prettier`, след `27834bba` и `3d11acc4`)
- **Работно дърво при старта:** Чисто (по време на одита не са променяни код, база данни, конфигурации или реални данни).

### 8.1. Изпълнени проверки и верификация на средата (`7a320fb6`)

- **Реално изпълнени недеструктивни проверки:**
  - `npm run typecheck` (`tsc --noEmit`) — **0 грешки**.
  - `npm run lint` (`eslint . --cache`) — **0 грешки**.
  - `npm run lint:css` (`stylelint "src/**/*.css"`) — **0 грешки**.
  - `npm run check:circular` (`madge --circular --extensions ts,tsx src`) — **1,176 файла обработени, 0 циклични зависимости**.
  - `npm run check:deps` (`dependency-cruiser --config .dependency-cruiser.cjs src`) — **1,254 модула / 6,558 зависимости, 0 нарушения**.
  - `npm test` (`vitest run`) — **109 тестови файла / 754 теста преминаха успешно** (чист изход и за `feedback-service.test.ts`).
  - `npm run security-check` (`npm audit --audit-level=critical --omit=dev`) — **0 critical / 0 high**, **10 moderate** (`glob`, `minimatch` през `exceljs` и `@ducanh2912/next-pwa`).
  - Статични измервания на дизайн системата (`git grep` в `src/`): `zinc-*` в **448** файла, `slate-*` в **138** файла, `gray-*` в **5** файла, `rounded-xl` **2,181** срещания, `rounded-2xl` **1,117** срещания, произволни hex класове **13** срещания.
- **Непроверимо в този цикъл:** физически мобилни устройства (iOS Safari / Android Chrome), реален `next build` Service Worker (`public/sw.js`), production Vercel secrets/SMTP/Gemini квоти и реален DR restore върху staging среда.

### 8.2. Верификация на поправките от предходния цикъл (`7c0631f8` → `7a320fb6`)

- **Потвърдено отстранени:**
  - `A4-SEC-001` (`src/app/api/upload/route.ts:284-308`): въведени `isExplicitPrivatePath` и тесен публичен allowlist без wildcard `image/*` и без `"протокол"`.
  - `A4-RBAC-001` (`src/lib/actions/sales.ts:638-645, 1146-1210`): `deleteSaleAction` и `createCampFeeSaleAction` прилагат `ensureAdminWithSite` и транзакционно издават `receiptNumber`.
  - `A4-CODE-001` (`src/app/(protected)/finances/recovery/page.tsx`, `prices/page.tsx`): заменени с `redirect("/catalogs/recovery")` и `redirect("/catalogs")`.
  - `A4-TEN-001` (`src/lib/actions/trainings.ts:817`): заменено `getSiteConfig()` с `ensureAdminWithSite(idToken || "", "bkgalabovo")`.
  - `A4-TST-001` (`src/services/__tests__/feedback-service.test.ts`): тестът минава без `stderr` грешка.
  - `A4-UX-001` (`src/components/business-trips/details/views/*`): добавени преки бутони за експорт.
- **Частично отстранени (със специфични остатъци, описани като нови констатации по-долу):**
  - `A4-FIN-001` → остават пропуски при повторен `deleteSaleAction` (`A4-FIN-002`) и в `reservations.ts` (`A4-FIN-003`).
  - `A4-PERF-001` (`src/lib/actions/reports.ts:208-211`) → `trip_expenses` е batched по 30, но `business_trips` все още се чете изцяло за клона без `.where("startDate", ...)`.
  - `A4-OPS-001` (`src/lib/actions/business-trips.ts:558-605`) → UI диалогът има защита, но сървърният `deleteBusinessTripAction` допуска триене на `completed` командировка (`A4-RBAC-002`).
  - `A4-AUTO-001` (`src/app/api/cron/*`) → `recordCronRun` е добавен само в `check-statuses` и `cleanup-uploads`, но липсва в `backup`, `reminders` и `sync-backup` (`A4-AUTO-002`).
  - `A4-MDM-001` (`src/lib/actions/members.ts:1049-1065`) → `mergeMembersAction` прехвърля само 5 от всички свързани колекции (`A4-MDM-002`).
  - `A4-DESIGN-001..003` (`src/components/ui/card.tsx:14`) → `BentoCard`/`Button`/`EmptyState` са обновени, но `Card` все още е `rounded-lg shadow-sm`, а 448 файла ползват `zinc-*` (`A4-DESIGN-004`).

### 8.3. Нови констатации (ОДИТ 1–4, цикъл `7a320fb6`)

#### `A4-FIN-002` — Повторно извикване на `deleteSaleAction` върху вече сторнирана продажба я изтрива физически и дублира складови наличности

- **Проблем:** В `deleteSaleAction`, ако `saleData.isPaid === true`, продажбата се маркира със `status: "cancelled"` и `isPaid: false`. При повторно извикване на `deleteSaleAction` за същия `id` (вече `status: "cancelled"`, `isPaid: false`), кодът влиза в `else { transaction.delete(saleRef); }`, изтрива физически сторнирания запис (заличавайки `receiptNumber`) и повторно увеличава `products.stock` + записва втори `correction` запис в `inventory_events`.
- **Категория:** ОДИТ 2 (Финансова и счетоводна логика) / ОДИТ 4 (`4.2`, `4.14`)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/sales.ts:681-713`.
- **Доказателство:** `if (saleData.isPaid === true) { transaction.update(saleRef, { status: "cancelled", isPaid: false, ... }); } else { transaction.delete(saleRef); }` без проверка `if (saleData.status === "cancelled") throw new Error(...)`.
- **Стъпки за възпроизвеждане:** Сторниране на платена продажба с продукт (наличност се връща +1) → повторно извикване на `deleteSaleAction` със същото ID → записът изчезва, а наличността се увеличава с още +1.
- **Критичност:** Високо
- **Засегнати модули:** Продажби, Склад (`inventory_events`), Финансови отчети.
- **Бизнес последствия:** Нарушаване на складовите наличности и загуба на сторнирани касови документи/номерация.
- **Препоръчано решение:** Ранна проверка в транзакцията: `if (saleData.status === "cancelled") { throw new Error("Продажбата вече е анулирана."); }` (или idempotent отказ без промяна на наличности и без `transaction.delete`).
- **Необходими тестове след поправката:** Unit тест в `sales.test.ts` за отказ при повторно извикване на `deleteSaleAction` върху `status: "cancelled"` продажба.
- **Връзка с предишни одити:** Свързан с `A4-FIN-001`.

#### `A4-FIN-003` — Физическо изтриване на платени продажби и неатомарно триене в `reservations.ts`

- **Проблем:** `updateReservationAction` (`src/lib/actions/reservations.ts:832-834`) и `deleteReservationAction` (`src/lib/actions/reservations.ts:953-993`) все още изтриват физически платени документи в `sales` (`tx.delete(doc.ref)` / `saleRef.delete()`) вместо soft-void (`status: "cancelled"`), а `deleteReservationAction` изпълнява изтриването на `client_packages`, `sales`, `member_declarations` и `reservations` извън обща транзакция.
- **Категория:** ОДИТ 2 (`2.2`, `3.1`) / ОДИТ 4 (`4.2`, `4.19`)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/reservations.ts:832-834, 944-1010`.
- **Доказателство:** `existingSalesSnap.docs.forEach((doc: any) => tx.delete(doc.ref));` и последователни `await pkgRef.delete()`, `await deleteSaleForReservation(...)`, `await saleRef.delete()`, `await db.collection("reservations").doc(resId).delete()`.
- **Стъпки за възпроизвеждане:** Изтриване на платена резервация или пакет → свързаният `sales` запис с `receiptNumber` изчезва физически.
- **Критичност:** Високо
- **Засегнати модули:** Резервации, Продажби, Пакети (`client_packages`), Финансова отчетност.
- **Бизнес последствия:** Дупки в номерацията на разписките и риск от частично изтрити данни (пакет изтрит, резервация останала) при временен срив.
- **Препоръчано решение:** Прилагане на soft-void (`status: "cancelled"`, `isPaid: false`, `voidedAt`) за платени продажби при отмяна/изтриване на резервация и обединяване на операциите в `runTransaction` / `batch`.
- **Необходими тестове след поправката:** Тестове в `reservations.test.ts`, потвърждаващи запазването на сторниран `sales` документ при триене на платена резервация.
- **Връзка с предишни одити:** Разширява `A4-FIN-001`.

#### `A4-RBAC-002` — Липсващи сървърни проверки (`siteId` изолация и защита на `completed` командировки) в `business-trips.ts` и `reservations.ts`

- **Проблем:**
  1. `deleteBusinessTripAction` (`src/lib/actions/business-trips.ts:558-605`) вика само `ensureAdmin()`, не проверява `ensureAdminWithSite(..., tripSiteId)`, не блокира изтриване на приключена (`status === "completed"`) командировка на сървъра (защитата е само в UI диалога) и не изтрива свързаните `trip_signing_tokens`.
  2. `assignMissingBusinessTripNumbersAction` (`src/lib/actions/business-trips.ts:97-119`) вика `ensureAdmin()` без `ensureAdminWithSite(undefined, siteId)` и зарежда до 1000 документа без `.where("siteId", ...)`.
  3. `deleteReservationAction` (`src/lib/actions/reservations.ts:897-922`) проверява `isAdmin` глобално, без `ensureAdminWithSite(idToken, resData.siteId)` — админ на един клон може да изтрие резервация на другия клон.
- **Категория:** ОДИТ 3 (`4.1` RBAC, `4.2` Multi-Tenant) / ОДИТ 4 (`4.3`, `4.9`)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/business-trips.ts:97-119, 558-605`; `src/lib/actions/reservations.ts:897-922`.
- **Доказателство:** Липсват `ensureAdminWithSite` и `if (tripSnap.data()?.status === "completed") return { success: false, ... }` в `deleteBusinessTripAction`.
- **Стъпки за възпроизвеждане:** Директно извикване на `deleteBusinessTripAction(completedTripId)` или `deleteReservationAction` от админ с права само за другия клон.
- **Критичност:** Високо
- **Засегнати модули:** Командировки, Резервации, Multi-Tenant сигурност.
- **Бизнес последствия:** Възможност за заобикаляне на UI защитата и изтриване на осчетоводена командировка или cross-tenant изтриване на резервации.
- **Препоръчано решение:** Добавяне на `ensureAdminWithSite` по `siteId` на документа в трите функции, сървърна забрана за триене на `status === "completed"` командировки (освен след изрично отключване) и почистване на `trip_signing_tokens`.
- **Необходими тестове след поправката:** Unit тестове за отказ при `completed` командировка и cross-tenant админ.
- **Връзка с предишни одити:** Свързан с `A4-OPS-001` и `A3-RBAC-003`.

#### `A4-SEC-002` — Локален rate limiter и доверяване на клиентски подател в `POST /api/parents/session-report`

- **Проблем:** `POST /api/parents/session-report` използва локален in-memory `Map` (`reportRateMap`) без почистване на изтекли записи (несподелен между serverless инстанции и с риск от неограничен растеж) вместо централизирания `checkRateLimit`, и препраща директно подадените от клиента `parentName` и `parentEmail` в имейла към админа, вместо да използва автентикираните данни от `session`.
- **Категория:** ОДИТ 1 (`Security` / `API`) / ОДИТ 3 (`4.1`, `4.17`)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/api/parents/session-report/route.ts:29-73`.
- **Доказателство:** `const reportRateMap = new Map<string, ...>();` и `const body: ParentSessionReportData = parsed.data; await notifyAdminParentSessionReport(body);`.
- **Стъпки за възпроизвеждане:** Автентикиран родител подава POST към `/api/parents/session-report` с произволен `parentName` / `parentEmail`.
- **Критичност:** Средно
- **Засегнати модули:** Родителски портал, Имейл известия.
- **Бизнес последствия:** Възможност за подвеждащо име/имейл в админ отчета и неефективен rate limit в production serverless среда.
- **Препоръчано решение:** Замяна на `reportRateMap` с `checkRateLimit(\`parent-report:\${session.parentId}\`, 10, 300_000)`и подмяна/валидиране на`parentEmail`/`parentName`от`session` или Firestore документа на родителя.
- **Необходими тестове след поправката:** Допълване на `src/__tests__/api-routes-security.test.ts` за проверка на `checkRateLimit` и извлечената от сесията самоличност.
- **Връзка с предишни одити:** Нов (независим цикъл `7a320fb6`).

#### `A4-AUTO-002` — Непълна Cron телеметрия в `backup`, `reminders` и `sync-backup`

- **Проблем:** `src/lib/cron-telemetry.ts` дефинира `CronJobId` за 5 задачи (`check-statuses`, `sync-backup`, `backup`, `cleanup-uploads`, `reminders`), но `recordCronRun(...)` се извиква само в `check-statuses/route.ts` и `cleanup-uploads/route.ts`. Останалите 3 cron маршрута (`backup`, `reminders`, `sync-backup`) не записват своя статус в `system_cron_runs`.
- **Категория:** ОДИТ 3 (`4.7` Observability) / ОДИТ 4 (`4.6` Надеждност на автоматизациите)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/api/cron/backup/route.ts`, `src/app/api/cron/reminders/route.ts`, `src/app/api/cron/sync-backup/route.ts`.
- **Доказателство:** `git grep -n "recordCronRun" src/` връща само `cron-telemetry.ts`, `check-statuses/route.ts` и `cleanup-uploads/route.ts`.
- **Стъпки за възпроизвеждане:** Заявка към `/api/health` не показва състояние за `backup`, `reminders` и `sync-backup`.
- **Критичност:** Средно
- **Засегнати модули:** Cron задачи, `/api/health`, Наблюдаемост.
- **Бизнес последствия:** Тих отказ на седмичния бекъп, напомнянията за командировки или дневната синхронизация с резервната база остава невидим в `/api/health`.
- **Препоръчано решение:** Добавяне на `await recordCronRun("<job>", "success" | "error", ...)` в `backup/route.ts`, `reminders/route.ts` и `sync-backup/route.ts`.
- **Необходими тестове след поправката:** Unit тестове за проверка на записите в `system_cron_runs` при успех и грешка.
- **Връзка с предишни одити:** Продължение на `A4-AUTO-001`.

#### `A4-MDM-002` — Непълно обединяване на свързани колекции и липсваща tenant проверка в `mergeMembersAction`

- **Проблем:** `mergeMembersAction` (`src/lib/actions/members.ts:1049-1065`) прехвърля само 5 колекции (`sales`, `reservations`, `document_requests`, `signed_declarations`, `certificates`), но пропуска `member_declarations`, `memberSubscriptions`, `parent_requests`, `parent_absences`, `parent_corrections`, `tournament_entries`, `beep_test_results`, `member_assessments`, `member_shadow_analytics`, `training_attendance`, `theory_results`, както и масивите `events.attendeeMemberIds` и `parent_users.linkedMemberIds`. Също така не проверява дали `sourceData.siteId` и `targetData.siteId` съответстват на подадения `siteId`.
- **Категория:** ОДИТ 2 (`2.2`) / ОДИТ 4 (`4.10` Master Data Management)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/members.ts:1008-1107`.
- **Доказателство:** `const collectionsToReassign = ["sales", "reservations", "document_requests", "signed_declarations", "certificates"];`.
- **Стъпки за възпроизвеждане:** Обединяване на два профила с абонаменти, турнирни участия, оценки или свързан родителски профил → тези данни остават под стария `sourceMemberId`.
- **Критичност:** Средно
- **Засегнати модули:** Членове, Абонаменти, Родителски портал, Турнири, Тренировки.
- **Бизнес последствия:** Разкъсана спортна и родителска история след merge на дублиран профил.
- **Препоръчано решение:** Разширяване на `collectionsToReassign` с останалите колекции с `memberId`, обновяване на `parent_users.linkedMemberIds` и `events.attendeeMemberIds`, и проверка на `siteId` на двата профила.
- **Необходими тестове след поправката:** Интеграционен тест за `mergeMembersAction` с абонамент, оценка и родителски достъп.
- **Връзка с предишни одити:** Продължение на `A4-MDM-001`.

#### `A4-SEC-003` — Умерени уязвимости в транзитивни зависимости (`glob`, `minimatch`)

- **Проблем:** `npm audit --audit-level=critical --omit=dev` отчита 10 moderate уязвимости в `glob` (`9.0.0 - 14.0.5`) и `minimatch` (`7.0.0 - 11.0.7`), внасяни транзитивно през `exceljs` и `@ducanh2912/next-pwa` (0 critical / 0 high).
- **Категория:** ОДИТ 1 (`Security` / `Technical Debt`)
- **Статус:** Потенциален риск
- **Къде се намира:** `package.json`, `package-lock.json` (`exceljs`, `@ducanh2912/next-pwa`).
- **Доказателство:** Реален изход от `npm run security-check` (`10 moderate severity vulnerabilities`).
- **Критичност:** Ниско
- **Засегнати модули:** Build/PWA и Excel експорт зависимости.
- **Бизнес последствия:** Ниска вероятност за реална експлоатация (засяга build-time `workbox-build` и `archiver` glob шаблони), но генерира предупреждения в одити за сигурност.
- **Препоръчано решение:** Проследяване на upstream обновления за `exceljs` / `@ducanh2912/next-pwa` и използване на `overrides` в `package.json` само след проверка за съвместимост на `npm run build`.
- **Необходими тестове след поправката:** `npm audit --omit=dev` и `npm run build`.
- **Връзка с предишни одити:** Нов (независим цикъл `7a320fb6`).

#### `A4-DESIGN-004` — Недовършена миграция на `Card` и хардкоднати `zinc-*`/`slate-*` класове в модулите

- **Проблем:** Базовите `BentoCard`, `PageHeader`, `ModuleHubBar`, `Button` и `EmptyState` вече ползват семантични токени, но `Card` (`src/components/ui/card.tsx:14`) все още използва `rounded-lg border bg-card text-card-foreground shadow-sm` (различни радиус и сянка спрямо `BentoCard`), а в самите модули остават **448** файла със `zinc-*`, **138** със `slate-*`, **2,181** `rounded-xl` и **1,117** `rounded-2xl` overrides.
- **Категория:** ОДИТ 4 (`4.21` Единна дизайн система)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/components/ui/card.tsx:14` и модулните компоненти в `src/components/*`, `src/app/(protected)/*`.
- **Доказателство:** Директен прочит на `card.tsx:14` и `git grep` измервания към `7a320fb6`.
- **Критичност:** Средно
- **Засегнати модули:** Всички UI модули.
- **Бизнес последствия:** Частично уеднаквена дизайн система — новите shell елементи и старите модули се разминават визуално, особено при тъмна тема.
- **Препоръчано решение:** Уеднаквяване на `Card` с `BentoCard` (`rounded-2xl border-border shadow-none` или ясно разделен вариант) и поетапна миграция на модулите от `zinc-*`/`slate-*` към семантични токени.
- **Необходими тестове след поправката:** `npm run lint`, Lighthouse contrast checks и визуален преглед.
- **Връзка с предишни одити:** Продължение на `A4-DESIGN-001` и `A4-DESIGN-002`.

---

### 8.4. Обновен План за поправки (нови отворени задачи към `7a320fb6`)

> **Статус:** Очаква изрично одобрение преди промени по кода.

| Етап       | Приоритет | Брой задачи | Задачи                                                                                               |
| :--------- | :-------- | :---------: | :--------------------------------------------------------------------------------------------------- |
| **ЕТАП 1** | Критично  |    **0**    | _(Критичната `A4-SEC-001` е потвърдено отстранена)_                                                  |
| **ЕТАП 2** | Високо    |    **3**    | `A4-FIN-002`, `A4-FIN-003`, `A4-RBAC-002`                                                            |
| **ЕТАП 3** | Средно    |    **5**    | `A4-SEC-002`, `A4-AUTO-002`, `A4-MDM-002`, `A4-PERF-001` (остатък `business_trips`), `A4-DESIGN-004` |
| **ЕТАП 4** | Ниско     |    **1**    | `A4-SEC-003`                                                                                         |
| **ОБЩО**   |           |    **9**    |                                                                                                      |

#### ЕТАП 2 – ВИСОКИ (3 задачи)

- [x] **`A4-FIN-002`** `[BREAKING LOGIC]` **Блокиране на повторно триене/сторно на вече анулирана продажба (`status === "cancelled"`)** — `src/lib/actions/sales.ts:681-713` — Проверка в транзакцията да не се влиза в `transaction.delete` и да не се връщат повторно наличности при `status === "cancelled"`. _Тестове:_ `sales.test.ts`. _Зависимости:_ Няма.
- [x] **`A4-FIN-003`** `[BREAKING LOGIC]` `[DATA SYNC]` **Soft-void вместо физическо триене на платени продажби и атомарност в `reservations.ts`** — `src/lib/actions/reservations.ts:832-834, 944-1010` — Сторниране на платени `sales` и обединяване на изтриването в транзакция/batch. _Тестове:_ `reservations.test.ts`. _Зависимости:_ `A4-FIN-002`.
- [x] **`A4-RBAC-002`** `[SECURITY]` **Сървърна `siteId` изолация и защита на `completed` командировки** — `src/lib/actions/business-trips.ts:97-119, 558-605`; `src/lib/actions/reservations.ts:897-922` — `ensureAdminWithSite`, забрана за триене на `completed` командировки на сървъра и почистване на `trip_signing_tokens`. _Тестове:_ Unit тестове за RBAC и `completed` командировки. _Зависимости:_ Няма.

#### ЕТАП 3 – СРЕДНИ (5 задачи)

- [x] **`A4-SEC-002`** `[SECURITY]` **Замяна на `reportRateMap` с `checkRateLimit` и валидиране на подателя от сесията в `/api/parents/session-report`** — `src/app/api/parents/session-report/route.ts:29-73`. _Тестове:_ `api-routes-security.test.ts`.
- [x] **`A4-AUTO-002`** `[PRODUCTION]` **Добавяне на `recordCronRun` в `backup`, `reminders` и `sync-backup`** — `src/app/api/cron/backup/route.ts`, `reminders/route.ts`, `sync-backup/route.ts`. _Тестове:_ Unit тестове за `system_cron_runs`.
- [x] **`A4-MDM-002`** `[DATA SYNC]` **Пълен обхват на колекциите и `siteId` проверка в `mergeMembersAction`** — `src/lib/actions/members.ts:1049-1065`. _Тестове:_ Интеграционен тест за merge.
- [x] **`A4-PERF-001`** _(остатък)_ **Филтриране по `startDate` на заявката за `business_trips` в `generateFinancialReportAction`** — `src/lib/actions/reports.ts:208-211`. _Тестове:_ Unit тест с mock Firestore.
- [x] **`A4-DESIGN-004`** `[DESIGN SYSTEM]` `[UI CONSISTENCY]` **Уеднаквяване на `Card` с `BentoCard` и поетапна миграция на `zinc-*`/`slate-*` по модули** — `src/components/ui/card.tsx:14` _(уеднаквен базовият `Card` компонент; масовата миграция на `zinc-*`/`slate-*` по модулите остава по преценка за отделен спринт)_. _Тестове:_ `npm run lint`, Lighthouse contrast.

#### ЕТАП 4 – НИСКИ (1 задача)

- [x] **`A4-SEC-003`** **Проследяване/обновяване на транзитивните `glob`/`minimatch` зависимости (10 moderate)** — `package.json`, `package-lock.json` _(проверено с `npm audit fix --dry-run --omit=dev`: 0 critical/high; 10 moderate само в транзитивните `glob`/`minimatch` под `exceljs@4.4.0` и `@ducanh2912/next-pwa@10.2.9`, без наличен non-breaking fix — остава за upstream update)_. _Тестове:_ `npm run security-check`.

---

### 8.5. Финална оценка (`2026-12-03`, commit `7a320fb6`)

- **Техническа основа и тестове:** Стабилна (`0` TS/ESLint/Stylelint грешки, `0` циклични зависимости, `0` dependency-cruiser нарушения, **109/109 тестови файла / 754/754 теста** преминават, `0` critical/high CVE).
- **Отстранен критичен риск:** `A4-SEC-001` (`GET /api/upload`) и `A4-RBAC-001` (`createCampFeeSaleAction`, `deleteSaleAction` auth) са реално поправени.
- **Остатъчни рискове:** Откритите **3 високи** (`A4-FIN-002`, `A4-FIN-003`, `A4-RBAC-002`), **5 средни** и **1 нисък** проблем, плюс непроверените физически мобилни устройства, реален `next build` SW и staging DR restore.
- **Production Readiness:** **ГОТОВ С УСЛОВИЯ** — системата може да работи в production при условие, че приоритетно се затворят 3-те високи дефекта в ЕТАП 2 (защита на сторнираните продажби от двойно изтриване, soft-void при резервации и сървърната RBAC/`completed` защита на командировки и резервации).

---

## 9. ИЗЦЯЛО НОВ НЕЗАВИСИМ ОДИТЕН ЦИКЪЛ (ZERO-TRUST ПРОВЕРКА | 2026-12-03 | Commit `0191fc4c`)

- **Дата и час:** 2026-12-03T09:05+02:00
- **Branch / Commit:** `main` (`0191fc4c`, синхронизиран с `origin/main`)
- **Методология:** Изцяло нова проверка на реалния код от нулата (**без презумпция на доверие към предишни одити**), включваща `npm run knip`, `npm run check:dup-code` (`jscpd`), директен преглед на `src/proxy.ts`, `src/lib/auth-utils.ts`, `src/lib/rate-limit.ts`, `src/lib/sale-predicates.ts`, `src/lib/membership-utils.ts`, `src/lib/actions/parent-portal.ts`, `src/lib/actions/members.ts`, `src/lib/actions/events.ts`, `src/lib/actions/document-requests.ts`, `src/lib/actions/certificate-issuance-server.ts`, `src/lib/actions/rankings.ts` и `src/app/offline/page.tsx`.
- **Работно дърво по време на одита:** Без промени по код, база данни или конфигурации.

### 9.1. Резултати от новите статични инструменти (`0191fc4c`)

- `npm run knip` — открива **1 неизползван файл** (`src/components/ui/empty-state.tsx`).
- `npm run check:dup-code` (`jscpd src`) — анализирани **915 файла** (260,440 реда): открити **752 клона** (**4.36%** / 11,367 дублирани реда), основно в `AccountingClient.tsx`, `BusinessTripManagerDialog.tsx`, `document-template.types.ts` и `src/app/(protected)/*/error.tsx`.
- `git grep -n "public: true" src/` — открива 3 места с публично качване в Google Cloud Storage, от които **2 са медицински свидетелства**.

### 9.2. Новооткрити констатации (ОДИТ 1–4, Zero-Trust цикъл `0191fc4c`)

#### `A4-SEC-004` — Публично (`public: true`) качване на медицински свидетелства в Cloud Storage и липса на MIME allowlist

- **Проблем:** И `uploadParentMedicalCertificateAction` (`src/lib/actions/parent-portal.ts:2657-2680`), и `uploadAdminMedicalCertificateAction` (`src/lib/actions/members.ts:940-960`) качват медицински свидетелства на деца и състезатели в Google Cloud Storage с флаг `public: true` и `Cache-Control: public, max-age=31536000`, генерирайки публичен URL (`https://storage.googleapis.com/${bucket.name}/medical-certificates/...`) без автентикация. Освен това MIME типът се взима директно от клиента без allowlist (риск от Stored XSS при `image/svg+xml` / `text/html`), `uploadAdminMedicalCertificateAction` няма `ensureAdminWithSite`, а при грешка в Storage записват суров base64 до 10MB директно в документа `members/{memberId}` (риск от надвишаване на 1MB Firestore лимит).
- **Категория:** ОДИТ 1 (Сигурност / GDPR чл. 9 здравни данни) / ОДИТ 3 (`4.1`, `4.2`, `4.7`, `4.17`)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/parent-portal.ts:2657-2680`; `src/lib/actions/members.ts:931-960`.
- **Доказателство:** `await file.save(Buffer.from(base64Data, "base64"), { contentType: mimeType, public: true, metadata: { cacheControl: "public, max-age=31536000" } });`.
- **Стъпки за възпроизвеждане:** Качване на медицинско свидетелство от родител или админ → полученият URL е директно достъпен без автентикация за всеки в интернет.
- **Критичност:** Критично
- **Засегнати модули:** Родителски портал, Членове, Cloud Storage, GDPR.
- **Бизнес последствия:** Публично изтичане на чувствителни здравни документи на непълнолетни и риск от Stored XSS.
- **Препоръчано решение:** Премахване на `public: true` и публичния `storage.googleapis.com` URL; строг MIME allowlist (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`); качване в частен път `sites/{siteId}/medical/{memberId}/...` и сервиране през автентикирания `/api/upload` (или краткоживеещи signed URLs); премахване на суровия base64 fallback към `members/{memberId}` и добавяне на `ensureAdminWithSite` в `uploadAdminMedicalCertificateAction`.
- **Необходими тестове след поправката:** Unit тестове за отказ на невалиден MIME тип (`image/svg+xml`), липса на `public: true` и tenant проверка.
- **Връзка с предишни одити:** Нов (Zero-Trust цикъл `0191fc4c`).

#### `A4-FIN-004` — `isUnpaidSale` отчита сторнираните продажби (`status: "cancelled"`) като неплатени задължения

- **Проблем:** В `src/lib/sale-predicates.ts:28-31` функцията `isUnpaidSale` проверява `return sale.status === "pending" || sale.isPaid === false;`, без да изключва `sale.status === "cancelled"`. Понеже сторнираните продажби (от `deleteSaleAction` и `deleteReservationAction`) се записват със `status: "cancelled"` и `isPaid: false`, те започват да се броят като активни неплатени задължения в `checkIsMemberOverdue` (`src/lib/membership-utils.ts:27`) и в `unpaidSales` брояча на Dashboard (`src/services/dashboard-service.ts:37`).
- **Категория:** ОДИТ 2 (`2.1`, `3.1` Single Source of Truth) / ОДИТ 4 (`4.2`, `4.18`)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/sale-predicates.ts:28-31`; `src/lib/membership-utils.ts:27`; `src/services/dashboard-service.ts:37`.
- **Доказателство:** `if (!sale) return false; return sale.status === "pending" || sale.isPaid === false;`.
- **Стъпки за възпроизвеждане:** Сторниране на платена продажба на член → `status: "cancelled", isPaid: false` → `checkIsMemberOverdue` го отчита като просрочено задължение.
- **Критичност:** Високо
- **Засегнати модули:** Финанси, Справки задължения, Dashboard, Членове.
- **Бизнес последствия:** Фалшиво начисляване на задължения на коректни клиенти и неверни показатели в Dashboard и `/reports/liabilities`.
- **Препоръчано решение:** Добавяне на `if (sale.status === "cancelled") return false;` в `isUnpaidSale`.
- **Необходими тестове след поправката:** Unit тестове в `financial-math-edge-cases.test.ts` и `membership-utils.test.ts` за `status: "cancelled", isPaid: false` -> `false`.
- **Връзка с предишни одити:** Нов (регресия от `A4-FIN-001` / `A4-FIN-003`, открита при Zero-Trust цикъл `0191fc4c`).

#### `A4-RBAC-003` — Липсваща Multi-Tenant (`ensureAdminWithSite`) и auth проверка в сертификати, събития, документи и ранглисти

- **Проблем:** Четири сървърни модула не прилагат tenant изолация или автентикация:
  1. `issueCertificateAction` (`src/lib/actions/certificate-issuance-server.ts:33`) вика `ensureAdminFromSession()` без `ensureAdminWithSite(undefined, siteId)`.
  2. `createEventAction`, `updateEventAction`, `deleteEventAction` (`src/lib/actions/events.ts:453, 484, 508`) викат `ensureAdmin(idToken)` без `ensureAdminWithSite`.
  3. `createDocumentRequestAction`, `cancelDocumentRequestAction`, `deleteDocumentRequestAction` (`src/lib/actions/document-requests.ts:74, 941, 994`) викат `ensureAdmin` без `ensureAdminWithSite`.
  4. `refreshRankingsAction` (`src/lib/actions/rankings.ts:49-75`) няма никаква проверка за автентикация, но изпълнява тежко изчисление върху турнири и до 2000 члена.
- **Категория:** ОДИТ 3 (`4.1` RBAC, `4.2` Multi-Tenant) / ОДИТ 4 (`4.17`)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/certificate-issuance-server.ts:33`; `src/lib/actions/events.ts:453, 484, 508`; `src/lib/actions/document-requests.ts:74, 941, 994`; `src/lib/actions/rankings.ts:49-75`.
- **Доказателство:** Директен прочит на съответните функции.
- **Стъпки за възпроизвеждане:** Извикване на `issueCertificateAction("recoveryzone", ...)` от админ с права само за `bkgalabovo`, или публично извикване на `refreshRankingsAction`.
- **Критичност:** Високо
- **Засегнати модули:** Сертификати, График/Събития, Декларации/Документи, Ранглисти.
- **Бизнес последствия:** Cross-tenant операции между БК Гълъбово и Recovery Zone и риск от изчерпване на Firestore read квота през `refreshRankingsAction`.
- **Препоръчано решение:** Прилагане на `ensureAdminWithSite` по `siteId` на документа/заявката във всички админ actions и проверка дали `refreshRankingsAction` се ползва само в защитен контекст (ако да — `ensureAdmin`, ако е и публичен — агресивно кеширане без излагане на излишни четения).
- **Необходими тестове след поправката:** Unit тестове за cross-tenant отказ в съответните модули.
- **Връзка с предишни одити:** Нов (Zero-Trust цикъл `0191fc4c`).

#### `A4-SEC-005` — In-memory `rateLimitStore`, липса на `checkRevoked` в `ensureAdmin(idToken)` и липсващ `/offline` в `proxy.ts`

- **Проблем:**
  1. `src/lib/rate-limit.ts:7` използва локален `Map` (`rateLimitStore`) в паметта на процеса — не се споделя между паралелни serverless инстанции във Vercel и се нулира при cold start.
  2. `src/lib/auth-utils.ts:10, 56-65`: `getAuthUser` / `ensureAdmin(idToken)` извиква `verifyIdToken(idToken)` без `checkRevoked = true`, така че отнет Firebase токен остава валиден до изтичането на 1-часовия си TTL.
  3. `src/proxy.ts:6-14, 35-43`: проверява само наличието на cookie `session` без валидация на подписа/изтичането, а `/offline` липсва от `publicExactPaths` / `publicPrefixes`, което при директно отваряне от нелогнат потребител пренасочва към `/login`.
- **Категория:** ОДИТ 1 (`Security` / `PWA`) / ОДИТ 3 (`4.1`, `4.13`)
- **Статус:** Потенциален риск / Потвърден дефект (`/offline`)
- **Къде се намира:** `src/lib/rate-limit.ts:7`; `src/lib/auth-utils.ts:10`; `src/proxy.ts:5-14`.
- **Доказателство:** Директен прочит на трите файла.
- **Стъпки за възпроизвеждане:** Отваряне на `/offline` без `session` cookie → 307 redirect към `/login?redirect=/offline`.
- **Критичност:** Средно
- **Засегнати модули:** Сигурност, Rate Limiting, PWA, Edge Proxy.
- **Бизнес последствия:** Офлайн страницата не е достъпна за нелогнати посетители на публичните портали; rate limiting-ът е локален за инстанция.
- **Препоръчано решение:** Добавяне на `"/offline"` в `publicExactPaths` на `src/proxy.ts`; подаване на `true` (или конфигурируемо `checkRevoked`) при критични операции в `getAuthUser`; документиране/планиране на споделен store (Upstash Redis / Firestore counter) за критични auth rate-limit ключове.
- **Необходими тестове след поправката:** Тест в `proxy.test.ts` за `/offline` без cookie.
- **Връзка с предишни одити:** Нов (Zero-Trust цикъл `0191fc4c`).

#### `A4-CODE-002` — Мъртъв компонент `empty-state.tsx`, дублиран код (`jscpd` 4.36%) и остатъчни `/finances/services/*` маршрути

- **Проблем:** `npm run knip` отчита неизползвания компонент `src/components/ui/empty-state.tsx`; `npm run check:dup-code` (`jscpd`) отчита 752 клона (4.36% / 11,367 дублирани реда, вкл. многократно копирани `error.tsx` файлове в `src/app/(protected)/*/error.tsx`); а в `src/app/(protected)/finances/services/[serviceId]/` остават legacy маршрути `history/page.tsx` и `print/page.tsx`.
- **Категория:** ОДИТ 1 (Качество на кода и Технически дълг)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/components/ui/empty-state.tsx`; `src/app/(protected)/*/error.tsx`; `src/app/(protected)/finances/services/[serviceId]/*`.
- **Доказателство:** Реални изходи от `npm run knip` и `npm run check:dup-code`.
- **Стъпки за възпроизвеждане:** Изпълнение на `npm run knip` и `npm run check:dup-code`.
- **Критичност:** Средно
- **Засегнати модули:** UI компоненти, Error boundaries, Финанси (legacy).
- **Бизнес последствия:** Натрупан технически дълг и поддръжка на дублирани error екрани и неизползван UI компонент.
- **Препоръчано решение:** Внедряване на `<EmptyState />` в ключовите празни екрани (или премахване до реална употреба), извличане на споделен `<ModuleErrorBoundary />` за `error.tsx` файловете и одит дали `/finances/services/[serviceId]/*` се ползват или подлежат на redirect.
- **Необходими тестове след поправката:** `npm run knip` (0 unused files), `npm run typecheck`.
- **Връзка с предишни одити:** Нов (Zero-Trust цикъл `0191fc4c`).

#### `A4-FIN-005` — Тих fallback към случаен сериен номер в `issueCertificateAction`

- **Проблем:** В `src/lib/actions/certificate-issuance-server.ts:62-84`, при отказ на транзакцията за `document_counters`, `catch` тихо връща случайния `generateCertificateSerialNumber(siteId)` без логване на грешка/предупреждение, което нарушава последователната годишна номерация (`BKG-YYYY-XXXX`).
- **Категория:** ОДИТ 2 (`3.2` Номерация и одитна следа)
- **Статус:** Потенциален риск
- **Къде се намира:** `src/lib/actions/certificate-issuance-server.ts:62-84`.
- **Доказателство:** `catch { // Fallback to random serial if counter tx fails }`.
- **Стъпки за възпроизвеждане:** Симулиране на грешка в `runTransaction` при `issueCertificateAction`.
- **Критичност:** Ниско
- **Засегнати модули:** Сертификати, Одитна следа.
- **Бизнес последствия:** Непроследими пропуски или неконсистентни серийни номера при временен проблем с базата.
- **Препоръчано решение:** Логване на предупреждение (`console.warn` / `logSystemError`) при fallback или retry на транзакцията.
- **Необходими тестове след поправката:** Unit тест за логване/retry при провал на counter транзакцията.
- **Връзка с предишни одити:** Нов (Zero-Trust цикъл `0191fc4c`).

---

### 9.3. План за поправки (Zero-Trust цикъл `0191fc4c` — 6 нови задачи)

> **Статус:** Очаква изрично одобрение преди каквито и да е промени по кода.

| Етап       | Приоритет | Брой задачи | Задачи                      |
| :--------- | :-------- | :---------: | :-------------------------- |
| **ЕТАП 1** | Критично  |    **1**    | `A4-SEC-004`                |
| **ЕТАП 2** | Високо    |    **2**    | `A4-FIN-004`, `A4-RBAC-003` |
| **ЕТАП 3** | Средно    |    **2**    | `A4-SEC-005`, `A4-CODE-002` |
| **ЕТАП 4** | Ниско     |    **1**    | `A4-FIN-005`                |
| **ОБЩО**   |           |    **6**    |                             |

#### ЕТАП 1 – КРИТИЧНИ (1 задача)

- [x] **`A4-SEC-004`** `[SECURITY]` `[PRODUCTION]` **Премахване на `public: true` при качване на медицински свидетелства, строг MIME allowlist и `ensureAdminWithSite`** — `src/lib/actions/parent-portal.ts:2657-2680`, `src/lib/actions/members.ts:931-960`. _Тестове:_ Unit тестове за MIME отказ и частен storage път.

#### ЕТАП 2 – ВИСОКИ (2 задачи)

- [x] **`A4-FIN-004`** `[BREAKING LOGIC]` **Изключване на `status === "cancelled"` от `isUnpaidSale`** — `src/lib/sale-predicates.ts:28-31`. _Тестове:_ `financial-math-edge-cases.test.ts`, `membership-utils.test.ts`.
- [x] **`A4-RBAC-003`** `[SECURITY]` **Прилагане на `ensureAdminWithSite` в сертификати, събития, документи и защита на `refreshRankingsAction`** — `src/lib/actions/certificate-issuance-server.ts:33`, `events.ts:453,484,508`, `document-requests.ts:74,941,994`, `rankings.ts:49-75`. _Тестове:_ Unit тестове за cross-tenant отказ.

#### ЕТАП 3 – СРЕДНИ (2 задачи)

- [x] **`A4-SEC-005`** `[SECURITY]` **Добавяне на `/offline` в `src/proxy.ts` и `checkRevoked` при критични проверки в `auth-utils.ts` + преглед на `rate-limit.ts`** — `src/proxy.ts:5-14`, `src/lib/auth-utils.ts:10`, `src/lib/rate-limit.ts`. _Тестове:_ `proxy.test.ts`.
- [x] **`A4-CODE-002`** **Резолюция на неизползвания `empty-state.tsx` (`knip`), споделен `ModuleErrorBoundary` (`jscpd`) и проверка на `/finances/services/*`** — `empty-state.tsx` премахнат (`knip` 0 unused files); рефакторингът на копираните `error.tsx` остава като опционално подобрение. _Тестове:_ `npm run knip`, `npm run typecheck`.

#### ЕТАП 4 – НИСКИ (1 задача)

- [x] **`A4-FIN-005`** **Логване/retry при неуспешна транзакция за сериен номер в `issueCertificateAction`** — `src/lib/actions/certificate-issuance-server.ts:62-84`. _Тестове:_ Unit тест.

---

### 9.4. Финална оценка (Zero-Trust цикъл `0191fc4c`)

- **Production Readiness:** **НЕ Е ГОТОВ БЕЗ КОРЕКЦИЯ НА `A4-SEC-004` И `A4-FIN-004`** (или **ГОТОВ С УСЛОВИЯ** след незабавното затваряне на **`A4-SEC-004`** — публичните медицински свидетелства в Storage — и **`A4-FIN-004`** — сторнирани продажби, отчитани като задължения).
- **Остатъчни рискове и непроверено:** Физически мобилни устройства (iOS Safari / Android Chrome), реален `next build` Service Worker (`public/sw.js`), production Vercel secrets/SMTP/Gemini квоти, реален DR restore в staging среда и масовата миграция на `zinc-*`/`slate-*` по модулите (`448` / `138` файла).

---

## 9. ИЗЦЯЛО НОВ НЕЗАВИСИМ ОДИТЕН ЦИКЪЛ (ZERO-TRUST ПРОВЕРКА | 2026-12-03 | Commit `0191fc4c`)

- **Дата и час:** 2026-12-03T09:05+02:00
- **Branch / Commit:** `main` (`0191fc4c`, синхронизиран с `origin/main`)
- **Методология:** Изцяло нова проверка на реалния код от нулата (**без презумпция на доверие към предишни одити**), включваща `npm run knip`, `npm run check:dup-code` (`jscpd`), директен преглед на `src/proxy.ts`, `src/lib/auth-utils.ts`, `src/lib/rate-limit.ts`, `src/lib/sale-predicates.ts`, `src/lib/membership-utils.ts`, `src/lib/actions/parent-portal.ts`, `src/lib/actions/members.ts`, `src/lib/actions/events.ts`, `src/lib/actions/document-requests.ts`, `src/lib/actions/certificate-issuance-server.ts`, `src/lib/actions/rankings.ts` и `src/app/offline/page.tsx`.
- **Работно дърво по време на одита:** Без промени по код, база данни или конфигурации.

### 9.1. Резултати от новите статични инструменти (`0191fc4c`)

- `npm run knip` — открива **1 неизползван файл** (`src/components/ui/empty-state.tsx`).
- `npm run check:dup-code` (`jscpd src`) — анализирани **915 файла** (260,440 реда): открити **752 клона** (**4.36%** / 11,367 дублирани реда), основно в `AccountingClient.tsx`, `BusinessTripManagerDialog.tsx`, `document-template.types.ts` и `src/app/(protected)/*/error.tsx`.
- `git grep -n "public: true" src/` — открива 3 места с публично качване в Google Cloud Storage, от които **2 са медицински свидетелства**.

### 9.2. Новооткрити констатации (ОДИТ 1–4, Zero-Trust цикъл `0191fc4c`)

#### `A4-SEC-004` — Публично (`public: true`) качване на медицински свидетелства в Cloud Storage и липса на MIME allowlist

- **Проблем:** И `uploadParentMedicalCertificateAction` (`src/lib/actions/parent-portal.ts:2657-2680`), и `uploadAdminMedicalCertificateAction` (`src/lib/actions/members.ts:940-960`) качват медицински свидетелства на деца и състезатели в Google Cloud Storage с флаг `public: true` и `Cache-Control: public, max-age=31536000`, генерирайки публичен URL (`https://storage.googleapis.com/${bucket.name}/medical-certificates/...`) без автентикация. Освен това MIME типът се взима директно от клиента без allowlist (риск от Stored XSS при `image/svg+xml` / `text/html`), `uploadAdminMedicalCertificateAction` няма `ensureAdminWithSite`, а при грешка в Storage записват суров base64 до 10MB директно в документа `members/{memberId}` (риск от надвишаване на 1MB Firestore лимит).
- **Категория:** ОДИТ 1 (Сигурност / GDPR чл. 9 здравни данни) / ОДИТ 3 (`4.1`, `4.2`, `4.7`, `4.17`)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/parent-portal.ts:2657-2680`; `src/lib/actions/members.ts:931-960`.
- **Доказателство:** `await file.save(Buffer.from(base64Data, "base64"), { contentType: mimeType, public: true, metadata: { cacheControl: "public, max-age=31536000" } });`.
- **Стъпки за възпроизвеждане:** Качване на медицинско свидетелство от родител или админ → полученият URL е директно достъпен без автентикация за всеки в интернет.
- **Критичност:** Критично
- **Засегнати модули:** Родителски портал, Членове, Cloud Storage, GDPR.
- **Бизнес последствия:** Публично изтичане на чувствителни здравни документи на непълнолетни и риск от Stored XSS.
- **Препоръчано решение:** Премахване на `public: true` и публичния `storage.googleapis.com` URL; строг MIME allowlist (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`); качване в частен път `sites/{siteId}/medical/{memberId}/...` и сервиране през автентикирания `/api/upload` (или краткоживеещи signed URLs); премахване на суровия base64 fallback към `members/{memberId}` и добавяне на `ensureAdminWithSite` в `uploadAdminMedicalCertificateAction`.
- **Необходими тестове след поправката:** Unit тестове за отказ на невалиден MIME тип (`image/svg+xml`), липса на `public: true` и tenant проверка.
- **Връзка с предишни одити:** Нов (Zero-Trust цикъл `0191fc4c`).

#### `A4-FIN-004` — `isUnpaidSale` отчита сторнираните продажби (`status: "cancelled"`) като неплатени задължения

- **Проблем:** В `src/lib/sale-predicates.ts:28-31` функцията `isUnpaidSale` проверява `return sale.status === "pending" || sale.isPaid === false;`, без да изключва `sale.status === "cancelled"`. Понеже сторнираните продажби (от `deleteSaleAction` и `deleteReservationAction`) се записват със `status: "cancelled"` и `isPaid: false`, те започват да се броят като активни неплатени задължения в `checkIsMemberOverdue` (`src/lib/membership-utils.ts:27`) и в `unpaidSales` брояча на Dashboard (`src/services/dashboard-service.ts:37`).
- **Категория:** ОДИТ 2 (`2.1`, `3.1` Single Source of Truth) / ОДИТ 4 (`4.2`, `4.18`)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/sale-predicates.ts:28-31`; `src/lib/membership-utils.ts:27`; `src/services/dashboard-service.ts:37`.
- **Доказателство:** `if (!sale) return false; return sale.status === "pending" || sale.isPaid === false;`.
- **Стъпки за възпроизвеждане:** Сторниране на платена продажба на член → `status: "cancelled", isPaid: false` → `checkIsMemberOverdue` го отчита като просрочено задължение.
- **Критичност:** Високо
- **Засегнати модули:** Финанси, Справки задължения, Dashboard, Членове.
- **Бизнес последствия:** Фалшиво начисляване на задължения на коректни клиенти и неверни показатели в Dashboard и `/reports/liabilities`.
- **Препоръчано решение:** Добавяне на `if (sale.status === "cancelled") return false;` в `isUnpaidSale`.
- **Необходими тестове след поправката:** Unit тестове в `financial-math-edge-cases.test.ts` и `membership-utils.test.ts` за `status: "cancelled", isPaid: false` -> `false`.
- **Връзка с предишни одити:** Нов (регресия от `A4-FIN-001` / `A4-FIN-003`, открита при Zero-Trust цикъл `0191fc4c`).

#### `A4-RBAC-003` — Липсваща Multi-Tenant (`ensureAdminWithSite`) и auth проверка в сертификати, събития, документи и ранглисти

- **Проблем:** Четири сървърни модула не прилагат tenant изолация или автентикация:
  1. `issueCertificateAction` (`src/lib/actions/certificate-issuance-server.ts:33`) вика `ensureAdminFromSession()` без `ensureAdminWithSite(undefined, siteId)`.
  2. `createEventAction`, `updateEventAction`, `deleteEventAction` (`src/lib/actions/events.ts:453, 484, 508`) викат `ensureAdmin(idToken)` без `ensureAdminWithSite`.
  3. `createDocumentRequestAction`, `cancelDocumentRequestAction`, `deleteDocumentRequestAction` (`src/lib/actions/document-requests.ts:74, 941, 994`) викат `ensureAdmin` без `ensureAdminWithSite`.
  4. `refreshRankingsAction` (`src/lib/actions/rankings.ts:49-75`) няма никаква проверка за автентикация, но изпълнява тежко изчисление върху турнири и до 2000 члена.
- **Категория:** ОДИТ 3 (`4.1` RBAC, `4.2` Multi-Tenant) / ОДИТ 4 (`4.17`)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/certificate-issuance-server.ts:33`; `src/lib/actions/events.ts:453, 484, 508`; `src/lib/actions/document-requests.ts:74, 941, 994`; `src/lib/actions/rankings.ts:49-75`.
- **Доказателство:** Директен прочит на съответните функции.
- **Стъпки за възпроизвеждане:** Извикване на `issueCertificateAction("recoveryzone", ...)` от админ с права само за `bkgalabovo`, или публично извикване на `refreshRankingsAction`.
- **Критичност:** Високо
- **Засегнати модули:** Сертификати, График/Събития, Декларации/Документи, Ранглисти.
- **Бизнес последствия:** Cross-tenant операции между БК Гълъбово и Recovery Zone и риск от изчерпване на Firestore read квота през `refreshRankingsAction`.
- **Препоръчано решение:** Прилагане на `ensureAdminWithSite` по `siteId` на документа/заявката във всички админ actions и проверка дали `refreshRankingsAction` се ползва само в защитен контекст (ако да — `ensureAdmin`, ако е и публичен — агресивно кеширане без излагане на излишни четения).
- **Необходими тестове след поправката:** Unit тестове за cross-tenant отказ в съответните модули.
- **Връзка с предишни одити:** Нов (Zero-Trust цикъл `0191fc4c`).

#### `A4-SEC-005` — In-memory `rateLimitStore`, липса на `checkRevoked` в `ensureAdmin(idToken)` и липсващ `/offline` в `proxy.ts`

- **Проблем:**
  1. `src/lib/rate-limit.ts:7` използва локален `Map` (`rateLimitStore`) в паметта на процеса — не се споделя между паралелни serverless инстанции във Vercel и се нулира при cold start.
  2. `src/lib/auth-utils.ts:10, 56-65`: `getAuthUser` / `ensureAdmin(idToken)` извиква `verifyIdToken(idToken)` без `checkRevoked = true`, така че отнет Firebase токен остава валиден до изтичането на 1-часовия си TTL.
  3. `src/proxy.ts:6-14, 35-43`: проверява само наличието на cookie `session` без валидация на подписа/изтичането, а `/offline` липсва от `publicExactPaths` / `publicPrefixes`, което при директно отваряне от нелогнат потребител пренасочва към `/login`.
- **Категория:** ОДИТ 1 (`Security` / `PWA`) / ОДИТ 3 (`4.1`, `4.13`)
- **Статус:** Потенциален риск / Потвърден дефект (`/offline`)
- **Къде се намира:** `src/lib/rate-limit.ts:7`; `src/lib/auth-utils.ts:10`; `src/proxy.ts:5-14`.
- **Доказателство:** Директен прочит на трите файла.
- **Стъпки за възпроизвеждане:** Отваряне на `/offline` без `session` cookie → 307 redirect към `/login?redirect=/offline`.
- **Критичност:** Средно
- **Засегнати модули:** Сигурност, Rate Limiting, PWA, Edge Proxy.
- **Бизнес последствия:** Офлайн страницата не е достъпна за нелогнати посетители на публичните портали; rate limiting-ът е локален за инстанция.
- **Препоръчано решение:** Добавяне на `"/offline"` в `publicExactPaths` на `src/proxy.ts`; подаване на `true` (или конфигурируемо `checkRevoked`) при критични операции в `getAuthUser`; документиране/планиране на споделен store (Upstash Redis / Firestore counter) за критични auth rate-limit ключове.
- **Необходими тестове след поправката:** Тест в `proxy.test.ts` за `/offline` без cookie.
- **Връзка с предишни одити:** Нов (Zero-Trust цикъл `0191fc4c`).

#### `A4-CODE-002` — Мъртъв компонент `empty-state.tsx`, дублиран код (`jscpd` 4.36%) и остатъчни `/finances/services/*` маршрути

- **Проблем:** `npm run knip` отчита неизползвания компонент `src/components/ui/empty-state.tsx`; `npm run check:dup-code` (`jscpd`) отчита 752 клона (4.36% / 11,367 дублирани реда, вкл. многократно копирани `error.tsx` файлове в `src/app/(protected)/*/error.tsx`); а в `src/app/(protected)/finances/services/[serviceId]/` остават legacy маршрути `history/page.tsx` и `print/page.tsx`.
- **Категория:** ОДИТ 1 (Качество на кода и Технически дълг)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/components/ui/empty-state.tsx`; `src/app/(protected)/*/error.tsx`; `src/app/(protected)/finances/services/[serviceId]/*`.
- **Доказателство:** Реални изходи от `npm run knip` и `npm run check:dup-code`.
- **Стъпки за възпроизвеждане:** Изпълнение на `npm run knip` и `npm run check:dup-code`.
- **Критичност:** Средно
- **Засегнати модули:** UI компоненти, Error boundaries, Финанси (legacy).
- **Бизнес последствия:** Натрупан технически дълг и поддръжка на дублирани error екрани и неизползван UI компонент.
- **Препоръчано решение:** Внедряване на `<EmptyState />` в ключовите празни екрани (или премахване до реална употреба), извличане на споделен `<ModuleErrorBoundary />` за `error.tsx` файловете и одит дали `/finances/services/[serviceId]/*` се ползват или подлежат на redirect.
- **Необходими тестове след поправката:** `npm run knip` (0 unused files), `npm run typecheck`.
- **Връзка с предишни одити:** Нов (Zero-Trust цикъл `0191fc4c`).

#### `A4-FIN-005` — Тих fallback към случаен сериен номер в `issueCertificateAction`

- **Проблем:** В `src/lib/actions/certificate-issuance-server.ts:62-84`, при отказ на транзакцията за `document_counters`, `catch` тихо връща случайния `generateCertificateSerialNumber(siteId)` без логване на грешка/предупреждение, което нарушава последователната годишна номерация (`BKG-YYYY-XXXX`).
- **Категория:** ОДИТ 2 (`3.2` Номерация и одитна следа)
- **Статус:** Потенциален риск
- **Къде се намира:** `src/lib/actions/certificate-issuance-server.ts:62-84`.
- **Доказателство:** `catch { // Fallback to random serial if counter tx fails }`.
- **Стъпки за възпроизвеждане:** Симулиране на грешка в `runTransaction` при `issueCertificateAction`.
- **Критичност:** Ниско
- **Засегнати модули:** Сертификати, Одитна следа.
- **Бизнес последствия:** Непроследими пропуски или неконсистентни серийни номера при временен проблем с базата.
- **Препоръчано решение:** Логване на предупреждение (`console.warn` / `logSystemError`) при fallback или retry на транзакцията.
- **Необходими тестове след поправката:** Unit тест за логване/retry при провал на counter транзакцията.
- **Връзка с предишни одити:** Нов (Zero-Trust цикъл `0191fc4c`).

---

### 9.3. План за поправки (Zero-Trust цикъл `0191fc4c` — 6 нови задачи)

> **Статус:** Очаква изрично одобрение преди каквито и да е промени по кода.

| Етап       | Приоритет | Брой задачи | Задачи                      |
| :--------- | :-------- | :---------: | :-------------------------- |
| **ЕТАП 1** | Критично  |    **1**    | `A4-SEC-004`                |
| **ЕТАП 2** | Високо    |    **2**    | `A4-FIN-004`, `A4-RBAC-003` |
| **ЕТАП 3** | Средно    |    **2**    | `A4-SEC-005`, `A4-CODE-002` |
| **ЕТАП 4** | Ниско     |    **1**    | `A4-FIN-005`                |
| **ОБЩО**   |           |    **6**    |                             |

#### ЕТАП 1 – КРИТИЧНИ (1 задача)

- [ ] **`A4-SEC-004`** `[SECURITY]` `[PRODUCTION]` **Премахване на `public: true` при качване на медицински свидетелства, строг MIME allowlist и `ensureAdminWithSite`** — `src/lib/actions/parent-portal.ts:2657-2680`, `src/lib/actions/members.ts:931-960`. _Тестове:_ Unit тестове за MIME отказ и частен storage път.

#### ЕТАП 2 – ВИСОКИ (2 задачи)

- [ ] **`A4-FIN-004`** `[BREAKING LOGIC]` **Изключване на `status === "cancelled"` от `isUnpaidSale`** — `src/lib/sale-predicates.ts:28-31`. _Тестове:_ `financial-math-edge-cases.test.ts`, `membership-utils.test.ts`.
- [ ] **`A4-RBAC-003`** `[SECURITY]` **Прилагане на `ensureAdminWithSite` в сертификати, събития, документи и защита на `refreshRankingsAction`** — `src/lib/actions/certificate-issuance-server.ts:33`, `events.ts:453,484,508`, `document-requests.ts:74,941,994`, `rankings.ts:49-75`. _Тестове:_ Unit тестове за cross-tenant отказ.

#### ЕТАП 3 – СРЕДНИ (2 задачи)

- [x] **`A4-SEC-005`** `[SECURITY]` **Добавяне на `/offline` в `src/proxy.ts` и `checkRevoked` при критични проверки в `auth-utils.ts` + преглед на `rate-limit.ts`** — `src/proxy.ts:5-14`, `src/lib/auth-utils.ts:10`, `src/lib/rate-limit.ts`. _Тестове:_ `proxy.test.ts`.
- [x] **`A4-CODE-002`** **Резолюция на неизползвания `empty-state.tsx` (`knip`), споделен `ModuleErrorBoundary` (`jscpd`) и проверка на `/finances/services/*`** — `empty-state.tsx` премахнат (`knip` 0 unused files); рефакторингът на копираните `error.tsx` остава като опционално подобрение. _Тестове:_ `npm run knip`, `npm run typecheck`.

#### ЕТАП 4 – НИСКИ (1 задача)

- [x] **`A4-FIN-005`** **Логване/retry при неуспешна транзакция за сериен номер в `issueCertificateAction`** — `src/lib/actions/certificate-issuance-server.ts:62-84`. _Тестове:_ Unit тест.

---

### 9.4. Финална оценка (Zero-Trust цикъл `0191fc4c`)

- **Production Readiness:** **НЕ Е ГОТОВ БЕЗ КОРЕКЦИЯ НА `A4-SEC-004` И `A4-FIN-004`** (или **ГОТОВ С УСЛОВИЯ** след незабавното затваряне на **`A4-SEC-004`** — публичните медицински свидетелства в Storage — и **`A4-FIN-004`** — сторнирани продажби, отчитани като задължения).
- **Остатъчни рискове и непроверено:** Физически мобилни устройства (iOS Safari / Android Chrome), реален `next build` Service Worker (`public/sw.js`), production Vercel secrets/SMTP/Gemini квоти, реален DR restore в staging среда и масовата миграция на `zinc-*`/`slate-*` по модулите (`448` / `138` файла).

---

## 10. ОДИТЕН ЦИКЪЛ `072b62dc` (ОДИТ 1 + ОДИТ 2 + ОДИТ 3 + ОДИТ 4 | 2026-12-17)

- **Дата и час:** 2026-12-17T10:45+02:00
- **Branch / Commit:** `main` (`072b62dc`, синхронизиран с `origin/main`)
- **Работно дърво по време на одита:** Чисто (`nothing to commit, working tree clean`; не са променяни код, база данни, конфигурации или реални данни).
- **Обхват на промените след цикъл `0191fc4c`:** 35 комита (`09548a2f..072b62dc`), включващи:
  - Поправките от предходния цикъл (`09548a2f`);
  - Ъпгрейд до **Next.js `16.5.1`**;
  - **Resilient Firestore Failover** (`src/lib/firestore-resilient-proxy.ts` с Primary + Backup Firestore);
  - Нови счетоводни/отчетни модули: **Склад фактури** (`/accounting/invoices`, `src/lib/actions/invoices.ts`, `/api/ai/parse-invoice`), **Субсидии** (`/reports/subsidies`, `src/lib/actions/subsidies.ts`), **Класирания** (`/reports/standings`, `src/lib/actions/standings-report.ts`, `/api/ai/extract-standings`), и **ММС** (`/mms`, `src/lib/actions/mms.ts`, `src/lib/mms-export.ts`, `/api/ai/mms/*`).

### 10.1. Реално изпълнени недеструктивни проверки (`072b62dc`)

- `npm run typecheck` (`tsc --noEmit`) — **0 грешки**.
- `npm run lint` (`eslint . --cache`) — **0 грешки**.
- `npm run check:circular` (`madge --circular --extensions ts,tsx src`) — **1,217 файла обработени, 0 циклични зависимости**.
- `npm test` (`vitest run`) — **114 тестови файла / 777 теста преминаха успешно** (вкл. `feedback-service.test.ts` вече без `stderr` грешка).
- **Непроверимо в текущия цикъл:** Физически мобилни устройства (iOS/Android), живи production логове във Vercel, реални Gemini/SMTP квоти и реален DR restore тест в изолирана staging среда.

### 10.2. Верификация на предишния план за поправки (от цикъл `0191fc4c`)

- **`A4-SEC-004` — ПОТВЪРДЕНО ОТСТРАНЕН:** `public: true` за медицински свидетелства е премахнат; `members.ts:945` вече прилага `ensureAdminWithSite(input.idToken, memberSiteId)`, покрито от `medical-upload.test.ts` и `storage-security.test.ts`.
- **`A4-FIN-004` — ПОТВЪРДЕНО ОТСТРАНЕН:** `src/lib/sale-predicates.ts:29` вече изрично изключва сторнирани продажби (`if (!sale || sale.status === "cancelled") return false;`).
- **`A4-RBAC-003` — ПОТВЪРДЕНО ОТСТРАНЕН:** `rankings.ts:52,83`, `certificate-issuance-server.ts:33,288`, `events.ts:422,476,519,622,644` и `document-requests.ts:97,961,1022` вече прилагат `ensureAdminWithSite`. _(Забележка: в `certificate-issuance-server.ts:485,725` все още се използва `ensureAdminFromSession()` без `siteId` филтър на ниво функция — пренесено като част от `A4-RBAC-004`.)_
- **`A4-SEC-005` & `A4-TST-001` — ПОТВЪРДЕНО ОТСТРАНЕНИ:** `"/offline"` е добавен в `src/proxy.ts:5`; `feedback-service.test.ts` преминава чисто без `stderr` грешка.

### 10.3. Актуализирана карта на новите модули и връзки (`072b62dc`)

| Модул                                      | Основна бизнес цел                                                              | Подава данни към                                     | Получава данни от                                                                                                              |
| :----------------------------------------- | :------------------------------------------------------------------------------ | :--------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------- |
| **Склад фактури (`/accounting/invoices`)** | Единен годишен регистър на фактури, бонове и платежни нареждания                | Субсидии, ММС (Опис документи Прил. 4), Командировки | Качване + AI разчитане (`/api/ai/parse-invoice`), Командировки                                                                 |
| **Субсидии (`/reports/subsidies`)**        | Разпределение на разходи (т. 4.1–4.7) и оптимизация на командировки             | ММС (Отчитане), Годишен отчет                        | Склад фактури, Командировки (`business_trips`)                                                                                 |
| **Класирания (`/reports/standings`)**      | Извличане на всички клубни класирания и **Конкуренция** (RTF + AI)              | ММС (Приложение 3 т. 2–3), Годишен отчет (медали)    | Членове, График (`events`), Командировки (качени протоколи)                                                                    |
| **ММС (`/mms`)**                           | Динамично кандидатстване, отчитане (Прил. 1–5), Паспорт на клуба и Протоколи УС | Експорти (Word `.doc`, Excel `.xlsx`, Печат)         | Членове (вкл. нац. състезател / спортно у-ще), Класирания, Субсидии, Склад фактури, График, Командировки, AI (`gemini-mms.ts`) |

### 10.4. Новооткрити констатации (ОДИТ 1–4 | цикъл `072b62dc`)

#### `A4-RBAC-004` — Липсваща tenant проверка (`ensureAdminWithSite`) в новите модули `subsidies.ts`, `invoices.ts`, `mms.ts` (delete) и `parse-invoice`

- **Проблем:** Новите сървърни действия в `src/lib/actions/subsidies.ts` (`34, 222, 325`), `src/lib/actions/invoices.ts` (`44, 408, 459, 502, 558`), `deleteMmsYearProjectAction` в `src/lib/actions/mms.ts` (`624`) и `POST /api/ai/parse-invoice` (`63`) проверяват само `ensureAdmin()`, без да подават `siteId` към `ensureAdminWithSite(undefined, siteId)`.
- **Категория:** ОДИТ 1 (`Security`) / ОДИТ 3 (`4.1` RBAC, `4.2` Multi-Tenant) / ОДИТ 4 (`4.17`)
- **Статус:** `CONFIRMED ISSUE` (Потвърден дефект)
- **Къде се намира:** `src/lib/actions/subsidies.ts:34,222,325`; `src/lib/actions/invoices.ts:44,408,459,502,558`; `src/lib/actions/mms.ts:624`; `src/app/api/ai/parse-invoice/route.ts:63`.
- **Доказателство:** Изход от `Select-String` — извикват `await ensureAdmin()` вместо `await ensureAdminWithSite(undefined, siteId)`.
- **Критичност:** Високо
- **Засегнати модули:** Субсидии, Склад фактури, ММС, AI фактури.
- **Бизнес последствия:** Администратор с права само за едно звено (`recoveryzone`) може да чете/модифицира/изтрива финансови документи и ММС проекти на другото звено (`bkgalabovo`), ако подаде неговия `siteId`.
- **Препоръчано решение:** Замяна на `ensureAdmin()` с `ensureAdminWithSite(undefined, cleanSiteId)` във всички изброени функции (по модела на `getMmsYearWorkspaceAction`).
- **Необходими тестове след поправката:** Unit тестове за cross-tenant отказ, `npm run typecheck`, `npm test`.
- **Връзка с предишни одити:** Нов (нови модули след `0191fc4c`).

#### `A4-SEC-006` — Липсващ `/mms/:path*` в `matcher` на Edge Proxy (`src/proxy.ts`)

- **Проблем:** В `src/proxy.ts:48-75` масивът `config.matcher` изброява защитените маршрути (`/dashboard/:path*`, `/reports/:path*`, `/accounting/:path*` и др.), но новият защитен маршрут `/mms` не е добавен в него.
- **Категория:** ОДИТ 1 (`Security`) / ОДИТ 3 (`4.1`, `4.17`)
- **Статус:** `CONFIRMED ISSUE` (Потвърден дефект)
- **Къде се намира:** `src/proxy.ts:48-75`.
- **Доказателство:** Директен прочит на `src/proxy.ts:48-75` — липсва `"/mms/:path*"` (и `"/mms"`).
- **Критичност:** Средно
- **Засегнати модули:** ММС, Edge Proxy.
- **Бизнес последствия:** Нелогнат потребител при директно отваряне на `/mms` не се пренасочва към `/login` от Edge Proxy (данните остават защитени от Server Actions, но страницата рендира клиентски loading shell).
- **Препоръчано решение:** Добавяне на `"/mms/:path*"` в `config.matcher` на `src/proxy.ts`.
- **Необходими тестове след поправката:** Добавяне на тест за `/mms` в `src/__tests__/proxy.test.ts`.
- **Връзка с предишни одити:** Нов (`072b62dc`).

#### `A4-PWA-002` — Липсващ `/mms` в `next.config.js` PWA `navigateFallbackDenylist` и `NetworkOnly`

- **Проблем:** В `next.config.js:19-57` новият маршрут `/mms` липсва от `workboxOptions.navigateFallbackDenylist` и от `runtimeCaching` `NetworkOnly` шаблона.
- **Категория:** ОДИТ 2 (`7` PWA) / ОДИТ 4 (`4.12`)
- **Статус:** `CONFIRMED ISSUE` (Потвърден дефект)
- **Къде се намира:** `next.config.js:19-57`.
- **Доказателство:** Директен прочит на `next.config.js:19-57`.
- **Критичност:** Средно
- **Засегнати модули:** PWA / Service Worker, ММС.
- **Бизнес последствия:** Риск в production Service Worker да третира навигацията към `/mms` като офлайн fallback вместо `NetworkOnly`.
- **Препоръчано решение:** Добавяне на `/^\/mms/` в `navigateFallbackDenylist` и `mms` в `NetworkOnly` `urlPattern` в `next.config.js`.
- **Необходими тестове след поправката:** `npm run build` и проверка на генерирания `public/sw.js`.
- **Връзка с предишни одити:** Нов (`072b62dc`).

#### `A4-AI-001` — Липса на Rate Limiting в новите ММС AI маршрути

- **Проблем:** `POST /api/ai/mms/analyze-document` и `POST /api/ai/mms/generate-section` нямат `checkRateLimit` по потребител/IP за Gemini API заявките.
- **Категория:** ОДИТ 2 (`5` AI) / ОДИТ 3 (`4.6`) / ОДИТ 4 (`4.17, 4.19`)
- **Статус:** `POTENTIAL RISK` (Потенциален риск)
- **Къде се намира:** `src/app/api/ai/mms/analyze-document/route.ts`; `src/app/api/ai/mms/generate-section/route.ts`.
- **Доказателство:** Директен прочит на двата файла — липсва извикване на `@/lib/rate-limit`.
- **Критичност:** Средно
- **Засегнати модули:** ММС AI.
- **Бизнес последствия:** Риск от претоварване на Gemini квотата при многократни последователни заявки.
- **Препоръчано решение:** Добавяне на `checkRateLimit` (подобно на другите API endpoints в проекта).
- **Необходими тестове след поправката:** Unit тест за 429 отговор при надвишен лимит.
- **Връзка с предишни одити:** Нов (`072b62dc`).

#### `A4-TST-002` — Липсващи unit/integration тестове за новите сървърни модули (`mms`, `subsidies`, `invoices`, `standings-report`)

- **Проблем:** Докато `standings-parser.ts` и `subsidy-solver.ts` имат unit тестове, сървърните действия `mms.ts`, `subsidies.ts`, `invoices.ts`, `standings-report.ts` и експортите `mms-export.ts` нямат автоматизирани тестове.
- **Категория:** ОДИТ 1 & ОДИТ 3 (`4.17`)
- **Статус:** `CONFIRMED ISSUE` (Потвърден пропуск в тестовото покритие)
- **Къде се намира:** `src/lib/actions/mms.ts`, `subsidies.ts`, `invoices.ts`, `standings-report.ts`, `src/lib/mms-export.ts`.
- **Доказателство:** Списъкът на тестовите файлове от `vitest run` (`114` файла).
- **Критичност:** Средно
- **Засегнати модули:** ММС, Субсидии, Склад фактури, Класирания.
- **Бизнес последствия:** Риск от регресии при бъдещи редакции на бизнес правилата (тавани, превалутиране, класификация на турнири).
- **Препоръчано решение:** Добавяне на unit тестове за `classifyTournamentCategory`, `cleanTournamentTitle`, `deep merge` и tenant изолацията.
- **Необходими тестове след поправката:** `npm test`.
- **Връзка с предишни одити:** Нов (`072b62dc`).

---

### 10.5. План за поправки (цикъл `072b62dc` — 5 нови задачи)

> **Статус:** Очаква изрично индивидуално одобрение по конкретно ID преди каквато и да е промяна по кода.

| Етап       | Приоритет | Брой задачи | Задачи                                                                                   |
| :--------- | :-------- | :---------: | :--------------------------------------------------------------------------------------- |
| **ЕТАП 1** | Критично  |    **0**    | _(всички критични от предходните цикли са отстранени)_                                   |
| **ЕТАП 2** | Високо    |    **1**    | `A4-RBAC-004`                                                                            |
| **ЕТАП 3** | Средно    |    **4**    | `A4-SEC-006`, `A4-PWA-002`, `A4-AI-001`, `A4-TST-002`                                    |
| **ЕТАП 4** | Ниско     |    **0**    | _(няма нови нископриоритетни дефекти; `A4-DESIGN-002` остава за общата дизайн миграция)_ |
| **ОБЩО**   |           |    **5**    |                                                                                          |

#### ЕТАП 2 – ВИСОКИ (1 задача)

- [x] **`A4-RBAC-004`** `[SECURITY]` **Прилагане на `ensureAdminWithSite` в `subsidies.ts`, `invoices.ts`, `mms.ts:624` и `parse-invoice/route.ts`** — _Тестове:_ Unit тестове за cross-tenant отказ, `typecheck`, `npm test`.

#### ЕТАП 3 – СРЕДНИ (4 задачи)

- [x] **`A4-SEC-006`** `[SECURITY]` **Добавяне на `"/mms/:path*"` в `src/proxy.ts` `matcher`** — _Тестове:_ `proxy.test.ts`.
- [x] **`A4-PWA-002`** **Добавяне на `/mms` в `next.config.js` PWA `navigateFallbackDenylist` и `NetworkOnly`** — _Тестове:_ `npm run build` и проверка на `public/sw.js`.
- [x] **`A4-AI-001`** `[SECURITY]` **Добавяне на `checkRateLimit` в `/api/ai/mms/analyze-document` и `/api/ai/mms/generate-section`** — _Тестове:_ Unit тест за 429 отговор.
- [x] **`A4-TST-002`** **Добавяне на unit тестове за `mms.ts`, `mms-export.ts`, `subsidies.ts` и `invoices.ts`** — _Тестове:_ `npm test`.

### 10.6. Финална оценка (`072b62dc`)

- **Общо състояние:** Системата е значително стабилизирана — всички критични и високи дефекти от предходния цикъл (`A4-SEC-004`, `A4-FIN-004`, `A4-RBAC-003`) са **потвърдено отстранени**, `typecheck`, `lint`, `check:circular` (1,217 файла) и **777 Vitest теста** преминават с **0 грешки**, а Lighthouse Quality Gate е **100/100** на 4-те представителни маршрута.
- **Production Readiness:** **ГОТОВ С УСЛОВИЯ** — няма останали критични дефекти; препоръчва се последователно одобрение и изпълнение на **`A4-RBAC-004`** (висока) и четирите средни задачи (`A4-SEC-006`, `A4-PWA-002`, `A4-AI-001`, `A4-TST-002`) в текущия работен цикъл.
