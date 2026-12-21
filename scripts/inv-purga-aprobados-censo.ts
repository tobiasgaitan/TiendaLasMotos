/**
 * QWEN-WEB-20261222-001 — P2: censo READ-ONLY de aprobados/rechazados
 * pre-2026-12-04 (America/Bogota).
 *
 * Modo único censo: rechaza `--apply`. Cero escrituras Firestore/Storage.
 * Emite evidencia write-once fuera del repo:
 *   manifest.json + manifest.sha256 + report.md
 */
import { assertOutDirOutsideRepo, initFirebaseGuarded } from './lib/forensic-utils';
import {
    BUCKET_NAME,
    COL_AUDITORIA_MATCHING,
    COL_CONTEOS,
    COL_FOTOS,
    COL_INVENTARIO,
    COL_LEDGER,
    PREFIX_BLOBS,
    PROJECT_ID,
    TICKET,
    construirCenso,
    escribirEvidenciaCenso,
    esElegibleWhitelist,
    parseArgsCenso,
    type BlobInput,
    type ConteoInput,
    type FotoInput,
    type InventarioInput,
} from './lib/inv-purga-aprobados';

const USAGE = [
    'Uso (solo censo read-only; --apply prohibido):',
    '  npx tsx scripts/inv-purga-aprobados-censo.ts --out=<fuera-del-repo> [--project=tiendalasmotos]',
].join('\n');

function texto(value: unknown): string {
    return typeof value === 'string' ? value : '';
}

async function main(): Promise<void> {
    const opciones = parseArgsCenso(process.argv.slice(2));
    if (opciones.help) {
        console.log(USAGE);
        return;
    }

    assertOutDirOutsideRepo(opciones.outDir);
    const { db, storage } = initFirebaseGuarded({
        outDir: opciones.outDir,
        projectId: PROJECT_ID,
    });

    const [conteosSnap, fotosSnap, invSnap, ledgerAgg] = await Promise.all([
        db.collection(COL_CONTEOS).get(),
        db.collection(COL_FOTOS).get(),
        db
            .collection(COL_INVENTARIO)
            .select('import_key', 'imagenes_referencia')
            .get(),
        db.collection(COL_LEDGER).count().get(),
    ]);

    const conteos: ConteoInput[] = conteosSnap.docs.map((doc) => ({
        id: doc.id,
        data: doc.data() as Record<string, unknown>,
    }));
    const fotos: FotoInput[] = fotosSnap.docs.map((doc) => ({
        id: doc.id,
        data: doc.data() as Record<string, unknown>,
    }));
    const inventario: InventarioInput[] = invSnap.docs.map((doc) => ({
        id: doc.id,
        data: doc.data() as Record<string, unknown>,
    }));

    const invPorId = new Map<string, Record<string, unknown>>();
    for (const doc of inventario) {
        invPorId.set(doc.id, doc.data);
    }

    const fichasReferenciadas = new Set<string>();
    for (const conteo of conteos) {
        if (
            esElegibleWhitelist(
                conteo.data.estado,
                conteo.data.creado_en
            )
        ) {
            const fichaId = texto(conteo.data.inventario_documento_id).trim();
            if (fichaId) fichasReferenciadas.add(fichaId);
        }
    }

    // FK externa (auditoria_matching_visual.documento_id) solo se consulta
    // para fichas sin import_key (candidatas ALTA_APROBACION).
    const fkExternasBloqueadas: string[] = [];
    for (const fichaId of Array.from(fichasReferenciadas).sort()) {
        const data = invPorId.get(fichaId);
        if (!data) continue;
        if (texto(data.import_key).trim()) continue;
        const audit = await db
            .collection(COL_AUDITORIA_MATCHING)
            .where('documento_id', '==', fichaId)
            .limit(1)
            .get();
        if (!audit.empty) fkExternasBloqueadas.push(fichaId);
    }

    const bucket = storage.bucket(BUCKET_NAME);
    const [files] = await bucket.getFiles({ prefix: PREFIX_BLOBS });
    const blobs: BlobInput[] = files.map((file) => {
        const meta = file.metadata ? file.metadata : {};
        const sizeRaw = meta.size;
        const size =
            typeof sizeRaw === 'number'
                ? sizeRaw
                : typeof sizeRaw === 'string'
                  ? Number(sizeRaw)
                  : NaN;
        return {
            path: file.name,
            bytes: Number.isFinite(size) ? size : null,
        };
    });

    const manifest = construirCenso({
        conteos,
        fotos,
        inventario,
        blobs,
        ledgerCount: ledgerAgg.data().count,
        fkExternasBloqueadas,
        generadoEn: new Date().toISOString(),
    });

    const evidencia = escribirEvidenciaCenso(opciones.outDir, manifest);

    console.log(`${TICKET} P2 censo READ-ONLY`);
    console.log(`conteos_total=${manifest.baseline.conteos}`);
    console.log(`fotos_total=${manifest.baseline.fotos}`);
    console.log(`inventario_total=${manifest.baseline.inventario_repuestos}`);
    console.log(
        `ledger_total=${manifest.baseline.historial_auditoria_inventario}`
    );
    console.log(`whitelist_conteos=${manifest.counts.conteos}`);
    console.log(`fotos_espejo=${manifest.counts.fotos}`);
    console.log(
        `fichas_ingesta_f2=${manifest.counts.fichas_ingesta_f2}`
    );
    console.log(
        `fichas_alta_aprobacion=${manifest.counts.fichas_alta_aprobacion}`
    );
    console.log(`blobs_objetivo=${manifest.counts.blobs_objetivo}`);
    console.log(`blobs_conservados=${manifest.counts.blobs_conservados}`);
    console.log(
        `fronterizas_conservadas=${manifest.counts.fronterizas_conservadas}`
    );
    console.log(`FIRESTORE_WRITES=${manifest.flags.FIRESTORE_WRITES}`);
    console.log(`STORAGE_WRITES=${manifest.flags.STORAGE_WRITES}`);
    console.log(`DELETIONS=${manifest.flags.DELETIONS}`);
    console.log(`manifest_sha256=${evidencia.manifestSha256}`);
    console.log(`out_dir=${evidencia.outDir}`);
}

main().catch((error) => {
    console.error(
        error instanceof Error ? error.message : String(error)
    );
    process.exit(1);
});
