# ЕДИНЕН MASTER ОДИТЕН ДОКЛАД И ПЛАН ЗА ПОПРАВКИ: `bkgalabovo2025`

## Обединено изпълнение: ОДИТ 1 + ОДИТ 2 + ОДИТ 3 + ОДИТ 4 + ОДИТ 5

- **Дата и час на одита:** 2026-12-17T10:58+02:00
- **Branch:** `main`
- **Базов Commit:** `072b62dc` (`feat(mms): add MMS module, club passport, standings competition count, and member MMS flags`)
- **Състояние на работното дърво при старта:** Има **10 модифицирани и 1 нов локален файл** (некомитнатите поправки от цикъл `A4`: `A4-RBAC-004`, `A4-SEC-006`, `A4-PWA-002`, `A4-AI-001`, `A4-TST-002` и обновения `AUDIT_4_MASTER.md`). По време на настоящия одит **не са променяни** код, база данни, конфигурации или реални данни; създаден е единствено този одитен документ.
- **Единствен одитен файл:** `AUDIT_5_MASTER.md` (обединява историята от `AUDIT_4_MASTER.md` и настоящите проверки ОДИТ 1–5 по Допълнение A).

---

## 0. ПОДГОТОВКА, ОБХВАТ И ДОКАЗАТЕЛСТВЕНА МЕТОДОЛОГИЯ

### 0.1. Технологичен стек и реална инвентаризация

- **Framework / Runtime:** Next.js `16.5.1` (App Router, Turbopack dev, Server Actions, Route Handlers), React `19.3.0`, TypeScript, Zod `4.6.7`, Zustand `5.0.15`, Tailwind CSS v4.
- **База данни и Auth:** Firebase Auth + Cloud Firestore (`firebase` `12.19.0`, `firebase-admin` `13.10.0`) с автоматичен failover към Backup Firestore (`src/lib/firestore-resilient-proxy.ts`), Cloud Storage + chunked `sites/{siteId}/uploaded_files`.
- **Бизнес направления (Multi-Tenant):**
  - `bkgalabovo` — СНЦ „Бадминтон клуб Гълъбово“
  - `recoveryzone` — Recovery Zone
- **Количествена инвентаризация (измерена в проекта):**
  - **Защитени модули (`src/app/(protected)/`):** **26** директории, **196** `page.tsx` страници (`accounting`, `catalogs`, `certificates`, `dashboard`, `declarations`, `documents`, `families`, `feedback`, `finances`, `inquiries`, `inventory`, `marketing`, `members`, `mms`, `parents`, `partners`, `print-declaration`, `rankings`, `recovery`, `reports`, `reservations`, `sales`, `schedule`, `settings`, `tournaments`, `training`).
  - **Публични маршрути:** `/`, `/login`, `/offline`, `/privacy-policy`, `/terms`, `/club/*` (вкл. `/club/parents/*`, `/club/camps/[id]`, `/club/catalog`, `/club/reviews`, `/club/schedule`, `/club/team`), `/recovery-zone/*`, `/cert/[id]`, `/feedback/[campaignId]`, `/quiz/[token]`, `/sign/[token]`, `/sign-trip/[token]`.
  - **API маршрути (`src/app/api/`):** **25** Route Handler-а (`admin/backup/download`, `ai/extract-standings`, `ai/generate-workout`, `ai/mms/analyze-document`, `ai/mms/generate-section`, `ai/parse-invoice`, `ai/verify-trip-protocols`, `auth/logout`, `auth/session`, `cron/backup`, `cron/check-statuses`, `cron/cleanup-uploads`, `cron/reminders`, `cron/sync-backup`, `health`, `inquiries`, `marketing/send-email`, `marketing/unsubscribe`, `parents/session-report`, `quiz/ai-eval`, `quiz/ai-feedback`, `send-email`, `upload`, `version`, `weather/forecast`).
  - **Server Actions (`src/lib/actions/`):** **39** файла.
  - **Cron задачи (`vercel.json`):** `/api/cron/reminders` (`0 9 * * 1`), `/api/cron/backup` (`0 20 * * 0`), `/api/cron/cleanup-uploads` (`0 3 * * *`).

### 0.2. Изпълнени проверки vs. Статичен преглед vs. Непроверимо (`NOT VERIFIED`)

- **Реално изпълнени недеструктивни проверки (2026-12-17):**
  - `npm run typecheck` (`tsc --noEmit`) — **0 грешки**.
  - `npm run lint` (`eslint . --cache`) — **0 грешки**.
  - `npm run check:circular` (`madge --circular --extensions ts,tsx src`) — **1,218 файла обработени, 0 циклични зависимости**.
  - `npm run knip` — **0 неизползвани файлове/експорти**.
  - `npm test` (`vitest run`) — **115 тестови файла / 781 теста преминаха успешно** (продължителност `182.99s`; наличните `stderr` логове в `sales.test.ts`, `mms-utils-and-rbac.test.ts` и `audit3-group5-obs-email.test.ts` са очаквани тестове на error-path сценарии).
  - Статични измервания по UI/Дизайн система (`Select-String` рекурсивно в `src/**/*.{ts,tsx}`): `zinc-*` в **459** файла (вкл. 5-те нови файла в `src/components/mms/`), `slate-*` в **58** файла (намаляло от 139 в цикъл `7c0631f8`), `gray-*` в **5** файла, директни hex цветове `(bg|text|border)-[#...]` в **13** места.
