# Disaster Recovery & Operations Runbook (`bkgalabovo2025`)

## 1. Recovery Objectives (RPO / RTO)

- **Dual-DB Bidirectional Sync (`bkgalabovo2025` ↔ `bkgalabovo2025-backup`):**
  - **RPO:** 24 часа (ежедневно в `07:00 UTC` чрез `.github/workflows/sync-backup.yml`, както и в реално време при критични сървърни записи чрез `writeWithFallback`).
  - **Защита срещу възкресяване на изтрити записи:** `scripts/sync-bidirectional.cjs` връща липсващи документи от резервната към основната база само ако са от последните 48 часа, освен при изричен флаг `--restore-missing`.
- **Weekly JSON Snapshot (`/api/cron/backup`):**
  - **RPO:** 7 дни (всяка неделя в `20:00 UTC` / `21:00 UTC`, съхранение 30 дни в `system_backups`).
  - **RTO:** ~30 минути (възстановяване чрез `scripts/restore-backup.ts --confirm` към целеви Firebase проект).
- **Binary Assets (Cloud Storage & `uploaded_files`):**
  - Седмичният JSON бекъп съхранява метаданните на `uploaded_files`, без бинарните `chunks` и Cloud Storage обекти. За пълно възстановяване на бинарните файлове се препоръчва периодичен `gsutil rsync` или Bucket Versioning на `bkgalabovo2025.appspot.com`.

## 2. Rollback & Incident Response

1. **Код / Vercel Rollback:** Във Vercel Dashboard → Deployments → изберете последния стабилен deployment → _Promote to Production_.
2. **Database Restore (Staging първо!):**
   - Тествайте възстановяването върху отделен staging проект, преди да докосвате продукционната база.
   - Използвайте `npx tsx scripts/restore-backup.ts --confirm` с посочен `FIREBASE_SERVICE_ACCOUNT_JSON`.
3. **Health Check:** Проверете `GET /api/health` (очакван отговор `200 { status: "ok", firestore: "connected" }`).

## 3. AI (Gemini API) & Файлово съхранение

- **Конфигурация:** `GEMINI_API_KEY` трябва да е зададен във Vercel (Production и Preview) и в локалния `.env.local`.
- **Fallback верига:** Всички Gemini AI маршрути използват споделения клиент `src/lib/gemini-mms.ts` (`callGeminiWithFallback`), който автоматично превключва между `gemini-3.5-flash-lite` → `gemini-2.5-flash` → `gemini-3.5-flash` при `404`/`429`/`503` и прилага rate limiting на входа.
- **Chunked файлове:** Документи над лимита на единичен Firestore документ се сглобяват от сървърния helper `src/lib/server/stored-file-reader.ts` (`readStoredFileBuffer`).
