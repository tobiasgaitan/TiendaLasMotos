/**
 * WEB-DOC-SYNC-001 - Núcleo del doble control documental del frontend.
 *
 * Adapta al stack TypeScript/Node.js el sistema de doble control del backend:
 *
 *   Capa 1  triple espejo del SSOT          -> MIRRORS + D1
 *   Capa 2  script canónico único          -> scripts/web_doc_sync.ts
 *   Capa 3  atomicidad transaccional       -> runTransaction/recover (C5-214)
 *   Capa 4  gate fail-closed              -> D1/D2/D3
 *   Capa 5  pin de snapshot               -> Manifest + web-ledger-pin.test.ts
 *   Capa 6  eval canónico                 -> npm run test:ci (denominador medido)
 *   Capa 7  doble control                 -> control A (gates) + control B (conteo)
 *
 * Invariantes:
 * - NAMING LOCK: el SSOT vive en la RAÍZ (`Documento_Maestro_Pagina.md`), nunca
 *   bajo `docs/`.
 * - El script NUNCA escribe en Firestore: el conteo live es solo lectura.
 * - `firebase-admin` solo se carga dinámicamente en el camino live, de modo que
 *   el modo hermético (CI sin credenciales) no lo toca.
 */
import { createHash, randomUUID } from 'node:crypto';
import {
    closeSync,
    copyFileSync,
    existsSync,
    fsyncSync,
    mkdirSync,
    openSync,
    readFileSync,
    renameSync,
    rmSync,
    statSync,
    unlinkSync,
    writeSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';

// ---------------------------------------------------------------------------
// Errores con código de salida (0 OK, 1 gate, 2 uso/config, 3 transacción)
// ---------------------------------------------------------------------------

export class WebDocSyncError extends Error {
    readonly exitCode: 1 | 2 | 3;

    constructor(message: string, exitCode: 1 | 2 | 3 = 1) {
        super(message);
        this.name = 'WebDocSyncError';
        this.exitCode = exitCode;
    }
}

export function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

// ---------------------------------------------------------------------------
// Rutas canónicas
// ---------------------------------------------------------------------------

export const SSOT_REL = 'Documento_Maestro_Pagina.md';
export const STATE_REL = '.planning/STATE.md';
export const ROADMAP_REL = '.planning/ROADMAP.md';
export const MANIFEST_REL = '.planning/web-doc-sync.pin.json';
export const JOURNAL_REL = '.web_transaction.json';
export const LOCK_REL = '.web_transaction.lock';
export const HEADER_WINDOW = 12;
export const ABSENT = 'ABSENT';

export function findRepoRoot(start: string = process.cwd()): string {
    let dir = resolve(start);
    for (;;) {
        if (
            existsSync(join(dir, SSOT_REL)) &&
            existsSync(join(dir, 'package.json'))
        ) {
            return dir;
        }
        const parent = dirname(dir);
        if (parent === dir) {
            throw new WebDocSyncError(
                `No se encontró la raíz del repo (${SSOT_REL} + package.json) desde ${start}`,
                2
            );
        }
        dir = parent;
    }
}

// ---------------------------------------------------------------------------
// Capa 1: triple espejo del SSOT
// ---------------------------------------------------------------------------

export type Mirror = 'SSOT' | 'STATE' | 'ROADMAP';

export interface MirrorSpec {
    mirror: Mirror;
    path: string;
    headerPrefix: string;
}

export const MIRRORS: readonly MirrorSpec[] = [
    {
        mirror: 'SSOT',
        path: SSOT_REL,
        headerPrefix: '**Versión del Stack & Hitos:**',
    },
    {
        mirror: 'STATE',
        path: STATE_REL,
        headerPrefix: '**Versión Actual:**',
    },
    {
        mirror: 'ROADMAP',
        path: ROADMAP_REL,
        headerPrefix: '**Versión Canónica Vigente:**',
    },
] as const;

export const VERSION_TOKEN_RE = /v\d+\.\d+\.\d+/;
export const VERSION_ONLY_RE = /^v\d+\.\d+\.\d+$/;

export function loadMirrorFiles(root: string): Record<string, string> {
    const files: Record<string, string> = {};
    for (const spec of MIRRORS) {
        const abs = join(root, spec.path);
        if (!existsSync(abs)) {
            throw new WebDocSyncError(`Falta el espejo ${spec.path}`, 1);
        }
        files[spec.path] = readFileSync(abs, 'utf8');
    }
    return files;
}

/** Extrae la versión de la cabecera canónica de un espejo, o null. */
export function extractHeaderVersion(
    content: string,
    spec: MirrorSpec
): string | null {
    const lines = content.split('\n');
    for (let i = 0; i < Math.min(lines.length, HEADER_WINDOW); i++) {
        if (!lines[i].startsWith(spec.headerPrefix)) continue;
        const match = lines[i].match(VERSION_TOKEN_RE);
        return match ? match[0] : null;
    }
    return null;
}

export function parseMirrorVersions(
    files: Record<string, string>
): Record<Mirror, string | null> {
    const out = { SSOT: null, STATE: null, ROADMAP: null } as Record<
        Mirror,
        string | null
    >;
    for (const spec of MIRRORS) {
        const content = files[spec.path];
        out[spec.mirror] = content === undefined
            ? null
            : extractHeaderVersion(content, spec);
    }
    return out;
}

/**
 * Resolución de la versión canónica (D-01), sin hardcodear:
 *   1. flag --version
 *   2. última declaración explícita "Versión: vX.Y.Z" en addenda del SSOT
 *   3. mayoría de las 3 cabeceras
 *   4. abortar (exit 2) si no hay declaración ni mayoría
 */
export function resolveCanonicalVersion(
    files: Record<string, string>,
    override?: string
): { version: string; source: string } {
    if (override !== undefined) {
        if (!VERSION_ONLY_RE.test(override)) {
            throw new WebDocSyncError(
                `--version inválido: "${override}" (formato vX.Y.Z)`,
                2
            );
        }
        return { version: override, source: 'flag --version' };
    }

    const ssot = files[SSOT_REL] ?? '';
    const lines = ssot.split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
        const match = lines[i].match(/Versión:\s*(v\d+\.\d+\.\d+)/);
        if (!match) continue;
        const hito = findHitoNumberAbove(lines, i);
        return {
            version: match[1],
            source: hito === null ? `SSOT línea ${i + 1}` : `SSOT §34.${hito}`,
        };
    }

    const counts = new Map<string, number>();
    for (const version of Object.values(parseMirrorVersions(files))) {
        if (!version) continue;
        counts.set(version, (counts.get(version) ?? 0) + 1);
    }
    const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    if (ranked.length > 0 && ranked[0][1] > (ranked[1]?.[1] ?? 0)) {
        return { version: ranked[0][0], source: 'mayoría de cabeceras' };
    }
    throw new WebDocSyncError(
        'No se pudo resolver la versión canónica: sin declaración explícita y sin mayoría',
        2
    );
}

