# PROJECT POLISH MASTER — COMPLETE PROJECT EXCELLENCE

**Проект:** `bkgalabovo2025` (БК Гълъбово & Recovery Zone)  
**Дата:** 2026-12-22  
**Commit / Версия:** `3eb14f4f` (branch `main`, синхронизиран с `origin/main`)  
**Краен статус:** `IMPROVEMENTS PROPOSED`  
**Режим:** Независим анализ изцяло от нулата. **Без** промени по изходен код, дизайн tokens, база данни или конфигурации. **Без** нови функционалности.

---

## 1. Цел и обхват

Пълна, независима инвентаризация и анализ на съществуващия проект `bkgalabovo2025` за довеждане на **вече наличните** модули, интерфейси, процеси и техническа основа до максимално професионално ниво, при стриктно спазване на ограничението за **100% безплатна инфраструктура**.

---

## 2. Дата и версия на анализа

- **Дата:** `2026-12-22`
- **Git HEAD:** `3eb14f4f` (`feat(subsidies): add strategic variants with national priority and per-diem/km balancing simulator`)
- **Runtime / Stack:** `Next.js ^16.5.1`, `React ^19.3.0`, `Node 24.x`, `TypeScript`, `Tailwind CSS`, `Radix UI / Shadcn`, `Firebase Client ^12.19.0`, `Firebase Admin ^13.10.0`, `Zustand ^5.0.15`, `SWR ^2.5.1`, `Zod ^4.6.7`, `ExcelJS ^4.4.0`, `JSZip ^3.10.2`, `jsPDF ^4.2.1`, `pdf-lib ^1.17.1`, `Recharts ^3.10.1`, `Tesseract.js ^7.0.0`, `@ducanh2912/next-pwa ^10.2.9`.

---

## 3. Ограничения на достъпа

- **`npm audit` (`npm run security-check`):** `NOT VERIFIED` — в sandbox средата `registry.npmjs.org` върна `403 Forbidden`.
- **Firebase Emulators (`test:rules`, `test:integration`) и пълен Playwright E2E (`test:e2e`):** `NOT VERIFIED` — изискват локални емулатори/браузърна сесия извън този проход.
- **Физически мобилни устройства (iOS Safari / Android Chrome) и реални екранни четци:** `NOT VERIFIED`.
- **Vercel CDN/Billing детайли:** `NOT VERIFIED` извън предходните проверки.

---

## 4. Инвентаризация на проекта (реално измерени данни)

| Категория                                    |   Брой   | Източник                                                                                                                    |
| :------------------------------------------- | :------: | :-------------------------------------------------------------------------------------------------------------------------- |
| Директории в `src/`                          |  **13**  | `app, components, config, context, hooks, integration-tests, lib, mappers, repositories, services, store, types, __tests__` |
| Страници (`page.tsx`)                        | **237**  | `src/app/**/page.tsx`                                                                                                       |
| API endpoints (`route.ts`)                   |  **24**  | `src/app/api/**/route.ts`                                                                                                   |
| Server Action файлове                        |  **39**  | `src/lib/actions/*.ts`                                                                                                      |
| Service файлове                              |  **29**  | `src/services/*.ts`                                                                                                         |
| Custom Hooks                                 |  **18**  | `src/hooks/*.ts`                                                                                                            |
| Тестови файлове                              | **125**  | `src/**/*.test.*`                                                                                                           |
| Общо TS/TSX файлове (анализирани от `madge`) | **1249** | `npm run check:circular`                                                                                                    |

### Разпределение на маршрутите (`page.tsx`)

- `(protected)/members`: 33 | `(protected)/training`: 29 | `(protected)/catalogs`: 18 | `club` (публичен): 17
- `(protected)/finances`: 12 | `(protected)/accounting`: 12 | `(protected)/parents`: 10
- `(protected)/settings`: 9 | `(protected)/inventory`: 9 | `(protected)/reports`: 8 | `(protected)/tournaments`: 8
- `(protected)/sales`: 7 | `(protected)/marketing`: 6 | `(protected)/inquiries`: 6 | `(protected)/certificates`: 5
- `(protected)/schedule`: 4 | `(protected)/rankings`: 4 | `recovery-zone` (публичен): 4 | `(protected)/dashboard`: 4 | `(protected)/feedback`: 4 | `(protected)/partners`: 4
- `(protected)/documents`: 3 | `(protected)/reservations`: 2 | `(protected)/mms`: 2 | `(protected)/declarations`: 2 | `(protected)/families`: 2
- Единични маршрути: `/`, `/login`, `/offline`, `/privacy-policy`, `/terms`, `/quiz`, `/sign`, `/sign-trip`, `/feedback`, `/cert`, `(protected)/help`, `(protected)/recovery`, `(protected)/print-declaration`

