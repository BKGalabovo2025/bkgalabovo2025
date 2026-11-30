# ЕДИНЕН ОДИТЕН ДОКЛАД И ПЛАН ЗА ПОПРАВКИ: `bkgalabovo2025`

## Обединено изпълнение: ОДИТ 1 + ОДИТ 2 + ОДИТ 3

**Дата на одита:** 2026-11-30  
**Branch:** `main`  
**Commit:** `91dda5d0` (`fix(accounting): add early-return correction protocol, split routes, fine signatures, and per-vehicle fuel invoice`)  
**Работно дърво при старта:** Чисто (без незаписани промени по кода; по време на одита не са променяни код, база данни или конфигурации).  
**Общ брой уникални констатации:** **50** (**7 Критични** · **18 Високи** · **18 Средни** · **7 Ниски**) + **5 Непроверими области**.

---

## 0. ПОДГОТОВКА, ОБХВАТ И МЕТОДОЛОГИЯ

### 0.1. Технологичен стек и архитектура

- **Framework / Runtime:** Next.js `16.4.6` (App Router, Server Actions, Route Handlers), React `19.3.0`, TypeScript `6.0.3`, Zod `4.6.7`.
- **База данни и Auth:** Firebase Auth + Cloud Firestore (клиентски SDK + `firebase-admin` `13.10.0` с втора резервна база `bkgalabovo2025-backup`), Cloud Storage / chunked `uploaded_files`.
- **AI / Комуникации / PDF / PWA:** Gemini API (`fetch`), Nodemailer (`smtp.gmail.com`), `jspdf` / `html2canvas` / `pdf-lib`, `@ducanh2912/next-pwa`, Vitest `4.1.11`.
- **Бизнес направления (Multi-Tenant):** `bkgalabovo` (СНЦ „Бадминтон клуб Гълъбово“) и `recoveryzone` (Recovery Zone by ZM).

### 0.2. Изпълнени проверки vs. Статичен преглед vs. Непроверимо

- **Реално изпълнени недеструктивни проверки:**
  - `npm run typecheck` (`tsc --noEmit`) — **0 грешки**
  - `npm run lint` (`eslint . --cache`) — **0 грешки**
  - `npx vitest run` — **105 тестови файла / 732 теста преминаха успешно** (с наблюдавани `stderr` грешки в логовете на `ShadowWizard.test.tsx`, `critical-actions.test.ts`, `planner-service.test.ts`, `feedback-service.test.ts`).
- **Статичен преглед на кода:** Пълно инспектиране на `src/app/**`, `src/lib/**`, `src/services/**`, `src/components/**`, `firestore.rules`, `storage.rules`, `firestore.indexes.json`, `next.config.js`, `vercel.json`, `.github/workflows/**`, `scripts/**`.
- **Непроверими в рамките на настоящия одит (изискват външна среда/устройство/разрешение):**
  1. Реално поведение на физически iOS Safari / Android Chrome устройства (`AudioContext` при заключен екран, Apple Pencil, камера/фенерче в `DocumentCameraScannerDialog`).
  2. Реален производствен build изход за `public/sw.js` под Next.js `16.4.6` (не е пускан `npm run build` по време на одита).
  3. Продукционни логове и реални secrets в Vercel и GitHub Actions (`AUTH_SECRET`, `CRON_SECRET`, `FIREBASE_BACKUP_SERVICE_ACCOUNT_JSON`, `ERROR_ALERT_WEBHOOK_URL`).
  4. Реално изпълнение на `scripts/restore-backup.ts --confirm` върху изолирана staging среда.
  5. Живо Lighthouse / Screen Reader / контрастно обхождане на динамично съдържание от продукционната база.

### 0.3. Съпоставка с предходен план (`LOGIC_AUDIT_FIX_PLAN.md`)

Прегледът на `LOGIC_AUDIT_FIX_PLAN.md` (отбелязан като `[x]` в commit `7acc11e9`) показа, че по-голямата част от поправките са реално приложени, **но** има **потвърдени регресии и незавършени поправки**:

- **Регресии:** `updateSaleAction` занулява `totalAmount` при частичен update (`1.8`); `camp_fee` в `reports.ts` е недостижим код заради `isRecognizedRevenueSale` (`2.7` + `3.3`); `submitSignedDocumentAction` подава `docData.id` (`undefined`) при запис на `documentNumber` (`2.12`).
- **Частично поправени:** `1.1` (`createConverter.toFirestore`), `1.2` (`dashboard.ts` `.count()`), `1.6` (`createReservation=1` липсва, `fromInquiry` се игнорира), `1.7` (обратен sync Планер → График пише `memberId` като име), `2.15`/`2.16`/`2.17`/`2.25`/`3.12`/`3.16`/`3.17`.

---

# ЧАСТ I – ОДИТ 1: ТЕХНИЧЕСКИ, СОФТУЕРЕН, ИНФРАСТРУКТУРЕН, UX, SEO И ПРАВЕН ОДИТ

По-долу са документирани всички уникални констатации от ОДИТ 1 (без дублиране на общите проблеми, които са детайлно разписани в ОДИТ 2/3, с ясни препратки).

### `A1-CODE-001` — Монолитни файлове (>85 KB – 160 KB) и несъответствие на типа `allowedSites`

- **Проблем:** 11 ключови UI и сървърни файла надхвърлят 85–160 KB, а `allowedSites` се третира като `string[]` в `auth-utils.ts`, но като map обект в тестовия setup (`setup.ts:16`).
- **Категория:** Качество на кода (ОДИТ 1)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/components/business-trips/BusinessTripPdfTemplates.tsx` (160 KB), `src/components/training/shadow/ShadowSetupForm.tsx` (140 KB), `src/app/(protected)/certificates/components/TemplateWizardDialog.tsx` (128 KB), `src/app/(protected)/accounting/AccountingClient.tsx` (125 KB), `src/components/documents/OfficialDocumentRenderer.tsx` (119 KB), `src/components/business-trips/CreateBusinessTripDialog.tsx` (117 KB), `src/app/(protected)/training/planner/create-session-wizard.tsx` (110 KB), `src/components/business-trips/BusinessTripManagerDialog.tsx` (106 KB), `src/app/(protected)/certificates/components/UploadVoucherTab.tsx` (104 KB), `src/lib/actions/parent-portal.ts` (88 KB), `src/lib/ai/workout-generator-core.ts` (86 KB / 1,906 реда); `src/lib/auth-utils.ts:75-83` vs `src/integration-tests/setup.ts:16`.
- **Доказателство:** Директно измерване на файловите размери и `allowedSites.includes(requiredSiteId)` в `auth-utils.ts:80`, което би хвърлило `TypeError`, ако claim-ът е `{ bkgalabovo: true }`.
- **Стъпки за възпроизвеждане:** Преглед на `auth-utils.ts:75-83` при подаване на object-shaped `allowedSites` claim.
- **Критичност:** Високо
- **Засегнати модули:** Всички основни UI/Server модули и `auth-utils`.
- **Бизнес последствия:** Висок риск от регресии при промени, бавна поддръжка и потенциален `TypeError` при оторизация.
- **Препоръчано решение:** Нормализиране на `allowedSites` да приема както `string[]`, така и `Record<string, boolean>`; поетапно разбиване на монолитните PDF/Wizard/Action файлове на под-модули.
- **Необходими тестове след поправката:** Unit тестове за `allowedSites` във формат масив и обект; компонентни тестове за извлечените под-стъпки.
- **Връзка с предишни одити:** Нов (ОДИТ 1).

### `A1-CODE-002` — Дублиран `turbopack` ключ, странични ефекти в read методи и 500 при невалиден JSON

- **Проблем:** `next.config.js` презаписва `turbopack.root`, `marketing-service.ts` трие документи вътре в read функции, а AI/Email API маршрутите връщат 500 при невалиден JSON.
- **Категория:** Качество на кода и API (ОДИТ 1)
- **Статус:** Потвърден дефект
- **Къде се намира:** `next.config.js:117-119, 195` (`turbopack: {}`); `src/services/marketing-service.ts:293, 643` (`deleteDoc` в `getTemplates` и `getAutomationRules`); `src/services/assessment-service.ts:58`; `src/app/api/ai/generate-workout/route.ts:185`; `src/app/api/send-email/route.tsx:238`.
- **Доказателство:** Ред 195 на `next.config.js` съдържа `turbopack: {}`, което изтрива `turbopack: { root: __dirname }`. В `marketing-service.ts:643` `getAutomationRules()` вика `deleteDoc(docSnap.ref).catch(() => {})`. `await req.json()` не е обвит в отделен `try/catch` за 400 Bad Request.
- **Стъпки за възпроизвеждане:** Изпращане на невалиден JSON към `/api/ai/generate-workout` или `/api/send-email` → HTTP 500.
- **Критичност:** Средно
- **Засегнати модули:** Build конфигурация, Маркетинг, Оценки, AI/Email API.
- **Бизнес последствия:** Погрешно засичане на root директорията под Turbopack, скрито изтриване на данни при четене и фалшиви 500 аларми.
- **Препоръчано решение:** Премахване на ред 195 от `next.config.js`; изнасяне на cleanup извън read методите; връщане на HTTP 400 при грешен JSON.
- **Необходими тестове след поправката:** API тестове за 400 при счупен JSON; `npm run build`.
- **Връзка с предишни одити:** Нов (ОДИТ 1).

### `A1-PERF-001` — Неограничени Firestore заявки без `.limit()` и тежки годишни агрегации

- **Проблем:** Множество сървърни и клиентски заявки четат цели колекции без `.limit()` или пагинация.
- **Категория:** Производителност и БД (ОДИТ 1 / ОДИТ 3 4.9)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/api/marketing/send-email/route.ts:120-123`; `src/app/api/cron/reminders/route.ts:30-34`; `src/app/api/cron/backup/route.ts:79, 91`; `src/app/api/cron/sync-backup/route.ts:201-202`; `src/lib/actions/document-templates.ts:114`; `src/lib/actions/services.ts:874`; `src/lib/actions/sponsors-server.ts:68`; `src/lib/actions/trip-signatures.ts:454-455`; `src/services/assessment-service.ts:25-31, 66-68`; `src/services/club-service.ts:14, 31`; `src/services/marketing-service.ts:275-279, 310-314, 524-528, 625-629`; `src/lib/actions/annual-report.ts:563-568` (до 17,000 документа наведнъж).
- **Доказателство:** Липса на `.limit()` или `startAfter` курсор във всички изброени `.get()` / `getDocs()` заявки.
- **Стъпки за възпроизвеждане:** Извикване на съответните actions/cron routes при нарастване на колекциите.
- **Критичност:** Високо
- **Засегнати модули:** Marketing, Cron, Backup, Annual Report, Services, Sponsors, Assessments.
- **Бизнес последствия:** Изчерпване на дневната Firestore квота (`RESOURCE_EXHAUSTED`), високи сметки и Vercel OOM/timeout грешки.
- **Препоръчано решение:** Добавяне на `.limit()` и курсорна пагинация (`startAfter`); за `marketing_unsubscribes` — batched `in` или точни lookup-и по doc ID.
- **Необходими тестове след поправката:** Unit тестове, проверяващи наличие на `limit` / batch пагинация.
- **Връзка с предишни одити:** Нов (ОДИТ 1).

### `A1-PERF-002` — N+1 заявки към Firestore в ранглисти, командировки, членове и родителски портал

- **Проблем:** Цикли от отделни `.doc(id).get()` или per-item заявки в `Promise.all`.
- **Категория:** Производителност и БД (ОДИТ 1)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/rankings.ts:159-162` и `src/services/ranking-service.ts:48-67` (2 заявки на турнир, до 1,001 заявки); `src/lib/actions/business-trips.ts:427-433`; `src/lib/actions/members.ts:807-810, 825-828, 838-841`; `src/lib/actions/parent-portal-dashboard.ts:97-105, 1499-1505`; `src/lib/actions/sales.ts:1038-1041`; `src/lib/actions/trainings.ts:686-695`.
- **Доказателство:** `Promise.all(ids.map(id => adminDb.collection(...).doc(id).get()))` и вложени заявки за всеки турнир/член.
- **Стъпки за възпроизвеждане:** Извикване на `syncRankings` или преглед на списък с много членове/командировки.
- **Критичност:** Високо
- **Засегнати модули:** Ранглисти, Командировки, Членове, Родителски портал, Продажби, Тренировки.
- **Бизнес последствия:** Висока латентност, претоварване на Firestore квотата и риск от timeout.
- **Препоръчано решение:** Подмяна с `adminDb.getAll(...refs)` и чанкови `in` заявки (по 30 ID); денормализиране/кеширане на обобщения за турнирите.
- **Необходими тестове след поправката:** Тестове с шпионски mock-ове, доказващи извикване на `getAll` вместо N отделни `.get()`.
- **Връзка с предишни одити:** Нов (ОДИТ 1).

### `A1-PERF-003` — Неефективен in-memory Rate Limiter във Vercel и тежки статични клиентски пакети

- **Проблем:** `rateLimitStore` е локален `Map` в паметта на процеса (нулира се при cold start и между инстанции), а `pdf-lib`/`fontkit`/`recharts` се зареждат статично.
- **Категория:** Производителност и Сигурност (ОДИТ 1 / ОДИТ 3 4.9)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/rate-limit.ts:6-16` (освен `Map`, вярва на първия `x-forwarded-for`); `src/lib/pdf-generator.ts:1-2`; `src/lib/html-to-pdf.ts:12-19`; `src/components/members/sections/MemberAssessmentsChart.tsx:11`; `MemberTrainingVolumeChart.tsx:12`; `FinancialReportPieChart.tsx:10`.
- **Доказателство:** `const rateLimitStore = new Map<string, RateLimitEntry>()` и статични `import` декларации на тежките библиотеки.
- **Стъпки за възпроизвеждане:** Паралелни заявки през различни Vercel serverless инстанции.
- **Критичност:** Високо
- **Засегнати модули:** Всички API с rate limit, PDF генериране, Графики.
- **Бизнес последствия:** Заобикаляне на rate limits (brute-force/AI abuse) и забавяне на мобилни устройства.
- **Препоръчано решение:** Споделен store (Upstash Redis / Vercel KV или Firestore брояч за критичните endpoints) и `next/dynamic` (`ssr: false`) за `pdf-lib` и `recharts`.
- **Необходими тестове след поправката:** Тест за устойчивост на rate limit и проверка с `npm run analyze`.
- **Връзка с предишни одити:** Нов (ОДИТ 1).

