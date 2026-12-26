#!/usr/bin/env tsx
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const POLICY_REL = '.planning/tooling/thermos-policy.json';
export const PSD_REL = 'Documento_Maestro_Pagina.md';
export const CHESTERTON_FILE = 'src/lib/firebase-admin.ts';

const CHESTERTON_PATTERN = /eval\(["']require\(["']firebase-admin/;
const UAT_MARKER = /UAT.*(CERTIFICAD|PASS)/i;

export interface FileOverride {
    match: string;
    rule: string;
    exempt: boolean;
    threshold?: number;
    scope?: string;
}

export interface HotfixCascade {
    enabled: boolean;
    windowHours: number;
    minCommitsPerFile: number;
    scope: string;
    severity: 'warning' | 'block';
    requireInterveningUatMarker: boolean;
}

export interface BetaGating {
    enabled: boolean;
    scope: string;
    maxAddedLines: number;
    action: 'block' | 'warn';
    bypassWithUatCertified: boolean;
    warningWhenBypassed: boolean;
}

export interface ThermosPolicy {
    schema: number;
    ticket: string;
    note?: string;
    fileOverrides: FileOverride[];
    hotfixCascade: HotfixCascade;
    chestertonWhitelist: string[];
    betaGating: BetaGating;
}

export interface CommitTouch {
    hash: string;
    date: string;
    message: string;
    files: string[];
}

export interface CascadeWarning {
    file: string;
    commits: string[];
    first: string;
    last: string;
    severity: string;
}

export interface SizeGateResult {
    blocked: boolean;
    warning: boolean;
    reason: string;
    addedLines: number;
}

export function findRepoRoot(start = process.cwd()): string {
    let dir = start;
    for (;;) {
        if (existsSync(join(dir, '.planning')) || existsSync(join(dir, '.git'))) return dir;
        const parent = dirname(dir);
        if (parent === dir) return start;
        dir = parent;
    }
}

export function loadPolicy(root = findRepoRoot()): ThermosPolicy {
    return JSON.parse(readFileSync(join(root, POLICY_REL), 'utf8')) as ThermosPolicy;
}

export function globToRegExp(pattern: string): RegExp {
    let out = '^';
    for (let i = 0; i < pattern.length; i++) {
        const ch = pattern[i];
        if (ch === '*') {
            if (pattern[i + 1] === '*') {
                i++;
                if (pattern[i + 1] === '/') {
                    i++;
                    out += '(?:.*/)?';
                } else {
                    out += '.*';
                }
            } else {
                out += '[^/]*';
            }
        } else if (ch === '?') {
            out += '[^/]';
        } else {
            out += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
        }
    }
    return new RegExp(`${out}$`);
}

export function isFileSizeExempt(policy: ThermosPolicy, relPath: string): boolean {
    const normalized = relPath.split('\\').join('/');
    return policy.fileOverrides.some((rule) => {
        if (rule.rule !== 'file-size-1000' || rule.exempt !== true) return false;
        if (rule.scope === 'root' && normalized.includes('/')) return false;
        return globToRegExp(rule.match).test(normalized);
    });
}

export interface ChestertonCheck {
    ok: boolean;
    missing: string[];
}

export function checkChesterton(source: string, policy: ThermosPolicy): ChestertonCheck {
    const missing: string[] = [];
    if (!source.includes('Valla de Chesterton')) missing.push('comentario "Valla de Chesterton"');
    if (!CHESTERTON_PATTERN.test(source)) missing.push('patrón eval("require(\'firebase-admin/...\')")');
    for (const token of ['Valla de Chesterton', 'WEB-029', 'QUICK-023']) {
        if (!policy.chestertonWhitelist.includes(token)) missing.push(`whitelist sin "${token}"`);
    }
    return { ok: missing.length === 0, missing };
}

export function evaluateHotfixCascade(commits: CommitTouch[], policy: ThermosPolicy): CascadeWarning[] {
    const cfg = policy.hotfixCascade;
    if (!cfg.enabled) return [];
    const windowMs = cfg.windowHours * 3_600_000;
    const byFile = new Map<string, CommitTouch[]>();
    for (const commit of commits) {
        for (const file of commit.files) {
            if (!file.startsWith('src/')) continue;
            const list = byFile.get(file) ?? [];
            list.push(commit);
            byFile.set(file, list);
        }
    }
    const warnings: CascadeWarning[] = [];
    for (const [file, list] of byFile) {
        if (list.length < cfg.minCommitsPerFile) continue;
        const sorted = [...list].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
        const first = Date.parse(sorted[0].date);
        const last = Date.parse(sorted[sorted.length - 1].date);
        if (last - first > windowMs) continue;
        const hasInterveningUat = sorted.some((commit) => {
            const at = Date.parse(commit.date);
            return at > first && at < last && UAT_MARKER.test(commit.message);
        });
        if (cfg.requireInterveningUatMarker && hasInterveningUat) continue;
        warnings.push({
            file,
            commits: sorted.map((commit) => commit.hash),
            first: sorted[0].date,
            last: sorted[sorted.length - 1].date,
            severity: cfg.severity,
        });
    }
    return warnings.sort((a, b) => a.file.localeCompare(b.file));
}

export function evaluateSizeGate(addedLines: number, uatCertified: boolean, policy: ThermosPolicy): SizeGateResult {
    const cfg = policy.betaGating;
    if (!cfg.enabled) {
        return { blocked: false, warning: false, reason: 'betaGating deshabilitado', addedLines };
    }
    if (addedLines <= cfg.maxAddedLines) {
        return { blocked: false, warning: false, reason: `${addedLines} líneas añadidas <= ${cfg.maxAddedLines}`, addedLines };
    }
    if (uatCertified && cfg.bypassWithUatCertified) {
        return {
            blocked: false,
            warning: cfg.warningWhenBypassed,
            reason: `${addedLines} > ${cfg.maxAddedLines} con UAT certificada: permitido con advertencia`,
            addedLines,
        };
    }
    return {
        blocked: true,
        warning: false,
        reason: `${addedLines} > ${cfg.maxAddedLines} sin UAT certificada`,
        addedLines,
    };
}

export function validatePolicy(policy: ThermosPolicy): string[] {
    const errors: string[] = [];
    if (policy.schema !== 1) errors.push('schema debe ser 1');
    if (!isFileSizeExempt(policy, PSD_REL)) errors.push(`fileOverrides no exime ${PSD_REL}`);
    if (!isFileSizeExempt(policy, '.planning/STATE.md')) errors.push('fileOverrides no exime .planning/**/*.md');
    if (isFileSizeExempt(policy, 'src/app/page.tsx')) errors.push('fileOverrides exime src/ sin justificación');
    const psd = policy.fileOverrides.find((rule) => rule.match === PSD_REL);
    if (!psd || psd.threshold === undefined || psd.threshold < 2000) errors.push('PSD threshold debe ser >= 2000');
    for (const token of ['Valla de Chesterton', 'WEB-029', 'QUICK-023', 'eval(require', 'eval("require']) {
        if (!policy.chestertonWhitelist.includes(token)) errors.push(`chestertonWhitelist sin "${token}"`);
    }
    if (!(policy.hotfixCascade.windowHours > 0)) errors.push('hotfixCascade.windowHours inválido');
    if (!(policy.hotfixCascade.minCommitsPerFile > 1)) errors.push('hotfixCascade.minCommitsPerFile inválido');
    if (!(policy.betaGating.maxAddedLines > 0)) errors.push('betaGating.maxAddedLines inválido');
    return errors;
}

function git(root: string, args: string[]): string {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8' });
}

function parseLog(raw: string): CommitTouch[] {
    const commits: CommitTouch[] = [];
    let current: CommitTouch | null = null;
    for (const line of raw.split('\n')) {
        if (line.startsWith('COMMIT ')) {
            if (current) commits.push(current);
            const [, hash, date, ...rest] = line.split(' ');
            current = { hash, date, message: rest.join(' '), files: [] };
        } else if (current && line.trim()) {
            current.files.push(line.trim());
        }
    }
    if (current) commits.push(current);
    return commits;
}

function hasFlag(argv: string[], flag: string): boolean {
    return argv.includes(flag);
}

function flagValue(argv: string[], flag: string): string | undefined {
    const withEq = argv.find((arg) => arg.startsWith(`${flag}=`));
    if (withEq) return withEq.slice(flag.length + 1);
    const index = argv.indexOf(flag);
    return index >= 0 ? argv[index + 1] : undefined;
}

function cmdCheck(root: string): number {
    const policy = loadPolicy(root);
    const errors = validatePolicy(policy);
    console.log(`thermos-policy ....... ${errors.length === 0 ? 'PASS' : 'FAIL'}  schema=${policy.schema} · PSD exento · .planning exento`);
    for (const error of errors) console.error(`  - ${error}`);
    const source = readFileSync(join(root, CHESTERTON_FILE), 'utf8');
    const chesterton = checkChesterton(source, policy);
    console.log(`chesterton-guard ..... ${chesterton.ok ? 'PASS' : 'FAIL'}  ${chesterton.ok ? 'Valla de Chesterton + eval require intactos' : chesterton.missing.join(' · ')}`);
    const ok = errors.length === 0 && chesterton.ok;
    console.log(`RESULT: ${ok ? 'PASS' : 'FAIL'}`);
    return ok ? 0 : 1;
}

function cmdScanHotfix(root: string, argv: string[]): number {
    const policy = loadPolicy(root);
    const since = flagValue(argv, '--since') ?? `${policy.hotfixCascade.windowHours}h`;
    const raw = git(root, [
        'log',
        `--since=${since.replace(/h$/, ' hours')} ago`,
        '--pretty=format:COMMIT %h %ad %s',
        '--date=iso-strict',
        '--name-only',
        '--',
        'src',
    ]);
    const warnings = evaluateHotfixCascade(parseLog(raw), policy);
    if (warnings.length === 0) {
        console.log(`hotfix-cascade ....... PASS  sin cascadas en src/ (ventana ${policy.hotfixCascade.windowHours}h)`);
        return 0;
    }
    for (const warning of warnings) {
        console.log(`hotfix-cascade ....... WARN  ${warning.file}: ${warning.commits.length} commits entre ${warning.first} y ${warning.last} sin UAT intermedia (${warning.severity}, no bloqueante)`);
    }
    return policy.hotfixCascade.severity === 'block' ? 1 : 0;
}

function cmdGate(root: string, argv: string[]): number {
    const policy = loadPolicy(root);
    const base = flagValue(argv, '--base') ?? 'origin/beta';
    const head = flagValue(argv, '--head');
    const uatCertified = hasFlag(argv, '--uat-certified');
    const numstat = git(root, ['diff', '--numstat', base, ...(head ? [head] : []), '--', 'src']);
    const addedLines = numstat
        .split('\n')
        .filter(Boolean)
        .reduce((total, line) => total + (Number(line.split('\t')[0]) || 0), 0);
    const result = evaluateSizeGate(addedLines, uatCertified, policy);
    console.log(`size-gate ............ ${result.blocked ? 'BLOCK' : result.warning ? 'WARN' : 'PASS'}  ${result.reason} (base ${base}${head ? `..${head}` : '..working-tree'})`);
    return result.blocked ? 1 : 0;
}

function main(argv: string[]): number {
    const root = findRepoRoot();
    const [command] = argv;
    if (command === 'check') return cmdCheck(root);
    if (command === 'scan-hotfix') return cmdScanHotfix(root, argv);
    if (command === 'gate') return cmdGate(root, argv);
    console.error('uso: slop_policy_gate.ts <check|scan-hotfix|gate> [--since=24h] [--base=origin/beta] [--head=REF] [--uat-certified]');
    return 2;
}

if (process.argv[1] && process.argv[1].endsWith('slop_policy_gate.ts')) {
    process.exit(main(process.argv.slice(2)));
}
