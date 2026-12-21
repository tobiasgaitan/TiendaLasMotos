#!/usr/bin/env tsx
/**
 * WEB-DOC-SYNC-001 - CLI canónico del doble control documental del frontend.
 *
 * Uso:
 *   npx tsx scripts/web_doc_sync.ts <comando> [flags]
 *
 * Comandos:
 *   check            Valida D1 (tri-header), D2 (naming lock) y D3 (aritmética
 *                    de ledgers). Con --live compara además el conteo físico.
 *   certify          Alinea las 3 cabeceras a la versión canónica (transacción).
 *   append-milestone Registra un hito §34.NN en SSOT/ROADMAP/STATE + pin.
 *   reconcile-hito   Cruza menciones de hitos indexados; --fix corrige STATE/ROADMAP.
 *   backfill         Propone indexar hitos históricos en el manifiesto; --fix indexa
 *                    solo los presentes en los 3 documentos.
 *   reconcile        Con --live: génesis (--genesis) o reconciliación con evidencia.
 *
 * Flags comunes: --json, --dry-run, --version=vX.Y.Z, --fix, --rekey.
 * Exit codes: 0 OK · 1 gate · 2 uso/config · 3 transacción/recovery.
 */
import { readFileSync } from 'node:fs';
import {
    APPEND_ONLY_COLLECTIONS,
    CANONICAL_COLLECTIONS,
    MANIFEST_REL,
    WebDocSyncError,
    computeRegistrySha256,
    countLiveCollections,
    errorMessage,
    evaluateD1,
    evaluateD2,
    evaluateD3,
    evaluateLive,
    findRepoRoot,
    loadMirrorFiles,
    planCertify,
    readManifest,
    recoverIfNeeded,
    resolveCanonicalVersion,
    runTransaction,
    sha256,
    validateManifestShape,
    type CollectionPin,
    type Manifest,
} from './lib/web-doc-sync/core';
import {
    latestAddendum,
    listHitos,
    nextHitoNumber,
    planAppendMilestone,
    planMilestoneFixes,
    proposeBackfill,
    reconcileMilestones,
    withBackfilledMilestones,
} from './lib/web-doc-sync/hitos';

type FlagValue = string | true;
type Flags = Map<string, FlagValue>;

const USAGE = `web_doc_sync - doble control documental del frontend (WEB-DOC-SYNC-001)

Comandos:
  check [--live] [--json] [--version=vX.Y.Z]
  certify [--dry-run] [--version=vX.Y.Z]
  append-milestone --ticket=ID --title=TEXTO --body-file=RUTA
                   [--roadmap-file=RUTA] [--summary=TEXTO] [--date=YYYY-MM-DD]
  reconcile-hito [--fix]
  backfill [--fix]
  reconcile --live --genesis
  reconcile --live [--altas=col:N,...] [--exclusiones=col:N,...]
            --reason="evidencia" [--rekey]

Exit codes: 0 OK · 1 gate · 2 uso/config · 3 transacción/recovery.`;

const out = (message: string): void => {
    console.log(message);
};

function parseArgv(argv: string[]): { command: string | null; flags: Flags } {
    const flags: Flags = new Map();
    let command: string | null = null;
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg.startsWith('--')) {
            const eq = arg.indexOf('=');
            if (eq >= 0) {
                flags.set(arg.slice(2, eq), arg.slice(eq + 1));
            } else {
                const key = arg.slice(2);
                const next = argv[i + 1];
                if (next !== undefined && !next.startsWith('--')) {
                    flags.set(key, next);
                    i++;
                } else {
                    flags.set(key, true);
                }
            }
        } else if (command === null) {
            command = arg;
        } else {
            throw new WebDocSyncError(`Argumento inesperado: ${arg}`, 2);
        }
    }
    return { command, flags };
}

function optionalFlag(flags: Flags, key: string): string | undefined {
    const value = flags.get(key);
    return typeof value === 'string' ? value : undefined;
}

function hasFlag(flags: Flags, key: string): boolean {
    return flags.has(key);
}

function requireFlag(flags: Flags, key: string): string {
    const value = optionalFlag(flags, key);
    if (!value) throw new WebDocSyncError(`Falta --${key}=<valor>`, 2);
    return value;
}

function gateLine(name: string, ok: boolean, detail: string[]): string {
    const dots = '.'.repeat(Math.max(2, 22 - name.length));
    return `${name} ${dots} ${ok ? 'PASS' : 'FAIL'}  ${detail.join(' · ')}`;
}

function versionOf(line: string): string {
    return line.match(/v\d+\.\d+\.\d+/)?.[0] ?? '?';
}