### `A1-PERF-004` — Тихо маскиране на липсващи индекси и остарели клиентски сървиси

- **Проблем:** `firestore-resilient-proxy.ts` прихваща `FAILED_PRECONDITION` за липсващ индекс и сортира в паметта без аларма; съществуват стари клиентски `ranking-service.ts` и `club-service.ts` (и `postinstall` пач за `html2canvas` в `package.json:49`).
- **Категория:** БД и Технически дълг (ОДИТ 1)
- **Статус:** Потенциален риск
- **Къде се намира:** `src/lib/firestore-resilient-proxy.ts:9-10`, `src/services/ranking-service.ts`, `src/services/club-service.ts`, `package.json:49`.
- **Доказателство:** `isIndexRequiredError` превключва към in-memory филтриране/сортиране; `firestore.indexes.json` има 63 индекса без дубликати, но новите заявки могат тихо да заобикалят индексирането.
- **Стъпки за възпроизвеждане:** Изпълнение на неиндексирана заявка през proxy-то.
- **Критичност:** Ниско
- **Засегнати модули:** Firestore слой, Ранглисти, Клуб.
- **Бизнес последствия:** Скрита деградация на производителността и по-висок технически дълг.
- **Препоръчано решение:** Логване на структурирано предупреждение при fallback в `firestore-resilient-proxy.ts`; премахване на deprecated клиентските сървиси след миграция на тестовете.
- **Необходими тестове след поправката:** Unit тест за предупредителен лог в `firestore-resilient-proxy.test.ts`.
- **Връзка с предишни одити:** Свързан с `3.1` от `LOGIC_AUDIT_FIX_PLAN.md`.

### `A1-DEV-001` — Неблокиращи CI/CD проверки (`semgrep`, `knip`, `format:check`)

- **Проблем:** SAST скенерът `semgrep` и проверките за мъртъв код/форматиране не спират merge в CI.
- **Категория:** DevOps / CI/CD (ОДИТ 1)
- **Статус:** Препоръка
- **Къде се намира:** `.github/workflows/semgrep.yml:23` (`|| true`); `.github/workflows/ci.yml:60-65` (`continue-on-error: true`).
- **Доказателство:** Изрични `|| true` и `continue-on-error: true` в workflow файловете.
- **Стъпки за възпроизвеждане:** Отваряне на PR с Semgrep находка или неформатиран файл.
- **Критичност:** Ниско
- **Засегнати модули:** CI/CD Pipeline.
- **Бизнес последствия:** Уязвимости или стилово разминаване могат да влязат в `main` без блокиране.
- **Препоръчано решение:** Блокиране на CI при High/Critical Semgrep находки и при `format:check` грешки.
- **Необходими тестове след поправката:** Сух тест на CI pipeline с PR.
- **Връзка с предишни одити:** Нов (ОДИТ 1).

### `A1-SEC-001` — Неекраниран имейл в HTML отговора на `/api/marketing/unsubscribe`

- **Проблем:** `result.email` се интерполира директно в HTML шаблона без `escapeHtml`.
- **Категория:** Сигурност / XSS (ОДИТ 1)
- **Статус:** Потенциален риск
- **Къде се намира:** `src/app/api/marketing/unsubscribe/route.ts:45` (`<strong>${result.email}</strong>`).
- **Доказателство:** Липса на HTML escaping на `result.email` (смекчено от факта, че токенът е HMAC-подписан).
- **Стъпки за възпроизвеждане:** HMAC-подписан токен със специални символи в `email`.
- **Критичност:** Ниско
- **Засегнати модули:** Маркетинг Unsubscribe API.
- **Бизнес последствия:** Потенциален отразен HTML/XSS при компрометиран таен ключ.
- **Препоръчано решение:** Прилагане на `escapeHtml(result.email)`.
- **Необходими тестове след поправката:** Unit тест за `/api/marketing/unsubscribe` с `<script>` в имейл payload.
- **Връзка с предишни одити:** Нов (ОДИТ 1).

### `A1-SEO-001` — Счупено JSON-LD лого, грешен `robots.txt`, липси в `sitemap.ts` и `GoogleTranslateWidget` без съгласие

- **Проблем:** Началната страница `/` сочи към несъществуващо лого в JSON-LD, `robots.txt` разрешава защитени маршрути, `sitemap.ts` пропуска правните страници, а `GoogleTranslateWidget` поставя бисквитка и презарежда страницата без превод при липса на съгласие.
- **Категория:** SEO, UX и GDPR (ОДИТ 1)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/page.tsx:24` (`icon-512.webp` не съществува в `public/icons/`); `public/robots.txt:66-68` (`Allow: /catalogs`, `/tournaments`, `/rankings`); `src/app/sitemap.ts:11-72` (липсват `/privacy-policy` и `/terms`); `src/components/shared/GoogleTranslateWidget.tsx:33, 106-134`.
- **Доказателство:** `switchLanguage("en")` записва `googtrans` бисквитка и вика `window.location.reload()`, без да провери `getCookieConsent() === "accepted"`, след което ред 33 отново блокира скрипта.
- **Стъпки за възпроизвеждане:** Натискане на `EN` бутона преди приемане на бисквитки → страницата се презарежда на български и записва `googtrans`.
- **Критичност:** Средно
- **Засегнати модули:** Публичен портал, SEO, GDPR Cookie Consent.
- **Бизнес последствия:** Грешки в Google Rich Results, индексиране на redirect към `/login`, нарушаване на очакванията за cookie съгласие.
- **Препоръчано решение:** Смяна на логото на `/icons/icon-512x512.png`, корекция на `robots.txt` към `/club/catalog` и `/recovery-zone/catalog`, добавяне на `/privacy-policy` и `/terms` в `sitemap.ts`, и проверка на `getCookieConsent()` преди запис/reload в `GoogleTranslateWidget`.
- **Необходими тестове след поправката:** Проверка на `/icons/icon-512x512.png` (HTTP 200) и компонентен тест за `GoogleTranslateWidget`.
- **Връзка с предишни одити:** Нов (ОДИТ 1).

### `A1-UX-001` — Пропуски във футъра на `/`, липсващ Skip-Link и нативна валидация на формите за запитване

- **Проблем:** Главната страница `/` няма линкове към `/privacy-policy` и `/terms` във футъра и няма skip-link; публичните форми за запитване ползват само нативен HTML `required` без `aria-invalid`/`aria-describedby`.
- **Категория:** UX, Достъпност (WCAG) и Право (ОДИТ 1)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/page.tsx:65, 156-164`; `src/components/club/CatalogInquiryDialog.tsx:403-406`; `src/components/recovery/RecoveryInquiryDialog.tsx:711-715`.
- **Доказателство:** `<main>` на `/` няма `id="main-content"` и футърът показва само copyright и „Град Гълъбово“; формите разчитат на браузърния `required` балон.
- **Стъпки за възпроизвеждане:** Преглед на `/` и празен submit на `CatalogInquiryDialog`.
- **Критичност:** Ниско
- **Засегнати модули:** Начална страница, Публични каталози (CRO).
- **Бизнес последствия:** По-труден достъп до правните документи и непоследователна валидация на мобилни браузъри.
- **Препоръчано решение:** Добавяне на `/privacy-policy`, `/terms` и `<a href="#main-content">` на `/`; преминаване към `react-hook-form` + Zod с inline грешки.
- **Необходими тестове след поправката:** A11y тест на `/` и тест за валидация на формите.
- **Връзка с предишни одити:** Нов (ОДИТ 1).

---

# ЧАСТ II – ОДИТ 2: ЛОГИЧЕСКИ И СПЕЦИАЛИЗИРАН ОДИТ

## 2.0. Карта на модулите и връзките

| Модул                                                                                              | Клон (`siteId`)                                        | Бизнес предназначение                                                                                             | Получава данни от                                                              | Подава данни към                                                                                                        |
| :------------------------------------------------------------------------------------------------- | :----------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| **Запитвания (`InquiriesTab`)**                                                                    | И двата                                                | Прием на запитвания от публичните сайтове за пробен урок, членство или процедура                                  | Публични форми (`/api/inquiries`), `clubServices`, `recoveryServices`          | Членове (`/members/new`), График/Резервации (`/schedule/courts`, `/schedule/recovery`) _(връзките са счупени/частични)_ |
| **Членове и Семейства (`members`, `families`)**                                                    | И двата (`isClubMember` / `isRecoveryMember`)          | Картотека на състезатели, треньори, клиенти на Recovery Zone и семейни връзки                                     | Запитвания, Родителски заявки                                                  | Всички модули (График, Продажби, Турнири, Командировки, Декларации, Родителски портал)                                  |
| **Родителски портал (`parent_users`, `parent_requests`, `parent_absences`, `parent_corrections`)** | `bkgalabovo`                                           | Самообслужване на родители: преглед на дете, извиняване на отсъствия, корекции, документи                         | `members`, `events`, `sales`, `document_requests`, `tournaments`               | `events` (`excusedAbsence`), `members` (корекции), `document_requests` (подписи), Имейл известия                        |
| **График и Присъствия (`events`)**                                                                 | `bkgalabovo`                                           | Тренировки, състезания, присъствия и автоматично/ръчно отчитане на абонаменти                                     | Членове, Планер, Родителски отсъствия                                          | Планер (`planner_sessions` / `training_attendance`), Продажби (авто-проверка на абонамент), Командировки, Dashboard     |
| **Планер, Оценки, Beep Test, Shadow (`planner`, `training`)**                                      | `bkgalabovo`                                           | Методическа подготовка, AI тренировъчни планове, Beep test, Shadow тренировки                                     | `members`, `events`, `exercises`, `feedback_submissions`, Gemini AI            | `events.attendees` _(асиметричен sync)_, `member_shadow_analytics`, Оценки на умения, Dashboard                         |
| **Турнири, Ранглиста, Сертификати (`tournaments`, `rankings`, `certificates`)**                    | `bkgalabovo` (Сертификати/Ваучери и за `recoveryzone`) | Организация на турнири, мачове, класирания, точки и издаване на грамоти/ваучери                                   | `members`, `events`, Gemini AI                                                 | `rankings` (`syncRankingsAction`), Сертификати/Ваучери                                                                  |
| **Резервации и Услуги (`reservations`, `client_packages`, `blockedSlots`)**                        | И двата (кортове / Recovery Zone)                      | Почасово записване на кортове и процедури, пакетни сесии и контрол на уреди                                       | `members`, `recoveryServices`, `clubGeneralServices`, `events`, `blockedSlots` | `sales` (`createSaleForReservation`), `client_packages`, Имейли, Отчети                                                 |
| **Продажби, Склад и Отчети (`sales`, `products`, `reports`, `dashboard`)**                         | И двата                                                | POS продажби на абонаменти, услуги, стоки, лагерни такси, наличности и отчети                                     | Членове, Склад, Резервации, Командировки                                       | Касови разписки, `members.lastPaymentDate`, Складови наличности, Dashboard, Финансови и Годишни отчети                  |
| **Счетоводство и Командировки (`business_trips`, `trip_expenses`)**                                | `bkgalabovo`                                           | Пълен документооборот (Протокол УС, Решение, Нареждане, Ведомост, Пътен лист, Констативен протокол `-ОК`, Доклад) | `events`, `members`, Публично подписване (`/sign-trip`), Сканер/Камера         | PDF комплекти, ZIP/Excel, Месечен приемо-предавателен протокол, Финансови отчети                                        |
| **Декларации и Документи (`document_requests`, `member_declarations`)**                            | И двата (`/declarations` за `recoveryzone`)            | Генериране, онлайн подписване (`/sign`) и номерация на декларации, договори и бланки                              | `members`, `document_counters`                                                 | Архив на подписани документи, Родителски портал                                                                         |

---

## 2.1. Констатации от ОДИТ 2

### `A2-E2E-001` — Счупен преход „Запитване → Резервация“ (`createReservation=1` не се обработва)

- **Проблем:** Бутонът за преход към резервация от записано запитване подава `?createReservation=1&name=...&phone=...`, но целевите страници напълно игнорират тези параметри.
- **Категория:** Архитектура и E2E потоци (ОДИТ 2 / ОДИТ 3 4.5)
- **Статус:** Потвърден дефект (незавършена поправка `1.6`)
- **Къде се намира:** `src/components/schedule/InquiriesTab.tsx:774-779` -> `/schedule/courts` и `/schedule/recovery`.
- **Доказателство:** Глобално търсене в `src/app` и `src/components` показва **0** други споменавания на `createReservation`.
- **Стъпки за възпроизвеждане:** Отваряне на Запитване с тип за резервация и клик върху бутона за резервация.
- **Критичност:** Високо
- **Засегнати модули:** Запитвания, График кортове, График Recovery Zone.
- **Бизнес последствия:** Персоналът губи контекста и трябва да въвежда име и телефон на клиента повторно на ръка.
- **Препоръчано решение:** Четене на `createReservation`, `name`, `phone` чрез `useSearchParams()` в клиентските компоненти на `/schedule/courts` и `/schedule/recovery` и автоматично отваряне на диалога за резервация с попълнени полета.
- **Необходими тестове след поправката:** Компонентен тест за прехода с query параметрите.
- **Връзка с предишни одити:** ОДИТ 2 (`1.6` частично/незавършено).

### `A2-E2E-002` — Преходът „Запитване → Нов член“ игнорира `fromInquiry`

