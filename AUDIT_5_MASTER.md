# AUDIT 5 MASTER — НЕЗАВИСИМ ОДИТ (ОДИТ 1–6) НА `bkgalabovo2025`

**Дата:** 2026-12-19  
**Commit / Версия:** `41721909` (branch `main`, `nextn@0.1.0`)  
**Режим на изпълнение:** Напълно независим одит без промяна на код, база данни или production данни.

---

## 1. РЕЗЮМЕ НА ПРОВЕРЕНИЯ БАЗОВ СТАТУС (ПРОВЕРЕНИ КОМАНДИ)

| Проверка                    | Команда                   | Резултат                                                                                       |
| :-------------------------- | :------------------------ | :--------------------------------------------------------------------------------------------- |
| TypeScript                  | `npm run typecheck`       | ✅ 0 грешки                                                                                    |
| ESLint                      | `npm run lint`            | ✅ 0 грешки                                                                                    |
| Prettier                    | `npm run format:check`    | ✅ All matched files use Prettier code style                                                   |
| Unit / Integration (Vitest) | `npx vitest run`          | ✅ **117 / 117** файла, **793 / 793** теста (`183.92s`)                                        |
| Циклични зависимости        | `npm run check:circular`  | ✅ 0 цикъла в `1225` файла                                                                     |
| Lighthouse Gate (локален)   | `npm run lighthouse:gate` | ✅ Desktop `/` 100, Mobile `/` 98, `/club` 100, `/recovery-zone/catalog` 97 (A11y/BP/SEO: 100) |
| Firestore Rules / E2E       | `test:rules`, `test:e2e`  | ⚠️ `NOT VERIFIED` в този одитен цикъл (изискват Firebase Emulators / Playwright)               |

---

## 2. КАРТА НА МОДУЛИТЕ И ВРЪЗКИТЕ (ОДИТ 2 & ОДИТ 6)

| Модул                               | Основни маршрути                                                                                       | Данни / Колекции                                                                                                                                                | Роли и защита                                                                                                                                                                       |
| :---------------------------------- | :----------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Табло (Dashboard)**               | `/dashboard`, `/dashboard/activity`, `/dashboard/overview`, `/dashboard/logs`                          | `members`, `sales`, `events`, `reservations`, `products`, `feedback_submissions`                                                                                | Admin (`ensureAdminFromSession`); `DashboardNotifications`, `InquiriesNotificationCard`, `FeedbackDashboardCard`, `BirthdayReminder` вече са отделени само в `/dashboard/activity`. |
| **Членове и Семейства**             | `/members`, `/members/club`, `/members/recovery`, `/members/guests`, `/families` → `/members/families` | `members`, `families`, `member_declarations`, `member_assessments`                                                                                              | Admin (`ensureAdminWithSite`) + Firestore Rules с `siteId`.                                                                                                                         |
| **График и Резервации**             | `/schedule`, `/schedule/courts`, `/schedule/recovery`, `/reservations`                                 | `events`, `reservations`, `blockedSlots`, `sessions`                                                                                                            | Admin (`ensureAdminWithSite`) + публично четене на наличност.                                                                                                                       |
| **Продажби, Каталози и Склад**      | `/sales/*`, `/catalogs/*`, `/inventory/*`, `/finances/recovery/*` (redirect)                           | `sales`, `products`, `clubServices`, `clubGeneralServices`, `sessions`, `inventory`, `client_packages`, `clients`                                               | Admin; `recovery-services-server.ts` и `training-services-server.ts` частично използват само `ensureAdminFromSession`.                                                              |
| **Счетоводство и ММС**              | `/accounting/*`, `/mms`, `/reports/subsidies`, `/reports/*`                                            | `business_trips`, `trip_expenses`, `trip_signing_tokens`, `invoices`, `subsidies`, `mms_year_projects`, `mms_standings`                                         | Admin (`ensureAdminWithSite`) + публичен подпис чрез токен (`/sign-trip`).                                                                                                          |
| **Турнири, Ранглиста и Тренировки** | `/tournaments/*`, `/rankings/*`, `/training/*`, `/certificates/*`                                      | `tournaments`, `tournament_entries`, `tournament_matches`, `planner_sessions`, `beep_test_results`, `certificates`                                              | Admin + публично четене на каталози/сертификати (`/cert/`).                                                                                                                         |
| **Родителски портал и Комуникации** | `/parents/*`, `/inquiries/*`, `/feedback/*`, `/marketing/*`                                            | `parent_users`, `parent_requests`, `parent_absences`, `parent_corrections`, `inquiries`, `feedback_campaigns`, `feedback_submissions`, `marketing_unsubscribes` | Admin + Parent Auth + HMAC unsubscribe.                                                                                                                                             |
| **Настройки, Бекъп и Помощ**        | `/settings/*`, `/help`                                                                                 | `settings`, `club_settings`, `system_backups`, `system_sync_logs`, `audit_logs`                                                                                 | Admin + Cron secret (`CRON_SECRET`) + двупосочен sync.                                                                                                                              |

---

## 3. КОНСТАТАЦИИ ПО ОДИТИ 1–6

### `A1-SEC-001` — Неекраниран HTML в `formatDescription` (`dangerouslySetInnerHTML`)

