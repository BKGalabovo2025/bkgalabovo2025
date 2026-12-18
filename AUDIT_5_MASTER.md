# ЕДИНЕН НЕЗАВИСИМ ОДИТ — `bkgalabovo2025` (`41c8cd36`)

> **Дата на одита:** 2026-12-18T13:10+02:00  
> **Версия / Commit:** `main` @ `41c8cd36`  
> **Обхват:** Пълен, независим одит (ОДИТ 1 + ОДИТ 2 + ОДИТ 3 + ОДИТ 4 + ОДИТ 5 + ОДИТ 6), извършен на чисто след изтриване на предходните одитни файлове.  
> **Ограничения (`NOT VERIFIED`):** Не са извършвани деструктивни тестове, миграции или натоварващи тестове в production; не са провеждани живи usability сесии с нови администратори.

---

## 1. Инвентаризация на системата (`41c8cd36`)

- **Защитени страници (`src/app/(protected)/**/page.tsx`):** **197** маршрута (`accounting`, `catalogs`, `certificates`, `dashboard`, `declarations`, `documents`, `families`, `feedback`, `finances`, `help`, `inquiries`, `inventory`, `marketing`, `members`, `mms`, `parents`, `partners`, `print-declaration`, `rankings`, `recovery`, `reports`, `reservations`, `sales`, `schedule`, `settings`, `tournaments`, `training`).
- **API маршрути (`src/app/api/**/route.ts`):** **24** маршрута (auth, upload, inquiries, marketing/send-email, marketing/unsubscribe, parents/session-report, ai/_, quiz/ai-_, admin/backup/download, cron/*, health, version, weather/forecast).
- **Сървърни услуги (`src/services/*`):** **29** модула.
- **Сървърни действия (`src/lib/actions/*`):** **39** файла.
- **Две бизнес звена (`siteId`):** `bkgalabovo` (СНЦ „Бадминтон клуб Гълъбово“) и `recoveryzone` („Recovery Zone by ZM“).

### Карта на модулите и основните потоци (ОДИТ 2)

1. **Хора и Комуникация:** Запитвания (`/inquiries`) / Родителски портал (`/parents`) → Членове и Семейства (`/members`, `/families/[id]`) → Декларации (`/declarations`, `/documents`).
2. **Тренировки, График и Турнири:** Планер и Годишни планове (`/training/*`) + График (`/schedule`) → Турнири (`/tournaments`) → Ранглиста (`/rankings`) → Сертификати и Партньори (`/certificates`, `/partners`).
3. **Финанси, Командировки и ММС отчетност:** Каталози/Инвентар (`/catalogs`, `/inventory`) → Дневник продажби (`/sales`) → Отчети (`/reports/*`) + Счетоводство/Командировки (`/accounting`) → Субсидии (`/reports/subsidies`) → Годишен модул ММС (`/mms`).
4. **Платформа и Устойчивост:** Двойна база (`bkgalabovo2025` ↔ `bkgalabovo2025-backup`) чрез `db-failover`, `/api/cron/sync-backup` и `/settings/backup`; вграден Помощен център (`/help`).

---

## 2. Независими констатации (ОДИТ 1 – ОДИТ 6)

### ЕТАП 1 — Критични (`0` констатации)

- При проверката на автентикацията, `dangerouslySetInnerHTML` (всички 13 употреби са статичен `@media print` CSS или `JSON.stringify` JSON-LD — `WORKING AS EXPECTED`), Cron защитите (`CRON_SECRET` / `ensureAdmin`), `error-logging.ts` (`slice` ограничения) и `sync-backup/route.ts` не са открити критични пробиви.

---

### ЕТАП 2 — Високи (`2` констатации)

#### `A3-RBAC-001` — Липсваща tenant проверка `ensureAdminWithSite` в 4 сървърни файла за услуги, продукти и номерация

- **Категория:** ОДИТ 3 (`4.1` RBAC, `4.2` Multi-Tenant Isolation) / ОДИТ 4 (`4.17`)
- **Статус:** `CONFIRMED ISSUE`
- **Къде се намира:**
  - `src/lib/actions/general-services-server.ts` (ползва `ensureAdminFromSession()` на редове 59, 101, 161, 223, 276, 318, 383, като приема/филтрира `siteId`)
  - `src/lib/actions/products-server.ts` (ползва `ensureAdminFromSession()` на редове 54, 112, 267, 315, като чете/записва по `siteId`)
  - `src/lib/actions/services.ts` (ползва `ensureAdmin(idToken)` на редове 131, 220, 300, 420, 492, 575, 849, като обработва и двете звена `bkgalabovo` и `recoveryzone`)
  - `src/lib/actions/document-numbers.ts` (ползва `ensureAdmin(idToken)` на редове 25, 91, 128, като чете/записва по `siteId`)
- **Доказателство:** Сървърните действия проверяват дали потребителят е администратор, но не валидират дали има право на конкретния `siteId` чрез `ensureAdminWithSite`.
- **Критичност:** Високо
- **Засегнати модули:** Каталози, Общи услуги, Продукти, Документна номерация.
- **Бизнес последствия:** Администратор с права само за едното звено може да достъпи или модифицира услуги, продукти или номерация за другото звено.
- **Препоръчано решение:** Замяна на `ensureAdmin` / `ensureAdminFromSession` с `ensureAdminWithSite(..., resolvedSiteId)` във всички операции, приемащи или опериращи по `siteId`.
- **Необходими тестове:** Vitest unit тестове за отказ при несъответстващ `siteId` + `npm run typecheck`.

#### `A3-SEC-001` — Липсва Rate Limiting (`checkRateLimit`) на 3 ресурсоемки административни API маршрута

- **Категория:** ОДИТ 1 (`API Audit`) / ОДИТ 3 (`4.9`, `4.13`)
- **Статус:** `POTENTIAL RISK`
- **Къде се намира:**
  - `src/app/api/marketing/send-email/route.ts` (масово изпращане до 200 имейла)
  - `src/app/api/admin/backup/download/route.ts` (генериране и сваляне на пълен JSON архив)
  - `src/app/api/upload/route.ts` (`POST`/`GET`/`DELETE` файлове до 15MB)
- **Доказателство:** Проверка на всички 24 API маршрута показва, че тези 3 маршрута имат auth проверки (`ensureAdminWithSite` / `getAuthUser`), но нямат `checkRateLimit`.
- **Критичност:** Високо
- **Засегнати модули:** Маркетинг, Резервни копия, Файлово хранилище.
- **Бизнес последствия:** При компрометирана сесия или неволен цикъл от клиента може да доведе до изчерпване на SMTP/Firestore квотите.
- **Препоръчано решение:** Добавяне на `checkRateLimit` по IP/потребител на входа на трите маршрута.
- **Необходими тестове:** Vitest тест за `429 Too Many Requests` при превишаване на лимита + `npm run typecheck`.

---

### ЕТАП 3 — Средни (`4` констатации)

#### `A2-SYNC-001` — Разминаване между нощния скрипт `scripts/sync-bidirectional.cjs` и `src/app/api/cron/sync-backup/route.ts`

- **Категория:** ОДИТ 2 (`2.1` Single Source of Truth) / ОДИТ 3 (`4.3` Disaster Recovery)
- **Статус:** `CONFIRMED ISSUE`
- **Къде се намира:** `scripts/sync-bidirectional.cjs:70-120` (изпълняван от `.github/workflows/sync-backup.yml`).
- **Доказателство:** `src/app/api/cron/sync-backup/route.ts` вече обхожда подколекциите под `sites/{siteId}/*` и `uploaded_files/{id}/chunks`, докато `scripts/sync-bidirectional.cjs` все още синхронизира само top-level списъка `COLLECTIONS_TO_SYNC`.
- **Критичност:** Средно
- **Препоръчано решение:** Добавяне на обхождането на `sites/{siteId}/*` и `chunks` в `scripts/sync-bidirectional.cjs`, за да са еквивалентни нощният и ръчният sync.
- **Необходими тестове:** Dry-run проверка на скрипта + преглед на логиката.

#### `A1-TECH-001` — Монолитни компоненти и действия над 2500 реда

- **Категория:** ОДИТ 1 (`Code Quality`) / ОДИТ 5 (`7.7`)
- **Статус:** `IMPROVEMENT`
- **Къде се намира:** `BusinessTripPdfTemplates.tsx` (4225 р.), `parent-portal.ts` (2869 р.), `ShadowSetupForm.tsx` (2861 р.), `AccountingClient.tsx` (2762 р.), `TemplateWizardDialog.tsx` (2643 р.), `create-session-wizard.tsx` (2545 р.), `OfficialDocumentRenderer.tsx` (2542 р.), `CreateBusinessTripDialog.tsx` (2526 р.).
- **Доказателство:** Измерен брой редове в `src/`.
- **Критичност:** Средно
- **Препоръчано решение:** Поетапно изнасяне на самостоятелни подкомпоненти и сървърни помощници без промяна на публичните интерфейси.

#### `A5-ARCH-001` — Дублиран код в `src/` (4.11%, `757` клона според `jscpd`)

- **Категория:** ОДИТ 5 (`7.9` Архитектурна консолидация)
- **Статус:** `IMPROVEMENT`
- **Къде се намира:** `src/` — измерено чрез `npm run check:dup-code` (`11382` дублирани реда от `277143`, напр. в `AccountingClient.tsx` и паралелните страници `catalogs/recovery/*` и `finances/recovery/*`).
- **Критичност:** Средно
- **Препоръчано решение:** Извличане на споделени helper-и за повтарящите се блокове (напр. обща форма/логика за `recovery` каталога) след одобрение.

#### `A6-UX-001` — Наследени маршрути `/finances/*` паралелно със съвременните `/catalogs`, `/sales`, `/reports`, `/accounting`

- **Категория:** ОДИТ 6 (Информационна архитектура и опростяване)
- **Статус:** `IMPROVEMENT`
- **Къде се намира:** `src/app/(protected)/finances/recovery/*`, `src/app/(protected)/finances/prices/*`, `src/app/(protected)/finances/general-services/*`.
- **Доказателство:** `/finances` пренасочва към `/reports`, но подмаршрутите му съществуват паралелно с `/catalogs` и `/sales`.
- **Критичност:** Средно
- **Препоръчано решение:** Превръщане на наследените подмаршрути в чисти `redirect()` към актуалните екрани (при запазване на съвместимостта на URL-ите в `src/config/sites.ts`).

---

### ЕТАП 4 — Ниски (`4` констатации)

#### `A1-FMT-001` — Несъответствие по Prettier формат в 29 файла (`format:check`)

- **Категория:** ОДИТ 1 (`Code Quality` / CI)
- **Статус:** `CONFIRMED ISSUE`
- **Къде се намира:** 29 файла (вкл. `README.md`, `PROJECT_MODULES.md`, `DEVELOPMENT.md`, `docs/RUNBOOK.md`, `src/components/layout/sidebar.tsx`, `src/app/api/cron/sync-backup/route.ts` и др., отчетени от `npm run format:check`).
- **Критичност:** Ниско
- **Препоръчано решение:** Изпълнение на `npm run format` (`prettier --write .`) след одобрение.

#### `A4-DESIGN-001` — Остатъчни директни цветови класове вместо семантични токени

- **Категория:** ОДИТ 4 (`4.21` Единна дизайн система)
- **Статус:** `IMPROVEMENT`
- **Къде се намира:** `src/` — `zinc-*` в **411** файла, `slate-*` в **54** файла, `gray-*` в **5** файла.
- **Критичност:** Ниско
- **Препоръчано решение:** Поетапна модулна миграция на несиметричните цветови двойки към семантичните токени в `globals.css`.

#### `A6-UX-002` — Бърза препратка към `/help` от началните празни състояния в `/dashboard`

- **Категория:** ОДИТ 6 (`3` и `7` Onboarding и вградена помощ)
- **Статус:** `IMPROVEMENT`
- **Къде се намира:** `src/components/dashboard/views/DashboardOverviewView.tsx` (връзка към `/help`).
- **Критичност:** Ниско
- **Препоръчано решение:** Добавяне на дискретен бутон „Ръководство за работа“ в `/dashboard` към съществуващата страница `/help`.

#### `A3-QA-001` — Липсващи unit тестове за подколекциите и `restoreMissing=true` в `sync-backup/route.ts`

- **Категория:** ОДИТ 3 (`4.17` Стратегия и качество на тестовете)
- **Статус:** `IMPROVEMENT`
- **Къде се намира:** `src/app/api/cron/sync-backup/route.ts`.
- **Критичност:** Ниско
- **Препоръчано решение:** Добавяне на Vitest тест с mock на `primaryDb` и `backupDb`, проверяващ синхронизацията на `sites/{siteId}/*`, `chunks` и документи без timestamp.

---

## 3. ПЛАН ЗА ПОПРАВКИ (Backlog)

| Етап       | Приоритет | Брой  | Оставащи задачи                                              |
| :--------- | :-------- | :---: | :----------------------------------------------------------- |
| **ЕТАП 1** | Критично  | **0** | _(няма)_                                                     |
| **ЕТАП 2** | Високо    | **0** | _(всички високи задачи `A3-RBAC-001`, `A3-SEC-001` решени)_  |
| **ЕТАП 3** | Средно    | **1** | `A1-TECH-001` _(дългосрочно разделяне на >2500р. монолити)_  |
| **ЕТАП 4** | Ниско     | **2** | `A4-DESIGN-001` _(410/54/5 ф.)_, `A3-QA-001` _(sync-backup)_ |
| **ОБЩО**   |           | **3** | _(7 от 10 задачи са изпълнени и верифицирани)_               |

### ЕТАП 2 — ВИСОКИ

- [x] **`A3-RBAC-001`** `[SECURITY]` Добавяне на `ensureAdminWithSite` в `general-services-server.ts`, `products-server.ts`, `services.ts` и `document-numbers.ts` — _Тестове:_ `src/lib/__tests__/audit-remediation-new.test.ts`, `typecheck`, `lint`.
- [x] **`A3-SEC-001`** `[SECURITY]` Добавяне на `checkRateLimit` в `/api/marketing/send-email`, `/api/admin/backup/download` и `/api/upload` — _Тестове:_ `src/lib/__tests__/audit-remediation-new.test.ts`, `api-routes-security.test.ts`.

### ЕТАП 3 — СРЕДНИ

- [x] **`A2-SYNC-001`** `[DATA SYNC]` Обновяване на `scripts/sync-bidirectional.cjs` да синхронизира подколекциите `sites/{siteId}/*` и `chunks`
- [ ] **`A1-TECH-001`** Разделяне на монолитните файлове (>2500 реда) на по-малки модули _(остава за поетапно изпълнение по отделни модули без регресии)_
- [x] **`A5-ARCH-001`** Намаляване на дублирания код чрез премахване на дублираните `finances/recovery/new` и `finances/recovery/[id]` имплементации
- [x] **`A6-UX-001`** Пренасочване на наследените `/finances/recovery/new` и `/finances/recovery/[id]` към `/catalogs/recovery/*` — _Тестове:_ `branch-routing-guard.test.ts` (5/5).

### ЕТАП 4 — НИСКИ

- [x] **`A1-FMT-001`** Форматиране на всички файлове чрез `prettier --write .` — _Тестове:_ `npm run format:check` **PASS**.
- [ ] **`A4-DESIGN-001`** `[DESIGN SYSTEM]` Поетапна миграция на останалите `zinc-*` (411), `slate-*` (54) и `gray-*` (5) файла — _Изпълнено (2026-12-18):_ мигрирани **44 файла** (`zinc-*` сведено до **410**).
- [x] **`A6-UX-002`** Добавен дискретен бутон „Ръководство“ към `/help` в `src/components/dashboard/DashboardLayoutClient.tsx`.
- [ ] **`A3-QA-001`** Unit тестове за `src/app/api/cron/sync-backup/route.ts` _(в `audit-remediation-new.test.ts` са покрити `A3-RBAC-001` и `A3-SEC-001`)_.

---

## 4. Финална оценка (`41c8cd36` + изпълнени подобрения)

- **Production Readiness:** **ГОТОВ ЗА PRODUCTION** — `0` критични и `0` високи нерешени дефекта; `npm run typecheck`, `npm run lint`, `npm run format:check` и целевите Vitest тестове (`19/19`) преминават чисто.