function findHitoNumberAbove(lines: string[], index: number): number | null {
    for (let i = index; i >= 0; i--) {
        const match = lines[i].match(/^#{0,4}\s*§?34\.(\d+)\b/);
        if (match) return Number(match[1]);
    }
    return null;
}

// ---------------------------------------------------------------------------
// Capa 2: certificación de cabeceras (edición anclada, sin sed global)
// ---------------------------------------------------------------------------

export interface CertifyChange {
    path: string;
    line: number;
    from: string;
    to: string;
}

export interface CertifyPlan {
    writes: Record<string, string>;
    changes: CertifyChange[];
    unchanged: string[];
}

function replaceFirstVersion(line: string, canonical: string): string {
    return line.replace(VERSION_TOKEN_RE, canonical);
}

/**
 * Calcula las escrituras necesarias para alinear las cabeceras al canónico.
 * Ancla por línea (primeras HEADER_WINDOW líneas) y por prefijo exacto; jamás
 * reemplaza ocurrencias globales. En el SSOT también alinea el token inicial de
 * `**Estado:**` (OBS-PSD-HEADER-BUMP-NOT-ANCHORED-001).
 */
export function planCertify(
    files: Record<string, string>,
    canonical: string
): CertifyPlan {
    if (!VERSION_ONLY_RE.test(canonical)) {
        throw new WebDocSyncError(
            `versión canónica inválida: ${canonical}`,
            2
        );
    }
    const writes: Record<string, string> = {};
    const changes: CertifyChange[] = [];
    const unchanged: string[] = [];
    for (const spec of MIRRORS) {
        const original = files[spec.path];
        if (original === undefined) {
            throw new WebDocSyncError(`Falta el espejo ${spec.path}`, 1);
        }
        const lines = original.split('\n');
        const window = Math.min(lines.length, HEADER_WINDOW);
        let headerLine = -1;
        for (let i = 0; i < window; i++) {
            if (lines[i].startsWith(spec.headerPrefix)) {
                headerLine = i;
                break;
            }
        }
        if (headerLine === -1) {
            throw new WebDocSyncError(
                `No se encontró "${spec.headerPrefix}" en las primeras ${HEADER_WINDOW} líneas de ${spec.path}`,
                1
            );
        }
        const before = lines[headerLine];
        const after = replaceFirstVersion(before, canonical);
        if (after !== before) {
            changes.push({
                path: spec.path,
                line: headerLine + 1,
                from: before,
                to: after,
            });
            lines[headerLine] = after;
        }
        if (spec.mirror === 'SSOT') {
            let stateLine = -1;
            for (let i = 0; i < window; i++) {
                if (lines[i].startsWith('**Estado:**')) {
                    stateLine = i;
                    break;
                }
            }
            if (stateLine !== -1) {
                const stateBefore = lines[stateLine];
                const stateAfter = replaceFirstVersion(
                    stateBefore,
                    canonical
                );
                if (stateAfter !== stateBefore) {
                    changes.push({
                        path: spec.path,
                        line: stateLine + 1,
                        from: stateBefore,
                        to: stateAfter,
                    });
                    lines[stateLine] = stateAfter;
                }
            }
        }
        const content = lines.join('\n');
        if (content !== original) writes[spec.path] = content;
        else unchanged.push(spec.path);
    }
    return { writes, changes, unchanged };
}

// ---------------------------------------------------------------------------
// Capa 4: gates D1/D2/D3 (fail-closed)
// ---------------------------------------------------------------------------

export interface GateResult {
    gate: string;
    ok: boolean;
    detail: string[];
}

export function evaluateD1(
    files: Record<string, string>,
    canonical: string
): GateResult {
    const versions = parseMirrorVersions(files);
    const rows: Mirror[] = ['SSOT', 'STATE', 'ROADMAP'];
    const detail = [
        rows
            .map((m) => `${m}=${versions[m] ?? 'MISSING'}`)
            .join(' '),
    ];
    const allPresent = rows.every((m) => versions[m] !== null);
    const single = new Set(rows.map((m) => versions[m])).size === 1;
    const matchesCanonical = rows.every((m) => versions[m] === canonical);
    const ok = allPresent && single && matchesCanonical;
    if (!ok) {
        detail.push(`expected ${canonical}`);
        const divergent = rows.filter((m) => versions[m] !== canonical);
        if (divergent.length > 0) {
            detail.push(`diverge: ${divergent.join(', ')}`);
        }
        if (!allPresent) {
            detail.push(
                `missing: ${rows.filter((m) => versions[m] === null).join(', ')}`
            );
        }
    }
    return { gate: 'D1 tri-header', ok, detail };
}

// ---------------------------------------------------------------------------
// Registro canónico (D2: NAMING LOCK)
// ---------------------------------------------------------------------------

/**
 * Colecciones canónicas de Firestore del frontend. Las 17 se verifica por
 * conteo físico en modo live. `financial_config` queda fuera: su contenido vive
 * en subcolecciones y un conteo top-level 0 sería engañoso.
 */
export const CANONICAL_COLLECTIONS = [
    'inventario_repuestos',
    'conteos_pendientes_repuestos',
    'fotos_inventario',
    'historial_auditoria_inventario',
    'historial_auditoria',
    'auditoria_matching_visual',
    'categorias_repuestos',
    'sys_admin_users',
    'sys_permissions_matrix',
    'creditos',
    'clientes_credito',
    'pagos_y_multas',
    'pagos_inversores',
    'remisiones_dinero',
    'prospectos',
    'anomalias',
    'sys_alerts',
] as const;

/**
 * Ledgers append-only con semántica de asiento contable: su conteo solo puede
 * crecer; una reconciliación jamás los reduce.
 */
export const APPEND_ONLY_COLLECTIONS = [
    'historial_auditoria',
    'historial_auditoria_inventario',
] as const;

/**
 * Subconjunto estable del contrato de asiento de ledger que el pin congela
 * (no es el schema completo: es la superficie de nombres que no debe
 * renombrarse en silencio).
 */
export const CANONICAL_LEDGER_FIELDS = [
    'coleccion_afectada',
    'documento_id',
    'operacion',
    'datos_anteriores',
    'datos_nuevos',
    'registrado_por',
    'created_at',
    'conteo_id',
    'referencia',
    'revisado_por',
    'revisado_en',
] as const;

export function computeRegistrySha256(): string {
    const payload = {
        collections: [...CANONICAL_COLLECTIONS].sort(),
        append_only: [...APPEND_ONLY_COLLECTIONS].sort(),
        ledger_fields: [...CANONICAL_LEDGER_FIELDS],
    };
    return sha256(JSON.stringify(payload));
}

export interface D2Result {
    ok: boolean;
    registrySha: string;
    detail: string[];
}

export function evaluateD2(manifest: Manifest | null): D2Result {
    const registrySha = computeRegistrySha256();
    const detail = [`registry=sha256:${registrySha.slice(0, 12)}`];
    const unique = new Set<string>(CANONICAL_COLLECTIONS).size;
    let ok =
        unique === CANONICAL_COLLECTIONS.length &&
        APPEND_ONLY_COLLECTIONS.every((c) =>
            (CANONICAL_COLLECTIONS as readonly string[]).includes(c)
        );
    if (!ok) {
        detail.push(
            'registro interno inconsistente: duplicados o append-only fuera del allowlist'
        );
    }
    if (!manifest) {
        detail.push('pin pendiente (sin manifiesto)');
        return { ok, registrySha, detail };
    }
    if (manifest.registry_sha256 !== registrySha) {
        ok = false;
        detail.push(
            'PIN MISMATCH: registry_sha256 del manifiesto != registro del código (usar reconcile --rekey)'
        );
    }
    const actual = manifest.collections.map((c) => c.name).sort();
    const expected: string[] = [...CANONICAL_COLLECTIONS].sort();
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        const missing = expected.filter((n) => !actual.includes(n));
        const extra = actual.filter((n) => !expected.includes(n));
        ok = false;
        detail.push(
            `set de colecciones diverge: faltantes=[${missing.join(', ')}] sobrantes=[${extra.join(', ')}]`
        );
    }
    return { ok, registrySha, detail };
}

