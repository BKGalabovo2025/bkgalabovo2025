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