- **Непроверимо в текущата среда (`NOT VERIFIED`):**
  1. `npm run security-check` (`npm audit --audit-level=critical --omit=dev`): върна `403 Forbidden` поради липса на достъп до външния npm registry в офлайн sandbox средата. Необходим е запуск в среда с интернет достъп (CI или локална машина).
  2. **Физически мобилни устройства (iOS Safari / Android Chrome):** реално поведение на `AudioContext`, touch подписи, виртуални клавиатури и камера.
  3. **Production build изход за PWA (`public/sw.js`) и live Vercel runtime:** `npm run build`, активни environment variables (`GEMINI_API_KEY`, `CRON_SECRET`), SMTP deliverability (SPF/DKIM/DMARC) и живи production логове.
  4. **Disaster Recovery restore тест:** `scripts/restore-backup.ts` не е изпълняван върху продукционни данни (изисква изолирана staging среда).

---

## 1. КАРТА НА МОДУЛИТЕ И ВРЪЗКИТЕ (ОДИТ 2 & ОДИТ 5 `7.2`)

```mermaid
flowchart LR
  INQ["Запитвания (/inquiries)"] -->|Нов член / резервация| MEM["Членове и Семейства (/members, /families)"]
  PAR["Родителски портал (/club/parents/*)"] <-->|Профили, отсъствия, заявки| MEM
  PAR -->|Подписи и декларации| DOC["Документи и Декларации (/documents, /declarations)"]
  MEM -->|Участия| SCH["График (/schedule)"]
  SCH <-->|scheduleEventId| TRN["Тренировки: Планер, Оценки, Beep Test, Shadow, Теория, Лагери"]
  SCH -->|eventId: sync участници| ACC["Счетоводство и Командировки (/accounting/trips/*)"]
  ACC -->|Фактури/разходи| INV["Склад фактури (/accounting/invoices)"]
  INV --> SUB["Субсидии (/reports/subsidies)"]
  CAT["Каталози (/catalogs/*)"] --> SAL["Продажби и Каса (/sales)"]
  RES["Резервации (/reservations)"] -->|Плащане / пакет| SAL
  SAL -->|Приходи и плащания| RPT["Dashboard & Отчети (/dashboard, /reports/*)"]
  ACC -->|Разходи| RPT
  TRN -->|Мачове и класирания| TOUR["Турнири и Ранглисти (/tournaments, /rankings)"]
  SCH -->|Протоколи| STD["Класирания (/reports/standings)"]
  STD --> RPT
  SUB --> MMS["ММС (/mms)"]
  STD --> MMS
  INV --> MMS
  MEM -->|Нац. състезател / спортно у-ще| MMS
  TOUR -->|Постижения| CERT["Грамоти и Ваучери (/certificates)"]
  MEM -->|Кампании| MKT["Маркетинг и Обратна връзка (/marketing, /feedback)"]
```

| Група модули                  | Реални маршрути                                                                                                     | Ключови Server Actions / API                                                                                                                                                                                                  | Подава данни към                                            | Получава данни от                           |
| :---------------------------- | :------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------- | :------------------------------------------ |
| **Ядро и Настройки**          | `/dashboard/*`, `/settings/*`                                                                                       | `dashboard.ts`, `audit.ts`, `site.ts`, `/api/admin/backup/download`                                                                                                                                                           | Всички админ екрани                                         | Продажби, График, Командировки, Одит логове |
| **Членове и Родители**        | `/members/*`, `/families/*`, `/parents/*`, `/club/parents/*`, `/inquiries`                                          | `members.ts`, `families.ts`, `parent-portal.ts`, `/api/inquiries`, `/api/parents/session-report`                                                                                                                              | График, Продажби, Турнири, Декларации, ММС                  | Запитвания, Родителски портал, Продажби     |
| **Документи и Грамоти**       | `/declarations/*`, `/documents/*`, `/certificates/*`, `/print-declaration`, `/sign/*`, `/sign-trip/*`, `/cert/[id]` | `declarations.ts`, `document-requests.ts`, `document-templates.ts`, `document-numbers.ts`, `certificate-*.ts`, `trip-signatures.ts`                                                                                           | Членове, Командировки, Публична верификация                 | Членове, Турнири, Подписи                   |
| **Тренировки и Спорт**        | `/schedule`, `/training/*`, `/tournaments/*`, `/rankings`                                                           | `events.ts`, `trainings.ts`, `rankings.ts`, `/api/ai/generate-workout`, `/api/quiz/*`                                                                                                                                         | Годишен отчет, Класирания, ММС, Грамоти                     | Членове, AI Gemini, Shadow Offline Cache    |
| **Финанси, Каталози, RZ**     | `/catalogs/*`, `/sales/*`, `/reservations`, `/inventory`, `/recovery`, `/finances/*`                                | `sales.ts`, `reservations.ts`, `products-server.ts`, `services.ts`, `general-services-server.ts`, `recovery-services-server.ts`                                                                                               | Dashboard, Отчети, Склад фактури                            | Каталози, График, Запитвания                |
| **Счетоводство, Отчети, ММС** | `/accounting/*`, `/reports/*`, `/mms`                                                                               | `business-trips.ts`, `invoices.ts`, `subsidies.ts`, `standings-report.ts`, `annual-report.ts`, `reports.ts`, `mms.ts`, `/api/ai/parse-invoice`, `/api/ai/extract-standings`, `/api/ai/verify-trip-protocols`, `/api/ai/mms/*` | Експорти PDF/Word/Excel/ZIP                                 | График, Членове, Склад фактури, AI Gemini   |
| **Комуникации и Оценки**      | `/marketing`, `/feedback/*`, `/feedback/[campaignId]`                                                               | `feedback.ts`, `/api/marketing/*`, `/api/send-email`                                                                                                                                                                          | Публични ревюта (`/club/reviews`, `/recovery-zone/reviews`) | Членове, Кампании                           |

