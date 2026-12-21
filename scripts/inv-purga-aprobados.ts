/**
 * QWEN-WEB-20261222-001 — P3: purga de conteos aprobados/rechazados
 * pre-2026-12-04 (America/Bogota) con whitelist cerrada desde manifiesto P2.
 *
 * Dry-run por defecto (0 escrituras). `--apply` exige conjuntamente:
 *   - TTY interactiva + frase literal
 *   - --authorized-by=tobiasgaitan@gmail.com
 *   - --actor-uid=t05KiQCGQgUWFARvczn3nuXp9Qz2
 *   - --actor-email=tobiasgaitan@gmail.com
 *   - --manifest=<ruta> --manifest-sha256=<hash> --ratification=§34.14.G
 *   - actor validado en lectura contra sys_admin_users (superadmin, active)
 *
 * GATE de fase: `--apply` real NO se ejecuta sin autorización literal del
 * Director tras certificación QWEN del manifiesto P2.
 */
import { createHash } from 'node:crypto';
import {
    assertOutDirOutsideRepo,
    initFirebaseGuarded,
    requireConfirmation,
} from './lib/forensic-utils';
import {
    APPLY_PHRASE,
    BUCKET_NAME,
    COL_AUDITORIA_MATCHING,
    COL_CONTEOS,
    COL_FOTOS,
    COL_INVENTARIO,
    COL_LEDGER,
    COL_SYS_ADMIN_USERS,
    LOTE_ID,
    PROJECT_ID,
    TICKET,
    aFecha,
    aISO,
    calcularParidadEsperada,
    construirAsientoLedgerD2,
    construirBatches,
    esActorSuperadminValido,
    esBlobEscaneo,
    esElegibleWhitelist,
    esPathBlobSeguro,
    escribirEvidenciaWriteOnce,
    extraerStoragePath,
    leerManifiesto,
    parseArgsApply,
    validarConfirmacionApply,
    validarDestinoEvidenciaWriteOnce,
    validarManifiestoApply,
    validarOpcionesApply,
    verificarParidad,
    type ApplyCliOptions,
    type BatchPlan,
    type ManifestCenso,
    type WhitelistCerrada,
} from './lib/inv-purga-aprobados';

const USAGE = [
    'Uso (dry-run por defecto, 0 escrituras):',
    '  npx tsx scripts/inv-purga-aprobados.ts --manifest=<ruta> [--manifest-sha256=<hash>] [--out=<fuera-del-repo>]',
    '',
    'Apply real (SOLO con autorización literal del Director y certificación QWEN):',
    '  npx tsx scripts/inv-purga-aprobados.ts --apply --out=<fuera-del-repo> \\',
    '    --manifest=<ruta> --manifest-sha256=<hash> \\',
    '    --authorized-by=tobiasgaitan@gmail.com \\',
    '    --actor-uid=t05KiQCGQgUWFARvczn3nuXp9Qz2 \\',
    '    --actor-email=tobiasgaitan@gmail.com --ratification=§34.14.G',
].join('\n');

type Db = ReturnType<typeof initFirebaseGuarded>['db'];
type Storage = ReturnType<typeof initFirebaseGuarded>['storage'];

function texto(value: unknown): string {
    return typeof value === 'string' ? value : '';
}