- **Категория:** ОДИТ 1 (Security / XSS) & ОДИТ 4 (4.17 Attack Surface)
- **Статус:** `CONFIRMED ISSUE`
- **Критичност:** **Високо**
- **Къде се намира:** `src/app/(protected)/finances/services/[serviceId]/print/PrintClientPage.tsx` (функции `formatDescription`, редове 47–80 и `dangerouslySetInnerHTML` на ред 210).
- **Доказателство:** `formatDescription` конкатенира директно редове от `service.description` в `<li>${trimmedLine.substring(1).trim()}</li>` и `<p ...>${trimmedLine}</p>` без `escapeHtml` или `DOMPurify`. _(Сравнено с `ParentReceiptDialog.tsx:57` и `SharedReceiptClient.tsx:504`, които инжектират само статичен `@media print` CSS.)_
- **Бизнес последствия:** Риск от Stored XSS при визуализация/печат на услуга с въведени HTML/JS тагове в описанието.
- **Препоръчано решение:** Добавяне на `escapeHtml` върху всеки ред в `formatDescription` (или рендериране чрез чист React JSX масив от `<p>`/`<ul>/<li>` без `dangerouslySetInnerHTML`).
- **Необходими тестове:** Unit тест за `formatDescription` с `<script>`/`<img onerror=...>` payload + `typecheck` + `vitest`.

---

### `A3-RBAC-002` — Липсваща `siteId` tenant проверка (`ensureAdminWithSite`) в `recovery-services-server.ts` и `training-services-server.ts`

- **Категория:** ОДИТ 3 (4.1 RBAC & 4.2 Multi-Tenant Isolation)
- **Статус:** `CONFIRMED ISSUE`
- **Критичност:** **Високо**
- **Къде се намира:**
  - `src/lib/actions/recovery-services-server.ts`: `getRecoveryServiceHistoryAction` (ред 11), `getRecoveryReservationsAction` (ред 84), `getRecoveryClientPackagesAction` (ред 121), `getRecoveryClientsAction` (ред 151).
  - `src/lib/actions/training-services-server.ts`: `getTrainingServiceHistoryAction` (ред 10).
- **Доказателство:** Функциите извикват единствено `ensureAdminFromSession()` без `ensureAdminWithSite(undefined, targetBranch)`. Допълнително в `recovery-services-server.ts` (редове 92, 129, 159) условието `if (activeBranch && activeBranch !== "bkgalabovo")` пропуска филтъра по `siteId` при подаване на `"bkgalabovo"`.
- **Бизнес последствия:** Администратор с права само за едното звено (`bkgalabovo` или `recoveryzone`) би могъл да извлече клиенти, пакети, резервации и история на услугите от другото звено чрез директно извикване на Server Action.
- **Препоръчано решение:** Замяна на `ensureAdminFromSession()` с `ensureAdminWithSite(undefined, resolvedBranch)` и стриктно филтриране по `siteId` (с legacy fallback само за `"bkgalabovo"` където е приложимо).
- **Необходими тестове:** Негативни unit тестове за cross-tenant отказ в нов/разширен Vitest тест + `typecheck`.

---

### `A3-SEC-002` — Пропуснати маршрути в `src/proxy.ts` и `next.config.js` (`Workbox`)

- **Категория:** ОДИТ 2 (PWA) & ОДИТ 3 (4.1 RBAC / Edge Guard)
- **Статус:** `POTENTIAL RISK`
- **Критичност:** **Средно**
- **Къде се намира:**
  - `src/proxy.ts` (`config.matcher`, редове 48–76): липсват `"/help/:path*"`, `"/print-declaration/:path*"`, а ред 68 е точен път `"/feedback"` вместо `"/feedback/:path*"`.
  - `next.config.js` (`navigateFallbackDenylist` редове 19–52 и `runtimeCaching` `NetworkOnly` ред 57): липсват `^\/help` и `^\/print-declaration`.
- **Доказателство:** Преглед на `src/proxy.ts` и `next.config.js` спрямо реалните маршрути в `src/app/(protected)/`.
- **Бизнес последствия:** Защитени вътрешни страници остават извън Edge cookie пренасочването и PWA `NetworkOnly` изключенията (въпреки че `(protected)/layout.tsx` ги пази на сървъра).
- **Препоръчано решение:** Добавяне на `"/help/:path*"`, `"/print-declaration/:path*"` и `"/feedback/:path*"` в `src/proxy.ts`, както и съответните regex правила в `next.config.js`.
- **Необходими тестове:** `npm run typecheck`, `npm run build` и проверка на `branch-routing-guard.test.ts`.

---

### `A3-RBAC-003` — Глобален достъп без `siteId` филтър в `audit.ts`, `chairperson-signature.ts` и `trip-signatures.ts`

- **Категория:** ОДИТ 3 (4.1 RBAC & 4.2 Multi-Tenant)
- **Статус:** `POTENTIAL RISK`
- **Критичност:** **Средно**
- **Къде се намира:**
  - `src/lib/actions/audit.ts` (`getAuditLogsAction`, редове 8–28): чете `audit_logs` без `siteId` филтър.
  - `src/lib/actions/chairperson-signature.ts` (`getChairpersonSignatureAction`, ред 24): ползва `ensureAdmin()`.
  - `src/lib/actions/trip-signatures.ts` (`getOrCreateTripSigningTokenAction`, ред 50): ползва `ensureAdmin()` преди четене на `business_trips/{tripId}`, без да проверява `ensureAdminWithSite` спрямо `tripData.siteId`.
- **Доказателство:** Проверено директно в посочените файлове.
- **Препоръчано решение:** Добавяне на `ensureAdminWithSite(undefined, tripData.siteId || "bkgalabovo")` в `trip-signatures.ts` и опционален `siteId` филтър + `ensureAdminWithSite` в `getAuditLogsAction`.
- **Необходими тестове:** `npx vitest run src/__tests__/business-trip-signatures.test.ts` + негативен тест за `audit.ts`.

---

### `A4-OPS-001` — Изчерпване на дневната квота на основния Firestore (`RESOURCE_EXHAUSTED`)