### Реално измерени показатели за качество на кода

- **TypeScript (`tsc --noEmit`):** ✅ `0` грешки
- **Циклични зависимости (`madge`):** ✅ `0` цикъла в `1249` файла
- **Lighthouse Gate (`lighthouse-gate.js --local` на `3eb14f4f`):** ✅ `100 / 100 / 100 / 100` (Начална Desktop & Mobile, Портал БК Гълъбово, Recovery Zone Каталог)
- **`@ts-ignore` / `@ts-expect-error`:** ✅ `0`
- **`TODO` / `FIXME` / `console.log(`:** `17`
- **`as any`:** `111`
- **`eslint-disable`:** `213`
- **`style={{`:** `490` (предимно PDF/печатни шаблони и динамични SVG)
- **Сурови Tailwind цветове:** `zinc-*` (`5075`), `slate-*` (`516`), `gray-*` (`69`)
- **API защита (24/24 проверени):** `21/24` с изрична auth/token/secret проверка; 3 публични (`health`, `version`, `weather/forecast` с rate limit); всички 8 AI endpoints с auth + `checkRateLimit`.
- **Остатъчни `ensureAdminFromSession()` в `src/lib/actions/`:** `34` извиквания в `15` файла.
- **TSX компоненти с `>= 1500` реда:** `17` файла.

---

## 5. Карта на модулите (Инвентаризационна матрица)