---

## 2. СРАВНЕНИЕ И ИСТОРИЯ С ПРЕДИШНИ ОДИТИ (`AUDIT_4_MASTER.md`)

1. **Потвърдено отстранени проблеми (проверени в кода и тестовете):**
   - `A4-SEC-001` (`GET /api/upload` публични изображения/протоколи): в `src/app/api/upload/route.ts:344-422` вече има изричен `isExplicitPrivatePath` (`expenses`, `medical`, `declarations`, `documents`, `trips`, `invoices`, `receipts`, `signatures`) с `401 Unauthorized` без сесия (изключение само за родителски портал на `medical/` за свързано дете) и `403 Forbidden` при чужд `siteId`.
   - `A4-SEC-004`, `A4-FIN-004`, `A4-SEC-005`, `A4-TST-001`: потвърдено отстранени (и 115/115 Vitest файла преминават).
   - `A4-RBAC-004`, `A4-SEC-006`, `A4-PWA-002`, `A4-AI-001`, `A4-TST-002`: **поправени и тествани локално** (16/16 теста в `mms-utils-and-rbac.test.ts` и `proxy.test.ts`), но **все още непубликувани** в `origin/main` / Vercel (регистрирано като `A5-003`).
2. **Все още съществуващи проблеми от предишни одити:**
   - `A4-CODE-001` (**Средно**, потвърден): `src/app/(protected)/finances/recovery/page.tsx` и `src/app/(protected)/finances/prices/page.tsx` все още съществуват в проекта (`Test-Path` -> `True`).
   - `A4-DESIGN-002` (**Ниско**, подобрение): масова миграция на `zinc-*` (459 файла) и `slate-*` (58 файла) към семантични дизайн токени (разширено с `A5-005` за новите MMS компоненти).
3. **Непроверимо от предишните цикли:** `npm audit` (мрежов блок в sandbox), физически iOS/Android устройства, production `public/sw.js` след `next build`, staging DR restore тест.

---

## 3. МАТРИЦА „МОДУЛ × КАЧЕСТВО“ (ОДИТ 5 — Стандарт `7.14`)

> Скала: `0`–`5`. `N/A` означава `N/A – NOT VERIFIED` (не се осреднява като нула).