- **Проблем:** `InquiriesTab` подава `fromInquiry=${inq.id}`, но `/members/new` не го чете и не свързва новосъздадения член със запитването.
- **Категория:** Архитектура и E2E потоци (ОДИТ 2 / ОДИТ 3 4.5)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/components/schedule/InquiriesTab.tsx:761`, `src/app/(protected)/members/new/page.tsx:22-58`.
- **Доказателство:** `page.tsx:24-26` чете само `name`, `phone`, `type`, без `fromInquiry`.
- **Стъпки за възпроизвеждане:** Клик „Създай член“ от запитване → създаване на член → запитването остава без `memberId`.
- **Критичност:** Средно
- **Засегнати модули:** Запитвания, Членове.
- **Бизнес последствия:** Липсва одитна връзка между запитването и профила на члена.
- **Препоръчано решение:** Прочитане на `fromInquiry` в `NewMemberContent` и запис на `convertedMemberId` върху запитването след успешно създаване.
- **Необходими тестове след поправката:** Unit тест за свързването на `fromInquiry`.
- **Връзка с предишни одити:** ОДИТ 2 (`1.6` частично).

### `A2-E2E-003` — Обратната синхронизация Планер → График записва ID вместо име и пропуска `paymentStatus`

- **Проблем:** При запазване на присъствия в Планера нови участници се добавят в `events.attendees` с `name: att.memberId` (сурово Firestore ID) и без проверка на абонамента (`paymentStatus` / `saleId`).
- **Категория:** Архитектура и E2E потоци (ОДИТ 2)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/services/planner-service.ts:207-211`.
- **Доказателство:** `name: (prev.name as string) || att.memberId` в `saveAttendanceBatch` и липса на логиката за съпоставяне на абонамент от `events.ts:144-180`.
- **Стъпки за възпроизвеждане:** Отбелязване на присъствие в Планер за член, който не е бил предварително в `events.attendees`.
- **Критичност:** Средно
- **Засегнати модули:** Планер, График, Dashboard (Напомняния за неплатени).
- **Бизнес последствия:** Поява на сурови ID-та в списъка на тренировката и фалшиви предупреждения за неплатено посещение.
- **Препоръчано решение:** Извикване на единен Server Action за синхронизация на присъствия, който попълва реалното име и проверява активния абонамент.
- **Необходими тестове след поправката:** Интеграционен тест за `saveAttendanceBatch` → `events.attendees`.
- **Връзка с предишни одити:** ОДИТ 2 (`1.7` частично).

### `A2-CON-001` — `updateSaleAction` занулява `totalAmount` при частична редакция (Регресия)

- **Проблем:** При обновяване на продажба без подадени `items` или `totalAmount` (напр. маркиране като платена `{ isPaid: true }`), `updateSaleAction` преизчислява `computedTotal = 0` и презаписва сумата на продажбата с `0`.
- **Категория:** Консистентност, Финанси и Каскади (ОДИТ 2 / ОДИТ 3 4.10)
- **Статус:** Потвърден дефект (Регресия след `1.8`)
- **Къде се намира:** `src/lib/actions/sales.ts:301-311`.
- **Доказателство:**
  ```ts
  const computedTotal =
    rawData.items && rawData.items.length > 0
      ? ...
      : Math.round((Number(rawData.totalAmount) || 0) * 100) / 100;
  const data = { ...rawData, totalAmount: computedTotal };
  ```
- **Стъпки за възпроизвеждане:** Извикване на `updateSaleAction(saleId, token, { isPaid: true })`.
- **Критичност:** Критично
- **Засегнати модули:** Продажби, Отчети, Dashboard, Разписки.
- **Бизнес последствия:** Директно зануляване и унищожаване на финансови суми на реални продажби при промяна на статус или бележка.
- **Препоръчано решение:** Преизчисляване/задаване на `totalAmount` само когато `rawData.items !== undefined` или `rawData.totalAmount !== undefined`.
- **Необходими тестове след поправката:** Unit тест за `updateSaleAction(id, token, { isPaid: true })`, гарантиращ запазване на оригиналния `totalAmount`.
- **Връзка с предишни одити:** Регресия след `1.8` / `2.15`.

### `A2-CON-002` — Осиротяла продажба (`sales`) при изтриване на цял пакет в `deleteReservationAction`

- **Проблем:** Пакетните резервации записват `sales.reservationId = packageGroupId`, но `deleteReservationAction` търси и трие продажби само по отделните `reservationId`-та от пакета.
- **Категория:** Консистентност и Каскади (ОДИТ 2 / ОДИТ 3 4.8)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/reservations.ts:842-895, 1306-1316`.
- **Доказателство:** `createPackageReservationsAction` (ред 1306) създава продажба с `reservationId: packageGroupId`, докато `deleteReservationAction` (редове 875-878) вика `deleteSaleForReservation(db, resId)` за всяко отделно дете-резервация, но никога за `packageGroupId`.
- **Стъпки за възпроизвеждане:** Създаване на платен пакет резервации → изтриване на целия пакет → документът в `sales` остава активен в базата.
- **Критичност:** Критично
- **Засегнати модули:** Резервации, Пакетни абонаменти, Продажби, Финансови отчети.
- **Бизнес последствия:** Фалшиво завишени приходи в отчетите и Dashboard след анулиране/изтриване на платен пакет.
- **Препоръчано решение:** При `deleteWholePackage || packageRes.size <= 1` да се вика `await deleteSaleForReservation(db, packageGroupId)` (и проверка по `pkgData.saleId`).
- **Необходими тестове след поправката:** Тест за изтриване на платен пакет и проверка, че свързаният `sales` запис е изтрит.
- **Връзка с предишни одити:** Свързан с `3.12` (нов пропуск в поправката).

### `A2-CON-003` — Липсваща защита за `paid` статус, вътрешни припокривания и сляпо обновяване на `lastPaymentDate` в пакетни резервации

- **Проблем:** `createPackageReservationsAction` не проверява `isAdmin` при `status === "paid"`, не проверява застъпвания между самите часове в пакета и обновява `lastPaymentDate` с датата на първия час безусловно.
- **Категория:** Паралелна работа и Статуси (ОДИТ 2)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/reservations.ts:177, 1210-1360`.
- **Доказателство:** Липса на `if (firstRes.status === "paid" && !isAdmin)` и липса на проверка на натрупаните ресурси вътре в `parsedReservations`; ред 177 безусловно изпълнява `tx.update(memberRef, { lastPaymentDate: startTime.toISOString() })`.
- **Стъпки за възпроизвеждане:** Извикване на `createPackageReservationsAction` с два припокриващи се слота или от неадмин с `status: "paid"`.
- **Критичност:** Високо
- **Засегнати модули:** Резервации, Уреди Recovery Zone, Членове.
- **Бизнес последствия:** Двойно заемане на един и същ ресурс в рамките на един пакет, неправомерно маркиране като платено и грешка/презаписване на `lastPaymentDate`.
- **Препоръчано решение:** Добавяне на `isAdmin` проверка, проверка на вътрешно-пакетните конфликти и сравнение на дати преди обновяване на `lastPaymentDate`.
- **Необходими тестове след поправката:** Тест за пакет с припокриващи се часове и тест за неадмин с `status: "paid"`.
- **Връзка с предишни одити:** Свързан с `1.10`.

### `A2-FIN-001` — Приходите от лагерни такси (`camp_fee`) винаги са `0` във Финансовия отчет (Регресия)

- **Проблем:** `reports.ts` филтрира продажбите с `isRecognizedRevenueSale`, която изрично изключва `sale.type === "camp_fee"`, правейки блока `if (s.type === "camp_fee")` в `reports.ts:79-82` недостижим.
- **Категория:** Финансова логика / Single Source of Truth (ОДИТ 2 / ОДИТ 3 4.10, 4.16)
- **Статус:** Потвърден дефект (Регресия от `2.7` + `3.3`)
- **Къде се намира:** `src/lib/actions/reports.ts:66-82`, `src/lib/sale-predicates.ts:14-23`.
- **Доказателство:** `isRecognizedRevenueSale` връща `sale.type !== "camp_fee"`, а `reports.ts:66` подава резултата на цикъла с `if (s.type === "camp_fee")`.
- **Стъпки за възпроизвеждане:** Генериране на финансов отчет за период с платена лагерна такса (`type: "camp_fee"`).
- **Критичност:** Високо
- **Засегнати модули:** Финансови отчети, Лагери.
- **Бизнес последствия:** Приходите от лагери липсват напълно от общия приход, графиката и нетния баланс в отчетите.
- **Препоръчано решение:** Включване на платените `camp_fee` продажби в `reports.ts` (и синхронизиране с филтъра `paymentType === "camp_fee"`).
- **Необходими тестове след поправката:** Unit тест за `generateFinancialReportAction` с `camp_fee` продажба.
- **Връзка с предишни одити:** Регресия след `2.7` и `3.3`.

### `A2-FIN-002` — Липсващ пореден `receiptNumber` при продажби от резервации и в родителския портал

- **Проблем:** `createSaleForReservation` създава `sales` документи без `receiptNumber`, а родителският портал и `SharedReceiptClient` показват 8-символен фрагмент от Firestore ID.
- **Категория:** Номерация и Счетоводно съответствие (ОДИТ 2 / ОДИТ 3 4.16)
- **Статус:** Потвърден дефект (`2.16` частично поправено)
- **Къде се намира:** `src/lib/actions/reservations.ts:138-171`, `src/lib/actions/parent-portal-dashboard.ts:1149`, `src/components/shared/sales/SharedReceiptClient.tsx:106, 244`.
- **Доказателство:** `allocateNextReceiptNumber` се вика само в `createSaleAction`, не и в `createSaleForReservation`.
- **Стъпки за възпроизвеждане:** Плащане на резервация и отваряне на разписката → номерът е случаен Firestore substring.
- **Критичност:** Високо
- **Засегнати модули:** Резервации, Разписки, Родителски портал, Счетоводство.
- **Бизнес последствия:** Разкъсана поредна номерация на касовите разписки за услуги и кортове.
- **Препоръчано решение:** Изнасяне на `allocateNextReceiptNumber` като общ хелпър и извикването му в `createSaleForReservation`.
- **Необходими тестове след поправката:** Тест за `createSaleForReservation` проверяващ наличието на `receiptNumber`.
- **Връзка с предишни одити:** ОДИТ 2 (`2.16` частично).

### `A2-FIN-003` — Липсващ `logAuditEvent` при операции с услуги, резервации и редакция на командировки

- **Проблем:** Част от сървърните мутации за услуги, резервации и командировки все още не записват в `audit_logs`.
- **Категория:** Одитна следа (ОДИТ 2 / ОДИТ 3 4.7, 4.16)
- **Статус:** Потвърден дефект (`2.17` частично поправено)
- **Къде се намира:** `src/lib/actions/general-services-server.ts`, `src/lib/actions/services.ts`, `src/lib/actions/recovery-services-server.ts`, `src/lib/actions/reservations.ts:797, 1022, 1210, 1380`, `src/lib/actions/business-trips.ts:501-551`.
- **Доказателство:** Липса на `logAuditEvent` в посочените функции.
- **Стъпки за възпроизвеждане:** Редакция на командировка или изтриване на резервация → проверка в `audit_logs`.
- **Критичност:** Средно
- **Засегнати модули:** Услуги, Резервации, Командировки, Audit Trail.
- **Бизнес последствия:** Липсва проследимост кой служител е променил цена на услуга, изтрил резервация или редактирал командировка.
- **Препоръчано решение:** Добавяне на `logAuditEvent` към всички посочени мутации.
- **Необходими тестове след поправката:** Unit тестове, проверяващи запис в `audit_logs`.
- **Връзка с предишни одити:** ОДИТ 2 (`2.17` частично).

### `A2-FIN-004` — Race condition при номерация в `beforeprint` на `DocumentNumberBadge`

- **Проблем:** `handleBeforePrint` е `async` функция в `beforeprint` listener, която браузърите не изчакват преди да рендерират печата.
- **Категория:** Номерация на документи (ОДИТ 2)
- **Статус:** Потвърден дефект (`3.16` частично поправено)
- **Къде се намира:** `src/components/members/DocumentNumberBadge.tsx:60-75`.
- **Доказателство:** `window.addEventListener("beforeprint", handleBeforePrint)` с `await issueDocumentNumberAction(...)`.
- **Стъпки за възпроизвеждане:** Натискане на Ctrl+P за документ без издаден номер.
- **Критичност:** Средно
- **Засегнати модули:** Документи на членове.
- **Бизнес последствия:** Първият печат на бланка може да излезе без пореден номер.
- **Препоръчано решение:** Издаване на номера при клик върху бутон „Печат / PDF“ преди извикване на `window.print()`.
- **Необходими тестове след поправката:** Компонентен тест за последователността „издаване → печат“.
- **Връзка с предишни одити:** ОДИТ 2 (`3.16` частично).

### `A2-FIN-005` — Дребни разминавания в Dashboard `unpaidSales`/`trainingsCount` и незакръглен баланс в отчетите

- **Проблем:** `dashboard.ts` брои `unpaidSales` по `status == "pending"` (различно от `isUnpaidSale`), `trainingsCount` включва отменени събития, а `reports.ts` не закръгля `tripsExpensesTotal` и `netBalance` с `roundCurrency`.
- **Категория:** Финансова точност (ОДИТ 2)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/dashboard.ts:297-303, 338`; `src/lib/actions/reports.ts:175, 185`.
- **Доказателство:** Директна инспекция на изразите без `roundCurrency` и без `isCancelled !== true`.
- **Стъпки за възпроизвеждане:** Отмяна на тренировка или отчет с много командировки.
- **Критичност:** Ниско
- **Засегнати модули:** Dashboard, Финансови отчети.
- **Бизнес последствия:** Незначително разминаване в броячи и потенциален float drift (`.0000000001`).
- **Препоръчано решение:** Изключване на отменените събития и прилагане на `roundCurrency`.
- **Необходими тестове след поправката:** Unit тест за закръглянето в `reports.ts`.
- **Връзка с предишни одити:** Нов (ОДИТ 2).

### `A2-TZ-001` — Непланиран `/api/cron/cleanup-uploads` и лимит от 500 операции при триене на стари бекъпи

- **Проблем:** Cron-ът за чистене на временни файлове не е добавен в `vercel.json`, а изтриването на стари бекъпи в `backup/route.ts` не разделя batch-а на пакети до 500 операции.
- **Категория:** Времеви процеси и Cron (ОДИТ 2 / ОДИТ 3 4.3)
- **Статус:** Потвърден дефект
- **Къде се намира:** `vercel.json:1-12`, `src/app/api/cron/cleanup-uploads/route.ts:12-67`, `src/app/api/cron/backup/route.ts:188-197`.
- **Доказателство:** В `vercel.json` присъстват само `/api/cron/reminders` и `/api/cron/backup`; `backup/route.ts` ползва един `adminDb.batch()` за всички `subCols.docs`.
- **Стъпки за възпроизвеждане:** Натрупване на >499 документа в подколекциите на стар `system_backups` запис при retention cleanup.
- **Критичност:** Средно
- **Засегнати модули:** Cron задачи, Бекъпи, Storage.
- **Бизнес последствия:** Натрупване на осиротели файлове и срив на cleanup при големи бекъпи.
- **Препоръчано решение:** Добавяне на `/api/cron/cleanup-uploads` в `vercel.json` и чанково триене по 400 операции в `backup/route.ts`.
- **Необходими тестове след поправката:** Unit тест за batch chunking при >500 документа.
- **Връзка с предишни одити:** Нов (ОДИТ 2/3).

### `A2-TZ-002` — UTC vs `Europe/Sofia` изтичания, DST изместване и липсващ имейл в `check-member-statuses.cjs`

- **Проблем:** Няколко сървърни функции ползват UTC вместо `Europe/Sofia`, `getSofiaDayContext` прилага единичен DST offset за целия месец, а скриптът в GitHub Actions не изпраща `deactivated` имейли.
- **Категория:** Часови зони и Cron (ОДИТ 2)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/events.ts:144-150` (`format(d, "yyyy-MM")` в UTC); `src/lib/actions/reports.ts:44-48` (`setHours` в UTC); `src/lib/actions/business-trips.ts:123-126` (`.getFullYear()` вместо `getSofiaYear`); `src/lib/actions/dashboard.ts:33-57, 147` (един `offsetMs` за двата края на DST + `toLocaleDateString` без `timeZone`); `src/lib/actions/finances-utils.ts:42-45` (`i * 86400000` при 23h/25h DST дни); `src/lib/date-utils.ts:10-27, 70-124`; `scripts/check-member-statuses.cjs` vs `src/app/api/cron/check-statuses/route.ts:301-324`.
- **Доказателство:** Инспекция на посочените редове; `.github/workflows/check-statuses.yml` вика директно `.cjs` скрипта.
- **Стъпки за възпроизвеждане:** Събитие в `22:30 UTC` на последния ден от месеца се отчита към предходния месец при абонаменти; при смяна на часа трендът в `finances-utils.ts` може да пропусне/дублира дата.
- **Критичност:** Средно
- **Засегнати модули:** График, Отчети, Командировки, Dashboard, Финансов тренд, Статуси.
- **Бизнес последствия:** Грешен месец за абонамент в края на месеца, грешна година в номерацията около Нова година, липсващи имейли при деактивиране на член.
- **Препоръчано решение:** Ползване на `Intl.DateTimeFormat` / `date-fns-tz` за `Europe/Sofia` навсякъде на сървъра и синхронизиране на `check-member-statuses.cjs` с API маршрута.
- **Необходими тестове след поправката:** Unit тестове с дати около `23:30 Europe/Sofia` и на DST преходите (март/октомври).
- **Връзка с предишни одити:** ОДИТ 2 (`3.17` частично).