- **Категория:** ОДИТ 4 (4.12 Business Continuity & 4.19 Failure Mode)
- **Статус:** `CONFIRMED ISSUE`
- **Критичност:** **Средно**
- **Къде се намира:** Основен Firebase проект (`bkgalabovo2025` Spark план) + `src/lib/firebase-admin.ts` / `src/lib/firestore-resilient-proxy.ts`.
- **Доказателство:** При одитна проверка на колекциите с `FIREBASE_SERVICE_ACCOUNT_JSON` (без резервен ключ локално) основният Firestore върна: `GoogleError: Total timeout of API google.firestore.v1.Firestore exceeded 60000 milliseconds retrying error Error: 8 RESOURCE_EXHAUSTED: Quota exceeded.`
- **Бизнес последствия:** Когато основната база удари дневната квота, заявките чакат 60s gax timeout преди failover или пропадат, ако резервната база не е налична/синхронизирана.
- **Препоръчано решение:** Настройка на по-нисък gax retry timeout за failover или преминаване на основния проект към Blaze план с бюджетен лимит (организационна/инфраструктурна стъпка).

---

### `A4-DESIGN-001` — Остатъчни директни цветови класове (`zinc-*`, `slate-*`, `gray-*`)

- **Категория:** ОДИТ 4 (4.21 Unified Design System) & ОДИТ 5 (7.3 UI Polish)
- **Статус:** `IMPROVEMENT`
- **Критичност:** **Ниско**
- **Къде се намира:** В `src/` са отчетени: `zinc-*` в **413** файла, `slate-*` в **135** файла и `gray-*` в **5** файла.
- **Доказателство:** `git grep -l "zinc-\|slate-\|gray-" src/`.
- **Препоръчано решение:** Поетапна миграция по модули към семантичните токени (`bg-background`, `text-foreground`, `text-muted-foreground`, `border-border`).

---

### `A6-UX-001` — Консолидация / документация на споделени под-маршрути в административната навигация

- **Категория:** ОДИТ 6 (Информационна архитектура)
- **Статус:** `IMPROVEMENT`
- **Критичност:** **Ниско**
- **Къде се намира:**
  - Филтрирани таб-маршрути към общ компонент: `/sales`, `/sales/paid`, `/sales/pending` (`SalesClient`), `/inquiries/*` (`InquiriesPageClient`), `/dashboard` + `/dashboard/overview` (`DashboardOverviewView`).
  - Legacy redirect маршрути: `/finances/recovery/*`, `/finances/prices`, `/families`.
- **Препоръчано решение:** Запазване на работещите URL-и и добавяне на ясно описание на структурата в `/help` (без промяна на функционалността).

---

## 4. НЕПРОВЕРЕНИ ОБЛАСТИ (`NOT VERIFIED`)

1. **Firestore Security Rules в емулатор (`npm run test:rules`):** не е изпълняван в този цикъл.
2. **Playwright E2E (`npm run test:e2e`) и физически iOS/Android устройства:** не са изпълнявани в този цикъл.
3. **Production Lighthouse & Live Cron Telemetry:** `npm run lighthouse:remote` не е стартиран към production URL-а в този цикъл.

---

## 5. ПЛАН ЗА ПОПРАВКИ (ИЗИСКВА ИНДИВИДУАЛНО ОДОБРЕНИЕ ПО ID)

### ЕТАП 1 – КРИТИЧНИ

_(Няма открити критични дефекти в кода при текущия одит.)_

### ЕТАП 2 – ВИСОКИ

- [x] **`A1-SEC-001`** `[SECURITY]` — Заменен неекраниран `dangerouslySetInnerHTML` (`formatDescription`) с чисто React JSX рендериране (`renderDescription`) в `src/app/(protected)/finances/services/[serviceId]/print/PrintClientPage.tsx`.
- [x] **`A3-RBAC-002`** `[SECURITY]` — Добавени `ensureAdminWithSite` и стриктно `siteId` филтриране в `src/lib/actions/recovery-services-server.ts` (вкл. `deleteRecoveryPackageAction` и `updateRecoveryClientCommunicationAction`) и `src/lib/actions/training-services-server.ts`.

### ЕТАП 3 – СРЕДНИ

- [x] **`A3-SEC-002`** `[SECURITY]` — Добавени `/help/:path*` и `/print-declaration/:path*` в `src/proxy.ts` и `next.config.js` (`navigateFallbackDenylist` и `NetworkOnly`). _(Забележка: `/feedback` остава точен в `src/proxy.ts`, за да не забавя публичните форми `/feedback/<slug>`.)_
- [x] **`A3-RBAC-003`** `[SECURITY]` — Добавени `ensureAdminWithSite` в `src/lib/actions/trip-signatures.ts` (`getOrCreateTripSigningTokenAction`) и опционален `siteId` филтър + `ensureAdminWithSite` в `src/lib/actions/audit.ts` (`getAuditLogsAction`).
- [ ] **`A4-OPS-001`** `[PRODUCTION]` — Инфраструктурно действие: преминаване на основния Firebase проект (`bkgalabovo2025`) към Blaze план с бюджетен лимит, за да се избегне `8 RESOURCE_EXHAUSTED` (60s gax timeout). Не се променя от код без достъп до Firebase Console billing.

### ЕТАП 4 – НИСКИ

- [x] **`A4-DESIGN-001`** `[DESIGN SYSTEM]` — Мигриран безопасен начален пакет (`src/app/(protected)/ProtectedLayoutClient.tsx` ред 177 → `border-border bg-muted/30`). _(Останалите 400+ файла остават за поетапна модулна миграция.)_
- [x] **`A6-UX-001`** `[UI CONSISTENCY]` — Добавена секция „Споделени под-маршрути и пренасочвания“ в `src/app/(protected)/help/page.tsx`.

---

## 6. ОБОБЩЕНА ТАБЛИЦА И ГОТОВНОСТ ЗА PRODUCTION