| Модул                             | 1. UI | 2. UX | 3. Функц. | 4. Resp. | 5. A11y | 6. Код | 7. Арх. | 8. Произв. |   9. Сигур.    | 10. Тестове | Статус                  |
| :-------------------------------- | :---: | :---: | :-------: | :------: | :-----: | :----: | :-----: | :--------: | :------------: | :---------: | :---------------------- |
| **Счетоводство & Командировки**   |   4   |   4   |    4.5    |   N/A    |   N/A   |   4    |   4.5   |     4      |      4.5       |     4.5     | `PARTIALLY VERIFIED`    |
| **ММС (`/mms`)**                  |  3.5  |  4.5  |    4.5    |   N/A    |   N/A   |   4    |   4.5   |     4      |    4 (лок.)    |      4      | `PARTIALLY VERIFIED`    |
| **Субсидии & Класирания**         |   4   |   4   |    4.5    |   N/A    |   N/A   |   4    |   4.5   |     4      |    4 (лок.)    |      4      | `PARTIALLY VERIFIED`    |
| **Склад фактури**                 |   4   |   4   |    4.5    |   N/A    |   N/A   |  3.5   |    4    |     4      |      3.5       |     3.5     | `PARTIALLY VERIFIED`    |
| **Членове & Семейства**           |   4   |  4.5  |    4.5    |   N/A    |   N/A   |   4    |    4    |     4      | 3.5 (`A5-001`) |      4      | `PARTIALLY VERIFIED`    |
| **Родителски портал & Документи** |   4   |  4.5  |    4.5    |   N/A    |   N/A   |   4    |   4.5   |     4      |      4.5       |     4.5     | `PARTIALLY VERIFIED`    |
| **Продажби, Каса & Резервации**   |   4   |  4.5  |    4.5    |   N/A    |   N/A   |   4    |   4.5   |     4      |      4.5       |     4.5     | `PARTIALLY VERIFIED`    |
| **Тренировки, Shadow & Турнири**  |   4   |  4.5  |    4.5    |   N/A    |   N/A   |   4    |   4.5   |     4      |       4        |     4.5     | `PARTIALLY VERIFIED`    |
| **Отчети & Годишен отчет**        |   4   |   4   |    4.5    |   N/A    |   N/A   |   4    |    4    |    3.5     | 3.5 (`A5-001`) |      4      | `PARTIALLY VERIFIED`    |
| **Маркетинг & Обратна връзка**    |   4   |   4   |     4     |   N/A    |   N/A   |   4    |    4    |     4      | 3.5 (`A5-001`) |      4      | `PARTIALLY VERIFIED`    |
| **Legacy `/finances/*` маршрути** |   2   |   2   |     2     |   N/A    |   N/A   |   2    |    2    |     2      |       3        |      2      | `POLISHING IN PROGRESS` |

---

## 4. НОВИ КОНСТАТАЦИИ ОТ ОДИТ 1–5 (Цикъл `2026-12-17`)

### `A5-001` — Липсваща Multi-Tenant (`ensureAdminWithSite`) проверка в `annual-report.ts`, `feedback.ts` и `families.ts`

- **Категория:** ОДИТ 1 (`Security`) / ОДИТ 3 (`4.1` RBAC, `4.2` Multi-Tenant) / ОДИТ 5 (`7.11`)
- **Статус:** `CONFIRMED ISSUE` (Потвърден дефект)
- **Къде се намира:** `src/lib/actions/annual-report.ts:543, 1472` (`getAnnualReportAction`, `saveAnnualReportAction`); `src/lib/actions/feedback.ts:75, 205, 232, 266, 285` (`getFeedbackAdminDataAction` и др.); `src/lib/actions/families.ts:25, 74, 146, 182, 211`.
- **Доказателство:** Изход от `Select-String` и директен прочит на `annual-report.ts:536-546`, `annual-report.ts:1468-1475`, `feedback.ts:64-86`, `families.ts:19-35` — извикват само `ensureAdmin()` / `ensureAdminFromSession()`, въпреки че оперират с параметър `siteId` или документи в `families`.
- **Стъпки за възпроизвеждане:** Подаване на `siteId: "recoveryzone"` към `getAnnualReportAction` или `getFeedbackAdminDataAction` от админ акаунт с права само за `bkgalabovo`.
- **Критичност:** Високо
- **Засегнати модули:** Годишен отчет, Обратна връзка, Семейства, Multi-Tenant оторизация.
- **Бизнес последствия:** Администратор на едното звено може да чете или записва отчети/обратна връзка/семейства за другото звено.
- **Препоръчано решение:** Подмяна с `await ensureAdminWithSite(undefined, cleanSiteId)` в `annual-report.ts` и `feedback.ts`, и проверка на `siteId` на семейството/члена в `families.ts` чрез `ensureAdminWithSite`.
- **Алтернативи и защо не са избрани:** Премахване на параметъра `siteId` би счупило мулти-тенант работата; `ensureAdminWithSite` вече е стандартът в проекта.
- **Необходими тестове и критерии за приемане:** Unit тестове за отказ (`Forbidden`) при cross-tenant достъп; `npm run typecheck`, `npm test`.
- **Връзка с предишни одити:** Разширява модела на `A4-RBAC-003` и `A4-RBAC-004` към останалите 3 server action файла.

---

### `A5-003` — Непубликувани в `origin/main` и Vercel локални поправки по сигурността (`A4-RBAC-004`, `A4-SEC-006`, `A4-PWA-002`, `A4-AI-001`, `A4-TST-002`)