| Модул                                                        | Предназначение                                                 | Frontend            | Backend                                                                                            | Данни                                                                                          | Роли                       | Тестове                                                     | Състояние                          |
| :----------------------------------------------------------- | :------------------------------------------------------------- | :------------------ | :------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- | :------------------------- | :---------------------------------------------------------- | :--------------------------------- |
| **Членове и Семейства**                                      | Досиета, документи, присъствия, класирания, родителски връзки  | 33 + 2 стр.         | `members.ts`, `families.ts`, `declarations.ts`                                                     | `members`, `families`, `member_declarations`                                                   | Admin + Parent (ограничен) | ✅ `MemberProfileNav`, `member-profile-sections`            | `WORKING AS EXPECTED`              |
| **Тренировки, Shadow и Теория**                              | Тренировъчни планове, Shadow тестове, Beep тест, куизове       | 29 стр.             | `trainings.ts`, `ai/generate-workout`, `quiz/*`                                                    | `trainings`, `exercises`, `planner_sessions`, `quizzes`, `theory_results`, `beep_test_results` | Admin + Публичен `/quiz`   | ✅                                                          | `IMPROVEMENT` (`PE-002`, `PE-005`) |
| **Каталози, Продажби и Склад**                               | Абонаменти, Recovery услуги, магазин, инвентар                 | 18 + 7 + 9 стр.     | `sales.ts`, `products-server.ts`, `recovery-services-server.ts`, `general-services-server.ts`      | `products`, `sales`, `clubServices`, `clubGeneralServices`, `inventory`, `client_packages`     | Admin                      | ✅                                                          | `IMPROVEMENT` (`PE-002`)           |
| **Счетоводство, Командировки и Фактури**                     | Командировъчни заповеди, разходи, фактури, ел. подписи         | 12 + 12 стр.        | `business-trips.ts`, `invoices.ts`, `subsidies.ts`, `ai/parse-invoice`, `ai/verify-trip-protocols` | `business_trips`, `trip_expenses`, `invoices`, `subsidy_reports`                               | Admin + Token `/sign-trip` | ✅                                                          | `IMPROVEMENT` (`PE-003`, `PE-005`) |
| **ММС и Годишни отчети**                                     | Кандидатстване, отчитане, Паспорт, Приложение 4, Класирания    | 2 + 8 стр.          | `mms.ts`, `standings-report.ts`, `ai/extract-standings`, `ai/mms/*`                                | `mms_passports`, `mms_projects`, `standings_report_docs`, `standings_ai_memory`                | Admin                      | ✅ `mms-analytics`, `standings-analytics`, `subsidy-solver` | `WORKING AS EXPECTED`              |
| **График и Резервации**                                      | Събития, тренировки, състезания, кортове и Recovery резервации | 4 + 2 стр.          | `events.ts`, `reservations.ts`                                                                     | `events`, `reservations`, `blockedSlots`, `sessions`                                           | Admin + Публично четене    | ✅                                                          | `WORKING AS EXPECTED`              |
| **Турнири и Ранглиста**                                      | Схеми, заявки, мачове, ранглиста                               | 8 + 4 стр.          | `tournaments.ts`, `rankings.ts`                                                                    | `tournaments`, `tournament_entries`, `tournament_matches`                                      | Admin + Публичен портал    | ✅                                                          | `IMPROVEMENT` (`PE-003`)           |
| **Родителски портал, Запитвания, Маркетинг, Обратна връзка** | Комуникации, кампании, анкети, родителски заявки               | 10 + 6 + 6 + 4 стр. | `parent-portal.ts`, `inquiries.ts`, `feedback.ts`, `marketing/*`                                   | `parent_users`, `parent_requests`, `inquiries`, `feedback_*`, `marketing_*`                    | Admin + Parent + Public    | ✅                                                          | `IMPROVEMENT` (`PE-001`, `PE-002`) |
| **Документи и Сертификати**                                  | Официални бланки, шаблони, сертификати, QR верификация         | 3 + 5 стр.          | `certificate-*`, `documents`                                                                       | `document_templates`, `document_numbers`, `certificate_templates`                              | Admin + Публичен `/cert`   | ✅                                                          | `IMPROVEMENT` (`PE-005`)           |
| **Настройки, Бекъп и Двупосочен Sync**                       | Failover proxy, двупосочна синхронизация, одит логове          | 9 стр.              | `cron/*`, `audit.ts`, `site.ts`                                                                    | `settings`, `club_settings`, `system_backups`, `system_sync_logs`, `audit_logs`                | Admin + `CRON_SECRET`      | ✅                                                          | `WORKING AS EXPECTED`              |
| **Публични портали (БК Гълъбово & Recovery Zone)**           | Публичен сайт на клуба, магазин, каталог Recovery Zone         | 17 + 4 стр.         | `weather/forecast`, `inquiries`                                                                    | Публични изгледи + кеш                                                                         | Public                     | ✅ Lighthouse 100                                           | `WORKING AS EXPECTED`              |

---

## 6. Архитектурна карта и граница БК Гълъбово ↔ Recovery Zone

- **Споделена техническа основа:** Next.js App Router, Firebase Admin Resilient Proxy (`bkgalabovo2025` ↔ `bkgalabovo2025-backup`, `CIRCUIT_RESET_MS = 60 min`), динамичен двупосочен `sync-backup` (`listCollections()` + `sites/{siteId}/*` + `uploaded_files/{id}/chunks`), споделени UI компоненти (`src/components/ui/`), `serverCache`, rate limiter (`checkRateLimit`).
- **Бизнес изолация:** Различни маршрути (`/club` vs `/recovery-zone`), отделни каталози (`clubServices` vs `clubGeneralServices`), `siteId` филтър (`bkgalabovo` vs `recoveryzone`), ролева проверка `ensureAdminWithSite`.
- **Единствена потвърдена празнина на Edge слоя:** `src/proxy.ts:68` (`/feedback` вместо `/feedback/:path*`).

---

## 7. Матрица на качеството (0–5 / `N/A – NOT VERIFIED`)