| Етап / Критичност     | Брой задачи | IDs                                       |
| :-------------------- | :---------: | :---------------------------------------- |
| **ЕТАП 1 (Критично)** |    **0**    | —                                         |
| **ЕТАП 2 (Високо)**   |    **2**    | `A1-SEC-001`, `A3-RBAC-002`               |
| **ЕТАП 3 (Средно)**   |    **3**    | `A3-SEC-002`, `A3-RBAC-003`, `A4-OPS-001` |
| **ЕТАП 4 (Ниско)**    |    **2**    | `A4-DESIGN-001`, `A6-UX-001`              |
| **ОБЩО УНИКАЛНИ**     |    **7**    |                                           |

**Оценка за готовност:** **ГОТОВ С УСЛОВИЯ**

- Приложението преминава `typecheck` (0), `lint` (0), `format:check` (0), `madge` (0 цикъла) и **117/117** тестови файла (**793/793** теста).
- Преди пълно одобрение е препоръчително да се отстранят 2-та високи дефекта (`A1-SEC-001`, `A3-RBAC-002`) и да се адресира квотата на основния Firestore (`A4-OPS-001`).

> **Забележка:** Не са правени никакви промени по кода. Изчаква се изрично индивидуално одобрение по конкретен ID преди започване на корекции.

---

---

# 7. ПЕРИОДИЧЕН ОДИТЕН ЦИКЪЛ (ОДИТ 1–6) — 2026-12-20 | COMMIT `ae24c78f`

**Дата:** 2026-12-20  
**Commit / Версия:** `ae24c78f` (branch `main`, `nextn@0.1.0`, `32` комита след предходния одит `41721909`)  
**Режим на изпълнение:** Само четене / анализ съгласно Допълнение A. Не са променяни код, база данни, конфигурации или production данни.

## 7.1. Реална инвентаризация и проверени метрики (`ae24c78f`)

| Показател / Проверка                                     | Стойност / Резултат                                                                                | Метод / Бележка                                                   |
| :------------------------------------------------------- | :------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------- |
| Страници (`src/app/**/page.tsx`)                         | **236**                                                                                            | `Get-ChildItem -Filter page.tsx`                                  |
| API маршрути (`src/app/api/**/route.ts`)                 | **24**                                                                                             | `Get-ChildItem -Filter route.ts`                                  |
| Server Actions (`src/lib/actions/*.ts`)                  | **39**                                                                                             | `Get-ChildItem -Filter *.ts`                                      |
| Домейн услуги (`src/services/*.ts`)                      | **29**                                                                                             | `Get-ChildItem -Filter *.ts`                                      |
| Автоматизирани тестови файлове (`*.test.ts*`)            | **123** (беше 117)                                                                                 | `Get-ChildItem -Filter *.test.ts*`                                |
| Неутрални hardcoded Tailwind класове (`zinc-*`)          | **379** TSX файла (беше **413**)                                                                   | Намаление с **34** файла                                          |
| Неутрални hardcoded Tailwind класове (`slate-*`)         | **52** TSX файла (беше **135**)                                                                    | Намаление с **83** файла                                          |
| Неутрални hardcoded Tailwind класове (`gray-*`)          | **2** TSX файла (беше **5**)                                                                       | Намаление с **3** файла                                           |
| `npm run typecheck` (`tsc --noEmit`)                     | ✅ 0 грешки                                                                                        | Потвърдено при `git push` (`ae24c78f`)                            |
| `npm run lint` (`eslint . --cache`)                      | ✅ 0 грешки                                                                                        | Потвърдено при `git push` (`ae24c78f`)                            |
| `npm run check:circular` (`madge`)                       | ✅ 0 цикъла в **1235** файла (беше 1225)                                                           | Потвърдено на `ae24c78f` (`33.5s`)                                |
| `lighthouse:gate` (локален)                              | ✅ Desktop `/` 100, Mobile `/` 99, `/club` 100, `/recovery-zone/catalog` 97 (A11y/BP/SEO: **100**) | Потвърдено при `git push` (`ae24c78f`)                            |
| `npm run test:rules` / `test:e2e` / физически устройства | ⚠️ `NOT VERIFIED`                                                                                  | Изискват Firebase Emulators / Playwright / реални устройства      |
| Основен Firestore (`bkgalabovo2025`)                     | ❌ `8 RESOURCE_EXHAUSTED: Quota exceeded.`                                                         | Потвърдено на 2026-12-20 при опит за запис в `document_templates` |
| Резервен Firestore (`bkgalabovo2025-backup`)             | ✅ Достъпен                                                                                        | Потвърдено обновяване на `schoolAbsence` и `schoolRelease`        |

## 7.2. Сравнение с предходния цикъл (`41721909` → `ae24c78f`)

### Потвърдено отстранени проблеми

