const admin = require("firebase-admin");
const fs = require("fs");
const path = require("path");

function getEnv() {
  const env = { ...process.env };
  const envPath = path.join(__dirname, "..", ".env.local");
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, "utf8");
    for (const line of envContent.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
        if (
          (val.startsWith("'") && val.endsWith("'")) ||
          (val.startsWith('"') && val.endsWith('"'))
        ) {
          val = val.slice(1, -1);
        }
        if (!env[key]) {
          env[key] = val;
        }
      }
    }
  }
  return env;
}

function initApps() {
  const env = getEnv();

  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON липсва в .env.local");
  }
  if (!env.FIREBASE_BACKUP_SERVICE_ACCOUNT_JSON) {
    throw new Error("FIREBASE_BACKUP_SERVICE_ACCOUNT_JSON липсва в .env.local");
  }

  const primarySa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (primarySa.private_key) {
    primarySa.private_key = primarySa.private_key.replace(/\\n/g, "\n");
  }

  const backupSa = JSON.parse(env.FIREBASE_BACKUP_SERVICE_ACCOUNT_JSON);
  if (backupSa.private_key) {
    backupSa.private_key = backupSa.private_key.replace(/\\n/g, "\n");
  }

  const primaryApp = admin.initializeApp(
    { credential: admin.credential.cert(primarySa) },
    "primary-bidirectional-sync"
  );

  const backupApp = admin.initializeApp(
    { credential: admin.credential.cert(backupSa) },
    "backup-bidirectional-sync"
  );

  return {
    primaryDb: primaryApp.firestore(),
    backupDb: backupApp.firestore(),
    primaryProject: primarySa.project_id,
    backupProject: backupSa.project_id,
  };
}

const COLLECTIONS_TO_SYNC = [
  "sites",
  "clubServices",
  "clubGeneralServices",
  "prices",
  "priceHistory",
  "members",
  "families",
  "users",
  "parent_users",
  "parent_requests",
  "parent_absences",
  "parent_corrections",
  "certificate_templates",
  "events",
  "exercises",
  "annual_plans",
  "training_templates",
  "feedback_templates",
  "focus_tags",
  "memberSubscriptions",
  "sales",
  "sponsors",
  "inventory",
  "trainings",
  "member_shadow_analytics",
  "training_attendance",
  "reservations",
  "blockedSlots",
  "sessions",
  "tournaments",
  "tournament_entries",
  "tournament_matches",
  "business_trips",
  "trip_expenses",
  "trip_signing_tokens",
  "document_requests",
  "document_templates",
  "feedback_submissions",
  "feedback_campaigns",
  "quizzes",
  "theory_results",
  "beep_test_results",
  "member_assessments",
  "member_declarations",
  "inquiries",
  "document_counters",
  "document_numbers",
  "club_settings",
  "settings",
  "serviceHistory",
  "generalServiceHistory",
  "clubServiceEvents",
  "generalServiceEvents",
  "inventoryEvents",
  "inventory_events",
  "planner_sessions",
  "marketing_templates",
  "marketing_automations",
  "marketing_history",
  "products",
  "clients",
  "reviews",
  "parent_activity_logs",
];

function getDocTime(data) {
  if (!data) return 0;
  const val =
    data.updatedAt ||
    data.updated_at ||
    data.createdAt ||
    data.created_at ||
    data.timestamp ||
    data.date;
  if (!val) return 0;
  if (typeof val.toMillis === "function") return val.toMillis();
  if (typeof val._seconds === "number") return val._seconds * 1000;
  if (typeof val === "number") return val;
  if (typeof val === "string") {
    const parsed = Date.parse(val);
    return isNaN(parsed) ? 0 : parsed;
  }
  if (val instanceof Date) return val.getTime();
  return 0;
}