export interface D3Result {
    ok: boolean;
    detail: string[];
}

export function evaluateD3(manifest: Manifest | null): D3Result {
    if (!manifest) {
        return {
            ok: false,
            detail: [`no pin manifest (${MANIFEST_REL})`],
        };
    }
    const detail: string[] = [];
    let ok = true;
    for (const c of manifest.collections) {
        const expected = c.n_previo + c.altas_gobernadas - c.exclusiones;
        if (expected !== c.n_actual) {
            ok = false;
            detail.push(
                `${c.name}: ${c.n_previo} + ${c.altas_gobernadas} - ${c.exclusiones} = ${expected} != n_actual ${c.n_actual}`
            );
        }
        if (c.append_only && c.n_actual < c.n_previo) {
            ok = false;
            detail.push(
                `${c.name}: ledger append-only decreció ${c.n_previo} -> ${c.n_actual}`
            );
        }
        if (
            c.n_actual !== c.n_previo &&
            c.evidence.filter((e) => e.trim().length > 0).length === 0
        ) {
            ok = false;
            detail.push(
                `${c.name}: delta ${c.n_actual - c.n_previo} sin evidencia`
            );
        }
    }
    if (ok) {
        detail.push(`${manifest.collections.length} colecciones cuadran`);
    }
    return { ok, detail };
}