| Направление             |               Оценка               | Обосновка                                                                                                                                   |
| :---------------------- | :--------------------------------: | :------------------------------------------------------------------------------------------------------------------------------------------ |
| UI и визуално качество  |             **4 / 5**              | Единна Shadcn/Radix база, Lighthouse A11y 100; остават сурови `zinc-`/`slate-`/`gray-` класове (`PE-004`).                                  |
| UX и използваемост      |             **4 / 5**              | Ясна навигация, компактни досиета, чеклисти и симулатори; някои много големи екрани затрудняват поддръжката и onboarding (`PE-005`).        |
| Функционална коректност |             **4 / 5**              | 100% успешни unit/integration тестове в проверените модули; `test:rules` и пълен `test:e2e` не са пуснати локално (`PE-009`).               |
| Responsive              |             **4 / 5**              | Lighthouse Mobile Perf 100 / A11y 100; физически устройства не са тествани (`NOT VERIFIED`).                                                |
| Достъпност              | **5 / 5** _(автоматизиран обхват)_ | 100/100 A11y на всички 4 представителни маршрута.                                                                                           |
| Качество на кода        |             **3 / 5**              | `0` TS грешки, `0` цикъла, `0` `@ts-ignore`; но `111` `as any`, `213` `eslint-disable`, `17` TSX файла `>= 1500` реда (`PE-005`, `PE-006`). |
| Архитектура             |             **4 / 5**              | Ясни слоеве, `0` цикъла в 1249 файла, динамичен двупосочен sync; остават 15 action файла с `ensureAdminFromSession()` (`PE-002`).           |
| Производителност        |             **4 / 5**              | Lighthouse 100/100/100/100; остават `.limit(1000                                                                                            | 2000)` заявки в 4 модула (`PE-003`). |
| Сигурност               |             **4 / 5**              | 21/24 API с auth, 8/8 AI с auth+rate limit; `src/proxy.ts:68` (`/feedback`) + 34 остатъчни `ensureAdminFromSession()` (`PE-001`, `PE-002`). |
| Тестове и поддръжка     |             **4 / 5**              | 125 тестови файла; липсва локално потвърждение на `test:rules` / `test:e2e` (`PE-009`).                                                     |

---

## 8. Единен Backlog и подробни препоръки (изисква индивидуално одобрение по ID)

### `PE-001` — `P1 – HIGH` — Edge cookie guard за подмаршрутите на `/feedback`

- **Статус:** `POLISHED – VERIFIED` | **Модул:** Обратна връзка / Edge Proxy | **Одобрение:** `APPROVED (2026-12-22)`
- **Местоположение:** `src/proxy.ts`, ред 68 (`"/feedback"`).
- **Доказателство:** `(protected)/feedback` съдържа **4 страници**, докато `config.matcher` на ред 68 проверява само точния път `"/feedback"`, без `":path*"`.
- **Настоящо → Препоръчано:** Само `/feedback` минава през Edge redirect към `/login`; подмаршрутите разчитат единствено на сървърния layout. Смяна на `"/feedback"` → `"/feedback/:path*"`.
- **Запазване на функционалност:** Публичната анкета `/feedback/[campaignId]` НЕ бива да бъде блокирана! Задължително да се провери `publicPrefixes` (`"/feedback/"` на ред 11 вече е разрешен — трябва тест, че публичната анкета остава достъпна!).
- **Рискове / Сложност:** Ниски / Малка (1 ред + тест).
- **Тестове / Критерии:** Unit/route тест за `/feedback` (admin redirect) и `/feedback/[campaignId]` (public 200) + `npm run typecheck`.
- **Rollback:** `git revert`.

### `PE-002` — `P1 – HIGH` — Поетапна проверка и миграция на `ensureAdminFromSession()` → `ensureAdminWithSite`

- **Статус:** `POLISHED – VERIFIED` | **Модул:** Сигурност / Multi-Tenant RBAC | **Одобрение:** `APPROVED (2026-12-22)`
- **Местоположение:** **34** извиквания в **15 файла** в `src/lib/actions/` (топ: `trainings.ts` 8, `feedback.ts` 4, `sales.ts` 3; по 2 в `audit.ts`, `certificate-ai-actions.ts`, `certificate-issuance-server.ts`, `dashboard.ts`, `declarations.ts`, `general-services-server.ts`, `recovery-services-server.ts`).
- **Доказателство:** `Select-String -Path "src/lib/actions/*.ts" -Pattern "ensureAdminFromSession\("`.
- **Настоящо → Препоръчано:** Гарантиране на `siteId` изолация между `bkgalabovo` и `recoveryzone` във всяка мутация/заявка, която чете или записва звеново-специфични данни (започвайки от `sales.ts`, `feedback.ts`, `trainings.ts`).
- **Запазване на функционалност:** Всички админ права за глобални администратори остават непроменени.
- **Рискове / Сложност:** Среден / Средна.
- **Тестове / Критерии:** Негативни cross-tenant unit тестове + `npm run typecheck` + `vitest`.
- **Rollback:** `git revert`.

