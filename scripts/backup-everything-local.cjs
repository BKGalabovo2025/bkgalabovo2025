const admin = require("firebase-admin");
const fs = require("fs");
const path = require("path");

function getEnv() {
  const envPath = path.join(process.cwd(), ".env.local");
  const envContent = fs.readFileSync(envPath, "utf8");
  const env = {};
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
      env[key] = val;
    }
  }
  return env;
}

function serializeValue(val) {
  if (val === null || val === undefined) return val;
  if (typeof val.toDate === "function") {
    return val.toDate().toISOString();
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (Array.isArray(val)) {
    return val.map(serializeValue);
  }
  if (typeof val === "object") {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = serializeValue(v);
    }
    return out;
  }
  return val;
}

async function exportCollectionRecursive(colRef) {
  const snap = await colRef.get();
  const docs = {};
  let totalCount = 0;

  const BATCH_SIZE = 25;
  for (let i = 0; i < snap.docs.length; i += BATCH_SIZE) {
    const batch = snap.docs.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (docSnap) => {
        let count = 1;
        const entry = {
          _data: serializeValue(docSnap.data()),
        };

        const subCols = await docSnap.ref.listCollections();
        if (subCols.length > 0) {
          entry._subcollections = {};
          for (const subCol of subCols) {
            const subRes = await exportCollectionRecursive(subCol);
            entry._subcollections[subCol.id] = subRes.docs;
            count += subRes.totalCount;
          }
        }
        return { id: docSnap.id, entry, count };
      })
    );

    for (const r of results) {
      docs[r.id] = r.entry;
      totalCount += r.count;
    }
  }

  return { docs, totalCount, rootCount: snap.size };
}

async function exportDatabase(db, outDir, label, skipExisting = true) {
  fs.mkdirSync(outDir, { recursive: true });
  const cols = await db.listCollections();
  const summary = {};
  let grandTotalDocs = 0;

  for (const col of cols) {
    const outFile = path.join(outDir, `${col.id}.json`);
    if (skipExisting && fs.existsSync(outFile)) {
      const existing = JSON.parse(fs.readFileSync(outFile, "utf8"));
      const rootCount = Object.keys(existing).length;
      summary[col.id] = {
        rootDocs: rootCount,
        totalDocsIncludingSubcollections: rootCount,
        cachedLocally: true,
      };
      grandTotalDocs += rootCount;
      console.log(`[${label}] Already saved ${col.id} (${rootCount} root)`);
      continue;
    }

    process.stdout.write(`[${label}] Exporting ${col.id}... `);
    const res = await exportCollectionRecursive(col);
    fs.writeFileSync(outFile, JSON.stringify(res.docs, null, 2), "utf8");
    summary[col.id] = {
      rootDocs: res.rootCount,
      totalDocsIncludingSubcollections: res.totalCount,
    };
    grandTotalDocs += res.totalCount;
    console.log(`${res.rootCount} root (${res.totalCount} total)`);
  }

  return { collections: cols.length, grandTotalDocs, summary };
}

function extractUploadedFilesFromLocalSitesJson(sitesJsonPath, filesOutDir) {
  fs.mkdirSync(filesOutDir, { recursive: true });
  if (!fs.existsSync(sitesJsonPath)) {
    return { extractedCount: 0, totalBytes: 0 };
  }
  const sitesObj = JSON.parse(fs.readFileSync(sitesJsonPath, "utf8"));
  let extractedCount = 0;
  let totalBytes = 0;

  for (const [siteId, siteEntry] of Object.entries(sitesObj)) {
    const uploadedFiles = siteEntry?._subcollections?.uploaded_files || {};
    const siteDir = path.join(filesOutDir, siteId);
    fs.mkdirSync(siteDir, { recursive: true });

    for (const [fileId, fileEntry] of Object.entries(uploadedFiles)) {
      const data = fileEntry?._data || {};
      let buffer = null;

      if (typeof data.data === "string" && data.data.length > 0) {
        buffer = Buffer.from(data.data, "base64");
      } else {
        const chunksObj = fileEntry?._subcollections?.chunks || {};
        const chunkList = Object.values(chunksObj)
          .map((c) => c?._data || {})
          .sort((a, b) => Number(a.index || 0) - Number(b.index || 0));
        const parts = chunkList
          .filter((c) => typeof c.data === "string" && c.data.length > 0)
          .map((c) => Buffer.from(c.data, "base64"));
        if (parts.length > 0) buffer = Buffer.concat(parts);
      }

      if (buffer && buffer.length > 0) {
        const rawName = String(data.name || `${fileId}.bin`);
        const safeName = rawName.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
        const targetPath = path.join(siteDir, `${fileId}_${safeName}`);
        fs.writeFileSync(targetPath, buffer);
        extractedCount++;
        totalBytes += buffer.length;
      }
    }
  }

  console.log(
    `[LocalDecode] Decoded ${extractedCount} uploaded files (${(totalBytes / (1024 * 1024)).toFixed(2)} MB) to ${filesOutDir}`
  );
  return { extractedCount, totalBytes };
}