export function evaluateLive(
    manifest: Manifest,
    counts: Map<string, number>
): D3Result {
    const detail: string[] = [];
    let ok = true;
    for (const c of manifest.collections) {
        const live = counts.get(c.name);
        if (live === undefined) {
            ok = false;
            detail.push(`${c.name}: sin conteo live`);
            continue;
        }
        if (live !== c.n_actual) {
            ok = false;
            detail.push(
                `${c.name}: live ${live} != pin ${c.n_actual} (reconciliar con evidencia)`
            );
        }
    }
    if (ok) {
        detail.push(`${manifest.collections.length} colecciones live == pin`);
    }
    return { ok, detail };
}

// ---------------------------------------------------------------------------
// Capa 5: manifiesto del pin
// ---------------------------------------------------------------------------

export interface CollectionPin {
    name: string;
    append_only: boolean;
    n_previo: number;
    altas_gobernadas: number;
    exclusiones: number;
    n_actual: number;
    evidence: string[];
}

export interface MilestoneRef {
    ticket: string;
    addendum: string;
    title: string;
    docs: Mirror[];
}

export interface RekeyNote {
    at: string;
    reason: string;
    from: string;
    to: string;
}

export interface Manifest {
    schema: 1;
    ticket: string;
    canonical_version: string;
    generated_at: string;
    live_verified_at: string | null;
    registry_sha256: string;
    ssot: {
        path: string;
        bytes: number;
        sha256: string;
    };
    last_addendum: string;
    genesis: boolean;
    collections: CollectionPin[];
    milestones: MilestoneRef[];
    rekeys: RekeyNote[];
}