- **Категория:** ОДИТ 1 (`DevOps`) / ОДИТ 3 (`4.13` Production Readiness) / ОДИТ 5 (`7.13`)
- **Статус:** `CONFIRMED ISSUE` (Потвърдено оперативно състояние)
- **Къде се намира:** Локалното работно дърво спрямо `origin/main` (`072b62dc`).
- **Доказателство:** `git status -s` показва 10 модифицирани и 1 нов файл (`subsidies.ts`, `invoices.ts`, `mms.ts`, `parse-invoice/route.ts`, `src/proxy.ts`, `next.config.js`, `mms/analyze-document/route.ts`, `mms/generate-section/route.ts`, `proxy.test.ts`, `mms-utils-and-rbac.test.ts`, `AUDIT_4_MASTER.md`), които не са комитнати и не са деплойнати на Vercel.
- **Критичност:** Високо
- **Засегнати модули:** Продукционен сайт във Vercel (`bkgalabovo2025.vercel.app`), ММС, Субсидии, Склад фактури.
- **Бизнес последствия:** Докато промените не бъдат комитнати и качени в GitHub, публичният сайт продължава да работи без tenant проверките в `subsidies.ts`/`invoices.ts`/`mms.ts:624`/`parse-invoice` и без `/mms/:path*` в `src/proxy.ts`.
- **Препоръчано решение:** Комитиране и `git push origin main` (след одобрение от собственика), за да стартира автоматичният Vercel deploy.
- **Необходими тестове и критерии за приемане:** Успешен Vercel build и чист `git status`.
- **Връзка с предишни одити:** Нов (оперативно следствие от цикъл `A4`).

---

### `A5-002` — Липсва `checkRateLimit` в три AI маршрута (`extract-standings`, `verify-trip-protocols`, `parse-invoice`)

- **Категория:** ОДИТ 1 (`API`) / ОДИТ 2 (`5` AI) / ОДИТ 4 (`4.17, 4.19`) / ОДИТ 5 (`7.11`)
- **Статус:** `POTENTIAL RISK` (Потенциален риск)
- **Къде се намира:** `src/app/api/ai/extract-standings/route.ts:125-149`; `src/app/api/ai/verify-trip-protocols/route.ts:294-311`; `src/app/api/ai/parse-invoice/route.ts:63`.
- **Доказателство:** `Select-String -Pattern "checkRateLimit"` върху `src/app/api/ai/**` намери rate limiting само в `generate-workout`, `mms/analyze-document` и `mms/generate-section`.
- **Критичност:** Средно
- **Засегнати модули:** Класирания AI, Протоколи командировки AI, Склад фактури AI.
- **Бизнес последствия:** Риск от претоварване на Gemini API квотата при многократни последователни или паралелни заявки.
- **Препоръчано решение:** Добавяне на `checkRateLimit` (по същия шаблон от `@/lib/rate-limit`, използван в `mms/analyze-document/route.ts`).
- **Необходими тестове и критерии за приемане:** Unit тест за `429` отговор при надвишен лимит.
- **Връзка с предишни одити:** Разширява `A4-AI-001`.

---

### `A5-004` — Дублирана логика за извличане на `GEMINI_API_KEY` в `parse-invoice/route.ts`

- **Категория:** ОДИТ 1 (`Code Quality`) / ОДИТ 5 (`7.7`, `7.8`)
- **Статус:** `IMPROVEMENT` (Възможност за подобрение)
- **Къде се намира:** `src/app/api/ai/parse-invoice/route.ts:8-35` (`getCandidateGeminiApiKeys`) спрямо `src/lib/gemini-mms.ts` (`resolveGeminiApiKey`).
- **Доказателство:** Директен прочит на `parse-invoice/route.ts:8-35` и `extract-standings/route.ts:10-13` (където вече се преизползва `resolveGeminiApiKey`).
- **Критичност:** Ниско
- **Засегнати модули:** AI фактури (`parse-invoice`).
- **Бизнес последствия:** Поддръжка на две отделни реализации за четене на `.env.local` и `GEMINI_API_KEY`.
- **Препоръчано решение:** Замяна на локалната функция с `resolveGeminiApiKey()` от `@/lib/gemini-mms`.
- **Необходими тестове и критерии за приемане:** `npm run typecheck`, `npm run lint`, `npm test`.
- **Връзка с предишни одити:** Нов (ОДИТ 5).

---

### `A5-005` — Директни `zinc-*` класове в 5-те нови ММС компонента вместо семантични дизайн токени

- **Категория:** ОДИТ 4 (`4.21` Дизайн система) / ОДИТ 5 (`7.3`)
- **Статус:** `IMPROVEMENT` (Отклонение от одобрения дизайн стандарт)
- **Къде се намира:** `src/components/mms/MmsApplicationTab.tsx:524`; `src/components/mms/MmsPassportTab.tsx:177`; `src/components/mms/MmsProtocolEditor.tsx:66`; `src/components/mms/MmsReportTab.tsx:395`; `src/components/mms/MmsWorkspaceClient.tsx:119`.
- **Доказателство:** `Select-String -Path "src/components/mms/*.tsx" -Pattern "\b(zinc|slate|gray)-"` откри точно тези 5 файла (напр. `border-zinc-200/80 dark:border-zinc-800`, `text-zinc-900 dark:text-zinc-100`).
- **Критичност:** Ниско
- **Засегнати модули:** ММС (`/mms`), Единна дизайн система.
- **Бизнес последствия:** Новите компоненти не следват автоматично централизираните HSL променливи в `src/app/globals.css` (`border-border`, `text-foreground`).
- **Препоръчано решение:** Подмяна с `border-border/80` и `text-foreground` (при спазване на принципа за поетапна миграция от `A4-DESIGN-002`).
- **Необходими тестове и критерии за приемане:** `npm run typecheck`, `npm run lint`.
- **Връзка с предишни одити:** Свързано с `A4-DESIGN-002`.