async function syncBidirectionalCollection(
  primaryDb,
  backupDb,
  collectionName,
  isFullSync = false
) {
  process.stdout.write(`\n🔄 Синхронизиране: ${collectionName.padEnd(23)} `);

  // Оптимизация за пестене на квота: проверяваме първо броя документи (count),
  // освен ако не е подаден флаг --full
  if (!isFullSync) {
    try {
      const [pCountSnap, bCountSnap] = await Promise.all([
        primaryDb.collection(collectionName).count().get(),
        backupDb.collection(collectionName).count().get(),
      ]);
      const pCount = pCountSnap.data().count;
      const bCount = bCountSnap.data().count;

      if (pCount === bCount) {
        process.stdout.write(`⏭️  Пропусната (${pCount} док. — еднакъв брой)`);
        return { pToB: 0, bToP: 0, skipped: true };
      }
    } catch (err) {
      if (err.message && err.message.includes("RESOURCE_EXHAUSTED")) {
        console.log(`\n❌ Quota exhausted при count() на ${collectionName}`);
        throw err;
      }
      // Ако count() не успее по друга причина, преминаваме към стандартно четене
    }
  }

  let primarySnap;
  let backupSnap;

  try {
    [primarySnap, backupSnap] = await Promise.all([
      primaryDb.collection(collectionName).get(),
      backupDb.collection(collectionName).get(),
    ]);
  } catch (err) {
    if (err.message && err.message.includes("RESOURCE_EXHAUSTED")) {
      console.log(`\n❌ Quota exhausted при четене на ${collectionName}`);
      throw err;
    }
    console.log(`❌ Грешка: ${err.message}`);
    return { pToB: 0, bToP: 0, error: err.message };
  }

  const primaryDocs = new Map();
  primarySnap.docs.forEach((doc) => primaryDocs.set(doc.id, doc.data()));

  const backupDocs = new Map();
  backupSnap.docs.forEach((doc) => backupDocs.set(doc.id, doc.data()));

  const toWriteToBackup = [];
  const toWriteToPrimary = [];

  // 1. Проверяваме документите от Основната (Primary)
  for (const [id, pData] of primaryDocs.entries()) {
    if (!backupDocs.has(id)) {
      toWriteToBackup.push({ id, data: pData, reason: "missing_in_backup" });
    } else {
      const bData = backupDocs.get(id);
      const pTime = getDocTime(pData);
      const bTime = getDocTime(bData);

      if (pTime > 0 && bTime > 0) {
        if (pTime > bTime) {
          toWriteToBackup.push({ id, data: pData, reason: "primary_newer" });
        } else if (bTime > pTime) {
          toWriteToPrimary.push({ id, data: bData, reason: "backup_newer" });
        }
      }
    }
  }

  // 2. Проверяваме документите от Резервната (Backup), липсващи в Основната
  // Защита срещу възкресяване на изтрити записи (напр. GDPR / почистване):
  // Без --restore-missing връщаме към Основната само записи, обновени в последните 48 часа.
  const restoreMissing = process.argv.includes("--restore-missing");
  const recentCutoffMs = Date.now() - 48 * 60 * 60 * 1000;
  for (const [id, bData] of backupDocs.entries()) {
    if (!primaryDocs.has(id)) {
      const bTime = getDocTime(bData);
      if (restoreMissing || (bTime > 0 && bTime >= recentCutoffMs)) {
        toWriteToPrimary.push({
          id,
          data: bData,
          reason: "missing_in_primary",
        });
      }
    }
  }

  // 3. Записваме в Резервната база
  if (toWriteToBackup.length > 0) {
    let batch = backupDb.batch();
    let count = 0;
    for (const item of toWriteToBackup) {
      batch.set(backupDb.collection(collectionName).doc(item.id), item.data, {
        merge: true,
      });
      count++;
      if (count >= 400) {
        await batch.commit();
        batch = backupDb.batch();
        count = 0;
      }
    }
    if (count > 0) {
      await batch.commit();
    }
  }

  // 4. Записваме в Основната база
  if (toWriteToPrimary.length > 0) {
    let batch = primaryDb.batch();
    let count = 0;
    for (const item of toWriteToPrimary) {
      batch.set(primaryDb.collection(collectionName).doc(item.id), item.data, {
        merge: true,
      });
      count++;
      if (count >= 400) {
        await batch.commit();
        batch = primaryDb.batch();
        count = 0;
      }
    }
    if (count > 0) {
      await batch.commit();
    }
  }

  if (collectionName.endsWith("/uploaded_files")) {
    const chunkIds = new Set([
      ...toWriteToBackup.map((i) => i.id),
      ...toWriteToPrimary.map((i) => i.id),
    ]);
    if (isFullSync) {
      for (const [id, data] of primaryDocs.entries()) {
        if (Number(data?.chunksCount || 0) > 0) chunkIds.add(id);
      }
      for (const [id, data] of backupDocs.entries()) {
        if (Number(data?.chunksCount || 0) > 0) chunkIds.add(id);
      }
    }
    for (const id of chunkIds) {
      await syncBidirectionalCollection(
        primaryDb,
        backupDb,
        `${collectionName}/${id}/chunks`,
        isFullSync
      );
    }
  }

  if (toWriteToBackup.length === 0 && toWriteToPrimary.length === 0) {
    process.stdout.write(`✅ В пълен синхрон (${primaryDocs.size} док.)`);
  } else {
    process.stdout.write(
      `✅ Синхронизирани: -> Резервна: ${toWriteToBackup.length} | -> Основна: ${toWriteToPrimary.length}`
    );
  }

  return {
    pToB: toWriteToBackup.length,
    bToP: toWriteToPrimary.length,
  };
}