export function sha256(input: string | Buffer): string {
    return createHash('sha256').update(input).digest('hex');
}

export function readManifest(root: string): Manifest | null {
    const abs = join(root, MANIFEST_REL);
    if (!existsSync(abs)) return null;
    const raw = readFileSync(abs, 'utf8');
    try {
        return JSON.parse(raw) as Manifest;
    } catch (error) {
        throw new WebDocSyncError(
            `${MANIFEST_REL} no es JSON válido: ${errorMessage(error)}`,
            1
        );
    }
}

export function validateManifestShape(value: unknown): string[] {
    const errors: string[] = [];
    if (typeof value !== 'object' || value === null) {
        return ['manifiesto no es un objeto'];
    }
    const m = value as Record<string, unknown>;
    if (m.schema !== 1) errors.push('schema != 1');
    if (typeof m.ticket !== 'string' || !m.ticket)
        errors.push('ticket inválido');
    if (
        typeof m.canonical_version !== 'string' ||
        !VERSION_ONLY_RE.test(m.canonical_version)
    ) {
        errors.push('canonical_version inválida');
    }
    if (typeof m.registry_sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(m.registry_sha256))
        errors.push('registry_sha256 inválido');
    if (typeof m.last_addendum !== 'string' || !m.last_addendum)
        errors.push('last_addendum inválido');
    if (typeof m.genesis !== 'boolean') errors.push('genesis no booleano');
    const ssot = m.ssot as Record<string, unknown> | undefined;
    if (
        !ssot ||
        typeof ssot.path !== 'string' ||
        typeof ssot.bytes !== 'number' ||
        typeof ssot.sha256 !== 'string'
    ) {
        errors.push('ssot inválido');
    }
    const collections = m.collections;
    if (!Array.isArray(collections) || collections.length === 0) {
        errors.push('collections vacío');
    } else {
        const seen = new Set<string>();
        for (const [i, entry] of collections.entries()) {
            const c = entry as Record<string, unknown>;
            if (typeof c.name !== 'string' || !c.name)
                errors.push(`collections[${i}].name inválido`);
            else if (seen.has(c.name))
                errors.push(`collections[${i}].name duplicado: ${c.name}`);
            else seen.add(c.name);
            if (typeof c.append_only !== 'boolean')
                errors.push(`collections[${i}].append_only no booleano`);
            for (const key of [
                'n_previo',
                'altas_gobernadas',
                'exclusiones',
                'n_actual',
            ]) {
                const n = c[key];
                if (
                    typeof n !== 'number' ||
                    !Number.isInteger(n) ||
                    n < 0
                ) {
                    errors.push(`collections[${i}].${key} inválido`);
                }
            }
            if (
                !Array.isArray(c.evidence) ||
                c.evidence.some((e) => typeof e !== 'string')
            ) {
                errors.push(`collections[${i}].evidence inválido`);
            }
        }
    }
    if (!Array.isArray(m.milestones)) errors.push('milestones inválido');
    if (!Array.isArray(m.rekeys)) errors.push('rekeys inválido');
    return errors;
}