async function main() {
  const env = getEnv();
  const backupRoot = path.join(process.cwd(), "local-cloud-backup");
  fs.mkdirSync(backupRoot, { recursive: true });

  // 1. Copy Firebase config, indexes & rules
  const configDir = path.join(backupRoot, "config");
  fs.mkdirSync(configDir, { recursive: true });
  for (const cfgFile of [
    "firebase.json",
    "firestore.indexes.json",
    "firestore.rules",
    "storage.rules",
  ]) {
    const src = path.join(process.cwd(), cfgFile);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(configDir, cfgFile));
    }
  }

  // 2. Primary Firestore
  const primarySa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (primarySa.private_key)
    primarySa.private_key = primarySa.private_key.replace(/\\n/g, "\n");
  const primaryApp = admin.initializeApp(
    { credential: admin.credential.cert(primarySa) },
    "backup-primary"
  );
  const primaryDb = primaryApp.firestore();

  const force = process.argv.includes("--force");
  let primaryReport = null;
  try {
    primaryReport = await exportDatabase(
      primaryDb,
      path.join(backupRoot, "firestore-primary"),
      "Primary",
      !force
    );
  } catch (err) {
    console.warn(
      `[Primary] Stopped due to error (${err.message}); already-saved collections are preserved.`
    );
  }

  const filesReport = extractUploadedFilesFromLocalSitesJson(
    path.join(backupRoot, "firestore-primary", "sites.json"),
    path.join(backupRoot, "files")
  );

  // 3. Backup Firestore
  const backupSa = JSON.parse(env.FIREBASE_BACKUP_SERVICE_ACCOUNT_JSON);
  if (backupSa.private_key)
    backupSa.private_key = backupSa.private_key.replace(/\\n/g, "\n");
  const backupApp = admin.initializeApp(
    { credential: admin.credential.cert(backupSa) },
    "backup-secondary"
  );
  const backupDb = backupApp.firestore();

  const backupReport = await exportDatabase(
    backupDb,
    path.join(backupRoot, "firestore-backup"),
    "Backup",
    !force
  );

  // 4. Write MANIFEST.json
  const manifest = {
    createdAt: new Date().toISOString(),
    backupRoot,
    primary: primaryReport,
    backup: backupReport,
    decodedFiles: filesReport,
  };
  fs.writeFileSync(
    path.join(backupRoot, "MANIFEST.json"),
    JSON.stringify(manifest, null, 2),
    "utf8"
  );

  console.log("\n=== FULL LOCAL BACKUP COMPLETE ===");
  if (primaryReport) {
    console.log(
      `Primary: ${primaryReport.collections} collections, ${primaryReport.grandTotalDocs} total documents`
    );
  }
  console.log(
    `Backup:  ${backupReport.collections} collections, ${backupReport.grandTotalDocs} total documents`
  );
  console.log(
    `Files:   ${filesReport.extractedCount} files (${(filesReport.totalBytes / (1024 * 1024)).toFixed(2)} MB)`
  );
  console.log(`Manifest: ${path.join(backupRoot, "MANIFEST.json")}`);
}

main().catch((err) => {
  console.error("Backup failed:", err);
  process.exit(1);
});