function todayLocal(): string {
    const now = new Date();
    return [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, '0'),
        String(now.getDate()).padStart(2, '0'),
    ].join('-');
}

function requireManifest(root: string): Manifest {
    const manifest = readManifest(root);
    if (!manifest) {
        throw new WebDocSyncError(
            `Falta ${MANIFEST_REL}: ejecutar "reconcile --live --genesis"`,
            1
        );
    }
    const shape = validateManifestShape(manifest);
    if (shape.length > 0) {
        throw new WebDocSyncError(
            `${MANIFEST_REL} inválido: ${shape.join('; ')}`,
            1
        );
    }
    return manifest;
}

function txWrites(writes: Record<string, string>): Array<{
    path: string;
    content: Buffer;
}> {
    return Object.entries(writes).map(([path, content]) => ({
        path,
        content: Buffer.from(content, 'utf8'),
    }));
}

// ---------------------------------------------------------------------------
// check
// ---------------------------------------------------------------------------

async function cmdCheck(flags: Flags): Promise<number> {
    const root = findRepoRoot();
    recoverIfNeeded(root, out);
    const files = loadMirrorFiles(root);
    const canonical = resolveCanonicalVersion(
        files,
        optionalFlag(flags, 'version')
    );
    const manifest = readManifest(root);
    const d1 = evaluateD1(files, canonical.version);
    const d2 = evaluateD2(manifest);
    const d3 = evaluateD3(manifest);

    let live: { ok: boolean; detail: string[] } | undefined;
    if (hasFlag(flags, 'live')) {
        if (!manifest) {
            live = { ok: false, detail: ['--live requiere manifiesto'] };
        } else {
            const counts = await countLiveCollections(CANONICAL_COLLECTIONS);
            live = evaluateLive(manifest, counts);
        }
    }

    const ok = d1.ok && d2.ok && d3.ok && (live?.ok ?? true);
    if (hasFlag(flags, 'json')) {
        out(
            JSON.stringify(
                {
                    canonical,
                    d1,
                    d2,
                    d3,
                    live: live ?? null,
                    result: ok ? 'PASS' : 'FAIL',
                },
                null,
                2
            )
        );
    } else {
        out(`canonical: ${canonical.version} (source: ${canonical.source})`);
        out(gateLine('D1 tri-header', d1.ok, d1.detail));
        out(gateLine('D2 naming lock', d2.ok, d2.detail));
        out(gateLine('D3 ledger arithmetic', d3.ok, d3.detail));
        if (live) out(gateLine('LIVE snapshot', live.ok, live.detail));
        out(`RESULT: ${ok ? 'PASS' : 'FAIL'}`);
    }
    return ok ? 0 : 1;
}

// ---------------------------------------------------------------------------
// certify
// ---------------------------------------------------------------------------

function cmdCertify(flags: Flags): number {
    const root = findRepoRoot();
    recoverIfNeeded(root, out);
    const files = loadMirrorFiles(root);
    const canonical = resolveCanonicalVersion(
        files,
        optionalFlag(flags, 'version')
    );
    out(`canonical: ${canonical.version} (source: ${canonical.source})`);
    const plan = planCertify(files, canonical.version);

    if (hasFlag(flags, 'dry-run')) {
        for (const change of plan.changes) {
            out(
                `  ${change.path}: L${change.line} ${versionOf(change.from)} -> ${versionOf(change.to)}`
            );
        }
        out(
            `dry-run: ${Object.keys(plan.writes).length} archivo(s) cambiarían; ${plan.unchanged.length} sin cambios`
        );
        return 0;
    }

    const post = { ...files, ...plan.writes };
    const postD1 = evaluateD1(post, canonical.version);
    if (!postD1.ok) {
        console.error(gateLine('D1 post-certify', false, postD1.detail));
        return 1;
    }

    if (Object.keys(plan.writes).length > 0) {
        const written = runTransaction(root, txWrites(plan.writes), out);
        out(`transacción: ${written.length} archivo(s) escritos atómicamente`);
    } else {
        out('transacción: nada que escribir (cabeceras ya alineadas)');
    }
    for (const change of plan.changes) {
        out(
            `  ${change.path}: L${change.line} ${versionOf(change.from)} -> ${versionOf(change.to)}`
        );
    }
    for (const path of plan.unchanged) {
        out(`  ${path}: sin cambios`);
    }

    const finalD1 = evaluateD1(loadMirrorFiles(root), canonical.version);
    out(gateLine('D1 post-certify', finalD1.ok, finalD1.detail));
    return finalD1.ok ? 0 : 1;
}