---

## 5. ПРЕПОРЪЧИТЕЛЕН ДИЗАЙН СТАНДАРТ (ОДИТ 4 `4.21.K` & ОДИТ 5 `7.3`)

Системата вече разполага с централизирана тема в `src/app/globals.css` (Tailwind v4 `@theme` с `--font-inter`, HSL променливи `--background`, `--foreground`, `--card`, `--primary`, `--secondary`, `--muted`, `--destructive`, `--border`, `--sidebar-*`, `--radius-*`), споделени контейнери (`BentoCard`) и единен Toast механизъм (`sonner` — `toast.*`).

- **Правило за уеднаквяване:** Всички нови и мигрирани компоненти трябва да използват семантичните класове (`bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`) вместо hardcoded `zinc-*` (`459` файла), `slate-*` (`58` файла), `gray-*` (`5` файла) и директни hex цветове (`13` срещания), като се запазват брандовите акценти за двете звена (`bkgalabovo` и `recoveryzone`).

---

## 6. ПЛАН ЗА ПОПРАВКИ – ЕДИНЕН BACKLOG (ОДИТ 1–5)

> **Правило за изпълнение:** Никакви промени по кода не се извършват без изрично индивидуално одобрение по конкретно ID. След всяка одобрена задача се изпълняват `npm run typecheck`, `npm run lint` и релевантните Vitest тестове.

| Етап       | Приоритет | Брой задачи | Задачи                              |
| :--------- | :-------- | :---------: | :---------------------------------- |
| **ЕТАП 1** | Критично  |    **0**    | _(няма нерешени критични дефекти)_  |
| **ЕТАП 2** | Високо    |    **2**    | `A5-003`, `A5-001`                  |
| **ЕТАП 3** | Средно    |    **2**    | `A5-002`, `A4-CODE-001`             |
| **ЕТАП 4** | Ниско     |    **3**    | `A5-004`, `A5-005`, `A4-DESIGN-002` |
| **ОБЩО**   |           |    **7**    |                                     |

### ЕТАП 1 – КРИТИЧНИ (0 задачи)

_(Всички критични дефекти от ОДИТ 1–4 са потвърдено отстранени.)_

### ЕТАП 2 – ВИСОКИ (2 задачи)

- [x] **`A5-003`** `[PRODUCTION]` `[SECURITY]` **Комит и push на локално завършените поправки (`A4-RBAC-004`, `A4-SEC-006`, `A4-PWA-002`, `A4-AI-001`, `A4-TST-002`) в `origin/main` за деплой във Vercel** — _Зависимости:_ Одобрение за git push. _Тестове:_ Вече тествано локално (`typecheck`, `lint`, 115 Vitest файла / 781 теста); след push — проверка на Vercel deploy.
- [x] **`A5-001`** `[SECURITY]` **Добавяне на `ensureAdminWithSite` в `annual-report.ts` (`543, 1472`), `feedback.ts` (`75, 205, 232, 266, 285`) и `families.ts` (`25, 74, 146, 182, 211`)** — _Тестове:_ Unit тестове за cross-tenant отказ (`mms-utils-and-rbac.test.ts`), `typecheck`, `lint`.

### ЕТАП 3 – СРЕДНИ (2 задачи)

- [x] **`A5-002`** `[SECURITY]` **Добавяне на `checkRateLimit` в `/api/ai/extract-standings`, `/api/ai/verify-trip-protocols` и `/api/ai/parse-invoice`** — _Тестове:_ `typecheck`, `lint`.
- [x] **`A4-CODE-001`** **Пренасочване (`redirect`) или премахване на legacy маршрутите `src/app/(protected)/finances/recovery/page.tsx` и `src/app/(protected)/finances/prices/page.tsx`** — _Проверено:_ и двата файла вече изпълняват `redirect("/catalogs/recovery")` и `redirect("/catalogs")`.

### ЕТАП 4 – НИСКИ (3 задачи)

- [x] **`A5-004`** **Преизползване на `resolveGeminiApiKey` от `@/lib/gemini-mms` в `src/app/api/ai/parse-invoice/route.ts`** — _Тестове:_ `typecheck`, `lint`.
- [x] **`A5-005`** `[DESIGN SYSTEM]` `[UI CONSISTENCY]` **Подмяна на `zinc-*` със семантични токени (`border-border/80`, `text-foreground`) в 5-те нови файла в `src/components/mms/`** — _Тестове:_ `Select-String` (0 останали `zinc-`), `prettier`, `typecheck`, `lint`.
- [ ] **`A4-DESIGN-002`** `[DESIGN SYSTEM]` `[UI CONSISTENCY]` **Поетапна миграция на останалите модули от `zinc-*` (454 файла), `slate-*` (58 файла) и `gray-*` (5 файла) към семантичните токени в `globals.css`** — _Частично изпълнено (2026-12-17):_ мигрирани симетричните двойки (`text-foreground`, `text-muted-foreground`, `border-border`, `divide-border`) в **19+ файла** (`zinc-*` сведено от 459 до **449** файла). Оставащите несиметрични стилове подлежат на поетапна визуална миграция по модули.

