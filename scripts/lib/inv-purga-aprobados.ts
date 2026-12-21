/**
 * QWEN-WEB-20261222-001 — P2/P3: lógica compartida de censo y purga de
 * conteos aprobados/rechazados pre-2026-12-04 (America/Bogota).
 *
 * Reglas duras:
 * - Whitelist cerrada: estado ∈ {aprobado, rechazado} AND
 *   creado_en < 2026-12-04T00:00:00-05:00 (2026-12-04T05:00:00.000Z).
 * - P2 escribe evidencia write-once (wx + 0444) fuera del repo.
 * - P3 solo acepta targets del manifiesto, sin patrones/glob/regex.
 * - Blobs `escaneo-*.jpg` y de `imagenes_referencia` nunca se purgan.
 */

import { createHash } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { assertOutDirOutsideRepo } from './forensic-utils';

export const TICKET = 'QWEN-WEB-20261222-001';
export const PROJECT_ID = 'tiendalasmotos';
export const BUCKET_NAME = 'tiendalasmotos.appspot.com';
export const COL_CONTEOS = 'conteos_pendientes_repuestos';
export const COL_FOTOS = 'fotos_inventario';
export const COL_INVENTARIO = 'inventario_repuestos';
export const COL_LEDGER = 'historial_auditoria_inventario';
export const COL_SYS_ADMIN_USERS = 'sys_admin_users';
export const COL_AUDITORIA_MATCHING = 'auditoria_matching_visual';

export const CUTOFF_BOGOTA = '2026-12-04T00:00:00-05:00';
export const CUTOFF_ISO = '2026-12-04T05:00:00.000Z';
export const CUTOFF_MS = Date.parse(CUTOFF_ISO);
export const FRONTERA_FIN_ISO = '2026-12-05T05:00:00.000Z';
export const FRONTERA_FIN_MS = Date.parse(FRONTERA_FIN_ISO);

export const PREFIX_BLOBS = 'inventario_repuestos/';
export const ORPHAN_BLOB_DOCID = 'ae4b9d81-fe11-4817-93e7-8f0daa494b82';
export const ORPHAN_BLOB_BASENAME = `${ORPHAN_BLOB_DOCID}.png`;

export const LOTE_ID = 'LOTE-PURGA-APROBADOS-PRE-2026-12-04';
export const SUPERSEDE = 'OBS-PROD-UAT-T03-RESIDUALES';
export const RATIFICATION = '§34.14.G';
export const AUTHORIZED_BY = 'tobiasgaitan@gmail.com';
export const ACTOR_UID = 't05KiQCGQgUWFARvczn3nuXp9Qz2';
export const ACTOR_EMAIL = 'tobiasgaitan@gmail.com';
export const APPLY_PHRASE = 'PURGAR APROBADOS PRE-2026-12-04 IRREVERSIBLE';

export const BASELINE_ESPERADO = {
    conteos: 51,
    fotos: 51,
    inventario_repuestos: 21257,
    historial_auditoria_inventario: 21288,
} as const;

export const MAX_CONTEOS_POR_BATCH = 100;
export const MAX_ESCRITURAS_POR_BATCH = 450;

const ESTADOS_WHITELIST = ['aprobado', 'rechazado'] as const;

export interface ManifestConteo {
    id: string;
    estado: 'aprobado' | 'rechazado';
    creado_en: string;
    inventario_documento_id: string;
    referencia_confirmada: string;
    asesor_email: string;
    foto_url: string;
}

export interface ManifestFoto {
    doc_id: string;
    conteo_id: string;
    storage_path: string;
    foto_url: string;
}

export interface ManifestFicha {
    id: string;
    veredicto: 'INGESTA_F2' | 'ALTA_APROBACION';
    protegida: boolean;
    purgable: boolean;
    import_key_presente: boolean;
    referenciada_por: string[];
    motivo: string;
}

export interface ManifestFichaConservada {
    id: string;
    motivo: string;
}

export interface ManifestBlobObjetivo {
    path: string;
    motivo: 'FOTO_WHITELIST' | 'HUERFANO_DOCID' | 'HUERFANO_AE4B9D81';
    bytes: number | null;
}

export interface ManifestBlobConservado {
    path: string;
    motivo: 'ESCANEO' | 'IMAGEN_REFERENCIA' | 'FOTO_NO_WHITELIST' | 'NO_OBJETIVO';
    bytes: number | null;
}

export interface ManifestFronteriza {
    id: string;
    estado: string;
    creado_en: string;
}

export interface ManifestCounts {
    conteos: number;
    fotos: number;
    fichas_ingesta_f2: number;
    fichas_alta_aprobacion: number;
    fichas_conservadas: number;
    blobs_objetivo: number;
    blobs_conservados: number;
    fronterizas_conservadas: number;
}

export interface ManifestCenso {
    ticket: string;
    fase: 'P2_CENSO';
    proyecto: string;
    generado_en: string;
    cutoff: string;
    cutoff_bogota: string;
    baseline: {
        conteos: number;
        fotos: number;
        inventario_repuestos: number;
        historial_auditoria_inventario: number;
    };
    conteos: ManifestConteo[];
    fotos: ManifestFoto[];
    fichas_ingesta_f2: ManifestFicha[];
    fichas_alta_aprobacion: ManifestFicha[];
    fichas_conservadas: ManifestFichaConservada[];
    blobs_objetivo: ManifestBlobObjetivo[];
    blobs_conservados: ManifestBlobConservado[];
    fronterizas_conservadas: ManifestFronteriza[];
    counts: ManifestCounts;
    flags: {
        FIRESTORE_WRITES: 0;
        STORAGE_WRITES: 0;
        DELETIONS: 0;
    };
}

export interface ConteoInput {
    id: string;
    data: Record<string, unknown>;
}

export interface FotoInput {
    id: string;
    data: Record<string, unknown>;
}

export interface InventarioInput {
    id: string;
    data: Record<string, unknown>;
}

export interface BlobInput {
    path: string;
    bytes?: number | null;
}

export interface CensoInput {
    conteos: ConteoInput[];
    fotos: FotoInput[];
    inventario: InventarioInput[];
    blobs: BlobInput[];
    ledgerCount: number;
    fkExternasBloqueadas?: string[];
    generadoEn?: string;
}

export interface WhitelistCerrada {
    manifest: ManifestCenso;
    conteos: ManifestConteo[];
    conteoIds: string[];
    fotos: ManifestFoto[];
    fotoDocIds: string[];
    fichasAlta: ManifestFicha[];
    fichaAltaIds: string[];
    fichasIngestaF2: ManifestFicha[];
    fichasConservadasIds: string[];
    blobsObjetivo: ManifestBlobObjetivo[];
    blobPaths: string[];
    blobsConservados: ManifestBlobConservado[];
}

export interface BatchPlan {
    numero: number;
    conteos: ManifestConteo[];
    fotos: ManifestFoto[];
    fichas: ManifestFicha[];
    blobs: ManifestBlobObjetivo[];
}

function texto(value: unknown): string {
    return typeof value === 'string' ? value : '';
}