// ---------------------------------------------------------------------------
// append-milestone
// ---------------------------------------------------------------------------

function cmdAppendMilestone(flags: Flags): number {
    const root = findRepoRoot();
    recoverIfNeeded(root, out);
    const files = loadMirrorFiles(root);
    const manifest = requireManifest(root);
    const canonical = resolveCanonicalVersion(files);
    const d1 = evaluateD1(files, canonical.version);
    if (!d1.ok) {
        throw new WebDocSyncError(
            `D1 debe estar en verde antes de append-milestone: ${d1.detail.join(' · ')}`,
            1
        );
    }

    const ticket = requireFlag(flags, 'ticket');
    const title = requireFlag(flags, 'title');
    const body = readFileSync(requireFlag(flags, 'body-file'), 'utf8');
    const roadmapFile = optionalFlag(flags, 'roadmap-file');
    const date = optionalFlag(flags, 'date') ?? todayLocal();
    const summary =
        optionalFlag(flags, 'summary') ??
        `${ticket}: ${title} registrado en SSOT/ROADMAP/STATE.`;
    const num = nextHitoNumber(listHitos(files['Documento_Maestro_Pagina.md']));
    const roadmapBlock =
        roadmapFile !== undefined
            ? readFileSync(roadmapFile, 'utf8')
            : `## ${ticket} — ${title} (${date})\n\n- [x] Implementado y registrado en SSOT §34.${num}.\n- [x] Pin de snapshot actualizado (\`${MANIFEST_REL}\`).\n`;

    const plan = planAppendMilestone(files, manifest, {
        ticket,
        title,
        body,
        roadmapBlock,
        summary,
        date,
    });
    if (!plan) {
        out(`append-milestone: ${ticket} ya registrado en el SSOT (no-op)`);
        return 0;
    }

    const written = runTransaction(root, txWrites(plan.writes), out);
    out(
        `append-milestone: ${ticket} -> ${plan.addendum} (${written.length} archivos en una transacción)`
    );

    const d2 = evaluateD2(plan.manifest);
    const d3 = evaluateD3(plan.manifest);
    const postD1 = evaluateD1(loadMirrorFiles(root), canonical.version);
    out(gateLine('D1 post-append', postD1.ok, postD1.detail));
    out(gateLine('D2 post-append', d2.ok, d2.detail));
    out(gateLine('D3 post-append', d3.ok, d3.detail));
    return postD1.ok && d2.ok && d3.ok ? 0 : 1;
}

// ---------------------------------------------------------------------------
// reconcile-hito / backfill
// ---------------------------------------------------------------------------

function cmdReconcileHito(flags: Flags): number {
    const root = findRepoRoot();
    recoverIfNeeded(root, out);
    const files = loadMirrorFiles(root);
    const manifest = requireManifest(root);
    const checks = reconcileMilestones(files, manifest);
    if (checks.length === 0) {
        out('reconcile-hito: sin hitos indexados');
        return 0;
    }
    for (const check of checks) {
        out(
            `${check.ticket} (${check.addendum}): ${
                check.missing.length === 0
                    ? 'OK'
                    : `falta ${check.missing.join(', ')}`
            }`
        );
    }
    const problems = checks.filter((c) => c.missing.length > 0);
    if (hasFlag(flags, 'fix') && problems.length > 0) {
        const { writes, unfixable } = planMilestoneFixes(files, problems);
        if (Object.keys(writes).length > 0) {
            runTransaction(root, txWrites(writes), out);
            out(`reconcile-hito: ${Object.keys(writes).length} archivo(s) corregidos`);
        }
        for (const item of unfixable) console.error(`  ${item}`);
        return unfixable.length > 0 ? 1 : 0;
    }
    return problems.length === 0 ? 0 : 1;
}

function cmdBackfill(flags: Flags): number {
    const root = findRepoRoot();
    recoverIfNeeded(root, out);
    const files = loadMirrorFiles(root);
    const manifest = requireManifest(root);
    const proposals = proposeBackfill(files, manifest);
    if (proposals.length === 0) {
        out('backfill: índice de hitos completo');
        return 0;
    }
    for (const proposal of proposals) {
        out(
            `${proposal.addendum} ${proposal.ticket}: docs=[${proposal.docs.join(', ')}]${
                proposal.docs.length < 3 ? ' GAP' : ''
            }`
        );
    }
    if (!hasFlag(flags, 'fix')) {
        out(
            `backfill: ${proposals.length} propuesta(s) (usar --fix para indexar las completas)`
        );
        return 0;
    }
    const { manifest: next, indexed, gaps } = withBackfilledMilestones(
        manifest,
        proposals
    );
    if (indexed.length > 0) {
        runTransaction(
            root,
            [
                {
                    path: MANIFEST_REL,
                    content: Buffer.from(
                        `${JSON.stringify(next, null, 2)}\n`,
                        'utf8'
                    ),
                },
            ],
            out
        );
    }
    out(
        `backfill: ${indexed.length} indexado(s); ${gaps.length} gap(s) histórico(s) no indexado(s)`
    );
    return 0;
}

