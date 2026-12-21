/**
 * WEB-DOC-SYNC-001 - Pin de snapshot (capa 5 / control B).
 *
 * Un único `it()` que verifica, en orden:
 *  1. schema del manifiesto,
 *  2. D1: versión tri-header idéntica y == canonical_version,
 *  3. D2: registry_sha256 del código == pinneado,
 *  4. allowlist de colecciones sin duplicados y append-only correcto,
 *  5. D3: aritmética declarativa por colección,
 *  6. hash del SSOT pinneado.
 *
 * Modo hermético por defecto: no toca Firestore, por lo que corre en CI sin
 * credenciales. Con WEB_LEDGER_PIN_LIVE=1 compara además el conteo físico real
 * (solo lectura) contra el pin.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    APPEND_ONLY_COLLECTIONS,
    CANONICAL_COLLECTIONS,
    MANIFEST_REL,
    MIRRORS,
    computeRegistrySha256,
    countLiveCollections,
    evaluateD3,
    extractHeaderVersion,
    findRepoRoot,
    readManifest,
    sha256,
    validateManifestShape,
} from '../../../scripts/lib/web-doc-sync/core';

describe('WEB-DOC-SYNC-001 pin de snapshot', () => {
    it(
        'cuadra SSOT, registro canónico y ledgers con el manifiesto',
        async () => {
            const root = findRepoRoot();
            const manifest = readManifest(root);
            if (!manifest) {
                throw new Error(`Falta ${MANIFEST_REL}`);
            }
            expect(validateManifestShape(manifest)).toEqual([]);

            const versions = MIRRORS.map((spec) =>
                extractHeaderVersion(
                    readFileSync(join(root, spec.path), 'utf8'),
                    spec
                )
            );
            expect(versions.filter((v) => v === null)).toEqual([]);
            expect(new Set(versions).size).toBe(1);
            expect(versions[0]).toBe(manifest.canonical_version);

            expect(manifest.registry_sha256).toBe(computeRegistrySha256());

            const names = manifest.collections.map((c) => c.name).sort();
            expect(names).toEqual([...CANONICAL_COLLECTIONS].sort());
            expect(new Set(names).size).toBe(names.length);

            const appendOnly = new Set<string>(APPEND_ONLY_COLLECTIONS);
            for (const collection of manifest.collections) {
                expect(
                    collection.append_only,
                    collection.name
                ).toBe(appendOnly.has(collection.name));
            }

            const d3 = evaluateD3(manifest);
            expect(d3.ok, d3.detail.join('\n')).toBe(true);

            const ssot = readFileSync(join(root, manifest.ssot.path));
            expect(ssot.length).toBe(manifest.ssot.bytes);
            expect(sha256(ssot)).toBe(manifest.ssot.sha256);

            if (process.env.WEB_LEDGER_PIN_LIVE === '1') {
                const live = await countLiveCollections(
                    CANONICAL_COLLECTIONS
                );
                for (const collection of manifest.collections) {
                    expect(
                        live.get(collection.name),
                        collection.name
                    ).toBe(collection.n_actual);
                }
            }
        },
        120_000
    );
});