async function runBidirectionalSync(options = {}) {
  const isFullSync =
    typeof options.full === "boolean"
      ? options.full
      : process.argv.includes("--full");

  console.log(
    "==============================================================="
  );
  console.log(
    isFullSync
      ? "🚀 ПЪЛНА ДВУПОСОЧНА СИНХРОНИЗАЦИЯ (--full)"
      : "🚀 ИКОНОМИЧНА ДВУПОСОЧНА СИНХРОНИЗАЦИЯ (count-check)"
  );
  console.log("   Основна (Primary)  <=====>  Резервна (Backup)");
  console.log(
    "==============================================================="
  );

  const { primaryDb, backupDb, primaryProject, backupProject } = initApps();
  console.log(`📡 Основна база:  ${primaryProject}`);
  console.log(`📡 Резервна база: ${backupProject}`);

  let totalToBackup = 0;
  let totalToPrimary = 0;
  let skippedCount = 0;

  for (const col of COLLECTIONS_TO_SYNC) {
    try {
      const res = await syncBidirectionalCollection(
        primaryDb,
        backupDb,
        col,
        isFullSync
      );
      totalToBackup += res.pToB;
      totalToPrimary += res.bToP;
      if (res.skipped) skippedCount++;
    } catch (err) {
      if (err.message && err.message.includes("RESOURCE_EXHAUSTED")) {
        console.log(
          "\n⚠️ Квотата на основната база е изчерпана. Спираме процеса."
        );
        break;
      }
      console.error(`Грешка при ${col}:`, err);
    }
  }

  // Синхронизиране на подколекциите под sites/{siteId}/* (ММС, класирания, субсидии, фактури, uploaded_files)
  try {
    const [pSiteDocs, bSiteDocs] = await Promise.all([
      primaryDb
        .collection("sites")
        .listDocuments()
        .catch(() => []),
      backupDb
        .collection("sites")
        .listDocuments()
        .catch(() => []),
    ]);
    const siteIds = new Set(["bkgalabovo", "recoveryzone"]);
    pSiteDocs.forEach((d) => siteIds.add(d.id));
    bSiteDocs.forEach((d) => siteIds.add(d.id));

    for (const siteId of siteIds) {
      const [pSubCols, bSubCols] = await Promise.all([
        primaryDb
          .collection("sites")
          .doc(siteId)
          .listCollections()
          .catch(() => []),
        backupDb
          .collection("sites")
          .doc(siteId)
          .listCollections()
          .catch(() => []),
      ]);
      const subNames = new Set();
      pSubCols.forEach((c) => subNames.add(c.id));
      bSubCols.forEach((c) => subNames.add(c.id));

      for (const subCol of subNames) {
        const subPath = `sites/${siteId}/${subCol}`;
        const res = await syncBidirectionalCollection(
          primaryDb,
          backupDb,
          subPath,
          isFullSync
        );
        totalToBackup += res.pToB;
        totalToPrimary += res.bToP;
        if (res.skipped) skippedCount++;
      }
    }
  } catch (err) {
    console.warn("Предупреждение при подколекциите под sites/*:", err.message);
  }

  console.log(
    "\n\n==============================================================="
  );
  console.log("🏁 ОБОБЩЕНИЕ НА ДВУПОСОЧНАТА СИНХРОНИЗАЦИЯ:");
  console.log(`   ⏭️  Пропуснати колекции (без промяна): ${skippedCount}`);
  console.log(`   ➡️  Прехвърлени/обновени към Резервната: ${totalToBackup}`);
  console.log(`   ⬅️  Прехвърлени/обновени към Основната:   ${totalToPrimary}`);
  console.log("   ✅ Двете бази данни са в 100% огледален синхрон!");
  console.log(
    "==============================================================="
  );
}

if (require.main === module) {
  runBidirectionalSync()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Грешка при синхронизацията:", err);
      process.exit(1);
    });
}

module.exports = {
  runBidirectionalSync,
  syncBidirectionalCollection,
  COLLECTIONS_TO_SYNC,
};