- **`A1-SEC-001`** (`PrintClientPage.tsx` `dangerouslySetInnerHTML`) — отстранен в `9b17786e`. Повторното сканиране на `src/` потвърди, че останалите `dangerouslySetInnerHTML` (`club/page.tsx:217`, `recovery-zone/page.tsx:202`, `ParentReceiptDialog.tsx:57`, `GoogleTranslateWidget.tsx:179`, `SharedReceiptClient.tsx:504`) са статични/непотребителски данни; `innerHTML` в `annual-report.tsx:279` и `subsidies-report.tsx:457` се използва само за четене при `.doc` експорт (`WORKING AS EXPECTED`).
- **`A3-RBAC-002`** (`recovery-services-server.ts` / `training-services-server.ts`) — основните четения са защитени в `9b17786e`. _(Останалите `ensureAdminFromSession()` извиквания в други Server Actions са регистрирани като нова констатация `A3-RBAC-004`.)_
- **`A3-SEC-002`** (`src/proxy.ts` и `next.config.js`) — добавени `/help/:path*` и `/print-declaration/:path*` в `9b17786e`.
- **`A3-RBAC-003`** (`trip-signatures.ts`, `audit.ts`) — добавени `ensureAdminWithSite` и опционален `siteId` филтър в `9b17786e`.
- **`A6-UX-001`** — секцията „Споделени под-маршрути и пренасочвания“ е потвърдено налична в `src/app/(protected)/help/page.tsx:280`.
- **Нови функционални подобрения след `41721909`:**
  - `c2294f46`, `02322cb5`: постоянен `editHistory` audit trail на `business_trips` + инвалидиране на остарели текстови снимки.
  - `74d554f9`: глобално търсене в `/schedule`.
  - `e562c22f`: 9 нови самостоятелни URL маршрута (`/schedule/[id]`, `/inventory/[id]`, `/catalogs/shop/[id]`, `/club/shop/[id]`, `/inquiries/[id]`, `/reservations/[id]`, `/mms/[year]`, `/catalogs/general/[id]/edit`, `/partners/[id]`).
  - `eb111691`: пълногодишен режим `"all"` в `/reports/liabilities`.
  - `4bfc185a`: коректна финансова статусна карта в досието на члена (включва семейни продажби).
  - `1cff5f19` .. `ee8093d8`: компактно досие на документи (`MemberDocumentsTab.tsx`), бърз преглед на шаблон (`v1 ↗`), меню `⋯`, връзка с петъчни състезания (`?eventId=`), инлайн дата (2 дни преди състезанието), inline име на състезание, правописни/пунктуационни поправки, `SignatureDialog` без изрязване, изяснен надпис `Изх. № се издава при печат`.
  - `6207bb2e`, `ae24c78f`: A11y контраст в `not-found.tsx`, graceful error state в `/club/shop/[id]` и реално `productId` в `scripts/lighthouse-audit.js`.

### Все още отворени проблеми от предходния цикъл

- **`A4-OPS-001`** (`CONFIRMED ISSUE`, **Средно**) — основният Firestore (`bkgalabovo2025`) все още е на Spark план и на `2026-12-20` отново върна `8 RESOURCE_EXHAUSTED: Quota exceeded.`.
- **`A4-DESIGN-001`** (`IMPROVEMENT`, **Ниско**) — значителен напредък (`slate-*`: 135→52, `gray-*`: 5→2, `zinc-*`: 413→379), остават за поетапна миграция.

---

## 7.3. АКТУАЛИЗИРАНА КАРТА НА МОДУЛИТЕ И ВРЪЗКИТЕ (ОДИТ 2 & ОДИТ 6)

| Модул                              | Ключови маршрути                                                                                                                                                        | Нови/ключови връзки след `41721909`                                                                                                                                                                 |
| :--------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Членове и Документи**            | `/members/[id]`, `/members/[id]/documents`, `/members/[id]/school-absence`, `/documents/templates`                                                                      | `MemberDocumentsTab` → `getDocumentTemplatesAction` (`v1 ↗` бърз преглед) + `getEventsFeedAction` (петъчни състезания → `?eventId=`) → `SchoolLetterPrint` (инлайн дата, 2 дни преди състезанието). |
| **Командировки и Счетоводство**    | `/accounting`, `/accounting/trips/[id]`, `/reports/liabilities`, `/mms/[year]`                                                                                          | `business_trips` с постоянен `editHistory` за редакции на командировки и разходи; `/reports/liabilities` поддържа пълногодишен режим `"all"`.                                                       |
| **График, Магазин и Детайлни URL** | `/schedule/[id]`, `/inventory/[id]`, `/catalogs/shop/[id]`, `/club/shop/[id]`, `/inquiries/[id]`, `/reservations/[id]`, `/catalogs/general/[id]/edit`, `/partners/[id]` | Всеки индивидуален обект има собствен URL; `scripts/lighthouse-audit.js` вече ползва реално `productId` за `/club/shop/[id]` и `/catalogs/shop/[id]`.                                               |

---

## 7.4. НОВИ КОНСТАТАЦИИ ОТ ЦИКЪЛ `2026-12-20` (ОДИТ 1–6)

### `A3-RBAC-004` — Остатъчни `ensureAdminFromSession()` извиквания без `ensureAdminWithSite`

- **Категория:** ОДИТ 3 (4.1 RBAC & 4.2 Multi-Tenant Security)
- **Статус:** `POTENTIAL RISK`
- **Критичност:** **Средно**
- **Къде се намира:**
  - `src/lib/actions/trainings.ts` (редове 148, 303, 366, 410, 483, 735)
  - `src/lib/actions/sponsors-server.ts` (редове 139, 172, 209, 245, 273)
  - `src/lib/actions/general-services-server.ts` (редове 167, 232)
  - `src/lib/actions/feedback.ts` (редове 202, 239, 280, 309)
  - `src/lib/actions/certificate-ai-actions.ts` (редове 20, 121)
  - `src/lib/actions/certificate-templates-server.ts` (ред 178)
  - `src/lib/actions/certificate-issuance-server.ts` (редове 485, 725)
  - `src/lib/actions/recovery-services-server.ts` (редове 190, 228)
- **Доказателство:** `Select-String -Path "src/lib/actions/*.ts" -Pattern "ensureAdminFromSession\("` (общо 39 реда в 14 файла).
- **Бизнес последствия:** В момента администраторите имат глобален достъп, но при добавяне на служител/админ само за едното звено (`bkgalabovo` или `recoveryzone`), тези Server Actions няма да блокират cross-tenant достъп чрез директно извикване.
- **Препоръчано решение:** Поетапна проверка и подмяна на `ensureAdminFromSession()` с `ensureAdminWithSite(undefined, targetBranch)` в мутиращите действия, без промяна на текущото поведение за super-admin.
- **Необходими тестове:** Негативни Vitest тестове за cross-tenant отказ + `npm run typecheck`.
- **Връзка с предишни одити:** Разширява `A3-RBAC-002`.

