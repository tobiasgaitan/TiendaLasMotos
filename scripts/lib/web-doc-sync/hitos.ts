/**
 * WEB-DOC-SYNC-001 - Hitos del SSOT y sincronización documental.
 *
 * Responsabilidades:
 * - numerar y localizar addenda §34.NN (el formato histórico es inconsistente:
 *   `## §34.36 — ...` y `34.37 ...` conviven),
 * - construir el append idempotente de un hito en SSOT/ROADMAP/STATE,
 * - reconciliar menciones cruzadas y backfill del índice del manifiesto.
 *
 * Nunca usa `sed` global: cada edición está anclada a una línea identificada.
 */
import {
    HEADER_WINDOW,
    MANIFEST_REL,
    ROADMAP_REL,
    SSOT_REL,
    STATE_REL,
    WebDocSyncError,
    sha256,
    type Manifest,
    type MilestoneRef,
    type Mirror,
} from './core';

export interface Hito {
    num: number;
    line: number;
    heading: string;
    ticket: string | null;
}

const HITO_RE = /^(?:#{1,4}\s*)?§?34\.(\d+)(?:\s*[—–-]\s*|\s+)(.+)$/;
const TICKET_RE = /\b[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+\b/;
const PLACEHOLDER_RE = /\b(TBD|TODO|PENDING)\b|<[A-Z][A-Z0-9_ -]*>/;

export function mirrorPath(mirror: Mirror): string {
    switch (mirror) {
        case 'SSOT':
            return SSOT_REL;
        case 'STATE':
            return STATE_REL;
        case 'ROADMAP':
            return ROADMAP_REL;
    }
}

export function extractTicket(text: string): string | null {
    const match = text.match(TICKET_RE);
    return match ? match[0] : null;
}

export function listHitos(ssot: string): Hito[] {
    const out: Hito[] = [];
    const lines = ssot.split('\n');
    for (const [index, line] of lines.entries()) {
        if (HITO_RE.test(line)) {
            const match = line.match(HITO_RE) as RegExpMatchArray;
            out.push({
                num: Number(match[1]),
                line: index + 1,
                heading: line.trim(),
                ticket: extractTicket(match[2]),
            });
        }
    }
    return out;
}

export function nextHitoNumber(hitos: Hito[]): number {
    return hitos.reduce((max, h) => Math.max(max, h.num), 0) + 1;
}

export function latestAddendum(hitos: Hito[]): string {
    const max = hitos.reduce((m, h) => Math.max(m, h.num), 0);
    return `§34.${max}`;
}

export function findHitoByTicket(ssot: string, ticket: string): Hito | null {
    return listHitos(ssot).find((h) => h.ticket === ticket) ?? null;
}

/** Valida que el cuerpo sea evidencia real y no una plantilla. */
export function assertBodyIsEvidence(body: string): void {
    if (body.trim().length === 0) {
        throw new WebDocSyncError('El cuerpo del hito está vacío', 2);
    }
    const match = body.match(PLACEHOLDER_RE);
    if (match) {
        throw new WebDocSyncError(
            `El cuerpo del hito contiene un placeholder ("${match[0]}"). Solo se registra evidencia real.`,
            2
        );
    }
}

export function ensureTrailingNewline(text: string): string {
    return text.endsWith('\n') ? text : `${text}\n`;
}

/** Añade un bloque al final dejando exactamente una línea en blanco de separación. */
export function appendBlock(document: string, block: string): string {
    const base = ensureTrailingNewline(document).replace(/\n+$/, '\n');
    return `${base}\n${block.replace(/\n+$/, '')}\n`;
}

export function renderAddendum(
    num: number,
    ticket: string,
    title: string,
    body: string
): string {
    return `## §34.${num} — ${ticket} — ${title}\n\n${body.trim()}\n`;
}

export interface AppendMilestoneInput {
    ticket: string;
    title: string;
    body: string;
    roadmapBlock: string;
    summary: string;
    date: string;
}

export interface AppendMilestonePlan {
    writes: Record<string, string>;
    manifest: Manifest;
    addendum: string;
    hito: number;
}

function updateStateActivity(
    state: string,
    date: string,
    summary: string
): string {
    const lines = state.split('\n');
    let hit = false;
    for (let i = 0; i < Math.min(lines.length, HEADER_WINDOW); i++) {
        if (!lines[i].startsWith('**Última actividad:**')) continue;
        lines[i] = `**Última actividad:** ${date} — ${summary}`;
        hit = true;
        break;
    }
    if (!hit) {
        throw new WebDocSyncError(
            `${STATE_REL} no tiene la línea **Última actividad:** en la cabecera`,
            1
        );
    }
    return lines.join('\n');
}

/**
 * Plan del append de hito. Devuelve null si el ticket ya está registrado
 * (idempotencia). No escribe: el llamador ejecuta la transacción.
 */
export function planAppendMilestone(
    files: Record<string, string>,
    manifest: Manifest,
    input: AppendMilestoneInput
): AppendMilestonePlan | null {
    const ssot = files[SSOT_REL];
    const state = files[STATE_REL];
    const roadmap = files[ROADMAP_REL];
    if (ssot === undefined || state === undefined || roadmap === undefined) {
        throw new WebDocSyncError('Faltan espejos para append-milestone', 1);
    }
    if (findHitoByTicket(ssot, input.ticket)) return null;

    assertBodyIsEvidence(input.body);
    assertBodyIsEvidence(input.roadmapBlock);

    const hitos = listHitos(ssot);
    const num = nextHitoNumber(hitos);
    const addendum = `§34.${num}`;

    const newSsot = appendBlock(
        ssot,
        renderAddendum(num, input.ticket, input.title, input.body)
    );
    const newRoadmap = appendBlock(roadmap, input.roadmapBlock);
    const newState = appendBlock(
        updateStateActivity(state, input.date, input.summary),
        [
            `## Implementación ${input.ticket} — ${input.title} (${input.date})`,
            `- **Estado:** IMPLEMENTADO LOCALMENTE; certificación final en \`.planning/phases/050-web-doc-sync-001/VERIFICATION.md\`.`,
            `- **Registro:** SSOT ${addendum} · ROADMAP ${input.ticket} · pin \`${MANIFEST_REL}\` actualizado.`,
            `- **Resumen:** ${input.summary}`,
        ].join('\n')
    );

    const milestone: MilestoneRef = {
        ticket: input.ticket,
        addendum,
        title: input.title,
        docs: ['SSOT', 'STATE', 'ROADMAP'],
    };
    const newManifest: Manifest = {
        ...manifest,
        last_addendum: addendum,
        ssot: {
            path: SSOT_REL,
            bytes: Buffer.byteLength(newSsot),
            sha256: sha256(newSsot),
        },
        milestones: [
            ...manifest.milestones.filter(
                (m) => m.ticket !== input.ticket
            ),
            milestone,
        ],
    };

    return {
        writes: {
            [SSOT_REL]: newSsot,
            [ROADMAP_REL]: newRoadmap,
            [STATE_REL]: newState,
            [MANIFEST_REL]: `${JSON.stringify(newManifest, null, 2)}\n`,
        },
        manifest: newManifest,
        addendum,
        hito: num,
    };
}

export interface MilestoneCheck {
    ticket: string;
    addendum: string;
    missing: Mirror[];
}

export function reconcileMilestones(
    files: Record<string, string>,
    manifest: Manifest
): MilestoneCheck[] {
    return manifest.milestones.map((milestone) => {
        const missing = (['SSOT', 'STATE', 'ROADMAP'] as Mirror[]).filter(
            (mirror) =>
                !(files[mirrorPath(mirror)] ?? '').includes(milestone.ticket)
        );
        return {
            ticket: milestone.ticket,
            addendum: milestone.addendum,
            missing,
        };
    });
}

export function planMilestoneFixes(
    files: Record<string, string>,
    checks: MilestoneCheck[]
): { writes: Record<string, string>; unfixable: string[] } {
    let state = files[STATE_REL] ?? '';
    let roadmap = files[ROADMAP_REL] ?? '';
    const unfixable: string[] = [];
    for (const check of checks) {
        if (check.missing.includes('SSOT')) {
            unfixable.push(
                `${check.ticket}: falta el addendum ${check.addendum} en el SSOT (intervención manual)`
            );
        }
        if (check.missing.includes('STATE')) {
            state = appendBlock(
                state,
                `- ${check.ticket}: registro cruzado de ${check.addendum} (reconcile-hito).`
            );
        }
        if (check.missing.includes('ROADMAP')) {
            roadmap = appendBlock(
                roadmap,
                `- ${check.ticket}: registro cruzado de ${check.addendum} (reconcile-hito).`
            );
        }
    }
    const writes: Record<string, string> = {};
    if (state !== files[STATE_REL]) writes[STATE_REL] = state;
    if (roadmap !== files[ROADMAP_REL]) writes[ROADMAP_REL] = roadmap;
    return { writes, unfixable };
}

export interface BackfillProposal {
    ticket: string;
    addendum: string;
    docs: Mirror[];
}

export function proposeBackfill(
    files: Record<string, string>,
    manifest: Manifest
): BackfillProposal[] {
    const known = new Set(manifest.milestones.map((m) => m.ticket));
    const seen = new Set<string>();
    const proposals: BackfillProposal[] = [];
    for (const hito of listHitos(files[SSOT_REL] ?? '')) {
        if (!hito.ticket || known.has(hito.ticket) || seen.has(hito.ticket)) {
            continue;
        }
        seen.add(hito.ticket);
        const docs = (['SSOT', 'STATE', 'ROADMAP'] as Mirror[]).filter(
            (mirror) =>
                (files[mirrorPath(mirror)] ?? '').includes(
                    hito.ticket as string
                )
        );
        proposals.push({
            ticket: hito.ticket,
            addendum: `§34.${hito.num}`,
            docs,
        });
    }
    return proposals;
}

export function withBackfilledMilestones(
    manifest: Manifest,
    proposals: BackfillProposal[]
): {
    manifest: Manifest;
    indexed: BackfillProposal[];
    gaps: BackfillProposal[];
} {
    const indexed = proposals.filter((p) => p.docs.length === 3);
    const gaps = proposals.filter((p) => p.docs.length < 3);
    return {
        manifest: {
            ...manifest,
            milestones: [
                ...manifest.milestones,
                ...indexed.map((p) => ({
                    ticket: p.ticket,
                    addendum: p.addendum,
                    title: `Backfill ${p.addendum}`,
                    docs: p.docs,
                })),
            ],
        },
        indexed,
        gaps,
    };
}