### `A2-TZ-003` — `vercel.json` бекъпът в неделя прехвърля полунощ през лятното часово време

- **Проблем:** `"0 21 * * 0"` (UTC) е `23:00` в неделя през зимата, но `00:00` в понеделник през лятото (UTC+3).
- **Категория:** Часови зони и Cron (ОДИТ 2)
- **Статус:** Препоръка
- **Къде се намира:** `vercel.json:8-10`.
- **Доказателство:** `21:00 UTC + 3h = 00:00 EEST`.
- **Стъпки за възпроизвеждане:** Сравнение на графика в `vercel.json` през лятото.
- **Критичност:** Ниско
- **Засегнати модули:** Cron Backup.
- **Бизнес последствия:** Неделното архивиране се маркира с понеделнишка дата през лятото.
- **Препоръчано решение:** Промяна на `"0 20 * * 0"`.
- **Необходими тестове след поправката:** Проверка на cron конфигурацията.
- **Връзка с предишни одити:** Нов (ОДИТ 2).

### `A2-AI-001` — Разминаване на Zod схемата принуждава `/api/ai/generate-workout` винаги да пада на fallback

- **Проблем:** Промптът към Gemini изисква `warmup: string[]`, `cooldown: string[]`, `exercises: [...]`, `intensity`, но `WorkoutProgramOutputSchema` очаква `mainBlock` и обектни `warmup`/`cooldown`, поради което `safeParse` винаги се проваля.
- **Категория:** AI Функционалности (ОДИТ 2)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/ai/workout-generator-core.ts:109-126` vs `290-330`; `src/app/api/ai/generate-workout/route.ts:117-125, 252, 295-338`; `targetOptions.notes` се игнорира в `buildGeminiPrompt`.
- **Доказателство:** `WorkoutDayOutputSchema` няма поле `exercises`, нито `intensity`, а дефинира `mainBlock` и `WorkoutExerciseOutputSchema` за `warmup`/`cooldown`.
- **Стъпки за възпроизвеждане:** Валиден JSON отговор от Gemini по инструкциите в `buildGeminiPrompt` → `safeParse` връща `success: false` → изпълнява се `generateFallbackProgram(context)`.
- **Критичност:** Критично
- **Засегнати модули:** AI Генератор на тренировки (`/api/ai/generate-workout`).
- **Бизнес последствия:** Реалната Gemini генерация не работи никога въпреки изразходваните API квоти и време; post-LLM филтърът за безопасност (`day.exercises`) не съвпада с `mainBlock`.
- **Препоръчано решение:** Пълно изравняване 1:1 на `WorkoutProgramOutputSchema` и `WorkoutDayOutputSchema` с промпта и `WorkoutProgram` типа, и подаване на санитизирани `notes` в промпта.
- **Необходими тестове след поправката:** Тест с mock-нат реален Gemini JSON отговор, доказващ `isFallback === false` и работа на детския/травмения филтър.
- **Връзка с предишни одити:** Свързан с `1.14` и `2.22`.

### `A2-AI-002` — Prompt Injection по `fullName` и липсващи лимити на входа в AI тестовете (Quiz)

- **Проблем:** `context.profile.fullName` се вмъква неекранирано в два реда на промпта, а `/api/quiz/ai-eval` и `/api/quiz/ai-feedback` нямат `.max()` ограничения на текстовете и броя въпроси.
- **Категория:** AI Безопасност и Разходи (ОДИТ 2)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/ai/workout-generator-core.ts:249, 297`; `src/app/api/quiz/ai-eval/route.ts:10-15`; `src/app/api/quiz/ai-feedback/route.ts:8-25`.
- **Доказателство:** Липсва `wrapUntrustedText` на редове 249 и 297; `EvalRequestSchema` и `AiFeedbackRequestSchema` нямат `.max(...)`.
- **Стъпки за възпроизвеждане:** Изпращане на масив от 500 въпроса или 100 KB текст към `/api/quiz/ai-feedback`.
- **Критичност:** Високо
- **Засегнати модули:** AI Тренировки, AI Теория/Тестове.
- **Бизнес последствия:** Риск от Prompt Injection и неконтролируемо изразходване на Gemini токени/бюджет.
- **Препоръчано решение:** Санитизиране на `fullName` навсякъде; строги `.max()` ограничения в Zod схемите на Quiz API и предпочитане на данните от Firestore.
- **Необходими тестове след поправката:** Тестове за отхвърляне (400) на прекалено големи заявки.
- **Връзка с предишни одити:** Свързан с `2.20` и `2.21`.

### `A2-AI-003` — Остарели `gemini-1.5-flash` модели и предаване на API ключа в URL

- **Проблем:** Три AI модула сочат към `gemini-1.5-flash` и подават `?key=${apiKey}` като URL query параметър вместо в HTTP header.
- **Категория:** AI Сигурност и Интеграции (ОДИТ 2 / ОДИТ 3 4.6)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/api/quiz/ai-eval/route.ts:57`; `src/app/api/quiz/ai-feedback/route.ts:224`; `src/lib/ai/certificate-ai-service.ts:337, 471`; fallback в `generate-workout/route.ts:141`.
- **Доказателство:** URL низът съдържа `?key=${apiKey}` и `gemini-1.5-flash`.
- **Стъпки за възпроизвеждане:** Извикване на някой от посочените endpoints.
- **Критичност:** Средно
- **Засегнати модули:** Quiz AI, Сертификати AI, Тренировки AI.
- **Бизнес последствия:** Риск от изтичане на API ключ в логове и 404 грешки от пенсионирания модел `1.5-flash`.
- **Препоръчано решение:** Преминаване към header `x-goog-api-key` и актуалните `gemini-2.0-flash` / `gemini-2.5-flash`.
- **Необходими тестове след поправката:** Unit тестове, проверяващи `x-goog-api-key` header-а.
- **Връзка с предишни одити:** Свързан с `2.21`.

### `A2-EML-001` — Липса на `escapeHtml()` в 4 шаблона за имейли към родители и админи

- **Проблем:** Потребителски въведени имена, телефони и имейли се вмъкват директно в HTML имейлите без екраниране.
- **Категория:** Имейли и Сигурност (ОДИТ 2)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/parent-email-templates.ts:185-189` (`notifyAdminNewRequest`), `214-218` (`notifyParentApproved`), `247-259` (`notifyParentCreatedManually`), `297-302` (`notifyAdminParentCreated`).
- **Доказателство:** Липсва `escapeHtml(...)` около `parentName`, `childFullName`, `parentPhone`, `parentEmail`, за разлика от `notifyParentRejected` (ред 324).
- **Стъпки за възпроизвеждане:** Подаване на заявка за родителски достъп с HTML таг/линк в името.
- **Критичност:** Високо
- **Засегнати модули:** Родителски портал, Имейл известия.
- **Бизнес последствия:** HTML/phishing инжекция в имейлите към администратори и родители.
- **Препоръчано решение:** Прилагане на `escapeHtml()` за всички динамични променливи в тези 4 шаблона.
- **Необходими тестове след поправката:** Unit тестове с `<script>` и `<a href>` в полетата на заявката.
- **Връзка с предишни одити:** Нов (ОДИТ 2).

### `A2-EML-002` — Пропуски в надеждността на `/api/marketing/send-email`

- **Проблем:** Масовото изпращане няма SMTP timeout/pooling, idempotency ключ и коректни динамични placeholders (`{СЪБИТИЕ}`/`{ДАТА}`/`{ЧАС}`).
- **Категория:** Имейл доставяемост и Интеграции (ОДИТ 2 / ОДИТ 3 4.6)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/api/marketing/send-email/route.ts:85-90, 174-182`.
- **Доказателство:** `nodemailer.createTransport` без `connectionTimeout`/`socketTimeout`/`pool: true`; хардкоднати `{СЪБИТИЕ}` = `subject`, `{ДАТА}` = днешна дата, `{ЧАС}` = `"по график"`; липса на idempotency key при 200 получатели.
- **Стъпки за възпроизвеждане:** Срив/timeout при SMTP изпращане за 200 получатели и повторен опит.
- **Критичност:** Високо
- **Засегнати модули:** Маркетинг, Имейл кампании.
- **Бизнес последствия:** Дублирани кампании при повторен опит, 504 timeouts, неточни дати в маркетинг шаблони.
- **Препоръчано решение:** Добавяне на `pool: true`, `connectionTimeout`, `socketTimeout`, idempotency key за кампании и изрични event полета в заявката.
- **Необходими тестове след поправката:** Unit тестове за idempotency, placeholders и timeout.
- **Връзка с предишни одити:** ОДИТ 2 (`2.23` и `2.24` частично).

### `A2-EML-003` — Пропуски в `/api/send-email` и липсващ timeout в `/api/cron/reminders`

- **Проблем:** `/api/send-email` няма rate limit, CRLF чистене на `subject`, `List-Unsubscribe` хедър при маркетинг шаблон и губи контекст при грешка в лога; `reminders` cron няма fetch timeout.
- **Категория:** Имейл доставяемост и Интеграции (ОДИТ 2 / ОДИТ 3 4.6)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/api/send-email/route.tsx:169-173, 298-309, 327`; `src/app/api/cron/reminders/route.ts:111`.
- **Доказателство:** При грешка `recordEmailLog("unknown", "", "", "failed", ...)` губи вече парснатите `to`/`subject`/`template`; `fetch` в `reminders/route.ts:111` няма `AbortSignal.timeout`.
- **Стъпки за възпроизвеждане:** Срив при изпращане на имейл през `/api/send-email`.
- **Критичност:** Средно
- **Засегнати модули:** Транзакционни имейли, Cron Напомняния.
- **Бизнес последствия:** Загуба на одитен контекст при неуспешни имейли и потенциално увисване на cron задачата.
- **Препоръчано решение:** Добавяне на `checkRateLimit`, CRLF stripping на `subject`, запазване на парснатите стойности в `recordEmailLog` при грешка и `AbortSignal.timeout(15000)` в `reminders/route.ts`.
- **Необходими тестове след поправката:** Unit тестове за CRLF чистене и `recordEmailLog` при грешка.
- **Връзка с предишни одити:** ОДИТ 2 (`2.24` частично).

### `A2-PWA-001` — PWA `start_url` (`/dashboard`) и `/recovery-zone` са забранени офлайн и липсва `/offline` страница

- **Проблем:** Инсталираното PWA приложение стартира на `/dashboard`, но Workbox правилата го изключват от навигационния fallback и нямат `/offline` страница.
- **Категория:** PWA и Офлайн режим (ОДИТ 2 / ОДИТ 3 4.12)
- **Статус:** Потвърден дефект
- **Къде се намира:** `public/manifest.json:5, 34`; `next.config.js:16-55` (`navigateFallbackDenylist` и `NetworkOnly` без `fallbacks: { document: "/offline" }`).
- **Доказателство:** Липса на `fallbacks` конфигурация в `withPWAInit` и липса на маршрут `/offline`.
- **Стъпки за възпроизвеждане:** Отваряне на инсталираното PWA приложение без интернет връзка.
- **Критичност:** Високо
- **Засегнати модули:** PWA / Офлайн достъп.
- **Бизнес последствия:** Потребителят вижда стандартната системна грешка на браузъра при стартиране в зала без интернет.
- **Препоръчано решение:** Създаване на лека `/offline` страница и задаване на `fallbacks: { document: "/offline" }` + подкана за обновяване при нов Service Worker (`skipWaiting: false`).
- **Необходими тестове след поправката:** Playwright офлайн тест за `/dashboard` и `/recovery-zone`, както и проверка на `npm run build` за генериран `public/sw.js`.
- **Връзка с предишни одити:** Свързан с `1.16` и `1.17`.

### `A2-PWA-002` — Десинхронизация на Beep Test при заключване на екран (iOS/Android) и липсващ `aria-label` на камерата