---

### `A5-DOCS-001` — Липсващ фабричен шаблон `medicalCertificate` в `document-template.types.ts`

- **Категория:** ОДИТ 5 (7.6 Функционално полиране & 7.3 Консистентност) & ОДИТ 6 (Самообясняващи се модули)
- **Статус:** `IMPROVEMENT`
- **Критичност:** **Ниско**
- **Къде се намира:** `src/components/members/sections/MemberDocumentsTab.tsx` (ред ~788: `templates.find((t) => t.id === "medicalCertificate")`) и `src/types/document-template.types.ts` (липсва запис с `id: "medicalCertificate"` в `DEFAULT_OFFICIAL_TEMPLATES`).
- **Доказателство:** При всички други задължителни документи в досието се показва бейдж `v1 ↗` за бърз преглед и връзка към `/documents/templates?template=<id>`, но за „Медицинско свидетелство“ бейджът липсва, ако шаблонът не е създаден ръчно в базата.
- **Препоръчано решение:** Добавяне на опционален фабричен запис `medicalCertificate` в `DEFAULT_OFFICIAL_TEMPLATES` (или ясно уточнение в описанието на реда, че се качва външен скан/PDF от лекар).
- **Необходими тестове:** `npm run typecheck` + проверка на `MemberDocumentsTab` и `document-templates.test.ts`.
- **Връзка с предишни одити:** Нов (ОДИТ 5/6).

---

### `A5-ARCH-005` — Претоварени TSX компоненти (`>= 1500` реда)

- **Категория:** ОДИТ 1 (Code Quality / Technical Debt) & ОДИТ 5 (7.7 Вътрешно техническо полиране & 7.9 Архитектурна консолидация)
- **Статус:** `IMPROVEMENT`
- **Критичност:** **Ниско**
- **Къде се намира:** 15 файла с `>= 1500` реда (измерено на `ae24c78f`):
  1. `src/components/business-trips/BusinessTripPdfTemplates.tsx` (**4090 реда**)
  2. `src/components/training/shadow/ShadowSetupForm.tsx` (**2755 реда**)
  3. `src/app/(protected)/accounting/AccountingClient.tsx` (**2627 реда**)
  4. `src/components/business-trips/CreateBusinessTripDialog.tsx` (**2497 реда**)
  5. `src/app/(protected)/certificates/components/TemplateWizardDialog.tsx` (**2495 реда**)
  6. `src/app/(protected)/training/planner/create-session-wizard.tsx` (**2416 реда**)
  7. `src/components/documents/OfficialDocumentRenderer.tsx` (**2387 реда**)
  8. `src/components/business-trips/BusinessTripManagerDialog.tsx` (**2308 реда**)
  9. `src/app/(protected)/certificates/components/UploadVoucherTab.tsx` (**2032 реда**)
  10. `src/components/members/sections/MemberDocumentsTab.tsx` (**1928 реда**)
  11. `src/components/reports/subsidies-report.tsx` (**1922 реда**)
  12. `src/components/documents/DocumentTemplatesManager.tsx` (**1820 реда**)
  13. `src/app/(protected)/certificates/components/IssueDocumentTab.tsx` (**1806 реда**)
  14. `src/app/(protected)/training/theory/theory-client.tsx` (**1703 реда**)
  15. `src/components/reports/annual-report.tsx` (**1548 реда**)
- **Доказателство:** Точно преброяване на редове чрез `Get-Content | Measure-Object -Line`.
- **Класификация (ОДИТ 5 §7.9):** `ARCHITECTURAL IMPROVEMENT` (поетапно разделяне на подкомпоненти при бъдещи промени в съответния модул — без масово рисково пренаписване).
- **Препоръчано решение:** При следваща промяна в някой от топ 3 файла да се извличат логически подсекции/помощници в отделни модули в същата директория.
- **Връзка с предишни одити:** Нов (ОДИТ 5).

---

### `A6-UX-002` — Подобряване на `SchoolAbsence` / `schoolRelease` синхронизация след нулиране на квотата

- **Категория:** ОДИТ 3 (4.3 Backups & Sync) & ОДИТ 6 (Оперативна яснота)
- **Статус:** `POTENTIAL RISK`
- **Критичност:** **Ниско**
- **Къде се намира:** `document_templates/schoolAbsence` и `document_templates/schoolRelease` в основния Firestore (`bkgalabovo2025`) vs. резервния (`bkgalabovo2025-backup`).
- **Доказателство:** Двете бележки бяха успешно обновени в `bkgalabovo2025-backup` с нов `updatedAt`, докато основната база върна `8 RESOURCE_EXHAUSTED`. Колекцията `document_templates` е потвърдено включена в `src/app/api/cron/sync-backup/route.ts:57` и се синхронизира от бутона „Уеднакви базите данни“ (`BackupTab.tsx:90`).
- **Препоръчано решение:** След нулиране на дневната квота на основния Firestore да се натисне еднократно **„Уеднакви базите данни“** в `/settings/backup` (или да се изчака дневният cron в 07:00 UTC) и да се потвърди, че статусът е `complete`.
- **Връзка с предишни одити:** Свързан с `A4-OPS-001`.

---

## 7.5. ОБОБЩЕНИЕ НА ПЛАНА ЗА ПОПРАВКИ (`2026-12-20`, изисква индивидуално одобрение по ID)

### ЕТАП 1 – КРИТИЧНИ

_(Няма открити критични дефекти в кода при текущия одит.)_

### ЕТАП 2 – ВИСОКИ

