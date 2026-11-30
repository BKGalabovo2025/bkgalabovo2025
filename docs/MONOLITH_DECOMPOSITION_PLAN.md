# План за декомпозиция на монолитните файлове (`A1-CODE-001`)

> Настоящият документ фиксира точните размери (>100 KB) и препоръчителните граници за модулно разделяне без нарушаване на публичните експорти и тестовото покритие.

## 1. Инвентаризация на файловете >100 KB в `src/`

| Файл                                                                   |   Размер | Основни отговорности за разделяне                                            |
| :--------------------------------------------------------------------- | -------: | :--------------------------------------------------------------------------- |
| `src/components/business-trips/BusinessTripPdfTemplates.tsx`           | 157.2 KB | HTML/Print шаблони за заповед, авансов отчет, протокол, декларация и решение |
| `src/components/training/shadow/ShadowSetupForm.tsx`                   | 136.8 KB | Избор на играч, пресети, настройки на таймера, зони на корта и аудио опции   |
| `src/app/(protected)/certificates/components/TemplateWizardDialog.tsx` | 125.0 KB | Стъпки на wizard-а, позициониране на полета, шрифтове/цветове и preview      |
| `src/app/(protected)/accounting/AccountingClient.tsx`                  | 122.0 KB | Табове за командировки, продажби, отчети, документи и филтри                 |
| `src/lib/exercises/all.ts`                                             | 117.9 KB | Статичен каталог с BWF упражнения по категории                               |
| `src/components/documents/OfficialDocumentRenderer.tsx`                | 116.3 KB | Визуализация и печат на различните типове официални документи                |
| `src/components/business-trips/CreateBusinessTripDialog.tsx`           | 113.9 KB | Основна форма, участници, транспорт/маршрут и финансови параметри            |
| `src/app/(protected)/training/planner/create-session-wizard.tsx`       | 107.1 KB | Избор на група/дата, конструктор на упражнения и синхронизация с график      |
| `src/components/business-trips/BusinessTripManagerDialog.tsx`          | 103.6 KB | Управление на разходи, подписи, документи и статус на командировка           |
| `src/app/(protected)/certificates/components/UploadVoucherTab.tsx`     | 101.1 KB | Качване на PDF/изображение, избор на клиент/пакет и издаване                 |

---

## 2. Препоръчителни стъпки за поетапно разделяне

1. **Шаблони и рендери (`BusinessTripPdfTemplates.tsx`, `OfficialDocumentRenderer.tsx`)**
   - Изнасяне на всеки отделен документ в собствен компонент (`OrderTemplate.tsx`, `ExpenseReportTemplate.tsx`, `ProtocolTemplate.tsx`) под `templates/` с общ `PrintShell`.
2. **Многостъпкови форми и диалози (`ShadowSetupForm.tsx`, `TemplateWizardDialog.tsx`, `CreateBusinessTripDialog.tsx`, `create-session-wizard.tsx`, `BusinessTripManagerDialog.tsx`)**
   - Разделяне на `use*FormState` hook + отделни компоненти за всяка секция/стъпка (напр. `ParticipantsSection.tsx`, `TransportSection.tsx`, `ExpensesSection.tsx`), като главният файл остава само оркестратор.
3. **Страници-табла (`AccountingClient.tsx`, `UploadVoucherTab.tsx`)**
   - Изнасяне на отделните табове и таблици в `tabs/` поддиректория с lazy/dynamic импорт за тежки PDF/Export диалози.
4. **Статични данни (`src/lib/exercises/all.ts`)**
   - Разделяне по категории (`footwork.ts`, `net.ts`, `defense.ts`, `attack.ts`) и ре-експорт през `all.ts` за 100% обратна съвместимост.