// ---------------------------------------------------------------------------
// Conteo live: SOLO LECTURA. firebase-admin se carga dinámicamente.
// ---------------------------------------------------------------------------

export async function countLiveCollections(
    names: readonly string[]
): Promise<Map<string, number>> {
    const { initializeApp, getApps } = await import('firebase-admin/app');
    const { getFirestore } = await import('firebase-admin/firestore');
    if (getApps().length === 0) {
        initializeApp();
    }
    const db = getFirestore();
    const counts = new Map<string, number>();
    for (const name of names) {
        const snapshot = await db.collection(name).count().get();
        counts.set(name, snapshot.data().count);
    }
    return counts;
}

// ---------------------------------------------------------------------------
// Capa 3: transacción atómica (C5-214 adaptado a Node.js)
// ---------------------------------------------------------------------------

export interface TxWrite {
    path: string;
    content: Buffer;
}

interface JournalTarget {
    path: string;
    tmp: string;
    bak: string;
    sha_before: string;
    sha_after: string;
}

type JournalState =
    | 'prepared'
    | 'temp_written'
    | 'swapping'
    | 'committed';

interface Journal {
    schema: 1;
    id: string;
    pid: number;
    started_at: string;
    state: JournalState;
    targets: JournalTarget[];
}

interface LockInfo {
    pid: number;
    started_at: string;
}

const LOCK_STALE_MS = 10 * 60 * 1000;