---

## 7. ФИНАЛНА ОЦЕНКА (ОДИТ 1–5 | `2026-12-17`)

- **Общо състояние:** Архитектурата, типовата безопасност и тестовото покритие са в много добро състояние (`tsc --noEmit` 0 грешки, `eslint` 0 грешки, `madge` 1,218 файла / 0 циклични зависимости, `knip` 0 неизползвани файла, **115/115 Vitest файла / 781/781 теста** преминават успешно). Основните предишни критични и високи пропуски (`A4-SEC-001`, `A4-SEC-004`, `A4-FIN-004`, `A4-RBAC-003`, `A4-RBAC-004`) са отстранени в локалния код.
- **Общ регистър на отворените уникални задачи:** **7** (`0` критични, `2` високи, `2` средни, `3` ниски).
- **Production Readiness:** **ГОТОВ С УСЛОВИЯ** — няма установени критични дефекти в кода, но за пълна защита в продукция е необходимо:
  1. Качване на готовите локални поправки в `origin/main` и Vercel (`A5-003`);
  2. Изпълнение на `A5-001` (`ensureAdminWithSite` в `annual-report.ts`, `feedback.ts`, `families.ts`).
- **Остатъчни рискове и препоръки за следващия цикъл:** Изпълнение на `npm audit` в среда с мрежов достъп, проверка на генерирания Service Worker (`public/sw.js`) след `npm run build`, реален тест на физически iOS/Android устройства (особено за подписи и `AudioContext` в Shadow Training) и изолиран DR restore тест.

---

## 8. ПЕРИОДИЧЕН ОДИТЕН ЦИКЪЛ `b143dc6a` (ОДИТ 1–5 | `2026-12-17T19:00+02:00`)

- **Branch / Commit:** `main` (`b143dc6a`, синхронизиран с `origin/main`)
- **Работно дърво при старта:** Чисто (`git status -s` без промени; без редакции на код, БД или конфигурации по време на одита).
- **Промени след цикъл `072b62dc`:**
  - Изпълнени и качени в `origin/main` задачите `A4-RBAC-004`, `A4-SEC-006`, `A4-PWA-002`, `A4-AI-001`, `A4-TST-002`, `A5-001`, `A5-002`, `A5-003`, `A5-004`, `A5-005` и частична миграция по `A4-DESIGN-002`.
  - Поправка на `GET /api/upload` (`271c8857`) за коректно разширение и ASCII fallback в `Content-Disposition`.
  - Подобрение в `src/lib/actions/subsidies.ts` (`caf1d659`) за показване на точния номер и име при дублирана командировка.
  - Унифициране на текста **„еднодневно пътуване“**, разнообразни официални формулировки за т. 2 от доклада (`3bbd8ef7`) и нова опция **`sleep_only` („Само нощувки“)** в командировките (`b143dc6a`).

### 8.1. Реално изпълнени проверки (`b143dc6a`)

- `npm run typecheck` (`tsc --noEmit`) — **0 грешки**.
- `npm run lint` (`eslint . --cache`) — **0 грешки**.
- `npm run check:circular` (`madge --circular --extensions ts,tsx src`) — **1,218 файла, 0 циклични зависимости**.
- `npm run knip` — **0 неизползвани файла/експорти**.
- `npm test` (`vitest run`) — **115 тестови файла / 782 теста преминаха успешно** (`240.23s`).
- `lighthouse:gate` (изпълнен при push на `b143dc6a`) — **100/100** на всички 4 маршрута.
- Статично измерване на дизайн токените: `zinc-*` в **449** файла (0 в `src/components/mms/`), `slate-*` в **58** файла, `gray-*` в **5** файла.
- **Непроверимо (`NOT VERIFIED`):** `npm audit` (офлайн sandbox 403 Forbidden), физически iOS/Android устройства, production `public/sw.js` и изолиран DR restore тест.

### 8.2. Нови констатации (`b143dc6a`)

#### `A5-006` — Липсващи unit тестове за новата опция `"sleep_only"` („Само нощувки“) и 5-те варианта на т. 2 в доклада