- **Проблем:** При прекъсване/throttling на таймера `useBeepTestEngine` наваксва по 1 стъпка на всеки 50ms (серия бързи бипвания) и не вика `audioCtx.resume()` при връщане на фокус на iOS; бутонът за снимане в скенера няма `aria-label`.
- **Категория:** Мобилно изживяване и Достъпност (ОДИТ 2 / ОДИТ 3 4.12)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/hooks/useBeepTestEngine.ts:131-177, 187, 200-209`; `src/components/business-trips/DocumentCameraScannerDialog.tsx:431-443`.
- **Доказателство:** `nextBeepTimeRef.current = nextBeepTimeRef.current + shuttleTimeMs` напредва само с 1 совалка на `tick`; `visibilitychange` обновява само `WakeLock` без `audioCtxRef.current?.resume()`.
- **Стъпки за възпроизвеждане:** Смяна на таб или заключване на телефона по време на Beep Test за 10 секунди.
- **Критичност:** Средно
- **Засегнати модули:** Beep Test, Сканер на документи.
- **Бизнес последствия:** Счупено темпо и липса на звук на iOS след превключване на приложение; недостъпен бутон за незрящи.
- **Препоръчано решение:** `while (nextBeepTimeRef.current <= now)` за коректно прескачане към текущото време + `audioCtxRef.current?.resume()` при `visible`; добавяне на `aria-label="Снимай документа"`.
- **Необходими тестове след поправката:** Vitest тест с `vi.useFakeTimers()` симулиращ 30s пауза и A11y тест за бутона.
- **Връзка с предишни одити:** Свързан с `1.19` и `2.28`.

### `A2-PWA-003` — Споделена икона `any`/`maskable` в `manifest.json` и липсващ default `aria-label` на `SignatureCanvas`

- **Проблем:** `manifest.json` ползва един и същ файл за `any` и `maskable`, а `SignatureCanvas` няма default `aria-label`/`role="img"`.
- **Категория:** PWA и Мобилна достъпност (ОДИТ 2)
- **Статус:** Потвърден дефект
- **Къде се намира:** `public/manifest.json:17-27`, `src/components/ui/signature-canvas.tsx:250-258`.
- **Доказателство:** И двете цели сочат към `/icons/icon-512x512.png`; `<canvas>` не задава fallback `aria-label`.
- **Стъпки за възпроизвеждане:** Инсталиране на Android с кръгла маска на иконите.
- **Критичност:** Ниско
- **Засегнати модули:** PWA Manifest, Подписи.
- **Бизнес последствия:** Възможно изрязване на краищата на иконата на Android.
- **Препоръчано решение:** Отделна maskable икона с 80% safe-zone и default `aria-label="Поле за електронен подпис"`.
- **Необходими тестове след поправката:** Проверка в Chrome DevTools > Manifest и A11y тест.
- **Връзка с предишни одити:** Нов (ОДИТ 2).

---

# ЧАСТ III – ОДИТ 3: СПЕЦИАЛИЗИРАН, ОПЕРАТИВЕН И ПРОИЗВОДСТВЕН ОДИТ (4.1–4.18)

### `A3-RBAC-001` — `ensureAdminWithSite` допуска админи без `allowedSites`, а `ensureAdmin(idToken)` пада към cookie при грешен токен

- **Проблем:** При липсващ или празен `allowedSites` масив `ensureAdminWithSite` не хвърля грешка и дава достъп до всеки клон; освен това `ensureAdmin(idToken)` прихваща невалиден/неадмин Bearer токен и пада към `ensureAdminFromSession()`.
- **Категория:** 4.1 Потребителски роли и права за достъп (RBAC)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/auth-utils.ts:21-38` (`ensureAdmin`), `70-85` (`ensureAdminWithSite`).
- **Доказателство:** `if (requiredSiteId && allowedSites && allowedSites.length > 0 && !allowedSites.includes(requiredSiteId))` пропуска `undefined` и `[]`, в противоречие с `firestore.rules:22-28`.
- **Стъпки за възпроизвеждане:** Извикване на `ensureAdminWithSite(token, "bkgalabovo")` с потребител с `admin: true`, но без `allowedSites`.
- **Критичност:** Критично
- **Засегнати модули:** Цялата сървърна оторизация (API routes и Server Actions).
- **Бизнес последствия:** Неограничен достъп до двата клона за всеки ограничен админ без попълнен `allowedSites` claim и смесване на Bearer/cookie сесии.
- **Препоръчано решение:** Fail-closed проверка: само изричен `superAdmin` има достъп без `allowedSites`; при подаден `idToken`, който е невалиден или не-админ, веднага да се хвърля грешка без fallback към cookie.
- **Необходими тестове след поправката:** Unit тестове за `ensureAdmin` и `ensureAdminWithSite` с `allowedSites: undefined`, `[]`, `{ bkgalabovo: true }` и невалиден Bearer токен при активна cookie сесия.
- **Връзка с предишни одити:** Нов (ОДИТ 3).

### `A3-RBAC-002` — Отнети/прекратени админ сесии остават валидни до 5 дни (`checkRevoked = false`)

- **Проблем:** `POST /api/auth/logout` отменя refresh токените, но `getAuthUserFromSessionCookie` по подразбиране не проверява за отнети сесии (`checkRevoked = false`).
- **Категория:** 4.1 Потребителски роли и права за достъп (RBAC)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/auth-utils.ts:40-54, 87-100`; `src/app/api/auth/logout/route.ts:17`; `src/app/api/auth/session/route.ts:30`.
- **Доказателство:** `ensureAdminFromSession()` вика `getAuthUserFromSessionCookie()` без параметър `true`.
- **Стъпки за възпроизвеждане:** Вход → копиране на `session` cookie → изход (`/api/auth/logout`) → повторно ползване на старото cookie.
- **Критичност:** Високо
- **Засегнати модули:** Админ автентикация и сесии.
- **Бизнес последствия:** Откраднати или прекратени сесии остават активни до 5 дни след logout или отнемане на права.
- **Препоръчано решение:** Подаване на `checkRevoked = true` в `ensureAdminFromSession()`.
- **Необходими тестове след поправката:** Интеграционен тест с Auth Emulator за отхвърляне на revoked session cookie.
- **Връзка с предишни одити:** Нов (ОДИТ 3).

### `A3-RBAC-003` — Админ API маршрути и Server Actions с cookie сесия заобикалят проверката за `siteId` / `allowedSites`

- **Проблем:** Множество сървърни операции проверяват `ensureAdminWithSite` само при Bearer токен, а при browser session cookie викат `ensureAdminFromSession()` или `ensureAdmin()` без проверка на `siteId`.
- **Категория:** 4.1 RBAC и 4.2 Multi-Tenant сигурност
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/api/inquiries/route.ts:332-339, 431-456, 532-561`; `src/app/api/marketing/send-email/route.ts:54-60`; `src/lib/actions/reports.ts:33-40`; `src/lib/actions/trip-signatures.ts:50, 142, 686, 790, 857, 907, 948, 1037, 1176`; `src/lib/actions/document-requests.ts:40, 871, 924, 1110, 1158`; `src/lib/actions/sales.ts:941, 1081, 1123, 1200`; `src/lib/actions/declarations.ts:22, 68-70, 120`; `src/lib/actions/products-server.ts:267`; `src/lib/actions/events.ts:104`; `src/lib/actions/reservations.ts:803, 927, 962, 999, 1022`; `src/lib/actions/parent-portal.ts:510, 732, 1674, 1825`.
- **Доказателство:** `if (token) await ensureAdminWithSite(token, siteId) else await ensureAdminFromSession()`.
- **Стъпки за възпроизвеждане:** Клонов админ само за `recoveryzone` с валидно session cookie изпраща заявка към `bkgalabovo` ресурс.
- **Критичност:** Високо
- **Засегнати модули:** Запитвания, Маркетинг, Отчети, Командировки, Документи, Продажби, Декларации, Продукти, График, Резервации, Родителски портал.
- **Бизнес последствия:** Странично прескачане на правата между `bkgalabovo` и `recoveryzone`.
- **Препоръчано решение:** Безусловно извикване на `ensureAdminWithSite(token, targetSiteId)` и за cookie сесиите.
- **Необходими тестове след поправката:** Cross-tenant негативни тестове с `recoveryzone`-only админ cookie срещу `bkgalabovo`.
- **Връзка с предишни одити:** Нов (ОДИТ 3).

### `A3-RBAC-004` — Липсващ Rate Limiting на публични и входни endpoints (Родителски портал и Документи)

- **Проблем:** Входът за родители, заявката за смяна на парола и публичното подписване на документи нямат никакъв rate limit.
- **Категория:** 4.1 RBAC и 4.4 Превенция на злоупотреби
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/parent-portal.ts:302` (`parentLoginAction`), `1210` (`requestParentPasswordResetAction`); `src/lib/actions/document-requests.ts:350+` (`getPublicDocumentRequestAction`), `563` (`submitSignedDocumentAction`).
- **Доказателство:** Липса на `checkRateLimit` в тези actions (за разлика от `trip-signatures.ts`).
- **Стъпки за възпроизвеждане:** Серия от 100 последователни опита за вход в `parentLoginAction`.
- **Критичност:** Средно
- **Засегнати модули:** Родителски портал, Документи.
- **Бизнес последствия:** Риск от brute-force на пароли на родители, спам с reset имейли и enumeration на токени.
- **Препоръчано решение:** Добавяне на `checkRateLimit` по IP/идентификатор чрез споделения rate-limit механизъм.
- **Необходими тестове след поправката:** Тестове за блокиране след надвишаване на прага.
- **Връзка с предишни одити:** ОДИТ 2 (`2.25` частично).

### `A3-TEN-001` — `/api/upload` Cross-Tenant IDOR, неоторизирано публично изтегляне и публичен кеш за частни документи

- **Проблем:** `GET /api/upload` прави fallback към `"default"`/`"bkgalabovo"`, позволява изтегляне без auth за широки шаблони в пътя/името, допуска не-админи при липса на `allowedSites`, кешира частни документи като `public, max-age=31536000`, а `POST`/`DELETE` приравняват липсващ `siteId` към `"bkgalabovo"`.
- **Категория:** 4.2 Изолация на данните (Multi-Tenant)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/api/upload/route.ts:195-399` (`GET`), `486-605` (`POST`), `675-725` (`DELETE`).
- **Доказателство:** Редове 326-351 (`isPublicMedia` при `"certificates"`, `"vouchers"`, `"протокол"` и др.), 354-370 (проверка само на `allowedSites`), 396 (`Cache-Control: public, max-age=31536000, immutable`), 486-497 (`decodedToken.siteId || getSiteConfig().id`).
- **Стъпки за възпроизвеждане:** Логнат не-админ потребител заявява `/api/upload?fileId=<id>` на частен документ, или `GET` с име съдържащо `протокол`.
- **Критичност:** Критично
- **Засегнати модули:** Файлово хранилище (`uploaded_files`), Лични данни/Документи, Multi-Tenant.
- **Бизнес последствия:** Изтичане на лични документи, фактури, договори и кеширане в CDN; триене/качване в чужд клон.
- **Препоръчано решение:** Премахване на `"default"`/`"bkgalabovo"` fallback-а; изискване на `isAdmin` + `hasAccessToSite` за всички не-публични файлове; `Cache-Control: private, no-store` за частни документи; строго определяне на клона от `allowedSites`.
- **Необходими тестове след поправката:** Негативни тестове в `storage-security.test.ts` за не-админи, cross-tenant `DELETE` и `Cache-Control` хедъри.
- **Връзка с предишни одити:** Нов (ОДИТ 3).

### `A3-TEN-002` — Dashboard `.count()` агрегации и `getServiceSalesAction` смесват `recoveryzone` в `bkgalabovo`

- **Проблем:** При `activeBranch === "bkgalabovo"` helper-ът `col()` в `dashboard.ts` не филтрира по `siteId` и `.count()` заявките броят и `recoveryzone` данни; същото важи за `getServiceSalesAction`.
- **Категория:** 4.2 Изолация на данните (Multi-Tenant)
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/dashboard.ts:244-259, 274-307`; `src/lib/actions/sales.ts:1089-1091`.
- **Доказателство:** `if (activeBranch && activeBranch !== "bkgalabovo") { query = query.where("siteId", "==", activeBranch); }`.
- **Стъпки за възпроизвеждане:** Създаване на член/неплатена продажба в `recoveryzone` → проверка на KPI броячите в `bkgalabovo` Dashboard.
- **Критичност:** Високо
- **Засегнати модули:** Dashboard, Продажби на услуги.
- **Бизнес последствия:** Смесване на броя членове, гости и неплатени продажби между двата бизнеса.
- **Препоръчано решение:** Изрично филтриране на `bkgalabovo` (`isClubMember == true` / `siteId == "bkgalabovo"`) във всички `.count()` и `getServiceSalesAction` заявки.
- **Необходими тестове след поправката:** Multi-tenant тест за Dashboard `.count()` и `getServiceSalesAction`.
- **Връзка с предишни одити:** ОДИТ 2 (`1.2` частично).

### `A3-TEN-003` — Fallback-ът при грешка в `/api/cron/backup` смесва двата клона в един бекъп

- **Проблем:** Ако индексната заявка `.where("siteId", "==", siteId)` в `backup/route.ts` хвърли грешка, `catch` блокът чете цялата колекция без филтър по `siteId`.
- **Категория:** 4.2 Multi-Tenant и 4.3 Бекъпи
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/api/cron/backup/route.ts:89-98`.
- **Доказателство:** `fallbackSnap = await adminDb.collection(colName).get()` без последващо филтриране в паметта.
- **Стъпки за възпроизвеждане:** Грешка в индекс на колекция при архивиране за `recoveryzone`.
- **Критичност:** Средно
- **Засегнати модули:** Cron Backup, `/api/admin/backup/download`.
- **Бизнес последствия:** Изтичане на данни от `bkgalabovo` в изтегляемия бекъп на `recoveryzone`.
- **Препоръчано решение:** Филтриране на `fallbackSnap.docs` в паметта по `doc.data().siteId === siteId`.
- **Необходими тестове след поправката:** Unit тест за fallback клона в `backup/route.ts`.
- **Връзка с предишни одити:** Нов (ОДИТ 3).

### `A3-SEC-001` — Валидацията на подписи в `document-requests.ts` приема `image/svg+xml` и неограничен размер

