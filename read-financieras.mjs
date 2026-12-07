import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { readFileSync } from "node:fs";

// Reutiliza credenciales locales si existen; si no, usa ADC de gcloud
if (!getApps().length) {
  initializeApp();
}
const db = getFirestore();

const path = "financial_config/general/financieras";
const snap = await db.collection(path).get();

console.log(`\n=== COLECCIÓN: ${path} (${snap.size} docs) ===\n`);

const targets = ["brilla", "banco_bogota", "bogota", "crediorbe"];
for (const doc of snap.docs) {
  const id = doc.id.toLowerCase();
  if (targets.some(t => id.includes(t)) || id.includes("crediorbe")) {
    console.log(`--- docId: ${doc.id} ---`);
    console.log(JSON.stringify(doc.data(), null, 2));
    console.log();
  }
}

// También listar TODOS los docIds para ver si hay alguno más
console.log("\n=== TODOS LOS docIds ===");
snap.docs.forEach(d => console.log(`  - ${d.id}`));