function esObjeto(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function dataDeSnap(snap: {
    exists: boolean;
    data: () => unknown;
}): Record<string, unknown> | null {
    if (!snap.exists) return null;
    const data = snap.data();
    return esObjeto(data) ? data : null;
}

function sha256Hex(value: string): string {
    return createHash('sha256').update(value, 'utf8').digest('hex');
}

async function contarColeccion(db: Db, coleccion: string): Promise<number> {
    const agg = await db.collection(coleccion).count().get();
    return agg.data().count;
}

async function validarActorSuperadmin(
    db: Db,
    opciones: ApplyCliOptions
): Promise<void> {
    const porEmail = await db
        .collection(COL_SYS_ADMIN_USERS)
        .doc(opciones.actorEmail)
        .get();
    let data = dataDeSnap(porEmail);

    if (!data) {
        const porUid = await db
            .collection(COL_SYS_ADMIN_USERS)
            .doc(opciones.actorUid)
            .get();
        data = dataDeSnap(porUid);
    }
    if (!data) {
        const porCampo = await db
            .collection(COL_SYS_ADMIN_USERS)
            .where('email', '==', opciones.actorEmail)
            .limit(1)
            .get();
        if (porCampo.size > 0) {
            data = dataDeSnap(porCampo.docs[0]);
        }
    }

    if (!data) {
        throw new Error(
            `ACTOR_NO_ENCONTRADO: ${opciones.actorEmail} (${opciones.actorUid})`
        );
    }
    if (!esActorSuperadminValido(data)) {
        throw new Error(
            `ACTOR_NO_AUTORIZADO: ${opciones.actorEmail} no es superadmin activo`
        );
    }
    const emailDoc = texto(data.email).trim().toLowerCase();
    if (emailDoc && emailDoc !== opciones.actorEmail.toLowerCase()) {
        throw new Error(
            `ACTOR_EMAIL_DRIFT: doc=${emailDoc}, flag=${opciones.actorEmail}`
        );
    }
    const uidDoc = texto(data.uid).trim();
    if (uidDoc && uidDoc !== opciones.actorUid) {
        throw new Error(
            `ACTOR_UID_DRIFT: doc=${uidDoc}, flag=${opciones.actorUid}`
        );
    }
}

interface PendienteIntacto {
    id: string;
    estado: string;
    creado_en: string;
}

interface PreflightState {
    whitelist: WhitelistCerrada;
    batches: BatchPlan[];
    batchesTotal: number;
    pendientesPre: number;
    pendientesIntactos: PendienteIntacto[];
    importKeysIngestaF2: Map<string, string>;
    imagenesReferenciaPaths: Set<string>;
}

async function ejecutarPreflight(
    db: Db,
    storage: Storage,
    manifest: ManifestCenso
): Promise<PreflightState> {
    const whitelist = validarManifiestoApply(manifest);
    const bucket = storage.bucket(BUCKET_NAME);

    // 1. Pre-conteos exactos contra baseline del manifiesto.
    const [conteosCount, fotosCount, invCount, ledgerCount] =
        await Promise.all([
            contarColeccion(db, COL_CONTEOS),
            contarColeccion(db, COL_FOTOS),
            contarColeccion(db, COL_INVENTARIO),
            contarColeccion(db, COL_LEDGER),
        ]);
    const driftBaseline = verificarParidad(manifest.baseline, {
        conteos: conteosCount,
        fotos: fotosCount,
        inventario_repuestos: invCount,
        historial_auditoria_inventario: ledgerCount,
    });
    if (driftBaseline.length > 0) {
        throw new Error(
            `PREFLIGHT_BASELINE_DRIFT: ${driftBaseline.join('; ')}`
        );
    }

    const pendientesAgg = await db
        .collection(COL_CONTEOS)
        .where('estado', '==', 'pendiente_revision')
        .count()
        .get();
    const pendientesPre = pendientesAgg.data().count;

    // 2. Conteos: estado, creado_en e inventario_documento_id por docId.
    const conteosSnap = await db.collection(COL_CONTEOS).get();
    const conteosPorId = new Map<string, Record<string, unknown>>();
    for (const doc of conteosSnap.docs) {
        conteosPorId.set(doc.id, doc.data() as Record<string, unknown>);
    }
    const pendientesIntactos: PendienteIntacto[] = [];
    for (const [conteoId, data] of conteosPorId) {
        if (texto(data.estado) === 'pendiente_revision') {
            pendientesIntactos.push({
                id: conteoId,
                estado: 'pendiente_revision',
                creado_en: aISO(data.creado_en),
            });
        }
    }
    pendientesIntactos.sort((a, b) => a.id.localeCompare(b.id));
    if (pendientesIntactos.length !== pendientesPre) {
        throw new Error(
            `PREFLIGHT_PENDIENTES_COUNT_DRIFT: count=${pendientesPre} docs=${pendientesIntactos.length}`
        );
    }
    const whitelistIds = new Set(whitelist.conteoIds);
    for (const conteo of whitelist.conteos) {
        const data = conteosPorId.get(conteo.id);
        if (!data) {
            throw new Error(`PREFLIGHT_CONTEO_AUSENTE: ${conteo.id}`);
        }
        if (texto(data.estado) !== conteo.estado) {
            throw new Error(
                `PREFLIGHT_CONTEO_ESTADO_DRIFT: ${conteo.id} actual=${texto(data.estado)} manifiesto=${conteo.estado}`
            );
        }
        const creado = aFecha(data.creado_en);
        if (!creado || creado.toISOString() !== conteo.creado_en) {
            throw new Error(
                `PREFLIGHT_CONTEO_FECHA_DRIFT: ${conteo.id} actual=${aISO(data.creado_en)} manifiesto=${conteo.creado_en}`
            );
        }
        if (!esElegibleWhitelist(data.estado, data.creado_en)) {
            throw new Error(
                `PREFLIGHT_CONTEO_FUERA_WHITELIST: ${conteo.id}`
            );
        }
        const fichaId = texto(data.inventario_documento_id).trim();
        if (fichaId !== conteo.inventario_documento_id) {
            throw new Error(
                `PREFLIGHT_CONTEO_FICHA_DRIFT: ${conteo.id} actual=${fichaId} manifiesto=${conteo.inventario_documento_id}`
            );
        }
    }

    const fichasClasificadas = new Set<string>([
        ...whitelist.fichasIngestaF2.map((f) => f.id),
        ...whitelist.fichaAltaIds,
        ...whitelist.fichasConservadasIds,
    ]);
    for (const conteo of whitelist.conteos) {
        if (!fichasClasificadas.has(conteo.inventario_documento_id)) {
            throw new Error(
                `MANIFIESTO_FICHA_NO_CLASIFICADA: ${conteo.inventario_documento_id}`
            );
        }
    }
    // Ningún conteo elegible puede quedar fuera de la whitelist manifiestada.
    for (const [conteoId, data] of conteosPorId) {
        if (
            esElegibleWhitelist(data.estado, data.creado_en) &&
            !whitelistIds.has(conteoId)
        ) {
            throw new Error(
                `PREFLIGHT_CONTEO_ELEGIBLE_NO_MANIFESTADO: ${conteoId}`
            );
        }
    }
    // Fronterizas conservadas: deben existir sin drift de estado/fecha.
    for (const frontera of manifest.fronterizas_conservadas) {
        const data = conteosPorId.get(frontera.id);
        if (!data) {
            throw new Error(
                `PREFLIGHT_FRONTERIZA_AUSENTE: ${frontera.id}`
            );
        }
        const creado = aFecha(data.creado_en);
        if (
            texto(data.estado) !== frontera.estado ||
            !creado ||
            creado.toISOString() !== frontera.creado_en
        ) {
            throw new Error(
                `PREFLIGHT_FRONTERIZA_DRIFT: ${frontera.id}`
            );
        }
    }

    // 3. Fotos espejo: existencia, conteo_id y storage_path exactos; ninguna
    // foto de conteo whitelist puede quedar fuera del manifiesto.
    const fotosSnap = await db.collection(COL_FOTOS).get();
    const fotosPorId = new Map<string, Record<string, unknown>>();
    for (const doc of fotosSnap.docs) {
        fotosPorId.set(doc.id, doc.data() as Record<string, unknown>);
    }
    for (const foto of whitelist.fotos) {
        const data = fotosPorId.get(foto.doc_id);
        if (!data) {
            throw new Error(`PREFLIGHT_FOTO_AUSENTE: ${foto.doc_id}`);
        }
        if (texto(data.conteo_id).trim() !== foto.conteo_id) {
            throw new Error(
                `PREFLIGHT_FOTO_CONTEO_DRIFT: ${foto.doc_id} actual=${texto(data.conteo_id)} manifiesto=${foto.conteo_id}`
            );
        }
        if (texto(data.storage_path).trim() !== foto.storage_path) {
            throw new Error(
                `PREFLIGHT_FOTO_PATH_DRIFT: ${foto.doc_id} actual=${texto(data.storage_path)} manifiesto=${foto.storage_path}`
            );
        }
    }
    const fotoDocIds = new Set(whitelist.fotoDocIds);
    const fotoPathsNoWhitelist = new Set<string>();
    for (const [docId, data] of fotosPorId) {
        const conteoId = texto(data.conteo_id).trim();
        if (whitelistIds.has(conteoId) && !fotoDocIds.has(docId)) {
            throw new Error(
                `FOTO_NO_MANIFIESTADA: ${docId} (conteo_id=${conteoId})`
            );
        }
        if (!whitelistIds.has(conteoId)) {
            const storagePath = texto(data.storage_path).trim();
            if (storagePath) fotoPathsNoWhitelist.add(storagePath);
        }
    }

    // 4. Fichas: INGESTA_F2 protegidas con import_key; ALTA_APROBACION sin
    // import_key, solo referenciadas por whitelist y con FK externa libre.
    const importKeysIngestaF2 = new Map<string, string>();
    for (const ficha of whitelist.fichasIngestaF2) {
        const snap = await db.collection(COL_INVENTARIO).doc(ficha.id).get();
        const data = dataDeSnap(snap);
        if (!data) {
            throw new Error(`PREFLIGHT_FICHA_F2_AUSENTE: ${ficha.id}`);
        }
        const importKey = texto(data.import_key).trim();
        if (!importKey) {
            throw new Error(
                `PREFLIGHT_FICHA_F2_SIN_IMPORT_KEY: ${ficha.id}`
            );
        }
        importKeysIngestaF2.set(ficha.id, importKey);
    }
    for (const ficha of whitelist.fichasAlta) {
        const snap = await db.collection(COL_INVENTARIO).doc(ficha.id).get();
        const data = dataDeSnap(snap);
        if (!data) {
            throw new Error(`PREFLIGHT_FICHA_ALTA_AUSENTE: ${ficha.id}`);
        }
        if (texto(data.import_key).trim()) {
            throw new Error(
                `PREFLIGHT_FICHA_ALTA_CON_IMPORT_KEY: ${ficha.id}`
            );
        }
        for (const [conteoId, conteoData] of conteosPorId) {
            const fichaRef = texto(
                conteoData.inventario_documento_id
            ).trim();
            if (fichaRef === ficha.id && !whitelistIds.has(conteoId)) {
                throw new Error(
                    `PREFLIGHT_FK_CONTEOS: ${ficha.id} referenciada por ${conteoId}`
                );
            }
        }
        const audit = await db
            .collection(COL_AUDITORIA_MATCHING)
            .where('documento_id', '==', ficha.id)
            .limit(1)
            .get();
        if (audit.size > 0) {
            throw new Error(`PREFLIGHT_FK_EXTERNA: ${ficha.id}`);
        }
    }

    // 5. Blobs de imagenes_referencia (nunca purgables).
    const invSnap = await db
        .collection(COL_INVENTARIO)
        .select('imagenes_referencia')
        .get();
    const imagenesReferenciaPaths = new Set<string>();
    for (const doc of invSnap.docs) {
        const data = doc.data() as Record<string, unknown>;
        const raw = data.imagenes_referencia;
        if (!Array.isArray(raw)) continue;
        for (const item of raw) {
            if (typeof item !== 'string') continue;
            const path = extraerStoragePath(item);
            if (path) imagenesReferenciaPaths.add(path);
        }
    }

    // 6. Blobs objetivo: path seguro, existente y no excluido.
    for (const blob of whitelist.blobsObjetivo) {
        if (!esPathBlobSeguro(blob.path)) {
            throw new Error(
                `PREFLIGHT_BLOB_PATH_INVALIDO: ${blob.path}`
            );
        }
        if (esBlobEscaneo(blob.path)) {
            throw new Error(`PREFLIGHT_BLOB_ESCANEO: ${blob.path}`);
        }
        if (imagenesReferenciaPaths.has(blob.path)) {
            throw new Error(
                `PREFLIGHT_BLOB_REFERENCIA: ${blob.path}`
            );
        }
        if (fotoPathsNoWhitelist.has(blob.path)) {
            throw new Error(
                `PREFLIGHT_BLOB_FOTO_NO_WHITELIST: ${blob.path}`
            );
        }
        const [existe] = await bucket.file(blob.path).exists();
        if (!existe) {
            throw new Error(`PREFLIGHT_BLOB_AUSENTE: ${blob.path}`);
        }
    }

    // 7. Batches y cobertura exacta de targets.
    const batches = construirBatches(whitelist);
    const conteosCubiertos = batches.flatMap((b) =>
        b.conteos.map((c) => c.id)
    );
    const fotosCubiertas = batches.flatMap((b) =>
        b.fotos.map((f) => f.doc_id)
    );
    const fichasCubiertas = batches.flatMap((b) =>
        b.fichas.map((f) => f.id)
    );
    const blobsCubiertos = batches.flatMap((b) =>
        b.blobs.map((x) => x.path)
    );
    if (
        conteosCubiertos.length !== whitelist.conteos.length ||
        new Set(conteosCubiertos).size !== whitelist.conteos.length
    ) {
        throw new Error('PREFLIGHT_BATCH_COBERTURA_CONTEO');
    }
    if (
        fotosCubiertas.length !== whitelist.fotos.length ||
        new Set(fotosCubiertas).size !== whitelist.fotos.length
    ) {
        throw new Error('PREFLIGHT_BATCH_COBERTURA_FOTOS');
    }
    if (
        fichasCubiertas.length !== whitelist.fichaAltaIds.length ||
        new Set(fichasCubiertas).size !== whitelist.fichaAltaIds.length
    ) {
        throw new Error('PREFLIGHT_BATCH_COBERTURA_FICHAS');
    }
    if (
        blobsCubiertos.length !== whitelist.blobsObjetivo.length ||
        new Set(blobsCubiertos).size !== whitelist.blobsObjetivo.length
    ) {
        throw new Error('PREFLIGHT_BATCH_COBERTURA_BLOBS');
    }
    for (const batch of batches) {
        const escrituras =
            batch.conteos.length +
            batch.fotos.length +
            batch.fichas.length +
            1;
        if (batch.conteos.length > 100 || escrituras > 450) {
            throw new Error(
                `PREFLIGHT_BATCH_EXCEDE_LIMITE: batch=${batch.numero} conteos=${batch.conteos.length} escrituras=${escrituras}`
            );
        }
    }

    return {
        whitelist,
        batches,
        batchesTotal: batches.length,
        pendientesPre,
        pendientesIntactos,
        importKeysIngestaF2,
        imagenesReferenciaPaths,
    };
}

interface ApplyResultado {
    ok: boolean;
    ejecutado_en: string;
    manifest_sha256: string;
    batches_total: number;
    ledger_creados: string[];
    pre: ManifestCenso['baseline'];
    esperado_post: ReturnType<typeof calcularParidadEsperada>;
    observado_post: ReturnType<typeof calcularParidadEsperada>;
    pendientes_pre: number;
    pendientes_post: number;
    blobs_eliminados: string[];
    errores: string[];
}

async function ejecutarApply(
    db: Db,
    storage: Storage,
    preflight: PreflightState,
    manifest: ManifestCenso,
    manifestSha256: string,
    opciones: ApplyCliOptions
): Promise<ApplyResultado> {
    const bucket = storage.bucket(BUCKET_NAME);
    const ledgerCreados: string[] = [];

    for (const batch of preflight.batches) {
        const ledgerId = await db.runTransaction(async (tx) => {
            const refsConteo = batch.conteos.map((c) =>
                db.collection(COL_CONTEOS).doc(c.id)
            );
            const refsFoto = batch.fotos.map((f) =>
                db.collection(COL_FOTOS).doc(f.doc_id)
            );
            const refsFicha = batch.fichas.map((f) =>
                db.collection(COL_INVENTARIO).doc(f.id)
            );
            const allRefs = [...refsConteo, ...refsFoto, ...refsFicha];

            if (allRefs.length > 0) {
                const snaps = await tx.getAll(...allRefs);
                let idx = 0;
                for (let i = 0; i < batch.conteos.length; i += 1, idx += 1) {
                    const conteo = batch.conteos[i];
                    const snap = snaps[idx];
                    const data = dataDeSnap(snap);
                    if (!data) {
                        throw new Error(
                            `APPLY_TX_DRIFT_CONTEO_AUSENTE: ${conteo.id}`
                        );
                    }
                    const creado = aFecha(data.creado_en);
                    if (
                        texto(data.estado) !== conteo.estado ||
                        !creado ||
                        creado.toISOString() !== conteo.creado_en ||
                        texto(data.inventario_documento_id).trim() !==
                            conteo.inventario_documento_id
                    ) {
                        throw new Error(
                            `APPLY_TX_DRIFT_CONTEO: ${conteo.id}`
                        );
                    }
                }
                for (let i = 0; i < batch.fotos.length; i += 1, idx += 1) {
                    const foto = batch.fotos[i];
                    const snap = snaps[idx];
                    const data = dataDeSnap(snap);
                    if (
                        !data ||
                        texto(data.conteo_id).trim() !== foto.conteo_id ||
                        texto(data.storage_path).trim() !== foto.storage_path
                    ) {
                        throw new Error(
                            `APPLY_TX_DRIFT_FOTO: ${foto.doc_id}`
                        );
                    }
                }
                for (let i = 0; i < batch.fichas.length; i += 1, idx += 1) {
                    const ficha = batch.fichas[i];
                    const snap = snaps[idx];
                    const data = dataDeSnap(snap);
                    if (!data || texto(data.import_key).trim()) {
                        throw new Error(
                            `APPLY_TX_DRIFT_FICHA: ${ficha.id}`
                        );
                    }
                }
            }

            for (const ref of refsConteo) tx.delete(ref);
            for (const ref of refsFoto) tx.delete(ref);
            for (const ref of refsFicha) tx.delete(ref);

            const ledgerRef = db.collection(COL_LEDGER).doc();
            tx.create(
                ledgerRef,
                construirAsientoLedgerD2({
                    batch,
                    batchesTotal: preflight.batchesTotal,
                    manifestSha256,
                    authorizedBy: opciones.authorizedBy,
                    actorUid: opciones.actorUid,
                    actorEmail: opciones.actorEmail,
                    ahora: new Date(),
                })
            );
            return ledgerRef.id;
        });
        ledgerCreados.push(ledgerId);
    }

    const blobsEliminados: string[] = [];
    const errores: string[] = [];
    for (const blob of preflight.whitelist.blobsObjetivo) {
        try {
            await bucket.file(blob.path).delete();
            blobsEliminados.push(blob.path);
        } catch (error) {
            errores.push(
                `BLOB_DELETE_ERROR: ${blob.path}: ${
                    error instanceof Error ? error.message : String(error)
                }`
            );
        }
    }

    const [conteosPost, fotosPost, invPost, ledgerPost] = await Promise.all([
        contarColeccion(db, COL_CONTEOS),
        contarColeccion(db, COL_FOTOS),
        contarColeccion(db, COL_INVENTARIO),
        contarColeccion(db, COL_LEDGER),
    ]);
    const observadoPost = {
        conteos: conteosPost,
        fotos: fotosPost,
        inventario_repuestos: invPost,
        historial_auditoria_inventario: ledgerPost,
    };
    const esperadoPost = calcularParidadEsperada(
        manifest,
        preflight.batchesTotal
    );
    for (const errorParidad of verificarParidad(
        esperadoPost,
        observadoPost
    )) {
        errores.push(`PARIDAD: ${errorParidad}`);
    }

    const pendientesAgg = await db
        .collection(COL_CONTEOS)
        .where('estado', '==', 'pendiente_revision')
        .count()
        .get();
    const pendientesPost = pendientesAgg.data().count;
    if (pendientesPost !== preflight.pendientesPre) {
        errores.push(
            `PENDIENTES_DRIFT: pre=${preflight.pendientesPre} post=${pendientesPost}`
        );
    }
    for (const pendiente of preflight.pendientesIntactos) {
        const snap = await db
            .collection(COL_CONTEOS)
            .doc(pendiente.id)
            .get();
        const data = dataDeSnap(snap);
        if (
            !data ||
            texto(data.estado) !== pendiente.estado ||
            aISO(data.creado_en) !== pendiente.creado_en
        ) {
            errores.push(`PENDIENTE_NO_INTACTO: ${pendiente.id}`);
        }
    }

    for (const ficha of preflight.whitelist.fichasIngestaF2) {
        const snap = await db.collection(COL_INVENTARIO).doc(ficha.id).get();
        const data = dataDeSnap(snap);
        const esperadoKey =
            preflight.importKeysIngestaF2.get(ficha.id) ?? '';
        if (
            !data ||
            texto(data.import_key).trim() !== esperadoKey ||
            !esperadoKey
        ) {
            errores.push(`INGESTA_F2_DRIFT: ${ficha.id}`);
        }
    }
    for (const fichaId of preflight.whitelist.fichaAltaIds) {
        const snap = await db
            .collection(COL_INVENTARIO)
            .doc(fichaId)
            .get();
        if (snap.exists) {
            errores.push(`ALTA_APROBACION_PERSISTE: ${fichaId}`);
        }
    }
    for (const blob of preflight.whitelist.blobsObjetivo) {
        const [existe] = await bucket.file(blob.path).exists();
        if (existe) {
            errores.push(`BLOB_PERSISTE: ${blob.path}`);
        }
    }
    for (const ledgerId of ledgerCreados) {
        const snap = await db.collection(COL_LEDGER).doc(ledgerId).get();
        const data = dataDeSnap(snap);
        if (!data) {
            errores.push(`LEDGER_AUSENTE: ${ledgerId}`);
            continue;
        }
        const datosNuevos = esObjeto(data.datos_nuevos)
            ? data.datos_nuevos
            : {};
        if (
            texto(data.operacion) !== 'CREATE' ||
            texto(data.documento_id) !== LOTE_ID ||
            texto(datosNuevos.manifiesto_sha256) !== manifestSha256
        ) {
            errores.push(`LEDGER_INVALIDO: ${ledgerId}`);
        }
    }
    for (const frontera of manifest.fronterizas_conservadas) {
        const snap = await db
            .collection(COL_CONTEOS)
            .doc(frontera.id)
            .get();
        const data = dataDeSnap(snap);
        if (
            !data ||
            texto(data.estado) !== frontera.estado ||
            aISO(data.creado_en) !== frontera.creado_en
        ) {
            errores.push(`FRONTERIZA_PERDIDA: ${frontera.id}`);
        }
    }

    return {
        ok: errores.length === 0,
        ejecutado_en: new Date().toISOString(),
        manifest_sha256: manifestSha256,
        batches_total: preflight.batchesTotal,
        ledger_creados: ledgerCreados,
        pre: manifest.baseline,
        esperado_post: esperadoPost,
        observado_post: observadoPost,
        pendientes_pre: preflight.pendientesPre,
        pendientes_post: pendientesPost,
        blobs_eliminados: blobsEliminados,
        errores,
    };
}

function imprimirPlan(
    manifest: ManifestCenso,
    manifestSha256: string,
    preflight: PreflightState,
    opciones: ApplyCliOptions
): void {
    const esperadoPost = calcularParidadEsperada(
        manifest,
        preflight.batchesTotal
    );
    console.log(`${TICKET} P3 ${opciones.apply ? 'apply' : 'dry-run'}`);
    console.log(`manifest_sha256=${manifestSha256}`);
    console.log(`conteos_pre=${manifest.baseline.conteos}`);
    console.log(`fotos_pre=${manifest.baseline.fotos}`);
    console.log(
        `inventario_pre=${manifest.baseline.inventario_repuestos}`
    );
    console.log(
        `ledger_pre=${manifest.baseline.historial_auditoria_inventario}`
    );
    console.log(
        `whitelist_conteos=${preflight.whitelist.conteos.length}`
    );
    console.log(`fotos_espejo=${preflight.whitelist.fotos.length}`);
    console.log(
        `fichas_alta_aprobacion=${preflight.whitelist.fichaAltaIds.length}`
    );
    console.log(
        `fichas_ingesta_f2_protegidas=${preflight.whitelist.fichasIngestaF2.length}`
    );
    console.log(
        `blobs_objetivo=${preflight.whitelist.blobsObjetivo.length}`
    );
    console.log(`batches_total=${preflight.batchesTotal}`);
    console.log(`conteos_post_esperado=${esperadoPost.conteos}`);
    console.log(`fotos_post_esperado=${esperadoPost.fotos}`);
    console.log(
        `inventario_post_esperado=${esperadoPost.inventario_repuestos}`
    );
    console.log(
        `ledger_post_esperado=${esperadoPost.historial_auditoria_inventario}`
    );
    if (!opciones.apply) {
        console.log('FIRESTORE_WRITES=0');
        console.log('STORAGE_WRITES=0');
        console.log('DELETIONS=0');
    }
}

function generarReporteApply(
    manifest: ManifestCenso,
    manifestSha256: string,
    preflight: PreflightState,
    opciones: ApplyCliOptions,
    resultado: ApplyResultado
): string {
    const lineas: string[] = [];
    lineas.push('# Apply purga aprobados pre-2026-12-04');
    lineas.push('');
    lineas.push(`- Ticket: ${TICKET}`);
    lineas.push(`- Fase: P3_APPLY`);
    lineas.push(`- Ejecutado: ${resultado.ejecutado_en}`);
    lineas.push(`- Manifest SHA-256: ${manifestSha256}`);
    lineas.push(`- Autorizado por: ${opciones.authorizedBy}`);
    lineas.push(`- Actor UID: ${opciones.actorUid}`);
    lineas.push(`- Actor email: ${opciones.actorEmail}`);
    lineas.push(`- Ratificación: ${opciones.ratification}`);
    lineas.push(`- Paridad OK: ${resultado.ok}`);
    lineas.push(`- Batches: ${resultado.batches_total}`);
    lineas.push('');
    lineas.push('## Whitelist purgada (docId por docId)');
    lineas.push('');
    lineas.push('| docId | estado | creado_en | inventario_documento_id |');
    lineas.push('| --- | --- | --- | --- |');
    for (const conteo of preflight.whitelist.conteos) {
        lineas.push(
            `| ${conteo.id} | ${conteo.estado} | ${conteo.creado_en} | ${conteo.inventario_documento_id} |`
        );
    }
    lineas.push('');
    lineas.push('## Fotos espejo eliminadas');
    lineas.push('');
    lineas.push('| doc_id | conteo_id | storage_path |');
    lineas.push('| --- | --- | --- |');
    for (const foto of preflight.whitelist.fotos) {
        lineas.push(
            `| ${foto.doc_id} | ${foto.conteo_id} | ${foto.storage_path} |`
        );
    }
    lineas.push('');
    lineas.push('## Fichas ALTA_APROBACION eliminadas');
    lineas.push('');
    lineas.push('| docId | referenciada_por |');
    lineas.push('| --- | --- |');
    for (const ficha of preflight.whitelist.fichasAlta) {
        lineas.push(
            `| ${ficha.id} | ${ficha.referenciada_por.join(', ')} |`
        );
    }
    lineas.push('');
    lineas.push('## Fichas INGESTA_F2 protegidas (intactas)');
    lineas.push('');
    lineas.push('| docId | import_key_presente |');
    lineas.push('| --- | --- |');
    for (const ficha of preflight.whitelist.fichasIngestaF2) {
        lineas.push(
            `| ${ficha.id} | ${String(ficha.import_key_presente)} |`
        );
    }
    lineas.push('');
    lineas.push('## Blobs objetivo eliminados');
    lineas.push('');
    lineas.push('| path | motivo |');
    lineas.push('| --- | --- |');
    for (const blob of preflight.whitelist.blobsObjetivo) {
        lineas.push(`| ${blob.path} | ${blob.motivo} |`);
    }
    lineas.push('');
    lineas.push('## Asientos ledger CREATE creados');
    lineas.push('');
    for (const ledgerId of resultado.ledger_creados) {
        lineas.push(`- ${ledgerId}`);
    }
    lineas.push('');
    lineas.push('## Paridad');
    lineas.push('');
    lineas.push('| colección | pre | esperado_post | observado_post |');
    lineas.push('| --- | --- | --- | --- |');
    lineas.push(
        `| conteos_pendientes_repuestos | ${resultado.pre.conteos} | ${resultado.esperado_post.conteos} | ${resultado.observado_post.conteos} |`
    );
    lineas.push(
        `| fotos_inventario | ${resultado.pre.fotos} | ${resultado.esperado_post.fotos} | ${resultado.observado_post.fotos} |`
    );
    lineas.push(
        `| inventario_repuestos | ${resultado.pre.inventario_repuestos} | ${resultado.esperado_post.inventario_repuestos} | ${resultado.observado_post.inventario_repuestos} |`
    );
    lineas.push(
        `| historial_auditoria_inventario | ${resultado.pre.historial_auditoria_inventario} | ${resultado.esperado_post.historial_auditoria_inventario} | ${resultado.observado_post.historial_auditoria_inventario} |`
    );
    lineas.push('');
    lineas.push(
        `- pendientes_revision: pre=${resultado.pendientes_pre} post=${resultado.pendientes_post}`
    );
    lineas.push(
        `- fronterizas conservadas verificadas: ${manifest.fronterizas_conservadas.length}`
    );
    lineas.push('');
    lineas.push('## Errores');
    lineas.push('');
    if (resultado.errores.length === 0) {
        lineas.push('- ninguno');
    } else {
        for (const error of resultado.errores) {
            lineas.push(`- ${error}`);
        }
    }
    return `${lineas.join('\n')}\n`;
}

async function main(): Promise<void> {
    const opciones = parseArgsApply(process.argv.slice(2));
    if (opciones.help) {
        console.log(USAGE);
        return;
    }
    validarOpcionesApply(opciones);

    if (opciones.outDir) {
        // Falla temprano si --out está dentro del repo.
        assertOutDirOutsideRepo(opciones.outDir);
        if (opciones.apply) {
            // La evidencia write-once debe poder emitirse antes de mutar nada.
            validarDestinoEvidenciaWriteOnce(opciones.outDir, [
                'apply-report.md',
                'apply-result.json',
                'apply-result.sha256',
            ]);
        }
    }

    const manifestLeido = leerManifiesto(
        opciones.manifestPath,
        opciones.manifestSha256 ? opciones.manifestSha256 : null
    );
    const manifest = manifestLeido.manifest as ManifestCenso;
    validarManifiestoApply(manifest);

    const { db, storage } = initFirebaseGuarded({
        outDir: opciones.outDir || '(dry-run)',
        projectId: PROJECT_ID,
    });

    if (opciones.apply) {
        await validarActorSuperadmin(db, opciones);
    }

    const preflight = await ejecutarPreflight(db, storage, manifest);
    imprimirPlan(
        manifest,
        manifestLeido.manifestSha256,
        preflight,
        opciones
    );

    if (!opciones.apply) {
        if (opciones.outDir) {
            const esperadoPost = calcularParidadEsperada(
                manifest,
                preflight.batchesTotal
            );
            const plan = {
                ticket: TICKET,
                fase: 'P3_DRY_RUN',
                proyecto: PROJECT_ID,
                manifest_sha256: manifestLeido.manifestSha256,
                baseline: manifest.baseline,
                esperado_post: esperadoPost,
                batches_total: preflight.batchesTotal,
                conteos: preflight.whitelist.conteos.map((c) => c.id),
                fotos: preflight.whitelist.fotos.map((f) => f.doc_id),
                fichas_alta_aprobacion: preflight.whitelist.fichaAltaIds,
                fichas_ingesta_f2: preflight.whitelist.fichasIngestaF2.map(
                    (f) => f.id
                ),
                blobs_objetivo: preflight.whitelist.blobsObjetivo.map(
                    (b) => b.path
                ),
                flags: {
                    FIRESTORE_WRITES: 0,
                    STORAGE_WRITES: 0,
                    DELETIONS: 0,
                },
            };
            const planTexto = `${JSON.stringify(plan, null, 2)}\n`;
            const planSha = sha256Hex(planTexto);
            const reporteLineas = [
                '# Dry-run purga aprobados pre-2026-12-04',
                '',
                `- Ticket: ${TICKET}`,
                `- Manifest SHA-256: ${manifestLeido.manifestSha256}`,
                `- Whitelist conteos: ${preflight.whitelist.conteos.length}`,
                `- Fotos espejo: ${preflight.whitelist.fotos.length}`,
                `- Fichas ALTA_APROBACION: ${preflight.whitelist.fichaAltaIds.length}`,
                `- Fichas INGESTA_F2 protegidas: ${preflight.whitelist.fichasIngestaF2.length}`,
                `- Blobs objetivo: ${preflight.whitelist.blobsObjetivo.length}`,
                `- Batches: ${preflight.batchesTotal}`,
                `- FIRESTORE_WRITES=0`,
                `- STORAGE_WRITES=0`,
                `- DELETIONS=0`,
                '',
            ].join('\n');
            const evidencia = escribirEvidenciaWriteOnce(opciones.outDir, [
                { nombre: 'dry-run-report.md', contenido: reporteLineas },
                { nombre: 'dry-run-plan.json', contenido: planTexto },
                {
                    nombre: 'dry-run-plan.sha256',
                    contenido: `${planSha}  dry-run-plan.json\n`,
                },
            ]);
            console.log(`dry_run_evidencia=${evidencia.outDir}`);
        }
        return;
    }

    if (!process.stdin.isTTY) {
        validarConfirmacionApply('', false);
    }
    const mensaje =
        `Se eliminarán ${preflight.whitelist.conteos.length} conteos, ` +
        `${preflight.whitelist.fotos.length} fotos, ` +
        `${preflight.whitelist.fichaAltaIds.length} fichas ALTA_APROBACION y ` +
        `${preflight.whitelist.blobsObjetivo.length} blobs; ` +
        `${preflight.whitelist.fichasIngestaF2.length} fichas INGESTA_F2 quedan protegidas. ` +
        `Manifiesto: ${manifestLeido.manifestSha256}`;
    const respuesta = await requireConfirmation(mensaje, APPLY_PHRASE);
    validarConfirmacionApply(respuesta ? APPLY_PHRASE : '', true);

    const resultado = await ejecutarApply(
        db,
        storage,
        preflight,
        manifest,
        manifestLeido.manifestSha256,
        opciones
    );
    const reporte = generarReporteApply(
        manifest,
        manifestLeido.manifestSha256,
        preflight,
        opciones,
        resultado
    );
    const resultTexto = `${JSON.stringify(resultado, null, 2)}\n`;
    const resultSha = sha256Hex(resultTexto);
    const evidencia = escribirEvidenciaWriteOnce(opciones.outDir, [
        { nombre: 'apply-report.md', contenido: reporte },
        { nombre: 'apply-result.json', contenido: resultTexto },
        {
            nombre: 'apply-result.sha256',
            contenido: `${resultSha}  apply-result.json\n`,
        },
    ]);

    console.log(`apply_ok=${resultado.ok}`);
    console.log(`conteos_post=${resultado.observado_post.conteos}`);
    console.log(`fotos_post=${resultado.observado_post.fotos}`);
    console.log(
        `inventario_post=${resultado.observado_post.inventario_repuestos}`
    );
    console.log(
        `ledger_post=${resultado.observado_post.historial_auditoria_inventario}`
    );
    console.log(`ledger_creados=${resultado.ledger_creados.length}`);
    console.log(`blobs_eliminados=${resultado.blobs_eliminados.length}`);
    console.log(`errores=${resultado.errores.length}`);
    console.log(`apply_evidencia=${evidencia.outDir}`);
    if (!resultado.ok) {
        for (const error of resultado.errores) {
            console.error(`ERROR: ${error}`);
        }
        process.exitCode = 1;
    }
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
});