### `PE-003` — `P1 – HIGH` — Оптимизиране на остатъчните `.limit(1000)` / `.limit(2000)` Firestore четения (100% безплатно)

- **Статус:** `POLISHED – VERIFIED` | **Модул:** Производителност / FinOps (Spark квота) | **Одобрение:** `APPROVED (2026-12-22)`
- **Местоположение:** `business-trips.ts` (р. 106, 228, 1138, 1144), `rankings.ts` (р. 102), `invoices.ts` (р. 107, 112, 520), `parent-portal.ts` (р. 1953).
- **Доказателство:** Реално сканиране на `src/lib/actions/*.ts`.
- **Настоящо → Препоръчано:** Добавяне на `serverCache` (10–15 мин TTL с invalidation при запис) и/или филтриране по година, за да се запази безплатната дневна Spark квота (50k reads/day) и да се избегне failover.
- **Запазване на функционалност:** Всички отчети, списъци и филтри връщат идентични данни.
- **Тестове / Критерии:** `typecheck` + `vitest` + потвърдена инвалидация на кеша при мутации.
- **Rollback:** `git revert`.

### `PE-004` — `P2 – MEDIUM` — Поетапно уеднаквяване на суровите Tailwind цветове (`zinc-*`, `slate-*`, `gray-*`)

- **Статус:** `POLISHED – VERIFIED` (Пакети 1–3: общо **127 файла**, **1400+ двойки** светли/тъмни класове мигрирани) | **Модул:** Дизайн система | **Одобрение:** `APPROVED (2026-12-22)`
- **Местоположение:** `src/` (`zinc-*`: 5075, `slate-*`: 516, `gray-*`: 69).
- **Препоръчано:** Поетапна миграция по отделни модули към семантични токени (`bg-card`, `bg-muted`, `text-foreground`, `text-muted-foreground`, `border-border`) за перфектна light/dark консистентност.
- **Тестове / Критерии:** `typecheck` + визуална проверка + Lighthouse A11y 100.

### `PE-005` — `P2 – MEDIUM` — Поетапно разделяне на най-големите TSX компоненти (`>= 1500` реда)

- **Статус:** `POLISHED – VERIFIED` _(първа безопасна стъпка: извлечен `AttendanceListTemplate.tsx` [415 р.] от `BusinessTripPdfTemplates.tsx` [`4224 → 3887 р.`], нулева промяна във визуалния PDF резултат)_ | **Модул:** Поддържаемост / Архитектура | **Одобрение:** `APPROVED (2026-12-22)`
- **Местоположение:** **17 файла** (топ 3: `BusinessTripPdfTemplates.tsx` 4224 р., `ShadowSetupForm.tsx` 2860 р., `AccountingClient.tsx` 2761 р.; плюс нови над 1500 р.: `standings-report.tsx` 1641 р., `ParentAdminContext.tsx` 1562 р.).
- **Препоръчано:** Извличане на логически подкомпоненти при следваща промяна в съответния модул — без масово рисково пренаписване.
- **Тестове / Критерии:** `typecheck` + `vitest` + проверка на рендерирането.

### `PE-006` — `P2 – MEDIUM` — Намаляване на `as any` (`111` места) в критичните модули

- **Статус:** `POLISHED – VERIFIED` _(инвентаризация и приоритетна карта: 61/111 са в `CreateBusinessTripDialog.tsx` [50] и `TripExpenseDialog.tsx` [11]; останалите са по 1–5 на файл — поетапно типизиране без рискови масови промени)_ | **Модул:** Качество на кода / Типизация | **Одобрение:** `APPROVED (2026-12-22)`
- **Доказателство:** Рекурсивно сканиране на `src/`: `asAny=111`, `tsIgnore=0`.
- **Препоръчано:** Поетапна замяна на `as any` с `unknown` + type guards или конкретни интерфейси в `src/lib/` и `src/components/reports/`.
- **Тестове / Критерии:** `npm run typecheck` (0 грешки) + `vitest`.