function isProcessAlive(pid: number): boolean {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

function writeFileDurable(
    absPath: string,
    content: string | Buffer,
    mode = 0o644
): void {
    const fd = openSync(absPath, 'w', mode);
    try {
        if (typeof content === 'string') writeSync(fd, content);
        else writeSync(fd, content);
        fsyncSync(fd);
    } finally {
        closeSync(fd);
    }
}

function fsyncFile(absPath: string): void {
    try {
        const fd = openSync(absPath, 'r');
        try {
            fsyncSync(fd);
        } finally {
            closeSync(fd);
        }
    } catch {
        // Durabilidad best-effort del backup: no debe romper la transacción.
    }
}

function writeJournal(root: string, journal: Journal): void {
    const abs = join(root, JOURNAL_REL);
    const tmp = `${abs}.tmp`;
    writeFileDurable(tmp, `${JSON.stringify(journal, null, 2)}\n`);
    renameSync(tmp, abs);
}

function readJournal(root: string): Journal | null {
    const abs = join(root, JOURNAL_REL);
    if (!existsSync(abs)) return null;
    try {
        return JSON.parse(readFileSync(abs, 'utf8')) as Journal;
    } catch (error) {
        throw new WebDocSyncError(
            `${JOURNAL_REL} corrupto: ${errorMessage(error)}`,
            3
        );
    }
}

function readLock(abs: string): LockInfo | null {
    try {
        return JSON.parse(readFileSync(abs, 'utf8')) as LockInfo;
    } catch {
        return null;
    }
}

function tryCreateLock(abs: string): boolean {
    try {
        const fd = openSync(abs, 'wx', 0o644);
        try {
            writeSync(
                fd,
                JSON.stringify({
                    pid: process.pid,
                    started_at: new Date().toISOString(),
                })
            );
            fsyncSync(fd);
        } finally {
            closeSync(fd);
        }
        return true;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
        throw new WebDocSyncError(
            `No se pudo adquirir el lock: ${errorMessage(error)}`,
            3
        );
    }
}

function acquireLock(root: string): void {
    const abs = join(root, LOCK_REL);
    if (tryCreateLock(abs)) return;

    const info = readLock(abs);
    const age = info
        ? Date.now() - Date.parse(info.started_at)
        : Number.POSITIVE_INFINITY;
    const alive = info ? isProcessAlive(info.pid) : false;
    if (alive && age < LOCK_STALE_MS) {
        throw new WebDocSyncError(
            `Lock activo de otro proceso (pid ${info?.pid}, ${Math.round(age / 1000)}s). Si es un cuelgue, borrar ${LOCK_REL}.`,
            3
        );
    }
    unlinkSync(abs);
    if (!tryCreateLock(abs)) {
        throw new WebDocSyncError(
            'Otro proceso recreó el lock durante la recuperación',
            3
        );
    }
}

function releaseLock(root: string): void {
    try {
        unlinkSync(join(root, LOCK_REL));
    } catch {
        // El lock ya no existe: nada que liberar.
    }
}

function cleanupArtifacts(root: string, journal: Journal): void {
    for (const target of journal.targets) {
        removeIfExists(join(root, target.tmp));
        removeIfExists(join(root, target.bak));
    }
    removeIfExists(join(root, JOURNAL_REL));
}

function removeIfExists(abs: string): void {
    try {
        rmSync(abs, { force: true });
    } catch {
        // Nunca enmascarar el error original de la transacción.
    }
}

/**
 * Recovery al inicio de cada comando. Matriz:
 *  - prepared/temp_written -> targets intactos; descartar temps y baks.
 *  - swapping             -> por archivo: sha_after => OK; si hay .webbak =>
 *                            restaurar; si sigue en sha_before => OK;
 *                            cualquier otro estado => exit 3 (no adivinar).
 *  - committed            -> limpiar restos.
 */
export function recoverPendingTransaction(
    root: string,
    log: (message: string) => void = () => {}
): 'none' | 'cleaned' | 'rolled_back' | 'completed' {
    const journal = readJournal(root);
    if (!journal) return 'none';

    if (journal.state === 'prepared' || journal.state === 'temp_written') {
        cleanupArtifacts(root, journal);
        log(
            `recovery: transacción ${journal.id} (${journal.state}) -> artefactos descartados`
        );
        return 'cleaned';
    }

    if (journal.state === 'committed') {
        cleanupArtifacts(root, journal);
        log(`recovery: transacción ${journal.id} committed -> restos limpiados`);
        return 'completed';
    }

    let restored = 0;
    for (const target of [...journal.targets].reverse()) {
        const abs = join(root, target.path);
        const current = existsSync(abs) ? sha256(readFileSync(abs)) : ABSENT;
        if (current === target.sha_after) continue;
        const bak = join(root, target.bak);
        if (existsSync(bak)) {
            copyFileSync(bak, abs);
            fsyncFile(abs);
            restored++;
            continue;
        }
        if (current === target.sha_before) continue;
        throw new WebDocSyncError(
            `Recovery ambiguo en ${target.path}: el contenido no coincide con before/after y no hay .webbak. Intervención manual requerida.`,
            3
        );
    }
    cleanupArtifacts(root, journal);
    log(
        `recovery: transacción ${journal.id} (swapping) -> ${restored} archivo(s) restaurados`
    );
    return restored > 0 ? 'rolled_back' : 'completed';
}

/** Recovery perezoso: solo toma el lock si existe un journal pendiente. */
export function recoverIfNeeded(
    root: string,
    log: (message: string) => void = () => {}
): 'none' | 'cleaned' | 'rolled_back' | 'completed' {
    if (!existsSync(join(root, JOURNAL_REL))) return 'none';
    acquireLock(root);
    try {
        return recoverPendingTransaction(root, log);
    } finally {
        releaseLock(root);
    }
}

/**
 * Ejecuta escrituras como una transacción atómica por archivo con journal,
 * temporales `.webtmp`, backups `.webbak` y swap vía fs.rename.
 */
export function runTransaction(
    root: string,
    writes: TxWrite[],
    log: (message: string) => void = () => {}
): string[] {
    if (writes.length === 0) return [];
    const unique = new Map<string, Buffer>();
    for (const write of writes) {
        unique.set(write.path, write.content);
    }

    acquireLock(root);
    try {
        recoverPendingTransaction(root, log);

        const targets: JournalTarget[] = [];
        for (const [rel, content] of unique) {
            const abs = join(root, rel);
            const exists = existsSync(abs);
            targets.push({
                path: rel,
                tmp: `${rel}.webtmp`,
                bak: `${rel}.webbak`,
                sha_before: exists ? sha256(readFileSync(abs)) : ABSENT,
                sha_after: sha256(content),
            });
        }
        const journal: Journal = {
            schema: 1,
            id: randomUUID(),
            pid: process.pid,
            started_at: new Date().toISOString(),
            state: 'prepared',
            targets,
        };
        writeJournal(root, journal);

        for (const target of targets) {
            const abs = join(root, target.path);
            mkdirSync(dirname(abs), { recursive: true });
            const mode = existsSync(abs)
                ? statSync(abs).mode & 0o777
                : 0o644;
            writeFileDurable(
                join(root, target.tmp),
                unique.get(target.path) as Buffer,
                mode
            );
        }
        journal.state = 'temp_written';
        writeJournal(root, journal);

        for (const target of targets) {
            const abs = join(root, target.path);
            if (!existsSync(abs)) continue;
            copyFileSync(abs, join(root, target.bak));
            fsyncFile(join(root, target.bak));
        }
        journal.state = 'swapping';
        writeJournal(root, journal);

        for (const target of targets) {
            renameSync(join(root, target.tmp), join(root, target.path));
        }

        for (const target of targets) {
            const actual = sha256(readFileSync(join(root, target.path)));
            if (actual !== target.sha_after) {
                throw new WebDocSyncError(
                    `Verificación post-escritura falló en ${target.path}`,
                    3
                );
            }
        }

        journal.state = 'committed';
        writeJournal(root, journal);
        cleanupArtifacts(root, journal);
        return [...unique.keys()];
    } catch (error) {
        try {
            recoverPendingTransaction(root, log);
        } catch (recoveryError) {
            log(`rollback falló: ${errorMessage(recoveryError)}`);
        }
        throw error instanceof WebDocSyncError
            ? error
            : new WebDocSyncError(errorMessage(error), 3);
    } finally {
        releaseLock(root);
    }
}