function esObjeto(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sha256Hex(value: string): string {
    return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function sha256Archivo(ruta: string): string {
    return sha256Hex(readFileSync(ruta, 'utf8'));
}

/** Convierte Date / Firestore Timestamp / ISO a Date válida o null. */
export function aFecha(value: unknown): Date | null {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value;
    }
    if (typeof value === 'object') {
        const candidato = value as { toDate?: unknown };
        if (typeof candidato.toDate === 'function') {
            try {
                const fecha = (candidato.toDate as () => Date).call(candidato);
                return Number.isNaN(fecha.getTime()) ? null : fecha;
            } catch (error) {
                console.error('[inv-purga] aFecha falló:', error);
                return null;
            }
        }
    }
    if (typeof value === 'string' || typeof value === 'number') {
        const fecha = new Date(value);
        return Number.isNaN(fecha.getTime()) ? null : fecha;
    }
    return null;
}

export function aISO(value: unknown): string {
    const fecha = aFecha(value);
    return fecha ? fecha.toISOString() : '';
}

export function esEstadoWhitelist(estado: unknown): boolean {
    return estado === 'aprobado' || estado === 'rechazado';
}

export function esElegibleWhitelist(
    estado: unknown,
    creadoEn: unknown
): boolean {
    if (!esEstadoWhitelist(estado)) return false;
    const fecha = aFecha(creadoEn);
    if (!fecha) return false;
    return fecha.getTime() < CUTOFF_MS;
}

/** Fronterizas: conteos del día calendario 2026-12-04 en America/Bogota. */
export function esFronteriza(creadoEn: unknown): boolean {
    const fecha = aFecha(creadoEn);
    if (!fecha) return false;
    const ms = fecha.getTime();
    return ms >= CUTOFF_MS && ms < FRONTERA_FIN_MS;
}

/** Extrae el storage_path de una URL canónica de Firebase Storage. */
export function extraerStoragePath(fotoUrl: string): string | null {
    try {
        const url = new URL(fotoUrl);
        if (url.host !== 'firebasestorage.googleapis.com') return null;
        const marcador = '/o/';
        const indice = url.pathname.indexOf(marcador);
        if (indice < 0) return null;
        const encoded = url.pathname.slice(indice + marcador.length);
        if (!encoded) return null;
        return decodeURIComponent(encoded);
    } catch (error) {
        console.error('[inv-purga] extraerStoragePath falló:', error);
        return null;
    }
}

function basename(path: string): string {
    const indice = path.lastIndexOf('/');
    return indice >= 0 ? path.slice(indice + 1) : path;
}

function stem(path: string): string {
    const name = basename(path);
    const punto = name.lastIndexOf('.');
    return punto > 0 ? name.slice(0, punto) : name;
}

export function esPathBlobSeguro(path: string): boolean {
    if (typeof path !== 'string' || !path) return false;
    if (!path.startsWith(PREFIX_BLOBS)) return false;
    if (path.includes('..') || path.includes('\\') || path.includes('//')) {
        return false;
    }
    if (/[*?[\]{}]/.test(path)) return false;
    if (path.endsWith('/')) return false;
    const resto = path.slice(PREFIX_BLOBS.length);
    if (!resto) return false;
    return true;
}

export function esIdDocSeguro(id: string): boolean {
    if (typeof id !== 'string' || !id.trim()) return false;
    if (id.includes('/') || id.includes('\\') || id.includes('..')) return false;
    if (/[*?[\]{}\s]/.test(id)) return false;
    return true;
}

export function esBlobEscaneo(path: string): boolean {
    return /^escaneo-.*\.jpg$/i.test(basename(path));
}

function ordenarStrings(values: string[]): string[] {
    return [...values].sort((a, b) => a.localeCompare(b));
}

/**
 * Construye el censo completo (P2). Función pura: sin SDK ni IO.
 */
export function construirCenso(input: CensoInput): ManifestCenso {
    const fkBloqueadas = new Set(input.fkExternasBloqueadas ?? []);
    const inventarioPorId = new Map<string, Record<string, unknown>>();
    for (const doc of input.inventario) {
        inventarioPorId.set(doc.id, doc.data);
    }

    const refsPorFicha = new Map<string, string[]>();
    const conteosNorm: Array<{
        id: string;
        estado: string;
        creadoEn: string;
        fechaMs: number | null;
        fichaId: string;
        data: Record<string, unknown>;
    }> = [];

    for (const doc of input.conteos) {
        const data = doc.data;
        const estado = texto(data.estado);
        const creado = aFecha(data.creado_en);
        const fichaId = texto(data.inventario_documento_id).trim();
        if (fichaId) {
            const actuales = refsPorFicha.get(fichaId) ?? [];
            actuales.push(doc.id);
            refsPorFicha.set(fichaId, actuales);
        }
        conteosNorm.push({
            id: doc.id,
            estado,
            creadoEn: creado ? creado.toISOString() : '',
            fechaMs: creado ? creado.getTime() : null,
            fichaId,
            data,
        });
    }

    const whitelist = conteosNorm
        .filter((c) => esElegibleWhitelist(c.estado, c.creadoEn))
        .sort((a, b) => {
            const cmp = (a.fechaMs ?? 0) - (b.fechaMs ?? 0);
            return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
        });

    const whitelistIds = new Set(whitelist.map((c) => c.id));
    const fronterizas = conteosNorm
        .filter(
            (c) => !whitelistIds.has(c.id) && esFronteriza(c.creadoEn)
        )
        .sort((a, b) => {
            const cmp = (a.fechaMs ?? 0) - (b.fechaMs ?? 0);
            return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
        });

    const manifestConteos: ManifestConteo[] = whitelist.map((c) => ({
        id: c.id,
        estado: c.estado === 'rechazado' ? 'rechazado' : 'aprobado',
        creado_en: c.creadoEn,
        inventario_documento_id: c.fichaId,
        referencia_confirmada: texto(c.data.referencia_confirmada),
        asesor_email: texto(c.data.asesor_email),
        foto_url: texto(c.data.foto_url),
    }));

    const fotosSeleccionadas: ManifestFoto[] = [];
    const fotosNoWhitelistPaths = new Set<string>();
    for (const foto of input.fotos) {
        const conteoId = texto(foto.data.conteo_id).trim();
        const storagePath = texto(foto.data.storage_path).trim();
        if (whitelistIds.has(conteoId)) {
            if (!esPathBlobSeguro(storagePath)) {
                throw new Error(
                    `FOTO_STORAGE_PATH_INVALIDO: ${foto.id} (${storagePath})`
                );
            }
            fotosSeleccionadas.push({
                doc_id: foto.id,
                conteo_id: conteoId,
                storage_path: storagePath,
                foto_url: texto(foto.data.foto_url),
            });
        } else if (storagePath) {
            fotosNoWhitelistPaths.add(storagePath);
        }
    }
    fotosSeleccionadas.sort((a, b) => a.doc_id.localeCompare(b.doc_id));

    const imagenesReferenciaPaths = new Set<string>();
    for (const doc of input.inventario) {
        const raw = doc.data.imagenes_referencia;
        if (!Array.isArray(raw)) continue;
        for (const item of raw) {
            if (typeof item !== 'string') continue;
            const path = extraerStoragePath(item);
            if (path) imagenesReferenciaPaths.add(path);
        }
    }

    const fichasIngestaF2: ManifestFicha[] = [];
    const fichasAltaAprobacion: ManifestFicha[] = [];
    const fichasConservadas: ManifestFichaConservada[] = [];
    const fichasReferenciadas = ordenarStrings(
        Array.from(
            new Set(
                whitelist
                    .map((c) => c.fichaId)
                    .filter((id) => id.length > 0)
            )
        )
    );

    for (const fichaId of fichasReferenciadas) {
        const data = inventarioPorId.get(fichaId);
        if (!data) {
            fichasConservadas.push({
                id: fichaId,
                motivo: 'FICHA_AUSENTE',
            });
            continue;
        }
        const importKey = texto(data.import_key).trim();
        const referenciadaPor = ordenarStrings(
            Array.from(new Set(refsPorFicha.get(fichaId) ?? []))
        );
        if (importKey) {
            fichasIngestaF2.push({
                id: fichaId,
                veredicto: 'INGESTA_F2',
                protegida: true,
                purgable: false,
                import_key_presente: true,
                referenciada_por: referenciadaPor,
                motivo: 'import_key presente: ficha protegida',
            });
            continue;
        }
        const soloWhitelist = referenciadaPor.every((cid) =>
            whitelistIds.has(cid)
        );
        const fkExterna = fkBloqueadas.has(fichaId);
        if (soloWhitelist && !fkExterna && referenciadaPor.length > 0) {
            fichasAltaAprobacion.push({
                id: fichaId,
                veredicto: 'ALTA_APROBACION',
                protegida: false,
                purgable: true,
                import_key_presente: false,
                referenciada_por: referenciadaPor,
                motivo: 'sin import_key, solo referenciada por whitelist, FK libre',
            });
        } else {
            fichasConservadas.push({
                id: fichaId,
                motivo: !soloWhitelist
                    ? 'FK_CONTEOS_NO_WHITELIST'
                    : fkExterna
                      ? 'FK_EXTERNA'
                      : 'SIN_REFERENCIAS',
            });
        }
    }

    const fotosPorPath = new Set(fotosSeleccionadas.map((f) => f.storage_path));
    const docIdsPurgados = new Set<string>([
        ...whitelist.map((c) => c.id),
        ...fotosSeleccionadas.map((f) => f.doc_id),
    ]);
    const blobsUnicos = new Map<string, BlobInput>();
    for (const blob of input.blobs) {
        if (!blob.path || !blob.path.startsWith(PREFIX_BLOBS)) continue;
        if (!blobsUnicos.has(blob.path)) blobsUnicos.set(blob.path, blob);
    }
    const blobPathsOrdenados = ordenarStrings(Array.from(blobsUnicos.keys()));

    const ae4bPaths = blobPathsOrdenados.filter(
        (p) => basename(p) === ORPHAN_BLOB_BASENAME
    );
    if (ae4bPaths.length > 1) {
        throw new Error(
            `BLOB_AMBIGUO_AE4B9D81: ${ae4bPaths.join(', ')}`
        );
    }

    const blobsObjetivo: ManifestBlobObjetivo[] = [];
    const blobsConservados: ManifestBlobConservado[] = [];

    for (const path of blobPathsOrdenados) {
        const blob = blobsUnicos.get(path);
        const bytes =
            blob && typeof blob.bytes === 'number' && Number.isFinite(blob.bytes)
                ? blob.bytes
                : null;
        const nombre = basename(path);
        const nombreStem = stem(path);
        const esFotoWhitelist = fotosPorPath.has(path);
        let conservado: ManifestBlobConservado['motivo'] | null = null;
        if (imagenesReferenciaPaths.has(path)) {
            conservado = 'IMAGEN_REFERENCIA';
        } else if (esBlobEscaneo(path)) {
            conservado = 'ESCANEO';
        } else if (fotosNoWhitelistPaths.has(path)) {
            conservado = 'FOTO_NO_WHITELIST';
        }
        if (conservado) {
            if (esFotoWhitelist) {
                throw new Error(
                    `FOTO_WHITELIST_EN_BLOB_EXCLUIDO: ${path} (${conservado})`
                );
            }
            blobsConservados.push({ path, motivo: conservado, bytes });
            continue;
        }
        if (esFotoWhitelist) {
            blobsObjetivo.push({
                path,
                motivo: 'FOTO_WHITELIST',
                bytes,
            });
            continue;
        }
        if (nombre === ORPHAN_BLOB_BASENAME) {
            blobsObjetivo.push({
                path,
                motivo: 'HUERFANO_AE4B9D81',
                bytes,
            });
            continue;
        }
        if (docIdsPurgados.has(nombreStem)) {
            blobsObjetivo.push({
                path,
                motivo: 'HUERFANO_DOCID',
                bytes,
            });
            continue;
        }
        blobsConservados.push({ path, motivo: 'NO_OBJETIVO', bytes });
    }

    const blobsObjetivoPaths = new Set(blobsObjetivo.map((b) => b.path));
    for (const path of fotosPorPath) {
        if (!blobsObjetivoPaths.has(path)) {
            throw new Error(
                `BLOB_FOTO_AUSENTE: ${path} no existe en el listing de Storage`
            );
        }
    }

    const manifest: ManifestCenso = {
        ticket: TICKET,
        fase: 'P2_CENSO',
        proyecto: PROJECT_ID,
        generado_en: input.generadoEn ?? new Date().toISOString(),
        cutoff: CUTOFF_ISO,
        cutoff_bogota: CUTOFF_BOGOTA,
        baseline: {
            conteos: input.conteos.length,
            fotos: input.fotos.length,
            inventario_repuestos: input.inventario.length,
            historial_auditoria_inventario: input.ledgerCount,
        },
        conteos: manifestConteos,
        fotos: fotosSeleccionadas,
        fichas_ingesta_f2: fichasIngestaF2,
        fichas_alta_aprobacion: fichasAltaAprobacion,
        fichas_conservadas: fichasConservadas,
        blobs_objetivo: blobsObjetivo,
        blobs_conservados: blobsConservados,
        fronterizas_conservadas: fronterizas.map((c) => ({
            id: c.id,
            estado: c.estado,
            creado_en: c.creadoEn,
        })),
        counts: {
            conteos: manifestConteos.length,
            fotos: fotosSeleccionadas.length,
            fichas_ingesta_f2: fichasIngestaF2.length,
            fichas_alta_aprobacion: fichasAltaAprobacion.length,
            fichas_conservadas: fichasConservadas.length,
            blobs_objetivo: blobsObjetivo.length,
            blobs_conservados: blobsConservados.length,
            fronterizas_conservadas: fronterizas.length,
        },
        flags: {
            FIRESTORE_WRITES: 0,
            STORAGE_WRITES: 0,
            DELETIONS: 0,
        },
    };
    return manifest;
}

function tabla(cabecera: string[], filas: string[][]): string {
    const lineas = [
        `| ${cabecera.join(' | ')} |`,
        `| ${cabecera.map(() => '---').join(' | ')} |`,
        ...filas.map((fila) => `| ${fila.join(' | ')} |`),
    ];
    return lineas.join('\n');
}

export function generarReporteCenso(
    manifest: ManifestCenso,
    manifestSha256: string
): string {
    const lineas: string[] = [];
    lineas.push('# Censo purga aprobados pre-2026-12-04');
    lineas.push('');
    lineas.push(`- Ticket: ${manifest.ticket}`);
    lineas.push(`- Fase: ${manifest.fase} (READ-ONLY)`);
    lineas.push(`- Proyecto: ${manifest.proyecto}`);
    lineas.push(`- Generado: ${manifest.generado_en}`);
    lineas.push(`- Corte: ${manifest.cutoff_bogota} (${manifest.cutoff})`);
    lineas.push(`- FIRESTORE_WRITES=${manifest.flags.FIRESTORE_WRITES}`);
    lineas.push(`- STORAGE_WRITES=${manifest.flags.STORAGE_WRITES}`);
    lineas.push(`- DELETIONS=${manifest.flags.DELETIONS}`);
    lineas.push(`- Manifest SHA-256: ${manifestSha256}`);
    lineas.push('');
    lineas.push('## Baseline');
    lineas.push('');
    lineas.push(
        tabla(
            ['colección', 'conteo'],
            [
                ['conteos_pendientes_repuestos', String(manifest.baseline.conteos)],
                ['fotos_inventario', String(manifest.baseline.fotos)],
                [
                    'inventario_repuestos',
                    String(manifest.baseline.inventario_repuestos),
                ],
                [
                    'historial_auditoria_inventario',
                    String(manifest.baseline.historial_auditoria_inventario),
                ],
            ]
        )
    );
    const batchesReporte = planificarBatches(
        manifest.conteos,
        manifest.fotos,
        manifest.fichas_alta_aprobacion,
        manifest.blobs_objetivo
    );
    const postEsperado = calcularParidadEsperada(
        manifest,
        batchesReporte.length
    );
    lineas.push('');
    lineas.push('## Post-paridad esperada tras --apply');
    lineas.push('');
    lineas.push(
        tabla(
            ['colección', 'esperado_post', 'fórmula'],
            [
                [
                    'conteos_pendientes_repuestos',
                    String(postEsperado.conteos),
                    `${manifest.baseline.conteos} - ${manifest.conteos.length}`,
                ],
                [
                    'fotos_inventario',
                    String(postEsperado.fotos),
                    `${manifest.baseline.fotos} - ${manifest.fotos.length}`,
                ],
                [
                    'inventario_repuestos',
                    String(postEsperado.inventario_repuestos),
                    `${manifest.baseline.inventario_repuestos} - ${manifest.fichas_alta_aprobacion.length}`,
                ],
                [
                    'historial_auditoria_inventario',
                    String(postEsperado.historial_auditoria_inventario),
                    `${manifest.baseline.historial_auditoria_inventario} + ${batchesReporte.length}`,
                ],
            ]
        )
    );
    lineas.push('');
    lineas.push('## Whitelist de conteos (docId por docId)');
    lineas.push('');
    lineas.push(
        tabla(
            ['docId', 'estado', 'creado_en', 'inventario_documento_id', 'referencia', 'asesor'],
            manifest.conteos.map((c) => [
                c.id,
                c.estado,
                c.creado_en,
                c.inventario_documento_id,
                c.referencia_confirmada,
                c.asesor_email,
            ])
        )
    );
    lineas.push('');
    lineas.push('## Fotos espejo por conteo_id (docId por docId)');
    lineas.push('');
    lineas.push(
        tabla(
            ['doc_id', 'conteo_id', 'storage_path'],
            manifest.fotos.map((f) => [f.doc_id, f.conteo_id, f.storage_path])
        )
    );
    lineas.push('');
    lineas.push('## Fichas INGESTA_F2 (PROTEGIDAS)');
    lineas.push('');
    lineas.push(
        tabla(
            ['docId', 'veredicto', 'protegida', 'import_key', 'referenciada_por'],
            manifest.fichas_ingesta_f2.map((f) => [
                f.id,
                f.veredicto,
                String(f.protegida),
                String(f.import_key_presente),
                f.referenciada_por.join(', '),
            ])
        )
    );
    lineas.push('');
    lineas.push('## Fichas ALTA_APROBACION (PURGABLES)');
    lineas.push('');
    lineas.push(
        tabla(
            ['docId', 'veredicto', 'purgable', 'referenciada_por', 'motivo'],
            manifest.fichas_alta_aprobacion.map((f) => [
                f.id,
                f.veredicto,
                String(f.purgable),
                f.referenciada_por.join(', '),
                f.motivo,
            ])
        )
    );
    if (manifest.fichas_conservadas.length > 0) {
        lineas.push('');
        lineas.push('## Fichas referenciadas conservadas');
        lineas.push('');
        lineas.push(
            tabla(
                ['docId', 'motivo'],
                manifest.fichas_conservadas.map((f) => [f.id, f.motivo])
            )
        );
    }
    lineas.push('');
    lineas.push('## Blobs objetivo (path exacto)');
    lineas.push('');
    lineas.push(
        tabla(
            ['path', 'motivo', 'bytes'],
            manifest.blobs_objetivo.map((b) => [
                b.path,
                b.motivo,
                b.bytes === null ? '' : String(b.bytes),
            ])
        )
    );
    lineas.push('');
    lineas.push('## FRONTERIZAS_CONSERVADAS (2026-12-04)');
    lineas.push('');
    lineas.push(
        tabla(
            ['docId', 'estado', 'creado_en'],
            manifest.fronterizas_conservadas.map((f) => [
                f.id,
                f.estado,
                f.creado_en,
            ])
        )
    );
    lineas.push('');
    lineas.push('## Blobs CONSERVADOS');
    lineas.push('');
    const porMotivo = new Map<string, number>();
    for (const b of manifest.blobs_conservados) {
        porMotivo.set(b.motivo, (porMotivo.get(b.motivo) ?? 0) + 1);
    }
    lineas.push(
        tabla(
            ['motivo', 'conteo'],
            Array.from(porMotivo.entries())
                .sort((a, b) => a[0].localeCompare(b[0]))
                .map(([motivo, n]) => [motivo, String(n)])
        )
    );
    lineas.push('');
    lineas.push(
        tabla(
            ['path', 'motivo', 'bytes'],
            manifest.blobs_conservados.map((b) => [
                b.path,
                b.motivo,
                b.bytes === null ? '' : String(b.bytes),
            ])
        )
    );
    lineas.push('');
    lineas.push('## Totales');
    lineas.push('');
    lineas.push(`- conteos whitelist: ${manifest.counts.conteos}`);
    lineas.push(`- fotos espejo: ${manifest.counts.fotos}`);
    lineas.push(`- fichas INGESTA_F2: ${manifest.counts.fichas_ingesta_f2}`);
    lineas.push(
        `- fichas ALTA_APROBACION: ${manifest.counts.fichas_alta_aprobacion}`
    );
    lineas.push(`- blobs objetivo: ${manifest.counts.blobs_objetivo}`);
    lineas.push(`- blobs conservados: ${manifest.counts.blobs_conservados}`);
    lineas.push(
        `- fronterizas conservadas: ${manifest.counts.fronterizas_conservadas}`
    );
    lineas.push(`- batches planificados: ${batchesReporte.length}`);
    return `${lineas.join('\n')}\n`;
}

export interface EvidenciaCensoResult {
    manifest: ManifestCenso;
    manifestSha256: string;
    outDir: string;
    archivos: string[];
}

/**
 * Escribe manifest.json + manifest.sha256 + report.md de forma write-once:
 * fuera del repo, sin sobrescritura (flag wx) y permisos 0444.
 */
export function escribirEvidenciaCenso(
    outDir: string,
    manifest: ManifestCenso,
    repoRoot: string = process.cwd()
): EvidenciaCensoResult {
    const resuelto = assertOutDirOutsideRepo(outDir, repoRoot);
    const manifestTexto = `${JSON.stringify(manifest, null, 2)}\n`;
    const manifestSha256 = sha256Hex(manifestTexto);
    const reportTexto = generarReporteCenso(manifest, manifestSha256);
    const shaTexto = `${manifestSha256}  manifest.json\n`;

    const archivos: Array<{ nombre: string; contenido: string }> = [
        { nombre: 'report.md', contenido: reportTexto },
        { nombre: 'manifest.json', contenido: manifestTexto },
        { nombre: 'manifest.sha256', contenido: shaTexto },
    ];
    for (const archivo of archivos) {
        const ruta = join(resuelto, archivo.nombre);
        if (existsSync(ruta)) {
            throw new Error(
                `EVIDENCIA_EXISTENTE: ${ruta} (write-once, no se sobrescribe)`
            );
        }
    }
    for (const archivo of archivos) {
        const ruta = join(resuelto, archivo.nombre);
        writeFileSync(ruta, archivo.contenido, {
            encoding: 'utf8',
            flag: 'wx',
        });
        chmodSync(ruta, 0o444);
    }
    return {
        manifest,
        manifestSha256,
        outDir: resuelto,
        archivos: archivos.map((a) => a.nombre),
    };
}

/**
 * Verifica (sin escribir) que la evidencia write-once puede emitirse en
 * `outDir`: fuera del repo, sin archivos destino preexistentes y con nombres
 * simples. Se usa antes de cualquier mutación destructiva.
 */
export function validarDestinoEvidenciaWriteOnce(
    outDir: string,
    nombres: string[],
    repoRoot: string = process.cwd()
): string {
    const resuelto = assertOutDirOutsideRepo(outDir, repoRoot);
    const vistos = new Set<string>();
    for (const nombre of nombres) {
        if (
            !nombre ||
            nombre.includes('/') ||
            nombre.includes('\\') ||
            nombre === '.' ||
            nombre === '..'
        ) {
            throw new Error(`NOMBRE_ARCHIVO_INVALIDO: ${nombre}`);
        }
        if (vistos.has(nombre)) {
            throw new Error(`ARCHIVO_DUPLICADO: ${nombre}`);
        }
        vistos.add(nombre);
        const ruta = join(resuelto, nombre);
        if (existsSync(ruta)) {
            throw new Error(
                `EVIDENCIA_EXISTENTE: ${ruta} (write-once, no se sobrescribe)`
            );
        }
    }
    return resuelto;
}

/** Escritura genérica write-once fuera del repo (evidencia de apply). */
export function escribirEvidenciaWriteOnce(
    outDir: string,
    archivos: Array<{ nombre: string; contenido: string }>,
    repoRoot: string = process.cwd()
): { outDir: string; archivos: string[]; sha256: Record<string, string> } {
    const resuelto = validarDestinoEvidenciaWriteOnce(
        outDir,
        archivos.map((archivo) => archivo.nombre),
        repoRoot
    );
    const hashes: Record<string, string> = {};
    for (const archivo of archivos) {
        const ruta = join(resuelto, archivo.nombre);
        writeFileSync(ruta, archivo.contenido, {
            encoding: 'utf8',
            flag: 'wx',
        });
        chmodSync(ruta, 0o444);
        hashes[archivo.nombre] = sha256Hex(archivo.contenido);
    }
    return {
        outDir: resuelto,
        archivos: archivos.map((a) => a.nombre),
        sha256: hashes,
    };
}

export interface ManifiestoLeido {
    manifest: unknown;
    manifestSha256: string;
    contenido: string;
    ruta: string;
}

export function leerManifiesto(
    ruta: string,
    expectedSha256?: string | null
): ManifiestoLeido {
    const contenido = readFileSync(ruta, 'utf8');
    const hash = sha256Hex(contenido);
    if (expectedSha256 !== undefined && expectedSha256 !== null) {
        if (!/^[a-f0-9]{64}$/.test(expectedSha256)) {
            throw new Error(
                `MANIFIESTO_SHA_INVALIDO: ${expectedSha256} no es SHA-256 hex`
            );
        }
        if (hash !== expectedSha256) {
            throw new Error(
                `MANIFIESTO_HASH_MISMATCH: esperado ${expectedSha256}, calculado ${hash}`
            );
        }
    }
    const shaFile = join(dirname(ruta), 'manifest.sha256');
    if (existsSync(shaFile)) {
        const shaContenido = readFileSync(shaFile, 'utf8').trim();
        const primera = shaContenido.split(/\s+/)[0] ?? '';
        if (primera !== hash) {
            throw new Error(
                `MANIFIESTO_SHA_FILE_MISMATCH: ${shaFile} declara ${primera}, calculado ${hash}`
            );
        }
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(contenido);
    } catch (error) {
        throw new Error(`MANIFIESTO_JSON_INVALIDO: ${String(error)}`);
    }
    return { manifest: parsed, manifestSha256: hash, contenido, ruta };
}

function assertManifiesto(
    condicion: boolean,
    codigo: string,
    detalle: string
): void {
    if (!condicion) {
        throw new Error(`${codigo}: ${detalle}`);
    }
}

/**
 * Valida el manifiesto P2 como whitelist cerrada para P3 (fail-closed).
 * Prohíbe duplicados, solapamientos, paths fuera de inventario_repuestos/,
 * patrones/glob/regex y cualquier inconsistencia de counts.
 */
export function validarManifiestoApply(raw: unknown): WhitelistCerrada {
    assertManifiesto(
        esObjeto(raw),
        'MANIFIESTO_INVALIDO',
        'raíz debe ser objeto'
    );
    const m = raw as Record<string, unknown>;
    assertManifiesto(
        m.ticket === TICKET,
        'MANIFIESTO_TICKET_INVALIDO',
        String(m.ticket)
    );
    assertManifiesto(
        m.fase === 'P2_CENSO',
        'MANIFIESTO_FASE_INVALIDA',
        String(m.fase)
    );
    assertManifiesto(
        m.cutoff === CUTOFF_ISO,
        'MANIFIESTO_CUTOFF_INVALIDO',
        String(m.cutoff)
    );
    assertManifiesto(
        esObjeto(m.baseline),
        'MANIFIESTO_BASELINE_INVALIDO',
        'baseline ausente'
    );
    const baseline = m.baseline as Record<string, unknown>;
    assertManifiesto(
        baseline.conteos === BASELINE_ESPERADO.conteos &&
            baseline.fotos === BASELINE_ESPERADO.fotos &&
            baseline.inventario_repuestos ===
                BASELINE_ESPERADO.inventario_repuestos &&
            baseline.historial_auditoria_inventario ===
                BASELINE_ESPERADO.historial_auditoria_inventario,
        'MANIFIESTO_BASELINE_DRIFT',
        JSON.stringify(baseline)
    );
    assertManifiesto(
        esObjeto(m.flags),
        'MANIFIESTO_FLAGS_INVALIDO',
        'flags ausente'
    );
    const flags = m.flags as Record<string, unknown>;
    assertManifiesto(
        flags.FIRESTORE_WRITES === 0 &&
            flags.STORAGE_WRITES === 0 &&
            flags.DELETIONS === 0,
        'MANIFIESTO_FLAGS_INVALIDO',
        'censo debe declarar 0 escrituras'
    );

    const conteosRaw = m.conteos;
    const fotosRaw = m.fotos;
    const ingestaRaw = m.fichas_ingesta_f2;
    const altaRaw = m.fichas_alta_aprobacion;
    const conservadasFichasRaw = m.fichas_conservadas ?? [];
    const blobsObjetivoRaw = m.blobs_objetivo;
    const blobsConservadosRaw = m.blobs_conservados;
    const fronterizasRaw = m.fronterizas_conservadas;

    assertManifiesto(Array.isArray(conteosRaw), 'MANIFIESTO_INVALIDO', 'conteos');
    assertManifiesto(Array.isArray(fotosRaw), 'MANIFIESTO_INVALIDO', 'fotos');
    assertManifiesto(
        Array.isArray(ingestaRaw),
        'MANIFIESTO_INVALIDO',
        'fichas_ingesta_f2'
    );
    assertManifiesto(
        Array.isArray(altaRaw),
        'MANIFIESTO_INVALIDO',
        'fichas_alta_aprobacion'
    );
    assertManifiesto(
        Array.isArray(conservadasFichasRaw),
        'MANIFIESTO_INVALIDO',
        'fichas_conservadas'
    );
    assertManifiesto(
        Array.isArray(blobsObjetivoRaw),
        'MANIFIESTO_INVALIDO',
        'blobs_objetivo'
    );
    assertManifiesto(
        Array.isArray(blobsConservadosRaw),
        'MANIFIESTO_INVALIDO',
        'blobs_conservados'
    );
    assertManifiesto(
        Array.isArray(fronterizasRaw),
        'MANIFIESTO_INVALIDO',
        'fronterizas_conservadas'
    );

    const conteos: ManifestConteo[] = [];
    const conteoIdsSet = new Set<string>();
    for (const item of conteosRaw as unknown[]) {
        assertManifiesto(
            esObjeto(item),
            'MANIFIESTO_CONTEOS_INVALIDO',
            'elemento no objeto'
        );
        const c = item as Record<string, unknown>;
        const id = texto(c.id);
        assertManifiesto(
            esIdDocSeguro(id),
            'MANIFIESTO_CONTEOS_INVALIDO',
            `id inseguro: ${id}`
        );
        assertManifiesto(
            !conteoIdsSet.has(id),
            'MANIFIESTO_DUPLICADO',
            `conteo duplicado: ${id}`
        );
        assertManifiesto(
            esElegibleWhitelist(c.estado, c.creado_en),
            'MANIFIESTO_CONTEOS_FUERA_WHITELIST',
            `${id} estado=${String(c.estado)} creado_en=${String(c.creado_en)}`
        );
        const creado = aFecha(c.creado_en);
        assertManifiesto(
            creado !== null && creado.getTime() < CUTOFF_MS,
            'MANIFIESTO_CONTEOS_FUERA_WHITELIST',
            `${id} creado_en inválido`
        );
        const fichaId = texto(c.inventario_documento_id);
        assertManifiesto(
            fichaId.length > 0 && esIdDocSeguro(fichaId),
            'MANIFIESTO_CONTEOS_INVALIDO',
            `${id} inventario_documento_id inválido`
        );
        conteoIdsSet.add(id);
        conteos.push({
            id,
            estado: c.estado === 'rechazado' ? 'rechazado' : 'aprobado',
            creado_en: creado ? creado.toISOString() : '',
            inventario_documento_id: fichaId,
            referencia_confirmada: texto(c.referencia_confirmada),
            asesor_email: texto(c.asesor_email),
            foto_url: texto(c.foto_url),
        });
    }

    const fronterizas: ManifestFronteriza[] = [];
    const fronterizasSet = new Set<string>();
    for (const item of fronterizasRaw as unknown[]) {
        assertManifiesto(
            esObjeto(item),
            'MANIFIESTO_FRONTERIZAS_INVALIDO',
            'elemento no objeto'
        );
        const f = item as Record<string, unknown>;
        const id = texto(f.id);
        assertManifiesto(
            esIdDocSeguro(id),
            'MANIFIESTO_FRONTERIZAS_INVALIDO',
            `id inseguro: ${id}`
        );
        assertManifiesto(
            !fronterizasSet.has(id),
            'MANIFIESTO_DUPLICADO',
            `fronteriza duplicada: ${id}`
        );
        assertManifiesto(
            !conteoIdsSet.has(id),
            'MANIFIESTO_SOLAPAMIENTO',
            `fronteriza en whitelist: ${id}`
        );
        const creadoFrontera = aFecha(f.creado_en);
        assertManifiesto(
            creadoFrontera !== null && esFronteriza(creadoFrontera),
            'MANIFIESTO_FRONTERIZAS_INVALIDO',
            `${id} creado_en fuera del día fronterizo`
        );
        fronterizasSet.add(id);
        fronterizas.push({
            id,
            estado: texto(f.estado),
            creado_en: creadoFrontera ? creadoFrontera.toISOString() : '',
        });
    }

    const fotos: ManifestFoto[] = [];
    const fotoDocIds = new Set<string>();
    const fotoStoragePaths = new Set<string>();
    for (const item of fotosRaw as unknown[]) {
        assertManifiesto(
            esObjeto(item),
            'MANIFIESTO_FOTOS_INVALIDO',
            'elemento no objeto'
        );
        const f = item as Record<string, unknown>;
        const docId = texto(f.doc_id);
        const conteoId = texto(f.conteo_id);
        const storagePath = texto(f.storage_path);
        assertManifiesto(
            esIdDocSeguro(docId),
            'MANIFIESTO_FOTOS_INVALIDO',
            `doc_id inseguro: ${docId}`
        );
        assertManifiesto(
            !fotoDocIds.has(docId),
            'MANIFIESTO_DUPLICADO',
            `foto duplicada: ${docId}`
        );
        assertManifiesto(
            conteoIdsSet.has(conteoId),
            'MANIFIESTO_FOTOS_HUERFANA',
            `conteo_id no manifiestado: ${conteoId}`
        );
        assertManifiesto(
            esPathBlobSeguro(storagePath),
            'MANIFIESTO_PATH_INVALIDO',
            `storage_path fuera de inventario_repuestos/: ${storagePath}`
        );
        assertManifiesto(
            !esBlobEscaneo(storagePath),
            'MANIFIESTO_BLOB_EXCLUIDO',
            `foto apunta a escaneo: ${storagePath}`
        );
        assertManifiesto(
            !fotoStoragePaths.has(storagePath),
            'MANIFIESTO_DUPLICADO',
            `storage_path duplicado: ${storagePath}`
        );
        fotoDocIds.add(docId);
        fotoStoragePaths.add(storagePath);
        fotos.push({
            doc_id: docId,
            conteo_id: conteoId,
            storage_path: storagePath,
            foto_url: texto(f.foto_url),
        });
    }

    const ingestaIds = new Set<string>();
    const fichasIngestaF2: ManifestFicha[] = [];
    for (const item of ingestaRaw as unknown[]) {
        assertManifiesto(
            esObjeto(item),
            'MANIFIESTO_FICHAS_INVALIDO',
            'INGESTA_F2 no objeto'
        );
        const f = item as Record<string, unknown>;
        const id = texto(f.id);
        assertManifiesto(
            esIdDocSeguro(id),
            'MANIFIESTO_FICHAS_INVALIDO',
            `id inseguro: ${id}`
        );
        assertManifiesto(
            !ingestaIds.has(id),
            'MANIFIESTO_DUPLICADO',
            `INGESTA_F2 duplicada: ${id}`
        );
        assertManifiesto(
            f.veredicto === 'INGESTA_F2' &&
                f.protegida === true &&
                f.purgable === false &&
                f.import_key_presente === true,
            'MANIFIESTO_FICHA_INVALIDA',
            `${id} no cumple INGESTA_F2 protegida`
        );
        ingestaIds.add(id);
        fichasIngestaF2.push({
            id,
            veredicto: 'INGESTA_F2',
            protegida: true,
            purgable: false,
            import_key_presente: true,
            referenciada_por: Array.isArray(f.referenciada_por)
                ? (f.referenciada_por as unknown[]).filter(
                      (x): x is string => typeof x === 'string'
                  )
                : [],
            motivo: texto(f.motivo),
        });
    }

    const altaIds = new Set<string>();
    const fichasAlta: ManifestFicha[] = [];
    for (const item of altaRaw as unknown[]) {
        assertManifiesto(
            esObjeto(item),
            'MANIFIESTO_FICHAS_INVALIDO',
            'ALTA_APROBACION no objeto'
        );
        const f = item as Record<string, unknown>;
        const id = texto(f.id);
        assertManifiesto(
            esIdDocSeguro(id),
            'MANIFIESTO_FICHAS_INVALIDO',
            `id inseguro: ${id}`
        );
        assertManifiesto(
            !altaIds.has(id),
            'MANIFIESTO_DUPLICADO',
            `ALTA_APROBACION duplicada: ${id}`
        );
        assertManifiesto(
            !ingestaIds.has(id),
            'MANIFIESTO_SOLAPAMIENTO',
            `ficha en ambos veredictos: ${id}`
        );
        assertManifiesto(
            f.veredicto === 'ALTA_APROBACION' &&
                f.protegida === false &&
                f.purgable === true &&
                f.import_key_presente === false,
            'MANIFIESTO_FICHA_INVALIDA',
            `${id} no cumple ALTA_APROBACION purgable`
        );
        const refsRaw = f.referenciada_por;
        assertManifiesto(
            Array.isArray(refsRaw) && refsRaw.length > 0,
            'MANIFIESTO_FICHA_INVALIDA',
            `${id} sin referenciada_por`
        );
        const refs: string[] = [];
        for (const r of refsRaw as unknown[]) {
            assertManifiesto(
                typeof r === 'string' && conteoIdsSet.has(r),
                'MANIFIESTO_FICHA_INVALIDA',
                `${id} referenciada_por fuera de whitelist: ${String(r)}`
            );
            refs.push(r as string);
        }
        assertManifiesto(
            new Set(refs).size === refs.length,
            'MANIFIESTO_DUPLICADO',
            `${id} referenciada_por duplicada`
        );
        altaIds.add(id);
        fichasAlta.push({
            id,
            veredicto: 'ALTA_APROBACION',
            protegida: false,
            purgable: true,
            import_key_presente: false,
            referenciada_por: refs,
            motivo: texto(f.motivo),
        });
    }

    const fichasConservadasIds = new Set<string>();
    for (const item of conservadasFichasRaw as unknown[]) {
        assertManifiesto(
            esObjeto(item),
            'MANIFIESTO_FICHAS_INVALIDO',
            'ficha conservada no objeto'
        );
        const f = item as Record<string, unknown>;
        const id = texto(f.id);
        assertManifiesto(
            esIdDocSeguro(id),
            'MANIFIESTO_FICHAS_INVALIDO',
            `id inseguro: ${id}`
        );
        assertManifiesto(
            !fichasConservadasIds.has(id),
            'MANIFIESTO_DUPLICADO',
            `ficha conservada duplicada: ${id}`
        );
        assertManifiesto(
            !ingestaIds.has(id) && !altaIds.has(id),
            'MANIFIESTO_SOLAPAMIENTO',
            `ficha conservada en veredicto: ${id}`
        );
        fichasConservadasIds.add(id);
    }

    const blobsConservados: ManifestBlobConservado[] = [];
    const conservadosPaths = new Set<string>();
    const motivosConservados = new Set([
        'ESCANEO',
        'IMAGEN_REFERENCIA',
        'FOTO_NO_WHITELIST',
        'NO_OBJETIVO',
    ]);
    for (const item of blobsConservadosRaw as unknown[]) {
        assertManifiesto(
            esObjeto(item),
            'MANIFIESTO_BLOBS_INVALIDO',
            'conservado no objeto'
        );
        const b = item as Record<string, unknown>;
        const path = texto(b.path);
        assertManifiesto(
            esPathBlobSeguro(path),
            'MANIFIESTO_PATH_INVALIDO',
            `conservado fuera de inventario_repuestos/: ${path}`
        );
        assertManifiesto(
            !conservadosPaths.has(path),
            'MANIFIESTO_DUPLICADO',
            `conservado duplicado: ${path}`
        );
        assertManifiesto(
            typeof b.motivo === 'string' &&
                motivosConservados.has(b.motivo),
            'MANIFIESTO_BLOBS_INVALIDO',
            `motivo conservado inválido: ${String(b.motivo)}`
        );
        conservadosPaths.add(path);
        blobsConservados.push({
            path,
            motivo: b.motivo as ManifestBlobConservado['motivo'],
            bytes:
                typeof b.bytes === 'number' && Number.isFinite(b.bytes)
                    ? b.bytes
                    : null,
        });
    }

    const blobsObjetivo: ManifestBlobObjetivo[] = [];
    const blobPaths = new Set<string>();
    const motivosObjetivo = new Set([
        'FOTO_WHITELIST',
        'HUERFANO_DOCID',
        'HUERFANO_AE4B9D81',
    ]);
    for (const item of blobsObjetivoRaw as unknown[]) {
        assertManifiesto(
            esObjeto(item),
            'MANIFIESTO_BLOBS_INVALIDO',
            'objetivo no objeto'
        );
        const b = item as Record<string, unknown>;
        const path = texto(b.path);
        assertManifiesto(
            esPathBlobSeguro(path),
            'MANIFIESTO_PATH_INVALIDO',
            `path fuera de inventario_repuestos/: ${path}`
        );
        assertManifiesto(
            !blobPaths.has(path),
            'MANIFIESTO_DUPLICADO',
            `blob objetivo duplicado: ${path}`
        );
        assertManifiesto(
            !conservadosPaths.has(path),
            'MANIFIESTO_SOLAPAMIENTO',
            `blob objetivo y conservado: ${path}`
        );
        assertManifiesto(
            !esBlobEscaneo(path),
            'MANIFIESTO_BLOB_EXCLUIDO',
            `escaneo no purgable: ${path}`
        );
        assertManifiesto(
            typeof b.motivo === 'string' && motivosObjetivo.has(b.motivo),
            'MANIFIESTO_BLOBS_INVALIDO',
            `motivo objetivo inválido: ${String(b.motivo)}`
        );
        const motivo = b.motivo as ManifestBlobObjetivo['motivo'];
        if (motivo === 'FOTO_WHITELIST') {
            assertManifiesto(
                fotoStoragePaths.has(path),
                'MANIFIESTO_BLOBS_INVALIDO',
                `FOTO_WHITELIST no declarado en fotos: ${path}`
            );
        } else if (motivo === 'HUERFANO_AE4B9D81') {
            assertManifiesto(
                basename(path) === ORPHAN_BLOB_BASENAME,
                'MANIFIESTO_BLOBS_INVALIDO',
                `HUERFANO_AE4B9D81 con nombre incorrecto: ${path}`
            );
        } else if (motivo === 'HUERFANO_DOCID') {
            const nombreStem = stem(path);
            assertManifiesto(
                conteoIdsSet.has(nombreStem) || fotoDocIds.has(nombreStem),
                'MANIFIESTO_BLOBS_INVALIDO',
                `HUERFANO_DOCID sin docId purgado: ${path}`
            );
        }
        blobPaths.add(path);
        blobsObjetivo.push({
            path,
            motivo,
            bytes:
                typeof b.bytes === 'number' && Number.isFinite(b.bytes)
                    ? b.bytes
                    : null,
        });
    }
    for (const path of fotoStoragePaths) {
        assertManifiesto(
            blobPaths.has(path),
            'MANIFIESTO_FOTOS_SIN_BLOB',
            `foto sin blob objetivo: ${path}`
        );
    }

    assertManifiesto(
        esObjeto(m.counts),
        'MANIFIESTO_COUNTS_INVALIDO',
        'counts ausente'
    );
    const counts = m.counts as Record<string, unknown>;
    assertManifiesto(
        counts.conteos === conteos.length &&
            counts.fotos === fotos.length &&
            counts.fichas_ingesta_f2 === fichasIngestaF2.length &&
            counts.fichas_alta_aprobacion === fichasAlta.length &&
            counts.fichas_conservadas === fichasConservadasIds.size &&
            counts.blobs_objetivo === blobsObjetivo.length &&
            counts.blobs_conservados === blobsConservados.length &&
            counts.fronterizas_conservadas === fronterizas.length,
        'MANIFIESTO_COUNTS_INCONSISTENTES',
        JSON.stringify(counts)
    );

    const manifest = raw as ManifestCenso;
    return {
        manifest,
        conteos,
        conteoIds: conteos.map((c) => c.id),
        fotos,
        fotoDocIds: fotos.map((f) => f.doc_id),
        fichasAlta,
        fichaAltaIds: fichasAlta.map((f) => f.id),
        fichasIngestaF2,
        fichasConservadasIds: Array.from(fichasConservadasIds),
        blobsObjetivo,
        blobPaths: blobsObjetivo.map((b) => b.path),
        blobsConservados,
    };
}

/**
 * Planifica batches ≤100 conteos y ≤450 escrituras (Firestore limit 500).
 * Cada batch incluye 1 asiento ledger D2 adicional (por eso +1).
 */
export function planificarBatches(
    conteos: ManifestConteo[],
    fotos: ManifestFoto[],
    fichasAlta: ManifestFicha[],
    blobsObjetivo: ManifestBlobObjetivo[],
    maxConteos: number = MAX_CONTEOS_POR_BATCH,
    maxEscrituras: number = MAX_ESCRITURAS_POR_BATCH
): BatchPlan[] {
    if (maxConteos < 1) {
        throw new Error(`BATCH_LIMITE_INVALIDO: maxConteos=${maxConteos}`);
    }
    const fotosPorConteo = new Map<string, ManifestFoto[]>();
    for (const foto of fotos) {
        const actuales = fotosPorConteo.get(foto.conteo_id) ?? [];
        actuales.push(foto);
        fotosPorConteo.set(foto.conteo_id, actuales);
    }
    const ordenConteo = new Map<string, number>();
    conteos.forEach((c, indice) => ordenConteo.set(c.id, indice));
    const fichasPorConteo = new Map<string, ManifestFicha[]>();
    for (const ficha of fichasAlta) {
        let ultimo = -1;
        for (const ref of ficha.referenciada_por) {
            const idx = ordenConteo.get(ref);
            if (idx !== undefined && idx > ultimo) ultimo = idx;
        }
        if (ultimo < 0) {
            throw new Error(
                `FICHA_SIN_CONTEOS_EN_WHITELIST: ${ficha.id}`
            );
        }
        const conteoId = conteos[ultimo].id;
        const actuales = fichasPorConteo.get(conteoId) ?? [];
        actuales.push(ficha);
        fichasPorConteo.set(conteoId, actuales);
    }

    const crudos: Array<{
        conteos: ManifestConteo[];
        fotos: ManifestFoto[];
        fichas: ManifestFicha[];
    }> = [];
    let actual: {
        conteos: ManifestConteo[];
        fotos: ManifestFoto[];
        fichas: ManifestFicha[];
    } = { conteos: [], fotos: [], fichas: [] };

    const flush = (): void => {
        if (actual.conteos.length === 0 && actual.fotos.length === 0) return;
        crudos.push(actual);
        actual = { conteos: [], fotos: [], fichas: [] };
    };

    for (const conteo of conteos) {
        const fotosConteo = fotosPorConteo.get(conteo.id) ?? [];
        const fichasConteo = fichasPorConteo.get(conteo.id) ?? [];
        const escriturasConteo =
            1 + fotosConteo.length + fichasConteo.length;
        if (escriturasConteo + 1 > maxEscrituras) {
            throw new Error(
                `BATCH_EXCEDE_LIMITE: conteo=${conteo.id} escrituras=${escriturasConteo + 1} max=${maxEscrituras}`
            );
        }
        const escriturasActuales =
            actual.conteos.length + actual.fotos.length + actual.fichas.length + 1;
        const excedeConteos = actual.conteos.length + 1 > maxConteos;
        const excedeEscrituras =
            escriturasActuales + escriturasConteo > maxEscrituras;
        if (
            actual.conteos.length > 0 &&
            (excedeConteos || excedeEscrituras)
        ) {
            flush();
        }
        actual.conteos.push(conteo);
        actual.fotos.push(...fotosConteo);
        actual.fichas.push(...fichasConteo);
    }
    flush();

    if (crudos.length === 0 && blobsObjetivo.length > 0) {
        crudos.push({ conteos: [], fotos: [], fichas: [] });
    }

    const batchPorConteo = new Map<string, number>();
    const batchPorFoto = new Map<string, number>();
    crudos.forEach((batch, indice) => {
        for (const c of batch.conteos) batchPorConteo.set(c.id, indice);
        for (const f of batch.fotos) batchPorFoto.set(f.doc_id, indice);
    });
    const blobsPorBatch: ManifestBlobObjetivo[][] = crudos.map(() => []);
    for (const blob of blobsObjetivo) {
        const nombreStem = stem(blob.path);
        let indice = batchPorConteo.get(nombreStem);
        if (indice === undefined) indice = batchPorFoto.get(nombreStem);
        if (indice === undefined) indice = crudos.length - 1;
        if (indice >= 0) blobsPorBatch[indice].push(blob);
    }

    return crudos.map((batch, indice) => ({
        numero: indice + 1,
        conteos: batch.conteos,
        fotos: batch.fotos,
        fichas: batch.fichas,
        blobs: blobsPorBatch[indice],
    }));
}

export function construirBatches(
    whitelist: WhitelistCerrada,
    maxConteos: number = MAX_CONTEOS_POR_BATCH,
    maxEscrituras: number = MAX_ESCRITURAS_POR_BATCH
): BatchPlan[] {
    return planificarBatches(
        whitelist.conteos,
        whitelist.fotos,
        whitelist.fichasAlta,
        whitelist.blobsObjetivo,
        maxConteos,
        maxEscrituras
    );
}

export interface AsientoLedgerD2Input {
    batch: BatchPlan;
    batchesTotal: number;
    manifestSha256: string;
    authorizedBy: string;
    actorUid: string;
    actorEmail: string;
    ahora: Date;
}

/** D2 congelado: asiento CREATE por batch en historial_auditoria_inventario. */
export function construirAsientoLedgerD2(
    input: AsientoLedgerD2Input
): Record<string, unknown> {
    const conteos = input.batch.conteos.map((c) => c.id);
    const fotos = input.batch.fotos.map((f) => f.doc_id);
    const fichasF2 = input.batch.fichas.map((f) => f.id);
    const blobs = input.batch.blobs.map((b) => b.path);
    return {
        coleccion_afectada: COL_CONTEOS,
        documento_id: LOTE_ID,
        referencia: null,
        conteo_id: null,
        operacion: 'CREATE',
        datos_anteriores: null,
        datos_nuevos: {
            ticket: TICKET,
            lote: LOTE_ID,
            batch: input.batch.numero,
            batches_total: input.batchesTotal,
            manifiesto_sha256: input.manifestSha256,
            autorizado_por: input.authorizedBy,
            ratificacion: RATIFICATION,
            supersede: SUPERSEDE,
            nota: 'Purga certificada de conteos aprobados/rechazados pre-2026-12-04 (America/Bogota); fichas INGESTA_F2 protegidas; fichas_f2 lista fichas ALTA_APROBACION purgadas en el batch.',
            conteos,
            fotos,
            fichas_f2: fichasF2,
            blobs,
            counts: {
                conteos: conteos.length,
                fotos: fotos.length,
                fichas_f2: fichasF2.length,
                blobs: blobs.length,
            },
        },
        campos_modificados: [],
        registrado_por: input.actorUid,
        registrado_por_email: input.actorEmail,
        creado_en: input.ahora,
        version: 1,
    };
}

export function calcularParidadEsperada(
    manifest: ManifestCenso,
    batchesTotal: number
): {
    conteos: number;
    fotos: number;
    inventario_repuestos: number;
    historial_auditoria_inventario: number;
} {
    return {
        conteos: manifest.baseline.conteos - manifest.conteos.length,
        fotos: manifest.baseline.fotos - manifest.fotos.length,
        inventario_repuestos:
            manifest.baseline.inventario_repuestos -
            manifest.fichas_alta_aprobacion.length,
        historial_auditoria_inventario:
            manifest.baseline.historial_auditoria_inventario + batchesTotal,
    };
}

export function verificarParidad(
    esperado: {
        conteos: number;
        fotos: number;
        inventario_repuestos: number;
        historial_auditoria_inventario: number;
    },
    observado: {
        conteos: number;
        fotos: number;
        inventario_repuestos: number;
        historial_auditoria_inventario: number;
    }
): string[] {
    const errores: string[] = [];
    const claves: Array<keyof typeof esperado> = [
        'conteos',
        'fotos',
        'inventario_repuestos',
        'historial_auditoria_inventario',
    ];
    for (const clave of claves) {
        if (esperado[clave] !== observado[clave]) {
            errores.push(
                `${clave}: esperado ${esperado[clave]}, observado ${observado[clave]}`
            );
        }
    }
    return errores;
}

export function esActorSuperadminValido(data: unknown): boolean {
    if (!esObjeto(data)) return false;
    const rol =
        typeof data.rol === 'string'
            ? data.rol
            : typeof data.role === 'string'
              ? data.role
              : '';
    return rol.trim().toLowerCase() === 'superadmin' && data.active === true;
}

export interface CensoCliOptions {
    help: boolean;
    outDir: string;
    project: string;
}

export function parseArgsCenso(argv: string[]): CensoCliOptions {
    let help = false;
    let outDir = '';
    let project = PROJECT_ID;
    for (const raw of argv) {
        if (raw === '--help' || raw === '-h') {
            help = true;
            continue;
        }
        if (raw === '--dry-run') {
            continue;
        }
        if (raw === '--apply' || raw.startsWith('--apply=')) {
            throw new Error(
                'MODO_NO_PERMITIDO: --apply está prohibido en censo (DELETIONS=0)'
            );
        }
        if (raw.startsWith('--out=')) {
            outDir = raw.slice('--out='.length).trim();
            continue;
        }
        if (raw.startsWith('--project=')) {
            project = raw.slice('--project='.length).trim();
            continue;
        }
        throw new Error(`ARG_NO_RECONOCIDO: ${raw}`);
    }
    if (!help) {
        if (!outDir) {
            throw new Error('OUT_REQUERIDO: --out=<fuera-del-repo>');
        }
        if (project !== PROJECT_ID) {
            throw new Error(
                `PROYECTO_NO_AUTORIZADO: ${project} (esperado ${PROJECT_ID})`
            );
        }
    }
    return { help, outDir, project };
}

export interface ApplyCliOptions {
    apply: boolean;
    help: boolean;
    outDir: string;
    manifestPath: string;
    manifestSha256: string;
    authorizedBy: string;
    actorUid: string;
    actorEmail: string;
    ratification: string;
    project: string;
}

export function parseArgsApply(argv: string[]): ApplyCliOptions {
    const opciones: ApplyCliOptions = {
        apply: false,
        help: false,
        outDir: '',
        manifestPath: '',
        manifestSha256: '',
        authorizedBy: '',
        actorUid: '',
        actorEmail: '',
        ratification: '',
        project: PROJECT_ID,
    };
    for (const raw of argv) {
        if (raw === '--help' || raw === '-h') {
            opciones.help = true;
            continue;
        }
        if (raw === '--dry-run') {
            opciones.apply = false;
            continue;
        }
        if (raw === '--apply') {
            opciones.apply = true;
            continue;
        }
        const prohibidos = ['--pattern', '--glob', '--regex', '--patron'];
        if (prohibidos.some((p) => raw === p || raw.startsWith(`${p}=`))) {
            throw new Error(`FLAG_PROHIBIDO: ${raw} (whitelist cerrada solo por manifiesto)`);
        }
        if (raw.startsWith('--out=')) {
            opciones.outDir = raw.slice('--out='.length).trim();
            continue;
        }
        if (raw.startsWith('--manifest=')) {
            opciones.manifestPath = raw.slice('--manifest='.length).trim();
            continue;
        }
        if (raw.startsWith('--manifest-sha256=')) {
            opciones.manifestSha256 = raw
                .slice('--manifest-sha256='.length)
                .trim();
            continue;
        }
        if (raw.startsWith('--authorized-by=')) {
            opciones.authorizedBy = raw.slice('--authorized-by='.length).trim();
            continue;
        }
        if (raw.startsWith('--actor-uid=')) {
            opciones.actorUid = raw.slice('--actor-uid='.length).trim();
            continue;
        }
        if (raw.startsWith('--actor-email=')) {
            opciones.actorEmail = raw.slice('--actor-email='.length).trim();
            continue;
        }
        if (raw.startsWith('--ratification=')) {
            opciones.ratification = raw
                .slice('--ratification='.length)
                .trim();
            continue;
        }
        if (raw.startsWith('--project=')) {
            opciones.project = raw.slice('--project='.length).trim();
            continue;
        }
        throw new Error(`ARG_NO_RECONOCIDO: ${raw}`);
    }
    return opciones;
}

export function validarConfirmacionApply(
    frase: string,
    esTTY: boolean
): void {
    if (!esTTY) {
        throw new Error(
            'TTY_REQUIRED: se requiere TTY interactiva para --apply'
        );
    }
    if (frase.trim() !== APPLY_PHRASE) {
        throw new Error(
            `CONFIRMACION_RECHAZADA: se requiere la frase literal "${APPLY_PHRASE}"`
        );
    }
}

export function validarOpcionesApply(opciones: ApplyCliOptions): void {
    if (opciones.help) return;
    if (!opciones.manifestPath) {
        throw new Error('MANIFIESTO_REQUERIDO: --manifest=<ruta>');
    }
    if (opciones.project !== PROJECT_ID) {
        throw new Error(
            `PROYECTO_NO_AUTORIZADO: ${opciones.project} (esperado ${PROJECT_ID})`
        );
    }
    if (opciones.apply) {
        if (!opciones.outDir) {
            throw new Error('OUT_REQUERIDO: --out=<fuera-del-repo>');
        }
        if (!/^[a-f0-9]{64}$/.test(opciones.manifestSha256)) {
            throw new Error(
                'MANIFIESTO_SHA_REQUERIDO: --manifest-sha256=<64 hex>'
            );
        }
        if (opciones.authorizedBy !== AUTHORIZED_BY) {
            throw new Error(
                `AUTORIZACION_INVALIDA: --authorized-by debe ser ${AUTHORIZED_BY}`
            );
        }
        if (opciones.actorUid !== ACTOR_UID) {
            throw new Error(
                `AUTORIZACION_INVALIDA: --actor-uid debe ser ${ACTOR_UID}`
            );
        }
        if (opciones.actorEmail !== ACTOR_EMAIL) {
            throw new Error(
                `AUTORIZACION_INVALIDA: --actor-email debe ser ${ACTOR_EMAIL}`
            );
        }
        if (opciones.ratification !== RATIFICATION) {
            throw new Error(
                `AUTORIZACION_INVALIDA: --ratification debe ser ${RATIFICATION}`
            );
        }
    } else if (
        opciones.manifestSha256 &&
        !/^[a-f0-9]{64}$/.test(opciones.manifestSha256)
    ) {
        throw new Error('MANIFIESTO_SHA_INVALIDO: --manifest-sha256');
    }
}