- **Проблем:** `submitSignedDocumentAction` и `signAsPresidentAction` проверяват само `startsWith("data:image/")`, за разлика от строгата проверка в `trip-signatures.ts`.
- **Категория:** 4.1 Сигурност / XSS
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/document-requests.ts:582, 1167` (vs `src/lib/actions/trip-signatures.ts:23-30`).
- **Доказателство:** `if (!signatureBase64.startsWith("data:image/"))` приема `data:image/svg+xml` и многомегабайтови низове.
- **Стъпки за възпроизвеждане:** Подаване на `data:image/svg+xml;base64,...` към `submitSignedDocumentAction`.
- **Критичност:** Средно
- **Засегнати модули:** Документи, Декларации.
- **Бизнес последствия:** Потенциален stored SVG XSS и DoS на Firestore документа (>1MB).
- **Препоръчано решение:** Използване на общ `isValidSignatureDataUrl` хелпър (`png|jpeg|webp`, `<= 1_500_000`).
- **Необходими тестове след поправката:** Unit тестове, отхвърлящи SVG и прекалено големи подписи.
- **Връзка с предишни одити:** Нов (ОДИТ 3).

### `A3-SEC-002` — Пропуски в `firestore.rules` и `storage.rules` (Catch-all, турнири, `theory_results`)

- **Проблем:** Някои колекции в `firestore.rules` и catch-all правилото в `storage.rules` нямат `siteId` проверка, а `theory_results` има публичен `read` (излагайки `shareToken`).
- **Категория:** 4.1 RBAC и 4.2 Multi-Tenant
- **Статус:** Потвърден дефект
- **Къде се намира:** `firestore.rules:104, 107, 111-118, 126-127, 134-135`; `storage.rules:48-51`.
- **Доказателство:** `storage.rules:49-51` (`match /{allPaths=**} { allow read, write: if isAdmin(); }`) позволява на админ от единия клон да чете/трие файлове на другия; `theory_results` позволява публичен `read` (ред 107).
- **Стъпки за възпроизвеждане:** Директна заявка към Storage или Firestore от браузъра.
- **Критичност:** Средно
- **Засегнати модули:** Firestore Rules, Storage Rules, Теория, Турнири, Обратна връзка.
- **Бизнес последствия:** Заобикаляне на tenant изолацията на ниво правила и излагане на `shareToken` в `theory_results`.
- **Препоръчано решение:** Ограничаване на `storage.rules` catch-all само до `isSuperAdmin()`, добавяне на `checkResourceSiteAccess()` за `feedback_submissions` и `tournament_*`, и преместване на `theory_results` submission в Server Action.
- **Необходими тестове след поправката:** Firebase Rules Emulator тестове за cross-site достъп.
- **Връзка с предишни одити:** Нов (ОДИТ 3).

### `A3-DR-001` — Бекъпите не пазят бинарните файлове (Cloud Storage / `uploaded_files` payloads), а дневният sync възкресява изтрити записи

- **Проблем:** Нито седмичният бекъп, нито дневният `sync-bidirectional.cjs` копират бинарните файлове (`chunks` / Cloud Storage), а `sync-bidirectional.cjs` безусловно връща в основната база всеки изтрит документ от бекъпа в рамките на 24 часа.
- **Категория:** 4.3 Резервни копия и възстановяване след срив (DR) / GDPR
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/api/cron/backup/route.ts:108-130`; `scripts/restore-backup.ts:83`; `scripts/sync-bidirectional.cjs:70-134, 235-239`; `.github/workflows/sync-backup.yml:6, 46-49`.
- **Доказателство:** `restore-backup.ts:83` има `if (targetCol === "uploaded_files") continue;`; `sync-bidirectional.cjs:235-239` пушва всички `missing_in_primary` без 48-часовия прозорец на `sync-backup/route.ts:240-247`.
- **Стъпки за възпроизвеждане:** Изтриване на запис в `bkgalabovo2025` (напр. по GDPR искане) → на следващата сутрин в 07:00 UTC `sync-bidirectional.cjs` го възстановява от `bkgalabovo2025-backup`.
- **Критичност:** Високо
- **Засегнати модули:** Disaster Recovery, Бекъпи, Cloud Storage, GDPR.
- **Бизнес последствия:** Невъзможност за възстановяване на прикачени документи/фактури при срив и тихо възстановяване на изтрити лични данни.
- **Препоръчано решение:** Включване на GCS bucket репликация и `sites/{siteId}/uploaded_files` (`chunks`), изравняване на `sync-bidirectional.cjs` с 48h прозореца + `--restore-missing` флаг, и документиране на RPO/RTO runbook.
- **Необходими тестове след поправката:** Unit тест за `sync-bidirectional.cjs` при изтрити записи >48h и staging тест на `restore-backup.ts`.
- **Връзка с предишни одити:** Нов (ОДИТ 3).

### `A3-FRD-001` — Клиентски контролирани `totalPrice` / `amount` (0 или отрицателни) в резервации и продажби

- **Проблем:** Не-админ потребител може да извика `createReservationAction` с `totalPrice: 0` или `-500`, а `createSaleAction` / `createCampFeeSaleAction` приемат клиентски единични цени / невалидирани суми.
- **Категория:** 4.4 Измами, злоупотреби и манипулации
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/reservations.ts:34, 488-595`; `src/lib/actions/sales.ts:56-66, 1114-1154`.
- **Доказателство:** `reservationSchema` дефинира `totalPrice: z.number()` без `.min(0)` и без сървърно изчисление от ценоразписа за не-админи; `createCampFeeSaleAction` не валидира `amount > 0`.
- **Стъпки за възпроизвеждане:** Директно извикване на `createReservationAction` от логнат клиент с `{ totalPrice: -100 }`.
- **Критичност:** Критично
- **Засегнати модули:** Резервации, Продажби, Лагерни такси, Финансови отчети.
- **Бизнес последствия:** Безплатни или отрицателни резервации и корупция на финансовите отчети.
- **Препоръчано решение:** `.min(0)` навсякъде в Zod схемите; сървърно изчисление на `totalPrice` от каталога за не-админи; проверка на цените спрямо каталога или изрична админ отстъпка в `createSaleAction`.
- **Необходими тестове след поправката:** Негативни тестове с отрицателни и манипулирани цени от не-админ.
- **Връзка с предишни одити:** ОДИТ 2 (`2.15` частично).

### `A3-FRD-002` — Собственик (не-админ) може да изтрие вече платена резервация заедно със счетоводната ѝ продажба

- **Проблем:** `deleteReservationAction` позволява на `isOwner` да изтрие резервация с `status === "paid"`, което изтрива и свързания `sales` документ (и не преизчислява `lastPaymentDate`).
- **Категория:** 4.4 Измами и 4.8 Жизнен цикъл
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/reservations.ts:803-896`.
- **Доказателство:** `if (!isAdmin && !isOwner)` не проверява `resData.status !== "paid"` за не-админ собственик.
- **Стъпки за възпроизвеждане:** Клиент изтрива собствена вече платена резервация.
- **Критичност:** Високо
- **Засегнати модули:** Резервации, Продажби.
- **Бизнес последствия:** Клиент може сам да заличи платена фактура/продажба след получаване на услугата.
- **Препоръчано решение:** Забрана не-админи да трият резервации със статус `"paid"` и преизчисляване на `members.lastPaymentDate` при админ изтриване.
- **Необходими тестове след поправката:** Тест за отхвърляне на изтриване на платена резервация от собственик не-админ.
- **Връзка с предишни одити:** Нов (ОДИТ 3).

### `A3-LIFE-001` — `submitSignedDocumentAction` не записва онлайн номера на документа (`docData.id` е `undefined`)

- **Проблем:** След издаване на пореден номер при онлайн подписване актуализацията към `document_requests` ползва `docData.id` (който е `undefined`), хвърля грешка и се поглъща от `catch`.
- **Категория:** 4.8 Жизнен цикъл на данните и 4.16 Номерация
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/document-requests.ts:768-791` (`doc(docData.id)` на ред 780).
- **Доказателство:** `docData` идва от `freshDocSnap.data()` и не съдържа `.id`, докато `docSnap.id` държи реалния идентификатор.
- **Стъпки за възпроизвеждане:** Онлайн подписване на заявка за документ → броячът `document_counters` се увеличава, но документът остава без `documentNumber`.
- **Критичност:** Средно
- **Засегнати модули:** Документи и Декларации.
- **Бизнес последствия:** Дупки в поредната номерация и неподписани номера на онлайн документите.
- **Препоръчано решение:** Замяна на `docData.id` с `docSnap.id` / `docSnap.ref.update(...)`.
- **Необходими тестове след поправката:** Unit тест за `submitSignedDocumentAction`, проверяващ записания `documentNumber` върху `document_requests`.
- **Връзка с предишни одити:** Свързан с `2.12` и `3.16`.

### `A3-LIFE-002` — `propagateAthleteSignatureInternal` променя и приключени (`completed`) командировки

- **Проблем:** За разлика от публичния линк за подпис, вътрешната пропагация на подпис на състезател записва и върху `status === "completed"` командировки.
- **Категория:** 4.8 Жизнен цикъл и 4.16 Счетоводен контрол
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/lib/actions/trip-signatures.ts:468-518` (vs ред 621).
- **Доказателство:** Липсва `if (data.status === "completed") continue;` в цикъла на `propagateAthleteSignatureInternal`.
- **Стъпки за възпроизвеждане:** Полагане на подпис в нова командировка и пропагиране към стари `completed` командировки.
- **Критичност:** Средно
- **Засегнати модули:** Командировки.
- **Бизнес последствия:** Нежелана промяна на вече приключени и осчетоводени документи.
- **Препоръчано решение:** Пропускане на `data.status === "completed"` в `propagateAthleteSignatureInternal`.
- **Необходими тестове след поправката:** Unit тест за `propagateAthleteSignatureInternal` с една `completed` и една `approved` командировка.
- **Връзка с предишни одити:** Нов (ОДИТ 3).

### `A3-OBS-001` — Пропуски в мониторинга: `global-error.tsx`, липсващ `/api/health` и неработещ `<Analytics />` guard