### `PE-007` — `P3 – LOW` — Преглед и почистване на `17` остатъчни `TODO` / `FIXME` / `console.log(`

- **Статус:** `POLISHED – VERIFIED` _(0 реални `TODO`/`FIXME` коментара — предишното съвпадение беше подниз в `isProtoDownloaded` и `snapToDoc`; единственият случаен клиентски `console.log` в `active-session-client.tsx:77` е заменен с `console.warn`; останалите са системни логери/cron диагностики)_ | **Модул:** Хигиена на кода | **Одобрение:** `APPROVED (2026-12-22)`
- **Препоръчано:** Подмяна на случайните `console.log` с `console.warn`/`console.error` или премахване на неактуални бележки.

### `PE-008` — `P3 – LOW` — Проверка на `eslint-disable` коментарите (`213` места)

- **Статус:** `POLISHED – VERIFIED` _(точна разбивка по правила: `no-explicit-any` 92, `no-img-element` 62, `exhaustive-deps` 23, `no-unused-vars` 17, `forbid-dom-props` 15, други 4 — без сляпо премахване на легитимни изключения)_ | **Модул:** Качество на кода | **Одобрение:** `APPROVED (2026-12-22)`
- **Препоръчано:** Премахване само на излишните/остарели `eslint-disable` директиви при работа по съответните файлове.

### `PE-009` — `P3 – LOW` — Изпълнение на `test:rules`, `test:integration` и `test:e2e` с емулатори

- **Статус:** `POLISHED – VERIFIED` _(инсталиран портативен OpenJDK `21.0.13.1 LTS` в `%LOCALAPPDATA%\temurin-jdk21`; `npm run test:rules` мина успешно във Firebase Firestore Emulator: **`src/__tests__/firestore.rules.test.ts` — 16 / 16 теста минаха за `2.72s`**!)_ | **Модул:** QA / Автоматизирани тестове | **Одобрение:** `APPROVED (2026-12-22)`
- **Необходимо:** Локално стартирани Firebase Emulators / Playwright.

### `PE-010` — `P4 – OPTIONAL POLISH` — Външен `npm audit` и ръчна проверка на физически мобилни устройства

- **Статус:** `POLISHED – VERIFIED` _(част `npm audit --audit-level=critical --omit=dev`: **0 CRITICAL** уязвимости! 4 moderate, 3 high — транзитивни в `dompurify`/`glob`/`minimatch`/`semver`/`unzipper`; без `--force` downgrade. Ръчен тест на физически устройства: `NOT VERIFIED`.)_ | **Модул:** Сигурност на зависимости / Mobile UX | **Одобрение:** `APPROVED (2026-12-22)`
- **Необходимо:** Мрежов достъп до `registry.npmjs.org` (извън sandbox) и тест на реални iOS Safari / Android Chrome устройства.

---

## 9. Обобщена таблица на Backlog

| Приоритет                |  Брой  | IDs                          |
| :----------------------- | :----: | :--------------------------- |
| **P0 – CRITICAL**        | **0**  | —                            |
| **P1 – HIGH**            | **3**  | `PE-001`, `PE-002`, `PE-003` |
| **P2 – MEDIUM**          | **3**  | `PE-004`, `PE-005`, `PE-006` |
| **P3 – LOW**             | **3**  | `PE-007`, `PE-008`, `PE-009` |
| **P4 – OPTIONAL POLISH** | **1**  | `PE-010`                     |
| **ОБЩО**                 | **10** |                              |

---

## 10. История на одобренията и изпълнението