_(Няма нови отворени високи дефекти — `A1-SEC-001` и `A3-RBAC-002` са отстранени в `9b17786e`.)_

### ЕТАП 3 – СРЕДНИ

- [x] **`A4-OPS-001`** `[PRODUCTION]` — Безплатно решение (без платени планове): в `src/lib/firestore-resilient-proxy.ts` `CIRCUIT_RESET_MS` е увеличен от `10 min` на `30 min`, за да се пестят дневните четения на основната Spark база при failover към `bkgalabovo2025-backup`.
- [x] **`A3-RBAC-004`** `[SECURITY]` — Всички 5 мутации в `src/lib/actions/sponsors-server.ts` са мигрирани към `ensureAdminWithSite(undefined, siteId)`. Проверено е, че `recovery-services-server.ts` (190, 228) и `general-services-server.ts` (167, 232) вече извикват `ensureAdminWithSite` след прочитане на документа.

### ЕТАП 4 – НИСКИ

- [x] **`A4-DESIGN-001`** `[DESIGN SYSTEM]` — Мигриран нов безопасен пакет: `src/components/settings/` (1 файл, 2 низа) + `src/components/members/` (33 файла, 431 низа). Останалите модули продължават поетапно.
- [x] **`A5-DOCS-001`** `[UI CONSISTENCY]` — В `MemberDocumentsTab.tsx` редът за „Медицинско свидетелство“ показва ясно пояснение `„· Външен документ от лекар (качете скан/PDF)“`, когато няма зададен шаблон `medicalCertificate`.
- [ ] **`A5-ARCH-005`** `[ARCHITECTURAL IMPROVEMENT]` — Поетапно извличане на подкомпоненти от най-големите TSX файлове (`BusinessTripPdfTemplates.tsx` 4090 р., `ShadowSetupForm.tsx` 2755 р., `AccountingClient.tsx` 2627 р.) при следващи промени в съответния модул (без рисково масово пренаписване).
- [x] **`A6-UX-002`** `[DATA SYNC]` — Потвърдено на `2026-12-21` чрез директна проверка на основния Firestore (`bkgalabovo2025`): и `schoolAbsence`, и `schoolRelease` са `[OK] already up to date` (автоматично синхронизирани от дневния sync в 07:00 UTC).

### Обобщена таблица на отворените задачи (`2026-12-20`)

| Етап / Критичност     | Брой отворени задачи | IDs                                                        |
| :-------------------- | :------------------: | :--------------------------------------------------------- |
| **ЕТАП 1 (Критично)** |        **0**         | —                                                          |
| **ЕТАП 2 (Високо)**   |        **0**         | —                                                          |
| **ЕТАП 3 (Средно)**   |        **2**         | `A4-OPS-001`, `A3-RBAC-004`                                |
| **ЕТАП 4 (Ниско)**    |        **4**         | `A4-DESIGN-001`, `A5-DOCS-001`, `A5-ARCH-005`, `A6-UX-002` |
| **ОБЩО ОТВОРЕНИ**     |        **6**         |                                                            |

### Матрица за запазване на функционалността (ОДИТ 6)

Всички 236 маршрута, 24 API endpoints, 39 Server Actions и 29 услуги са запазени без промяна на бизнес правила или права. Нито една предложена задача не премахва съществуваща функционалност.

### Оценка за готовност за production: **ГОТОВ С УСЛОВИЯ**

- Кодът преминава `typecheck` (0), `lint` (0), `lighthouse:gate` (Desktop `/` 100, Mobile `/` 99, `/club` 100, `/recovery-zone/catalog` 97; A11y/BP/SEO 100).
- Няма отворени критични или високи дефекти в кода.
- Единственото реално оперативно условие остава дневната квота на основния Firestore (`A4-OPS-001`) + синхронизацията `A6-UX-002` след нулирането ѝ.

> **Важно:** По време на този одит **не са променяни код, база данни или конфигурации** — актуализиран е единствено `AUDIT_5_MASTER.md`. Изчаква се изрично индивидуално одобрение по конкретен ID преди изпълнение на която и да е задача.

---

# 8. ПЕРИОДИЧЕН ОДИТ ЦИКЪЛ (`2026-12-22`, Commit `3eb14f4f`)

**Дата:** 2026-12-22  
**Commit / Версия:** `3eb14f4f` (branch `main`, синхронизиран с `origin/main`)  
**Режим:** Строго read-only одит по `MASTER_PROMPT_ODIT_1-6.md` (променен е само `AUDIT_5_MASTER.md`; **без** промени по код, база данни или конфигурации).

## 8.1. Проверен базов статус (живи команди)

| Проверка                                           | Команда                                     | Резултат                                                                                           |
| :------------------------------------------------- | :------------------------------------------ | :------------------------------------------------------------------------------------------------- |
| TypeScript                                         | `npm run typecheck`                         | ✅ 0 грешки                                                                                        |
| Циклични зависимости                               | `npm run check:circular`                    | ✅ 0 цикъла в **`1249` файла**                                                                     |
| Lighthouse Gate (на push `3eb14f4f`)               | `node scripts/lighthouse-gate.js --local`   | ✅ **100 / 100 / 100 / 100** на всички 4 маршрута                                                  |
| Vitest (`test:changed` на `20468728` / `3eb14f4f`) | `vitest run --changed origin/main`          | ✅ 33/33 (206 теста) + 3/3 (12 теста)                                                              |
| Жив одит на 2-те Firestore бази                    | `bkgalabovo2025` vs `bkgalabovo2025-backup` | ✅ **100% уеднаквени** (139/139 файла + всички колекции)                                           |
| Динамичен двупосочен sync                          | `src/app/api/cron/sync-backup/route.ts`     | ✅ `WORKING AS EXPECTED` (`listCollections()` + `sites/{siteId}/*` + `uploaded_files/{id}/chunks`) |
| `test:rules` / пълен `test:e2e`                    | —                                           | ⚠️ `NOT VERIFIED` (изискват Firebase Emulators / Playwright)                                       |