- **Проблем:** `global-error.tsx` не вика `logSystemError`, клиентските грешки не палят `ERROR_ALERT_WEBHOOK_URL` (защото `severity` не е `"critical"`), `process.env.VERCEL` винаги е `undefined` в клиентския `ClientGlobalOverlays.tsx`, и липсва `/api/health`.
- **Категория:** 4.7 Логове, мониторинг и 4.13 Готовност за production
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/global-error.tsx:12-19`; `src/app/error.tsx:16-32`; `src/lib/actions/error-logging.ts:48-58`; `src/components/shared/ClientGlobalOverlays.tsx:69-71`; `src/app/api/version/route.ts:5-16`; `.env.example`.
- **Доказателство:** В `"use client"` компонент `process.env.VERCEL` не е `NEXT_PUBLIC_*` и се компилира като `undefined`, изключвайки `<Analytics />`.
- **Стъпки за възпроизвеждане:** Срив в root layout или инспекция на production bundle за `<Analytics />`.
- **Критичност:** Високо
- **Засегнати модули:** Мониторинг, Аларми, Vercel Analytics.
- **Бизнес последствия:** Сляпо петно при root сривове, липса на webhook аларми и деактивиран Vercel Analytics в продукция.
- **Препоръчано решение:** Добавяне на `logSystemError` (`severity: "critical"`) в `global-error.tsx` и `error.tsx`, премахване на `process.env.VERCEL` проверката в `ClientGlobalOverlays.tsx`, добавяне на `/api/health` и документиране на `ERROR_ALERT_WEBHOOK_URL` и `LOG_LEVEL` в `.env.example`.
- **Необходими тестове след поправката:** Тест за `ClientGlobalOverlays` в `NODE_ENV === "production"` и интеграционен тест за `/api/health`.
- **Връзка с предишни одити:** Нов (ОДИТ 3).

### `A3-TST-001` — Нулево покритие на критични финансови/резервационни actions и слаби глобални mock-ове

- **Проблем:** `sales.ts` и `reservations.ts` нямат нито един unit/интеграционен тест, а глобалните mock-ове в `vitest.setup.ts` превръщат `runTransaction` и `getDoc` в no-op операции.
- **Категория:** 4.17 Стратегия и качество на тестовете
- **Статус:** Потвърден дефект
- **Къде се намира:** `vitest.setup.ts:36-38, 58-136`; `vitest.config.ts:39-45` (праг 25%); липса на тестове за `src/lib/actions/sales.ts` и `src/lib/actions/reservations.ts`.
- **Доказателство:** `runTransaction` вика callback-а с празен `{}` mock без да симулира откат или конфликт.
- **Стъпки за възпроизвеждане:** Проверка на наличните тестови файлове в `src/lib/actions/__tests__/`.
- **Критичност:** Критично
- **Засегнати модули:** QA и Тестова инфраструктура (Финанси и Резервации).
- **Бизнес последствия:** Критични регресии (като `A2-CON-001` и `A2-CON-002`) преминават през CI незабелязани.
- **Препоръчано решение:** Създаване на `sales.test.ts` и `reservations.test.ts` (вкл. конкурентни и multi-tenant сценарии), вдигане на coverage праговете и затягане на `vitest.setup.ts`.
- **Необходими тестове след поправката:** Изпълнение на новите тестови набори и `npm run test:integration`.
- **Връзка с предишни одити:** Нов (ОДИТ 3).

### `A3-TST-002` — Слаби `.toBeDefined()` твърдения и `stderr` грешки при успешни тестове

- **Проблем:** Много компонентни тестове проверяват само `.toBeDefined()` (винаги истина при DOM елемент), а 4 теста (`ShadowWizard`, `critical-actions`, `planner-service`, `feedback-service`) печатат необработени `stderr` грешки в конзолата.
- **Категория:** 4.17 Качество на тестовете
- **Статус:** Потвърден дефект
- **Къде се намира:** `src/app/page.test.tsx:15`, `src/components/training/__tests__/CourtVisualizer.test.tsx:12`, `src/components/training/__tests__/ShadowWizard.test.tsx`, `src/lib/actions/__tests__/critical-actions.test.ts:75`, `src/services/__tests__/planner-service.test.ts`, `src/services/__tests__/feedback-service.test.ts`.
- **Доказателство:** Реално наблюдавани `stderr` логове по време на `npx vitest run` (`cookies was called outside a request scope`, `db.collection(...).add is not a function`).
- **Стъпки за възпроизвеждане:** Изпълнение на `npx vitest run`.
- **Критичност:** Средно
- **Засегнати модули:** Тестов набор.
- **Бизнес последствия:** Фалшиво чувство за сигурност от smoke-only тестове и замърсени тестови логове.
- **Препоръчано решение:** Подмяна на `.toBeDefined()` с `@testing-library/jest-dom` асерции и коректно mock-ване на `useChairpersonSignature`/`logAuditEvent` в посочените тестове.
- **Необходими тестове след поправката:** Чист `npx vitest run` без `stderr` грешки.
- **Връзка с предишни одити:** Нов (ОДИТ 3).

---

# 6. СРАВНЕНИЕ И ИСТОРИЯ СПРЯМО ПРЕДИШНИ ОДИТИ

1. **Открити в предходния план (`LOGIC_AUDIT_FIX_PLAN.md` / ОДИТ 2):** 78/81 задачи в 4 етапа (маркирани `[x]` в commit `7acc11e9`).
2. **Потвърдени като напълно отстранени:** `1.3`, `1.4`, `1.5`, `1.9`, `1.10` (единични резервации), `1.11`, `1.12`, `1.13`, `1.15`, `2.4`, `2.5`, `2.6`, `2.7`, `2.8`, `2.9`, `2.10`, `2.11`, `2.13`, `2.14`, `3.2`, `3.4`, `3.5`, `3.6`, `3.7`, `3.8`, `3.9`, `3.10`, `3.11`, `3.13`, `3.14`, `3.15` (като транзакции), както и последните подобрения за командировки в `91dda5d0` (Констативен протокол `-ОК`, разделен маршрут Хасково/Гълъбово, премахване на авто-подписа, избор на фактура по МПС).
3. **Частично отстранени:** `1.1` (`createConverter.toFirestore`), `1.2` (`dashboard.ts` `.count()`), `1.6` (`createReservation=1` липсва, `fromInquiry` игнориран), `1.7` (обратен sync Планер → График), `2.15`/`2.16`/`2.17`/`2.25` (rate limit), `2.20`/`2.21` (Quiz лимити и `fullName`), `2.23`/`2.24` (имейл timeouts/idempotency), `3.12` (пакетна продажба), `3.16` (`beforeprint` + `docData.id`), `3.17` (`assignMissingBusinessTripNumbersAction`).
4. **Все още съществуващи:** `1.16` / `1.17` (липсва `/offline` fallback при забранен `/dashboard`), `1.19` (`useBeepTestEngine` iOS `AudioContext.resume()` и catch-up), `3.1` (deprecated клиентски сървиси).
5. **Нови проблеми / регресии след поправките:** `A2-CON-001` (`updateSaleAction` занулява `totalAmount`), `A2-FIN-001` (`camp_fee` недостижим код в `reports.ts`), `A2-AI-001` (`WorkoutProgramOutputSchema` несъответствие), `A3-LIFE-001` (`docData.id` е `undefined`), `A2-CON-002` (осиротяла пакетна продажба).
6. **Нови проблеми, открити от ОДИТ 1 и ОДИТ 3:** `A3-RBAC-001..004`, `A3-TEN-001..003`, `A3-DR-001`, `A3-FRD-001..002`, `A3-OBS-001`, `A3-TST-001..002`, `A2-EML-001`, `A1-PERF-001..003`, `A1-SEO-001`.
7. **Непроверими области:** Описани в Раздел 0.2 (iOS/Android реален хардуер, Next 16 SW build output, Vercel prod логове/secrets, реален restore на бекъп, жив Lighthouse/SR).

---

# 7. ПЛАН ЗА ПОПРАВКИ

> **Статус:** Очаква изричното ви одобрение преди започване на каквито и да е промени по кода или базата данни.

### Обобщаваща таблица по етапи

| Етап       | Приоритет | Брой задачи | Основен фокус                                                                                                                                                               |
| :--------- | :-------- | :---------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ЕТАП 1** | Критично  |    **7**    | RBAC fail-closed, `/api/upload` IDOR, манипулация на цени, `updateSaleAction` регресия, пакетни продажби, AI схема, критични тестове                                        |
| **ЕТАП 2** | Високо    |   **18**    | Отнети сесии, cookie `siteId` изолация, Dashboard `.count()`, `camp_fee` отчет, `receiptNumber`, бекъпи/DR, Observability, Имеил XSS/надеждност, N+1/лимити, PWA `/offline` |
| **ЕТАП 3** | Средно    |   **18**    | Rate limits на публични форми, SVG подписи, Rules, `docData.id`, `completed` командировки, E2E връзки, Audit trail, `Europe/Sofia` часови зони, SEO/GDPR, Beep Test/Камера  |
| **ЕТАП 4** | Ниско     |    **7**    | Unsubscribe XSS, дребни броячи/закръгляния, cron час, индексен лог, CI gates, PWA икона/a11y, `/` футър                                                                     |
| **ОБЩО**   |           |   **50**    |                                                                                                                                                                             |

---

## ЕТАП 1 – КРИТИЧНИ (7 задачи)

- [x] **`A3-RBAC-001`** `[SECURITY]` `[BREAKING LOGIC]` **Fail-closed `ensureAdminWithSite` & `ensureAdmin`** — `src/lib/auth-utils.ts:21-38, 70-85` — Изискване на изричен `superAdmin` или валиден `allowedSites` (масив или обект) при подаден `requiredSiteId`; спиране на fallback към cookie при невалиден/неадмин `idToken`. _Тестове:_ Unit тестове за `allowedSites: undefined`, `[]`, `{ bkgalabovo: true }` и грешен Bearer токен. _Зависимости:_ Няма.
- [x] **`A3-TEN-001`** `[SECURITY]` **Защита на `/api/upload` от Cross-Tenant IDOR и публичен кеш** — `src/app/api/upload/route.ts:195-399, 486-725` — Премахване на `"default"`/`"bkgalabovo"` fallback-а, задължителен `isAdmin` + `siteId` контрол за не-публични файлове, `Cache-Control: private, no-store` и строг клон при `POST`/`DELETE`. _Тестове:_ Негативни тестове в `storage-security.test.ts`. _Зависимости:_ `A3-RBAC-001`.
- [x] **`A3-FRD-001`** `[SECURITY]` `[BREAKING LOGIC]` **Защита срещу манипулация на цени/суми (`0` или отрицателни)** — `src/lib/actions/reservations.ts:34, 488-595`, `src/lib/actions/sales.ts:56-66, 1114-1154` — `.min(0)` в схемите, сървърно изчисление на `totalPrice` от каталога за не-админи и валидация на сумите в `createSaleAction`/`createCampFeeSaleAction`. _Тестове:_ Негативни тестове с манипулирани/отрицателни цени. _Зависимости:_ Няма.
- [x] **`A2-CON-001`** **Поправка на `updateSaleAction` да не занулява `totalAmount` при частичен update** — `src/lib/actions/sales.ts:301-311` — Преизчисляване на `totalAmount` само при подадени `items` или `totalAmount`. _Тестове:_ Unit тест за `{ isPaid: true }`. _Зависимости:_ Няма.
- [x] **`A2-CON-002`** **Изтриване на пакетната продажба (`packageGroupId`) при изтриване на цял пакет** — `src/lib/actions/reservations.ts:842-895` — Извикване на `deleteSaleForReservation(db, packageGroupId)` при триене на целия пакет. _Тестове:_ Тест за каскадно изтриване на пакет и неговата продажба. _Зависимости:_ Няма.
- [x] **`A2-AI-001`** `[BREAKING LOGIC]` **Изравняване на `WorkoutProgramOutputSchema` с промпта в `/api/ai/generate-workout`** — `src/lib/ai/workout-generator-core.ts:109-126, 290-330`, `src/app/api/ai/generate-workout/route.ts:117-125, 295-338` — Пълно съответствие на схемата (`warmup`, `cooldown`, `exercises`, `intensity`) и предаване на `notes` в промпта. _Тестове:_ Тест с mock-нат Gemini отговор доказващ `isFallback === false` и работещи safety филтри. _Зависимости:_ Няма.
- [x] **`A3-TST-001`** **Създаване на тестове за `sales.ts` и `reservations.ts` + затягане на `vitest.setup.ts`** — `vitest.setup.ts`, `vitest.config.ts`, `src/lib/actions/__tests__/sales.test.ts`, `reservations.test.ts` — Покриване на финансови и конкурентни транзакции и реалистични transaction mock-ове. _Тестове:_ Пълен `vitest run` + emulator integration. _Зависимости:_ `A2-CON-001`, `A2-CON-002`, `A3-FRD-001`.

## ЕТАП 2 – ВИСОКИ (18 задачи)

- [x] **`A3-RBAC-002`** `[SECURITY]` **Проверка за отнети сесии (`checkRevoked = true`) в `ensureAdminFromSession`** — `src/lib/auth-utils.ts:40-54, 87-100`. _Тестове:_ Auth Emulator тест за revoked cookie.
- [x] **`A3-RBAC-003`** `[SECURITY]` **Enforce `ensureAdminWithSite` при cookie сесии във всички админ API и Actions** — `inquiries/route.ts`, `marketing/send-email/route.ts`, `reports.ts`, `trip-signatures.ts`, `document-requests.ts`, `sales.ts`, `declarations.ts`, `products-server.ts`, `events.ts`, `reservations.ts`, `parent-portal.ts`. _Тестове:_ Cross-tenant cookie тестове. _Зависимости:_ `A3-RBAC-001`.
- [x] **`A3-TEN-002`** **Изолиране на `.count()` агрегациите в Dashboard и `getServiceSalesAction` за `bkgalabovo`** — `src/lib/actions/dashboard.ts:244-307`, `src/lib/actions/sales.ts:1089-1091`. _Тестове:_ Multi-tenant unit тестове.
- [x] **`A3-FRD-002`** `[SECURITY]` **Забрана не-админи да трият `paid` резервации + преизчисляване на `lastPaymentDate`** — `src/lib/actions/reservations.ts:803-896`. _Тестове:_ Unit тест за собственик на платена резервация.
- [x] **`A2-E2E-001`** **Обработка на `?createReservation=1&name=...&phone=...` в `/schedule/courts` и `/schedule/recovery`** — `src/components/schedule/InquiriesTab.tsx:774-779` и `src/app/(protected)/schedule/ScheduleClient.tsx:172-174, 631-639` (проверено налично). _Тестове:_ Компонентен тест за автоматично отваряне на модал с попълнени данни.
- [x] **`A2-FIN-001`** **Включване на `camp_fee` в `generateFinancialReportAction`** — `src/lib/actions/reports.ts:66-82`, `src/lib/sale-predicates.ts:14-23`. _Тестове:_ Unit тест с `camp_fee` продажба.
- [x] **`A2-CON-003`** **Добавяне на `isAdmin` guard за `paid`, вътрешно-пакетна проверка и безопасен `lastPaymentDate` в `createPackageReservationsAction`** — `src/lib/actions/reservations.ts:177, 1210-1360`. _Тестове:_ Тест за припокриващи се часове в един пакет.
- [x] **`A2-FIN-002`** `[DATA SYNC]` **Пореден `receiptNumber` в `createSaleForReservation` и родителския портал** — `src/lib/actions/reservations.ts:138-171`, `src/lib/actions/parent-portal-dashboard.ts:1149`. _Тестове:_ Тест за последователна номерация при резервация.
- [x] **`A1-CODE-001`** **Поддръжка на object-shaped `allowedSites` и план за декомпозиция на монолитните файлове** — `src/lib/auth-utils.ts:75-83` + `docs/MONOLITH_DECOMPOSITION_PLAN.md`. _Тестове:_ Unit тест за `allowedSites` обект и масив.
- [x] **`A1-PERF-001`** **Добавяне на `.limit()` и курсорна пагинация на всички неограничени Firestore заявки** — `marketing/send-email`, `cron/reminders`, `document-templates`, `sponsors-server`, `trip-signatures`. _Тестове:_ Тестове за лимит/пагинация.
- [x] **`A1-PERF-002`** **Подмяна на N+1 `.doc(id).get()` циклите с `adminDb.getAll` и batched `in` заявки** — `business-trips.ts`, `sales.ts`. _Тестове:_ Шпионски mock тестове за `getAll`.
- [x] **`A1-PERF-003`** `[PRODUCTION]` **Доверен IP header в `rate-limit.ts` и динамично зареждане на `pdf-lib`** — `src/lib/rate-limit.ts`, `pdf-generator.ts`. _Тестове:_ `getClientIp` тест + `npm run typecheck`.
- [x] **`A2-AI-002`** `[SECURITY]` **Пълно екраниране на `fullName` и `.max()` ограничения в Quiz AI endpoints** — `workout-generator-core.ts:249, 297`, `quiz/ai-eval/route.ts`, `quiz/ai-feedback/route.ts`. _Тестове:_ Payload-size 400 тестове.
- [x] **`A2-EML-001`** `[SECURITY]` **Прилагане на `escapeHtml()` във всички шаблони на `parent-email-templates.ts`** — `src/lib/parent-email-templates.ts:185-302`. _Тестове:_ Unit тестове с `<script>` в заявка за достъп.
- [x] **`A2-EML-002`** **SMTP timeouts/pooling, idempotency и коректни placeholders в `/api/marketing/send-email`** — `src/app/api/marketing/send-email/route.ts:85-90, 174-182`. _Тестове:_ Тестове за idempotency и timeout.
- [x] **`A3-DR-001`** `[PRODUCTION]` `[DATA SYNC]` **48h защита в `sync-bidirectional.cjs` + DR Runbook** — `scripts/sync-bidirectional.cjs:234-245`, `docs/RUNBOOK.md`. _Тестове:_ Unit тест / Runbook.
- [x] **`A3-OBS-001`** `[PRODUCTION]` **Добавяне на `logSystemError` в `global-error.tsx`, поправка на `<Analytics />` guard и `/api/health`** — `global-error.tsx`, `error.tsx`, `ClientGlobalOverlays.tsx:69-71`, `.env.example`. _Тестове:_ Unit тест за `<Analytics />` и `/api/health`.
- [x] **`A2-PWA-001`** **Създаване на `/offline` страница, Workbox `fallbacks` и проверка на SW build** — `next.config.js`, `public/manifest.json`, ново `/offline` route. _Тестове:_ Playwright offline тест + `npm run build` проверка за `public/sw.js`.

## ЕТАП 3 – СРЕДНИ (18 задачи)

- [x] **`A3-RBAC-004`** `[SECURITY]` **Rate limiting за `parentLoginAction`, `requestParentPasswordResetAction` и публичните документи** — `parent-portal.ts`, `document-requests.ts`. _Зависимости:_ `A1-PERF-003`.
- [x] **`A3-SEC-001`** `[SECURITY]` **Забрана на `image/svg+xml` и лимит на размера за подписи в `document-requests.ts`** — `src/lib/actions/document-requests.ts:582, 1167`.
- [x] **`A3-SEC-002`** `[SECURITY]` **Затягане на `firestore.rules` (`feedback_submissions`, `tournament_*`, `theory_results`) и `storage.rules` catch-all** — `firestore.rules`, `storage.rules:48-51`.
- [x] **`A3-TEN-003`** **Филтриране по `siteId` в error fallback-а на `cron/backup`** — `src/app/api/cron/backup/route.ts:89-98`.
- [x] **`A3-LIFE-001`** **Използване на `docSnap.id` вместо `docData.id` при запис на `documentNumber` в `submitSignedDocumentAction`** — `src/lib/actions/document-requests.ts:780`.
- [x] **`A3-LIFE-002`** **Защита на `completed` командировки в `propagateAthleteSignatureInternal`** — `src/lib/actions/trip-signatures.ts:468-518`.
- [x] **`A2-E2E-002`** **Четене и свързване на `fromInquiry` в `/members/new`** — `src/app/(protected)/members/new/page.tsx:22-58`.
- [x] **`A2-E2E-003`** **Попълване на име и `paymentStatus` при синхронизация Планер → График** — `src/services/planner-service.ts:207-211`.
- [x] **`A2-FIN-003`** **Добавяне на `logAuditEvent` в услуги, резервации, пакети и редакция на командировки** — `general-services-server.ts`, `services.ts`, `recovery-services-server.ts`, `reservations.ts`, `business-trips.ts`.
- [x] **`A2-FIN-004`** **Преместване на издаването на номер на документа от `beforeprint` към клик бутона за печат** — `src/components/members/DocumentNumberBadge.tsx:60-75`.
- [x] **`A2-TZ-001`** `[PRODUCTION]` **Планиране на `/api/cron/cleanup-uploads` в `vercel.json` и чанково триене (400 ops) в `backup/route.ts`** — `vercel.json`, `backup/route.ts:188-197`.
- [x] **`A2-TZ-002`** **Премахване на останалите UTC/DST изтичания (`events.ts`, `reports.ts`, `business-trips.ts:123`, `dashboard.ts`, `finances-utils.ts`, `date-utils.ts`) и синхрон на `check-member-statuses.cjs`** — Множество файлове.
- [x] **`A1-CODE-002`** **Премахване на дублирания `turbopack: {}` в `next.config.js`, чистене извън read методи и 400 при грешен JSON** — `next.config.js:195`, `marketing-service.ts`, AI/Email routes.
- [x] **`A2-AI-003`** **Подмяна на `gemini-1.5-flash` и преместване на API ключа от URL към `x-goog-api-key` header** — `quiz/ai-eval`, `quiz/ai-feedback`, `certificate-ai-service.ts`, `generate-workout/route.ts`.
- [x] **`A2-EML-003`** **Rate limit, CRLF чистене на subject, `List-Unsubscribe` и контекст при грешка в `/api/send-email` + fetch timeout в `reminders`** — `send-email/route.tsx`, `reminders/route.ts:111`.
- [x] **`A2-PWA-002`** **Поправка на `useBeepTestEngine` (iOS `AudioContext.resume()` и while-loop catch-up) + `aria-label` на бутона за снимане** — `useBeepTestEngine.ts`, `DocumentCameraScannerDialog.tsx:431`.
- [x] **`A1-SEO-001`** **Поправка на JSON-LD лого на `/`, `robots.txt`, `sitemap.ts` и проверка на cookie consent в `GoogleTranslateWidget`** — `page.tsx:24`, `robots.txt`, `sitemap.ts`, `GoogleTranslateWidget.tsx:106`.
- [x] **`A3-TST-002`** **Замяна на `.toBeDefined()` с `jest-dom` асерции и изчистване на `stderr` грешките в тестовете** — `ShadowWizard.test.tsx`, `critical-actions.test.ts`, `planner-service.test.ts`, `feedback-service.test.ts` и др.

## ЕТАП 4 – НИСКИ (7 задачи)

- [x] **`A1-SEC-001`** **HTML-екраниране на `result.email` в `/api/marketing/unsubscribe`** — `src/app/api/marketing/unsubscribe/route.ts:45`.
- [x] **`A2-FIN-005`** **Изключване на отменени събития в `trainingsCount`, уеднаквяване на `unpaidSales` и `roundCurrency` в `reports.ts`** — `dashboard.ts`, `reports.ts`.
- [x] **`A2-TZ-003`** **Корекция на `vercel.json` backup cron от `0 21 * * 0` на `0 20 * * 0` UTC** — `vercel.json:9`.
- [x] **`A1-PERF-004`** **Предупредителен лог при index fallback в `firestore-resilient-proxy.ts` и почистване на deprecated клиентски сървиси** — `firestore-resilient-proxy.ts`, `ranking-service.ts`, `club-service.ts`.
- [x] **`A1-DEV-001`** **Затягане на CI gates (`semgrep` при High/Critical и `format:check`)** — `.github/workflows/semgrep.yml`, `ci.yml`.
- [x] **`A2-PWA-003`** **Отделна `maskable` икона в `manifest.json` и default `aria-label` на `SignatureCanvas`** — `public/manifest.json`, `signature-canvas.tsx`.
- [x] **`A1-UX-001`** **Добавяне на правни линкове/skip-link във футъра на `/` и Zod inline грешки в публичните форми за запитване** — `src/app/page.tsx`, `CatalogInquiryDialog.tsx`, `RecoveryInquiryDialog.tsx`.

---

# 8. ФИНАЛНА ОЦЕНКА

## 8.1. Обща оценка

Проектът `bkgalabovo2025` разполага с богата и зряла бизнес функционалност, стабилна TypeScript/ESLint хигиена (`0` грешки) и голям набор от автоматизирани тестове (`105` файла / `732` теста преминават). Въпреки успешното изпълнение на голяма част от предходния план (`LOGIC_AUDIT_FIX_PLAN.md`), настоящият обединен одит установи **7 критични** и **18 високи** проблема, концентрирани в сървърната RBAC/Multi-Tenant оторизация (`ensureAdminWithSite`, `/api/upload`), манипулацията на цени и регресията в `updateSaleAction`, осиротелите пакетни продажби, счупената AI Zod схема, липсата на бекъп на файловете в Storage и липсата на тестове за финансовите actions.

## 8.2. Обобщение по 18 направления (ОДИТ 3)

| Направление                                                   |    Уникални констатации    |     Критични      |                Високи                |                 Средни                 |                    Ниски                    | Непроверени елементи                       |
| :------------------------------------------------------------ | :------------------------: | :---------------: | :----------------------------------: | :------------------------------------: | :-----------------------------------------: | :----------------------------------------- |
| **4.1. Потребителски роли и права за достъп (RBAC)**          |             6              | 1 (`A3-RBAC-001`) |       2 (`A3-RBAC-002`, `003`)       | 3 (`A3-RBAC-004`, `A3-SEC-001`, `002`) |                      0                      | 0                                          |
| **4.2. Изолация на данните между звената (Multi-Tenant)**     |             3              | 1 (`A3-TEN-001`)  |           1 (`A3-TEN-002`)           |            1 (`A3-TEN-003`)            |                      0                      | 0                                          |
| **4.3. Резервни копия и възстановяване (DR)**                 |             2              |         0         |           1 (`A3-DR-001`)            |            1 (`A2-TZ-001`)             |                      0                      | 1 (реален restore тест)                    |
| **4.4. Измами, злоупотреби и манипулации**                    |             2              | 1 (`A3-FRD-001`)  |           1 (`A3-FRD-002`)           |                   0                    |                      0                      | 0                                          |
| **4.5. Крайни бизнес сценарии (E2E)**                         |             3              |         0         |           1 (`A2-E2E-001`)           |        2 (`A2-E2E-002`, `003`)         |                      0                      | 0                                          |
| **4.6. Външни интеграции (AI, Имейл, Vercel)**                |             6              |  1 (`A2-AI-001`)  | 3 (`A2-AI-002`, `A2-EML-001`, `002`) |     2 (`A2-AI-003`, `A2-EML-003`)      |                      0                      | 1 (жива Gemini/SMTP квота)                 |
| **4.7. Логове, мониторинг и проследимост**                    |             2              |         0         |           1 (`A3-OBS-001`)           |            1 (`A2-FIN-003`)            |                      0                      | 1 (Vercel prod логове)                     |
| **4.8. Жизнен цикъл на данните**                              |             3              | 1 (`A2-CON-002`)  |                  0                   |        2 (`A3-LIFE-001`, `002`)        |                      0                      | 0                                          |
| **4.9. Бизнес капацитет и натоварване**                       |             3              |         0         |   3 (`A1-PERF-001`, `002`, `003`)    |                   0                    |                      0                      | 1 (натоварващ тест)                        |
| **4.10. Регресии и въздействие на промените**                 |             2              | 1 (`A2-CON-001`)  |           1 (`A2-FIN-001`)           |                   0                    |                      0                      | 0                                          |
| **4.11. Миграции и промени в схемата**                        |             1              |         0         |                  0                   |                   0                    |              1 (`A1-PERF-004`)              | 0                                          |
| **4.12. Съвместимост между браузъри и устройства (PWA)**      |             3              |         0         |           1 (`A2-PWA-001`)           |            1 (`A2-PWA-002`)            |              1 (`A2-PWA-003`)               | 2 (iOS/Android реален тест, `sw.js` build) |
| **4.13. Готовност за production (Ops/CI/SEO/UX)**             |             6              |         0         |          1 (`A1-CODE-001`)           |    2 (`A1-CODE-002`, `A1-SEO-001`)     | 3 (`A1-DEV-001`, `A1-SEC-001`, `A1-UX-001`) | 1 (prod env secrets)                       |
| **4.14. Гранични случаи и бизнес правила (Конкурентност/TZ)** |             3              |         0         |           1 (`A2-CON-003`)           |            1 (`A2-TZ-002`)             |               1 (`A2-TZ-003`)               | 0                                          |
| **4.15. Спортен и тренировъчен процес**                       | 0 _(покрити в E2E/PWA/AI)_ |         0         |                  0                   |                   0                    |                      0                      | 0                                          |
| **4.16. Счетоводни и данъчни процеси**                        |             3              |         0         |           1 (`A2-FIN-002`)           |            1 (`A2-FIN-004`)            |              1 (`A2-FIN-005`)               | 1 (външен счетоводен преглед)              |
| **4.17. Стратегия и качество на тестовете**                   |             2              | 1 (`A3-TST-001`)  |                  0                   |            1 (`A3-TST-002`)            |                      0                      | 0                                          |
| **4.18. Финален MASTER SYSTEM AUDIT**                         |     _(консолидирано)_      |         —         |                  —                   |                   —                    |                      —                      | 5 (обобщени в 0.2)                         |
| **ОБЩО УНИКАЛНИ КОНСТАТАЦИИ**                                 |           **50**           |       **7**       |                **18**                |                 **18**                 |                    **7**                    | **5 области**                              |

## 8.3. Общ регистър

- **Критично:** `7` (`A3-RBAC-001`, `A3-TEN-001`, `A3-FRD-001`, `A2-CON-001`, `A2-CON-002`, `A2-AI-001`, `A3-TST-001`)
- **Високо:** `18` (`A3-RBAC-002`, `A3-RBAC-003`, `A3-TEN-002`, `A3-FRD-002`, `A2-E2E-001`, `A2-FIN-001`, `A2-CON-003`, `A2-FIN-002`, `A1-CODE-001`, `A1-PERF-001`, `A1-PERF-002`, `A1-PERF-003`, `A2-AI-002`, `A2-EML-001`, `A2-EML-002`, `A3-DR-001`, `A3-OBS-001`, `A2-PWA-001`)
- **Средно:** `18` (`A3-RBAC-004`, `A3-SEC-001`, `A3-SEC-002`, `A3-TEN-003`, `A3-LIFE-001`, `A3-LIFE-002`, `A2-E2E-002`, `A2-E2E-003`, `A2-FIN-003`, `A2-FIN-004`, `A2-TZ-001`, `A2-TZ-002`, `A1-CODE-002`, `A2-AI-003`, `A2-EML-003`, `A2-PWA-002`, `A1-SEO-001`, `A3-TST-002`)
- **Ниско:** `7` (`A1-SEC-001`, `A2-FIN-005`, `A2-TZ-003`, `A1-PERF-004`, `A1-DEV-001`, `A2-PWA-003`, `A1-UX-001`)

## 8.4. Остатъчни рискове

- Загуба на бинарни файлове при бедствие (Cloud Storage и `uploaded_files` не се архивират).
- Възкресяване на изтрити данни от `bkgalabovo2025-backup` в рамките на 24 часа.
- Нетествано реално поведение на `Service Worker` build под Next.js `16.4.6` и iOS Safari аудио/камера на физически устройства.

## 8.5. Production Readiness

**Оценка:** **НЕ Е ГОТОВ ЗА PRODUCTION**

**Обосновка с доказателства:**

1. Наличие на **7 нерешени критични проблема**, включително:
   - Недостатъчна RBAC изолация (`ensureAdminWithSite` допуска админи без `allowedSites`) и IDOR/публично излагане на файлове в `/api/upload`;
   - Възможност не-админ да създава резервации с отрицателна/нулева цена (`reservationSchema`);
   - Потвърдена финансова регресия в `updateSaleAction` (зануляване на `totalAmount` при частична промяна) и осиротяване на пакетни продажби в `deleteReservationAction`;
   - Напълно неработеща жива Gemini генерация в `/api/ai/generate-workout` заради несъответствие в Zod схемата;
   - Нулево тестово покритие на `sales.ts` и `reservations.ts`.
2. След отстраняване и тестване на **Етап 1 (7 критични)** и ключовите задачи от **Етап 2 (`A3-RBAC-002`, `A3-RBAC-003`, `A3-TEN-002`, `A3-DR-001`, `A2-FIN-001`, `A2-EML-001`)**, проектът може да премине към оценка **ГОТОВ С УСЛОВИЯ** / **ГОТОВ ЗА PRODUCTION**.

## 8.6. Препоръки за следващия цикъл

1. Задължително добавяне на Firestore & Auth Emulator интеграционни тестове за RBAC, Multi-Tenant, транзакционни продажби и пакетни резервации в CI.
2. Покриване на Storage/GCS бекъп и провеждане на реален staging restore тест.
3. Реален тест на физическо iOS Safari и Android устройство за Beep Test, камера скенера, електронните подписи и офлайн PWA стартирането.
4. Независим счетоводен преглед на номерацията на разписките, ДДС/стопанската дейност и документооборота на командировките.