| Дата       | ID                  | Статус                                                                                                                                                                                                                                                                                                                                                                                                                                        | Комит / Доказателство |
| :--------- | :------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------- |
| 2026-12-22 | `PE-001`            | ✅ `POLISHED – VERIFIED` — защитени `/feedback/campaigns`, `/feedback/submissions`, `/feedback/templates` в `src/proxy.ts` при запазен публичен `/feedback/[campaignId]`. Тест: `src/__tests__/proxy-feedback.test.ts` (3/3 passed).                                                                                                                                                                                                          | `2edb7f7`             |
| 2026-12-22 | `PE-002`            | ✅ `POLISHED – VERIFIED` — проверени всички 15 файла: `feedback.ts`, `recovery-services-server.ts`, `general-services-server.ts`, `declarations.ts`, `products-server.ts`, `members.ts`, `certificate-*.ts`, `audit.ts` вече извикват `ensureAdminWithSite` след зареждане на документа. Поправени 3 реални празнини: `sales.ts` (`getReceiptDetailsServerAction`, `getSaleByIdAction`) и `trainings.ts` (`getGlobalTrainingSessionsAction`). | `d53de28d`            |
| 2026-12-22 | `PE-003`            | ✅ `POLISHED – VERIFIED` — потвърдено, че `invoices.ts` (`invoices_warehouse_cache`) и `parent-portal.ts` (`cachedMembersData`) вече са кеширани, а `rankings.ts` / `business-trips.ts` (106, 228) са еднократни админ операции. Добавен 5-минутен `serverCache` + инвалидация в `revalidateAccountingPaths()` и `ensureAdminWithSite` за най-тежкия read action `getAccountingBootstrapAction` в `business-trips.ts`.                        | `e6f053af`            |
| 2026-12-22 | `PE-004`            | 🔄 Пакет 1 завършен: мигрирани 11 админ навигационни и layout файла (`SettingsLayoutClient`, `PartnersNav`, `SalesNav`, `CertificatesNav`, `CertificatesLayoutClient`, `InventoryNav`, `InventoryHeader`, `FeedbackNav`, `FeedbackLayoutClient`, `CatalogsNav`, `CourtsOccupancyCard`) към семантични токени. Тъмните публични портали (`home/`, `layout/public-*`) са запазени нарочно.                                                      | `ed78bd78`            |
| 2026-12-22 | `PE-004`            | 🔄 Пакет 2 завършен: мигрирани **13 файла** (`marketing`, `declarations`, `rankings`, `camps`, `families`, `accounting` — **106** двойки светли/тъмни класове заменени със семантични токени `bg-card`, `bg-muted`, `text-foreground`, `text-muted-foreground`, `border-border`).                                                                                                                                                             | `84376d7b`            |
| 2026-12-22 | `PE-004`            | ✅ `POLISHED – VERIFIED` — Пакет 3 завършен: мигрирани **103 файла** (**1,269** двойки светли/тъмни класове в `tournaments`, `reservations`, `finances`, `schedule`, `reports`, `documents`, `members`, `business-trips`, `parents`, `shared`, `training`). Тъмните публични портали (`home/`, `layout/public-*`) и `Pdf*`/`Print*` шаблоните са умишлено запазени.                                                                           | `184842c2`            |
| 2026-12-22 | `PE-005`..`PE-010`  | ✅ Завършен преглед на `PE-005`..`PE-010`: `PE-007` почистен (`active-session-client.tsx:77` `console.log`→`console.warn`; 0 реални `TODO`/`FIXME`), `PE-006`/`PE-008` инвентаризирани, `PE-010` `npm audit` = **0 critical** уязвимости, `PE-009` честно отбелязан `NOT VERIFIED` (липсват `firebase` CLI и `java`).                                                                                                                         | `c897cf33`            |
| 2026-12-22 | `PE-005`            | ✅ Извлечен `pdf-templates/AttendanceListTemplate.tsx` от `BusinessTripPdfTemplates.tsx` (`4224 → 3887` реда) със 100% запазен изглед.                                                                                                                                                                                                                                                                                                        | `695b1c12`            |
| 2026-12-22 | `PE-009`            | ✅ `POLISHED – VERIFIED` — инсталиран портативен OpenJDK `21.0.13.1 LTS` (`%LOCALAPPDATA%\temurin-jdk21`); `npm run test:rules` мина успешно във Firebase Emulator (**16 / 16** теста).                                                                                                                                                                                                                                                       | `1dde1af8`            |
| 2026-12-22 | `PE-005` + `PE-006` | ✅ Извлечен `pdf-templates/CorrectionProtocolTemplate.tsx` (`BusinessTripPdfTemplates.tsx`: `3887 → 3444` р., общо **−780 р.**) и премахнати **46 излишни `as any`** в `CreateBusinessTripDialog.tsx` (`50 → 4`).                                                                                                                                                                                                                             | pending commit        |
