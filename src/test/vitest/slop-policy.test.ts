import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    CHESTERTON_FILE,
    PSD_REL,
    checkChesterton,
    evaluateHotfixCascade,
    evaluateSizeGate,
    findRepoRoot,
    isFileSizeExempt,
    loadPolicy,
    validatePolicy,
    type CommitTouch,
} from '../../../scripts/slop_policy_gate';

describe('WEB-ANTI-SLOP-001 política Thermos y /antislop', () => {
    const root = findRepoRoot();
    const policy = loadPolicy(root);

    it('la política es válida y exime el PSD y .planning sin eximir src/', () => {
        expect(validatePolicy(policy)).toEqual([]);
        expect(isFileSizeExempt(policy, PSD_REL)).toBe(true);
        expect(isFileSizeExempt(policy, '.planning/STATE.md')).toBe(true);
        expect(isFileSizeExempt(policy, 'src/app/page.tsx')).toBe(false);
    });

    it('la Valla de Chesterton del God Node sigue intacta', () => {
        const source = readFileSync(join(root, CHESTERTON_FILE), 'utf8');
        const result = checkChesterton(source, policy);
        expect(result.ok, result.missing.join(', ')).toBe(true);
    });

    it('advierte hotfix en cascada sin UAT intermedia y la respeta cuando existe', () => {
        const commits: CommitTouch[] = [
            { hash: 'a1', date: '2026-12-26T10:00:00-05:00', message: 'fix bot', files: ['src/app/actions/bot-bridge.ts'] },
            { hash: 'b2', date: '2026-12-26T11:00:00-05:00', message: 'fix bot otra vez', files: ['src/app/actions/bot-bridge.ts'] },
        ];
        expect(evaluateHotfixCascade(commits, policy)).toHaveLength(1);
        const withUat: CommitTouch[] = [
            commits[0],
            { hash: 'c3', date: '2026-12-26T10:30:00-05:00', message: 'UAT runtime CERTIFICADO', files: ['src/app/actions/bot-bridge.ts'] },
            commits[1],
        ];
        expect(evaluateHotfixCascade(withUat, policy)).toHaveLength(0);
        const farApart: CommitTouch[] = [
            commits[0],
            { ...commits[1], date: '2026-12-28T11:00:00-05:00' },
        ];
        expect(evaluateHotfixCascade(farApart, policy)).toHaveLength(0);
    });

    it('bloquea más de 1000 líneas en src/ sin UAT y permite con UAT certificada', () => {
        expect(evaluateSizeGate(500, false, policy).blocked).toBe(false);
        expect(evaluateSizeGate(1200, false, policy).blocked).toBe(true);
        const withUat = evaluateSizeGate(1200, true, policy);
        expect(withUat.blocked).toBe(false);
        expect(withUat.warning).toBe(true);
    });

    it('antislop v4.1.9 vendorizado con pointer en AGENTS.md', () => {
        expect(readFileSync(join(root, '.opencode/skills/antislop/VERSION'), 'utf8').trim()).toBe('4.1.9');
        const agents = readFileSync(join(root, 'AGENTS.md'), 'utf8');
        expect(agents).toContain('<!-- antislop:start -->');
        expect(agents).toContain('.opencode/skills/antislop-code/SKILL.md');
        expect(agents).toContain('Valla de Chesterton');
    });
});