- **Категория:** ОДИТ 1 (`QA & Test Coverage`) / ОДИТ 3 (`4.17`) / ОДИТ 5 (`7.12`)
- **Статус:** `CONFIRMED ISSUE`
- **Къде се намира:** `src/__tests__/business-trip-calc.test.ts`; `src/lib/business-trip-calc.ts`; `src/lib/business-trip-protocol.ts`; `src/lib/business-trip-report.ts`.
- **Доказателство:** `Select-String -Path "src/__tests__/business-trip-calc.test.ts" -Pattern "sleep_only"` върна 0 съвпадения.
- **Критичност:** Средно
- **Засегнати модули:** Счетоводство / Командировки (тестов пакет).
- **Бизнес последствия:** Риск от регресия при бъдещи промени в `calculateTripStatementTotals`, `generateDefaultProtocolText` или `checkTripCompleteness` за `"sleep_only"`.
- **Препоръчано решение:** Добавяне на unit тестове в `src/__tests__/business-trip-calc.test.ts` за `"sleep_only"` (0 € дневни и пътни, начислени нощувки, текст в протокола и `needsAccom: true`) и за `buildResultsSectionText`.
- **Необходими тестове:** `npx vitest run src/__tests__/business-trip-calc.test.ts`.
- **Връзка с предишни одити:** Нов (`b143dc6a`).

#### `A5-007` — `getTripReadiness` отчита командировка със `"sleep_only"` и безплатен транспорт като готова с разходи без хотелска фактура

- **Категория:** ОДИТ 2 (`2.2` Статуси) / ОДИТ 4 (`4.14` UI-to-Backend) / ОДИТ 5 (`7.6`)
- **Статус:** `POTENTIAL RISK`
- **Къде се намира:** `src/app/(protected)/accounting/accounting-trip-helpers.ts:229-232`.
- **Доказателство:** `const hasExpenses = expensesCount > 0 || trip.transportType === "free" || trip.expensesCoverage === "food_only";` — при `sleep_only` + `transportType === "free"` условието `trip.transportType === "free"` връща `true`, макар че при `sleep_only` се очаква хотелска фактура (за разлика от `checkTripCompleteness` в `business-trip-checklist.ts:424-426`, където `needsAccom` е `true`).
- **Критичност:** Ниско
- **Засегнати модули:** Счетоводство (индикатор готовност в списъка с командировки).
- **Бизнес последствия:** Индикаторът в таблицата може да покаже готовност преди прикачването на фактурата за нощувки.
- **Препоръчано решение:** Уточняване на `hasExpenses` в `accounting-trip-helpers.ts:229-232`: `expensesCount > 0 || ((trip.transportType === "free" || trip.expensesCoverage === "food_only") && trip.expensesCoverage !== "sleep_only" && trip.expensesCoverage !== "food_and_sleep")`.
- **Необходими тестове:** Unit тест в `accounting-sections.test.ts` + `npm run typecheck`.
- **Връзка с предишни одити:** Нов (`b143dc6a`).

### 8.3. Актуален Backlog (цикъл `b143dc6a` — 3 отворени задачи)

| Етап       | Приоритет | Брой  | Задачи                                                    |
| :--------- | :-------- | :---: | :-------------------------------------------------------- |
| **ЕТАП 1** | Критично  | **0** | _(няма)_                                                  |
| **ЕТАП 2** | Високо    | **0** | _(всички предходни високи задачи са отстранени и качени)_ |
| **ЕТАП 3** | Средно    | **1** | `A5-006`                                                  |
| **ЕТАП 4** | Ниско     | **2** | `A5-007`, `A4-DESIGN-002`                                 |
| **ОБЩО**   |           | **3** |                                                           |

- [x] **`A5-006`** **Добавяне на unit тестове за `"sleep_only"` и `buildResultsSectionText` в `src/__tests__/business-trip-calc.test.ts`** — _Тестове:_ `npx vitest run src/__tests__/business-trip-calc.test.ts` (49/49 теста преминават).
- [x] **`A5-007`** **Уточняване на `hasExpenses` в `src/app/(protected)/accounting/accounting-trip-helpers.ts:229-232` при `sleep_only` / `food_and_sleep`** — _Тестове:_ `npm run typecheck`, `business-trip-calc.test.ts`.
- [ ] **`A4-DESIGN-002`** `[DESIGN SYSTEM]` `[UI CONSISTENCY]` **Поетапна миграция на останалите модули от `zinc-*` (449 файла), `slate-*` (58 файла) и `gray-*` (5 файла) към семантичните токени в `globals.css`** — _Изпълнено (2026-12-17, 2-ра партида):_ мигрирани допълнителни **215 файла** с безопасни симетрични двойки (`text-foreground`, `text-foreground/80`, `text-muted-foreground`, `border-border/60`, `bg-muted`, `hover:bg-muted`); `zinc-*` сведено до **428** файла, `slate-*` до **56**. Оставащите несиметрични стилове подлежат на визуална миграция по отделни модули.

### 8.4. Финална оценка (`b143dc6a`)

- **Production Readiness:** **ГОТОВ ЗА PRODUCTION** (с 0 критични и 0 високи нерешени дефекта; всички предишни задачи за сигурност и RBAC са отстранени, тествани и качени в `origin/main` и Vercel; `typecheck`, `lint`, `madge`, `knip`, **782/782 Vitest теста** и **Lighthouse 100/100** преминават успешно). Остават единствено `A5-006` (среден тестов пропуск), `A5-007` (нисък UI детайл) и дългосрочната дизайн миграция `A4-DESIGN-002`.