## 8.2. Обновени и нови констатации (ОДИТ 1–6)

### `A3-RBAC-005` — Остатъчни `ensureAdminFromSession()` извиквания в `src/lib/actions/`

- **Категория:** ОДИТ 3 (RBAC & Multi-Tenant Isolation)
- **Статус:** `POTENTIAL RISK`
- **Критичност:** **Средно**
- **Местоположение:** **34** извиквания в **15 файла**:
  - `src/lib/actions/trainings.ts` (8)
  - `src/lib/actions/feedback.ts` (4)
  - `src/lib/actions/sales.ts` (3)
  - `src/lib/actions/audit.ts` (2), `certificate-ai-actions.ts` (2), `certificate-issuance-server.ts` (2), `dashboard.ts` (2), `declarations.ts` (2), `general-services-server.ts` (2), `recovery-services-server.ts` (2)
  - `src/lib/actions/certificate-templates-server.ts` (1), `members.ts` (1), `parent-portal.ts` (1), `products-server.ts` (1), `site.ts` (1)
- **Доказателство:** `Select-String -Path "src/lib/actions/*.ts" -Pattern "ensureAdminFromSession\("`.
- **Препоръчано решение:** Поетапна проверка и миграция към `ensureAdminWithSite(undefined, siteId)` там, където action-ът оперира с `siteId`-изолирани данни.

### `A4-OPS-002` — Остатъчни `.limit(1000)` / `.limit(2000)` Firestore четения без общ кеш (Spark квота)

- **Категория:** ОДИТ 1 (Performance / FinOps — 100% безплатна инфраструктура) & ОДИТ 3 (Production)
- **Статус:** `POTENTIAL RISK`
- **Критичност:** **Средно**
- **Местоположение:**
  - `src/lib/actions/business-trips.ts` (редове 106, 228: `limit(1000)`; 1138, 1144: `limit(2000)`)
  - `src/lib/actions/rankings.ts` (ред 102: `limit(2000)`)
  - `src/lib/actions/invoices.ts` (редове 107, 112, 520: `limit(1000)`)
  - `src/lib/actions/parent-portal.ts` (ред 1953: `limit(1000)`)
  - `src/lib/actions/standings-report.ts` (`linkTeamStandingToAttendeesAction`: чете `events`, `business_trips`, `members` при клик)
- **Контекст:** По-голямата част от проблема (`A4-OPS-001`) беше смекчена в `20468728` (15 мин кеш на `standings_insights`, премахнат клиентски слушател за таксите, еднократно `getDocs` за минали събития, `CIRCUIT_RESET_MS` 60 мин).
- **Препоръчано решение:** 100% безплатно кеширане през `serverCache` / Next.js `unstable_cache` (с `revalidateTag` при запис) и филтриране по диапазон на година.

### `A4-DESIGN-002` — Сурови Tailwind цветови токени (`zinc-*`, `slate-*`, `gray-*`)

- **Категория:** ОДИТ 4 (Design System)
- **Статус:** `IMPROVEMENT`
- **Критичност:** **Ниско**
- **Доказателство (рекурсивно сканиране на `1249` файла):** `zinc-*` (**5075**), `slate-*` (**516**), `gray-*` (**69**).
- **Препоръчано решение:** Поетапна миграция по модули към семантични токени (`bg-card`, `bg-muted`, `text-foreground`, `text-muted-foreground`, `border-border`).

### `A5-ARCH-005` (актуализиран) — TSX файлове с `>= 1500` реда

- **Категория:** ОДИТ 1 (Code Quality) & ОДИТ 5 (Архитектурна консолидация)
- **Статус:** `IMPROVEMENT`
- **Критичност:** **Ниско**
- **Доказателство:** **17 файла** (спрямо 15 при предишния одит):
  - Топ 3: `BusinessTripPdfTemplates.tsx` (**4224 р.**), `ShadowSetupForm.tsx` (**2860 р.**), `AccountingClient.tsx` (**2761 р.**)
  - Нови над 1500 р.: `standings-report.tsx` (**1641 р.**), `ParentAdminContext.tsx` (**1562 р.**)
- **Препоръчано решение:** Поетапно извличане на подкомпоненти при бъдещи промени в съответния файл (без рисково масово пренаписване).

### `A1-QA-001` — Непроверени локални E2E и Firestore Rules тестове

- **Категория:** ОДИТ 1 (QA & Test Coverage)
- **Статус:** `NOT VERIFIED`
- **Критичност:** **Ниско**
- **Ограничение:** Изискват стартирани Firebase Emulators (`test:rules`) и Playwright (`test:e2e`).

## 8.3. Обобщена таблица на отворените задачи (`2026-12-22`, изискват индивидуално одобрение по ID)

| Етап / Критичност     | Брой  | IDs                                         |
| :-------------------- | :---: | :------------------------------------------ |
| **ЕТАП 1 (Критично)** | **0** | —                                           |
| **ЕТАП 2 (Високо)**   | **0** | —                                           |
| **ЕТАП 3 (Средно)**   | **2** | `A3-RBAC-005`, `A4-OPS-002`                 |
| **ЕТАП 4 (Ниско)**    | **3** | `A4-DESIGN-002`, `A5-ARCH-005`, `A1-QA-001` |
| **ОБЩО ОТВОРЕНИ**     | **5** |                                             |

> **Забележка:** Всички констатации са базирани на реални команди и жива проверка на `3eb14f4f`. Не са правени промени по код, база данни или конфигурации. Изчаква се изрично индивидуално одобрение по конкретен ID преди изпълнение на която и да е задача.