// ---------------------------------------------------------------------------
// reconcile
// ---------------------------------------------------------------------------

function parseCountsFlag(flags: Flags, key: string): Map<string, number> {
    const counts = new Map<string, number>();
    const raw = optionalFlag(flags, key);
    if (!raw) return counts;
    for (const part of raw.split(',')) {
        const [name, value] = part.split(':');
        if (!name || value === undefined || !/^\d+$/.test(value)) {
            throw new WebDocSyncError(
                `--${key} inválido: "${part}" (formato coleccion:N)`,
                2
            );
        }
        counts.set(name, Number(value));
    }
    return counts;
}

async function cmdReconcile(flags: Flags): Promise<number> {
    const root = findRepoRoot();
    recoverIfNeeded(root, out);
    const files = loadMirrorFiles(root);
    const canonical = resolveCanonicalVersion(files);
    const d1 = evaluateD1(files, canonical.version);
    if (!d1.ok) {
        throw new WebDocSyncError(
            `D1 debe estar en verde para reconciliar: ${d1.detail.join(' · ')}`,
            1
        );
    }
    if (!hasFlag(flags, 'live')) {
        throw new WebDocSyncError(
            'reconcile requiere --live (el conteo es solo lectura)',
            2
        );
    }

    const previous = readManifest(root);
    const genesis = hasFlag(flags, 'genesis');
    if (genesis && previous) {
        throw new WebDocSyncError(
            `Ya existe ${MANIFEST_REL}; usar reconcile sin --genesis`,
            1
        );
    }
    if (!genesis && !previous) {
        throw new WebDocSyncError(
            `No existe ${MANIFEST_REL}; usar reconcile --live --genesis`,
            1
        );
    }

    const counts = await countLiveCollections(CANONICAL_COLLECTIONS);
    const registrySha = computeRegistrySha256();
    const hitos = listHitos(files['Documento_Maestro_Pagina.md']);
    const ssotPin = {
        path: 'Documento_Maestro_Pagina.md',
        bytes: Buffer.byteLength(files['Documento_Maestro_Pagina.md']),
        sha256: sha256(files['Documento_Maestro_Pagina.md']),
    };
    const appendOnly = new Set<string>(APPEND_ONLY_COLLECTIONS);

    if (genesis) {
        const collections: CollectionPin[] = CANONICAL_COLLECTIONS.map(
            (name) => {
                const count = counts.get(name);
                if (count === undefined) {
                    throw new WebDocSyncError(
                        `Sin conteo live para ${name}`,
                        1
                    );
                }
                return {
                    name,
                    append_only: appendOnly.has(name),
                    n_previo: count,
                    altas_gobernadas: 0,
                    exclusiones: 0,
                    n_actual: count,
                    evidence: [],
                };
            }
        );
        const manifest: Manifest = {
            schema: 1,
            ticket: 'WEB-DOC-SYNC-001',
            canonical_version: canonical.version,
            generated_at: new Date().toISOString(),
            live_verified_at: new Date().toISOString(),
            registry_sha256: registrySha,
            ssot: ssotPin,
            last_addendum: latestAddendum(hitos),
            genesis: true,
            collections,
            milestones: [],
            rekeys: [],
        };
        const shape = validateManifestShape(manifest);
        if (shape.length > 0) {
            throw new WebDocSyncError(
                `manifiesto de génesis inválido: ${shape.join('; ')}`,
                1
            );
        }
        runTransaction(
            root,
            [
                {
                    path: MANIFEST_REL,
                    content: Buffer.from(
                        `${JSON.stringify(manifest, null, 2)}\n`,
                        'utf8'
                    ),
                },
            ],
            out
        );
        out(
            `reconcile: génesis escrito en ${MANIFEST_REL} (${collections.length} colecciones, solo lectura)`
        );
        for (const collection of collections) {
            out(`  ${collection.name}: ${collection.n_actual}`);
        }
        const d3 = evaluateD3(manifest);
        out(gateLine('D3 post-genesis', d3.ok, d3.detail));
        return d3.ok ? 0 : 1;
    }

    const manifest = previous as Manifest;
    const shape = validateManifestShape(manifest);
    if (shape.length > 0) {
        throw new WebDocSyncError(
            `${MANIFEST_REL} inválido: ${shape.join('; ')}`,
            1
        );
    }
    const altas = parseCountsFlag(flags, 'altas');
    const exclusiones = parseCountsFlag(flags, 'exclusiones');
    const reason = optionalFlag(flags, 'reason');
    const rekey = hasFlag(flags, 'rekey');
    const known = new Set(manifest.collections.map((c) => c.name));
    for (const name of [...altas.keys(), ...exclusiones.keys()]) {
        if (!known.has(name)) {
            throw new WebDocSyncError(
                `--altas/--exclusiones referencia una colección desconocida: ${name}`,
                2
            );
        }
    }
    if (manifest.registry_sha256 !== registrySha && !rekey) {
        throw new WebDocSyncError(
            'registry_sha256 diverge; usar --rekey --reason="..." solo si el renombre es intencional',
            1
        );
    }
    if (rekey && !reason) {
        throw new WebDocSyncError('--rekey requiere --reason', 2);
    }

    const problems: string[] = [];
    const collections: CollectionPin[] = manifest.collections.map((prev) => {
        const live = counts.get(prev.name);
        if (live === undefined) {
            problems.push(`${prev.name}: sin conteo live`);
            return prev;
        }
        const a = altas.get(prev.name) ?? 0;
        const e = exclusiones.get(prev.name) ?? 0;
        const expected = prev.n_actual + a - e;
        if (expected !== live) {
            problems.push(
                `${prev.name}: ${prev.n_actual} + ${a} - ${e} = ${expected} != live ${live}`
            );
        }
        if (prev.append_only && live < prev.n_actual) {
            problems.push(
                `${prev.name}: append-only decreció ${prev.n_actual} -> ${live}`
            );
        }
        const delta = live - prev.n_actual;
        if (delta !== 0 && !reason) {
            problems.push(`${prev.name}: delta ${delta} sin --reason (evidencia)`);
        }
        return {
            ...prev,
            n_previo: prev.n_actual,
            altas_gobernadas: a,
            exclusiones: e,
            n_actual: live,
            evidence: delta !== 0 && reason ? [reason] : [],
        };
    });
    if (problems.length > 0) {
        for (const problem of problems) console.error(`  ${problem}`);
        throw new WebDocSyncError(
            `reconcile abortado: ${problems.length} inconsistencia(s)`,
            1
        );
    }

    const next: Manifest = {
        ...manifest,
        genesis: false,
        live_verified_at: new Date().toISOString(),
        canonical_version: canonical.version,
        ssot: ssotPin,
        last_addendum: latestAddendum(hitos),
        registry_sha256: registrySha,
        collections,
        rekeys:
            rekey && reason
                ? [
                      ...manifest.rekeys,
                      {
                          at: new Date().toISOString(),
                          reason,
                          from: manifest.registry_sha256,
                          to: registrySha,
                      },
                  ]
                : manifest.rekeys,
    };
    const d3 = evaluateD3(next);
    if (!d3.ok) {
        throw new WebDocSyncError(
            `reconcile produjo un manifiesto inconsistente: ${d3.detail.join(' · ')}`,
            1
        );
    }
    runTransaction(
        root,
        [
            {
                path: MANIFEST_REL,
                content: Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'),
            },
        ],
        out
    );
    out(`reconcile: ${MANIFEST_REL} actualizado (solo lectura de Firestore)`);
    out(gateLine('D3 post-reconcile', d3.ok, d3.detail));
    return 0;
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

async function main(argv: string[]): Promise<number> {
    const { command, flags } = parseArgv(argv);
    switch (command) {
        case 'check':
            return cmdCheck(flags);
        case 'certify':
            return cmdCertify(flags);
        case 'append-milestone':
            return cmdAppendMilestone(flags);
        case 'reconcile-hito':
            return cmdReconcileHito(flags);
        case 'backfill':
            return cmdBackfill(flags);
        case 'reconcile':
            return cmdReconcile(flags);
        case null:
        case 'help':
        case '--help':
            out(USAGE);
            return 0;
        default:
            throw new WebDocSyncError(`Comando desconocido: ${command}`, 2);
    }
}

main(process.argv.slice(2))
    .then((code) => {
        process.exitCode = code;
    })
    .catch((error: unknown) => {
        if (error instanceof WebDocSyncError) {
            console.error(`ERROR: ${error.message}`);
            process.exitCode = error.exitCode;
        } else {
            console.error(`ERROR inesperado: ${errorMessage(error)}`);
            process.exitCode = 1;
        }
    });
