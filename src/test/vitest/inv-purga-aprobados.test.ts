import { afterEach, describe, expect, it } from 'vitest';
import {
    chmodSync,
    existsSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    ACTOR_EMAIL,
    ACTOR_UID,
    APPLY_PHRASE,
    AUTHORIZED_BY,
    BASELINE_ESPERADO,
    COL_CONTEOS,
    COL_LEDGER,
    CUTOFF_ISO,
    CUTOFF_MS,
    FRONTERA_FIN_MS,
    LOTE_ID,
    ORPHAN_BLOB_BASENAME,
    RATIFICATION,
    TICKET,
    aFecha,
    calcularParidadEsperada,
    construirAsientoLedgerD2,
    construirBatches,
    construirCenso,
    escribirEvidenciaCenso,
    escribirEvidenciaWriteOnce,
    esActorSuperadminValido,
    esElegibleWhitelist,
    esFronteriza,
    esPathBlobSeguro,
    extraerStoragePath,
    generarReporteCenso,
    leerManifiesto,
    parseArgsApply,
    parseArgsCenso,
    planificarBatches,
    validarConfirmacionApply,
    validarDestinoEvidenciaWriteOnce,
    validarManifiestoApply,
    validarOpcionesApply,
    verificarParidad,
    type CensoInput,
    type ManifestCenso,
    type WhitelistCerrada,
} from '../../../scripts/lib/inv-purga-aprobados';

const FOTO_URL_1 =
    'https://firebasestorage.googleapis.com/v0/b/tiendalasmotos.appspot.com/o/inventario_repuestos%2Fconexion%40tiendalasmotos.com%2Fc1.png?alt=media&token=t1';
const FOTO_URL_2 =
    'https://firebasestorage.googleapis.com/v0/b/tiendalasmotos.appspot.com/o/inventario_repuestos%2Fconexion%40tiendalasmotos.com%2Fc2.png?alt=media&token=t2';
const REF_URL_1 =
    'https://firebasestorage.googleapis.com/v0/b/tiendalasmotos.appspot.com/o/inventario_repuestos%2Fadmin%40tiendalasmotos.com%2Fref-1.jpg?alt=media&token=r1';
const FOTO_PATH_1 =
    'inventario_repuestos/conexion@tiendalasmotos.com/c1.png';
const FOTO_PATH_2 =
    'inventario_repuestos/conexion@tiendalasmotos.com/c2.png';
const REF_PATH_1 =
    'inventario_repuestos/admin@tiendalasmotos.com/ref-1.jpg';
const ESCANEO_PATH =
    'inventario_repuestos/conexion@tiendalasmotos.com/escaneo-001.jpg';
const ORPHAN_PATH = `inventario_repuestos/conexion@tiendalasmotos.com/${ORPHAN_BLOB_BASENAME}`;
const OTHER_PATH =
    'inventario_repuestos/conexion@tiendalasmotos.com/otro-no-objetivo.webp';

const tempDirs: string[] = [];

function nuevoTempDir(): string {
    const dir = mkdtempSync(join(tmpdir(), 'inv-purga-test-'));
    tempDirs.push(dir);
    return dir;
}

afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
        try {
            rmSync(dir, { recursive: true, force: true });
        } catch {
            // La limpieza del temp es best-effort.
        }
    }
});

function crearInputBase(): CensoInput {
    return {
        conteos: [
            {
                id: 'c1',
                data: {
                    estado: 'aprobado',
                    creado_en: new Date('2026-11-21T03:44:04.054Z'),
                    inventario_documento_id: 'ficha-f2',
                    referencia_confirmada: 'REF-1',
                    asesor_email: 'conexion@tiendalasmotos.com',
                    foto_url: FOTO_URL_1,
                },
            },
            {
                id: 'c2',
                data: {
                    estado: 'rechazado',
                    creado_en: new Date('2026-11-21T03:44:02.421Z'),
                    inventario_documento_id: 'ficha-alta',
                    referencia_confirmada: 'REF-2',
                    asesor_email: 'conexion@tiendalasmotos.com',
                    foto_url: FOTO_URL_2,
                },
            },
            {
                id: 'c3-pendiente',
                data: {
                    estado: 'pendiente_revision',
                    creado_en: new Date('2026-12-04T21:14:00.969Z'),
                    inventario_documento_id: 'ficha-pendiente',
                },
            },
            {
                id: 'c4-pendiente-19dic',
                data: {
                    estado: 'pendiente_revision',
                    creado_en: new Date('2026-12-19T15:00:00.000Z'),
                    inventario_documento_id: 'ficha-pendiente',
                },
            },
            {
                id: 'c5-frontera-aprobado',
                data: {
                    estado: 'aprobado',
                    creado_en: new Date('2026-12-04T05:00:00.000Z'),
                    inventario_documento_id: 'ficha-frontera',
                },
            },
        ],
        fotos: [
            {
                id: 'c1',
                data: {
                    conteo_id: 'c1',
                    storage_path: FOTO_PATH_1,
                    foto_url: FOTO_URL_1,
                },
            },
            {
                id: 'c2',
                data: {
                    conteo_id: 'c2',
                    storage_path: FOTO_PATH_2,
                    foto_url: FOTO_URL_2,
                },
            },
            {
                id: 'foto-pendiente',
                data: {
                    conteo_id: 'c3-pendiente',
                    storage_path:
                        'inventario_repuestos/conexion@tiendalasmotos.com/pendiente.png',
                    foto_url: 'https://example.invalid/pendiente.png',
                },
            },
        ],
        inventario: [
            {
                id: 'ficha-f2',
                data: {
                    import_key: 'abc123',
                    imagenes_referencia: [REF_URL_1],
                },
            },
            {
                id: 'ficha-alta',
                data: {
                    import_key: '',
                    imagenes_referencia: [],
                },
            },
            {
                id: 'ficha-pendiente',
                data: {
                    import_key: '',
                    imagenes_referencia: [],
                },
            },
        ],
        blobs: [
            { path: FOTO_PATH_1, bytes: 100 },
            { path: FOTO_PATH_2, bytes: 200 },
            {
                path: 'inventario_repuestos/conexion@tiendalasmotos.com/pendiente.png',
                bytes: 300,
            },
            { path: ORPHAN_PATH, bytes: 136 },
            { path: ESCANEO_PATH, bytes: 400 },
            { path: REF_PATH_1, bytes: 500 },
            { path: OTHER_PATH, bytes: 600 },
        ],
        ledgerCount: 21288,
        generadoEn: '2026-12-21T18:00:00.000Z',
    };
}

function manifestValidoConBaselineReal(): ManifestCenso {
    const manifest = construirCenso(crearInputBase());
    return {
        ...manifest,
        baseline: {
            conteos: BASELINE_ESPERADO.conteos,
            fotos: BASELINE_ESPERADO.fotos,
            inventario_repuestos:
                BASELINE_ESPERADO.inventario_repuestos,
            historial_auditoria_inventario:
                BASELINE_ESPERADO.historial_auditoria_inventario,
        },
    };
}

function comoWhitelist(manifest: ManifestCenso): WhitelistCerrada {
    return validarManifiestoApply(manifest);
}

describe('QWEN-WEB-20261222-001 P2/P3 corte y whitelist', () => {
    it('aplica el corte exacto 2026-12-04T05:00:00.000Z solo a aprobado/rechazado', () => {
        expect(CUTOFF_ISO).toBe('2026-12-04T05:00:00.000Z');
        expect(CUTOFF_MS).toBe(Date.parse('2026-12-04T05:00:00.000Z'));
        expect(
            esElegibleWhitelist('aprobado', '2026-12-04T04:59:59.999Z')
        ).toBe(true);
        expect(
            esElegibleWhitelist('rechazado', '2026-12-04T04:59:59.999Z')
        ).toBe(true);
        expect(
            esElegibleWhitelist('aprobado', '2026-12-04T05:00:00.000Z')
        ).toBe(false);
        expect(
            esElegibleWhitelist('pendiente_revision', '2026-11-21T03:00:00Z')
        ).toBe(false);
        expect(esElegibleWhitelist('aprobado', 'fecha-invalida')).toBe(false);
        expect(esElegibleWhitelist('aprobado', null)).toBe(false);
    });

    it('clasifica fronterizas del día calendario 2026-12-04 America/Bogota', () => {
        expect(FRONTERA_FIN_MS).toBe(Date.parse('2026-12-05T05:00:00.000Z'));
        expect(esFronteriza('2026-12-04T05:00:00.000Z')).toBe(true);
        expect(esFronteriza('2026-12-04T21:14:00.969Z')).toBe(true);
        expect(esFronteriza('2026-12-05T04:59:59.999Z')).toBe(true);
        expect(esFronteriza('2026-12-04T04:59:59.999Z')).toBe(false);
        expect(esFronteriza('2026-12-05T05:00:00.000Z')).toBe(false);
        expect(esFronteriza('invalida')).toBe(false);
    });

    it('convierte fechas Date, Timestamp-like y string ISO', () => {
        const iso = '2026-12-04T05:00:00.000Z';
        const isoDe = (valor: unknown): string => {
            const fecha = aFecha(valor);
            return fecha ? fecha.toISOString() : '';
        };
        expect(isoDe(new Date(iso))).toBe(iso);
        expect(isoDe({ toDate: () => new Date(iso) })).toBe(iso);
        expect(isoDe(iso)).toBe(iso);
        expect(aFecha('no-fecha')).toBeNull();
        expect(aFecha(null)).toBeNull();
    });
});

describe('QWEN-WEB-20261222-001 P2 construirCenso', () => {
    it('construye whitelist, fronterizas, fotos, blobs y veredictos', () => {
        const manifest = construirCenso(crearInputBase());

        expect(manifest.ticket).toBe(TICKET);
        expect(manifest.fase).toBe('P2_CENSO');
        expect(manifest.flags).toEqual({
            FIRESTORE_WRITES: 0,
            STORAGE_WRITES: 0,
            DELETIONS: 0,
        });

        expect(manifest.conteos.map((c) => c.id)).toEqual(['c2', 'c1']);
        expect(manifest.counts.conteos).toBe(2);

        expect(manifest.fronterizas_conservadas.map((f) => f.id)).toEqual([
            'c5-frontera-aprobado',
            'c3-pendiente',
        ]);
        expect(
            manifest.fronterizas_conservadas.map((f) => f.estado)
        ).toEqual(['aprobado', 'pendiente_revision']);
        expect(manifest.counts.fronterizas_conservadas).toBe(2);

        expect(manifest.fotos.map((f) => f.doc_id)).toEqual(['c1', 'c2']);
        expect(manifest.fotos.map((f) => f.storage_path)).toEqual([
            FOTO_PATH_1,
            FOTO_PATH_2,
        ]);

        expect(manifest.fichas_ingesta_f2.map((f) => f.id)).toEqual([
            'ficha-f2',
        ]);
        expect(manifest.fichas_ingesta_f2[0].veredicto).toBe('INGESTA_F2');
        expect(manifest.fichas_ingesta_f2[0].protegida).toBe(true);
        expect(manifest.fichas_ingesta_f2[0].purgable).toBe(false);

        expect(manifest.fichas_alta_aprobacion.map((f) => f.id)).toEqual([
            'ficha-alta',
        ]);
        expect(manifest.fichas_alta_aprobacion[0].veredicto).toBe(
            'ALTA_APROBACION'
        );
        expect(manifest.fichas_alta_aprobacion[0].purgable).toBe(true);

        const blobPorPath = new Map(
            manifest.blobs_objetivo.map((b) => [b.path, b.motivo])
        );
        expect(blobPorPath.get(FOTO_PATH_1)).toBe('FOTO_WHITELIST');
        expect(blobPorPath.get(FOTO_PATH_2)).toBe('FOTO_WHITELIST');
        expect(blobPorPath.get(ORPHAN_PATH)).toBe('HUERFANO_AE4B9D81');
        expect(manifest.blobs_objetivo).toHaveLength(3);

        const conservadosPorPath = new Map(
            manifest.blobs_conservados.map((b) => [b.path, b.motivo])
        );
        expect(conservadosPorPath.get(ESCANEO_PATH)).toBe('ESCANEO');
        expect(conservadosPorPath.get(REF_PATH_1)).toBe('IMAGEN_REFERENCIA');
        expect(
            conservadosPorPath.get(
                'inventario_repuestos/conexion@tiendalasmotos.com/pendiente.png'
            )
        ).toBe('FOTO_NO_WHITELIST');
        expect(conservadosPorPath.get(OTHER_PATH)).toBe('NO_OBJETIVO');
    });

    it('clasifica huérfanos por igualdad exacta de nombre con docId purgado', () => {
        const input = crearInputBase();
        input.blobs.push(
            { path: 'inventario_repuestos/conexion@tiendalasmotos.com/c1.jpg', bytes: 10 },
            { path: 'inventario_repuestos/conexion@tiendalasmotos.com/c1-extra.jpg', bytes: 11 }
        );
        const manifest = construirCenso(input);
        const objetivo = new Map(
            manifest.blobs_objetivo.map((b) => [b.path, b.motivo])
        );
        expect(
            objetivo.get(
                'inventario_repuestos/conexion@tiendalasmotos.com/c1.jpg'
            )
        ).toBe('HUERFANO_DOCID');
        expect(
            objetivo.has(
                'inventario_repuestos/conexion@tiendalasmotos.com/c1-extra.jpg'
            )
        ).toBe(false);
    });

    it('conserva ficha sin import_key si otro conteo no whitelist la referencia', () => {
        const input = crearInputBase();
        input.conteos.push({
            id: 'c6-pendiente',
            data: {
                estado: 'pendiente_revision',
                creado_en: new Date('2026-12-19T15:00:00.000Z'),
                inventario_documento_id: 'ficha-alta',
            },
        });
        const manifest = construirCenso(input);
        expect(manifest.fichas_alta_aprobacion).toHaveLength(0);
        expect(manifest.fichas_conservadas).toEqual([
            { id: 'ficha-alta', motivo: 'FK_CONTEOS_NO_WHITELIST' },
        ]);
    });

    it('conserva ficha sin import_key si tiene FK externa bloqueada', () => {
        const input = crearInputBase();
        input.fkExternasBloqueadas = ['ficha-alta'];
        const manifest = construirCenso(input);
        expect(manifest.fichas_alta_aprobacion).toHaveLength(0);
        expect(manifest.fichas_conservadas).toEqual([
            { id: 'ficha-alta', motivo: 'FK_EXTERNA' },
        ]);
    });

    it('falla cerrado si falta blob de foto whitelist o apunta a escaneo', () => {
        const inputSinBlob = crearInputBase();
        inputSinBlob.blobs = inputSinBlob.blobs.filter(
            (b) => b.path !== FOTO_PATH_1
        );
        expect(() => construirCenso(inputSinBlob)).toThrow(
            'BLOB_FOTO_AUSENTE'
        );

        const inputEscaneo = crearInputBase();
        inputEscaneo.fotos[0].data.storage_path = ESCANEO_PATH;
        expect(() => construirCenso(inputEscaneo)).toThrow(
            'FOTO_WHITELIST_EN_BLOB_EXCLUIDO'
        );
    });

    it('extrae storage_path de URL canónica y valida paths seguros', () => {
        expect(extraerStoragePath(FOTO_URL_1)).toBe(FOTO_PATH_1);
        expect(extraerStoragePath('https://example.invalid/x.png')).toBeNull();
        expect(esPathBlobSeguro(FOTO_PATH_1)).toBe(true);
        expect(esPathBlobSeguro('otro_prefijo/x.png')).toBe(false);
        expect(esPathBlobSeguro('inventario_repuestos/../x.png')).toBe(false);
        expect(esPathBlobSeguro('inventario_repuestos/a/*.png')).toBe(false);
        expect(esPathBlobSeguro('inventario_repuestos/')).toBe(false);
    });
});

describe('QWEN-WEB-20261222-001 P2 evidencia write-once', () => {
    it('escribe manifest.json, manifest.sha256 y report.md en 0444 sin sobrescribir', () => {
        const dir = nuevoTempDir();
        const outDir = join(dir, 'censo');
        const manifest = construirCenso(crearInputBase());
        const evidencia = escribirEvidenciaCenso(outDir, manifest);

        expect(evidencia.archivos).toEqual([
            'report.md',
            'manifest.json',
            'manifest.sha256',
        ]);
        for (const nombre of evidencia.archivos) {
            const ruta = join(outDir, nombre);
            expect(existsSync(ruta)).toBe(true);
            expect(statSync(ruta).mode & 0o777).toBe(0o444);
        }

        const manifestTexto = readFileSync(
            join(outDir, 'manifest.json'),
            'utf8'
        );
        const shaTexto = readFileSync(
            join(outDir, 'manifest.sha256'),
            'utf8'
        );
        expect(shaTexto).toBe(
            `${evidencia.manifestSha256}  manifest.json\n`
        );

        const reporte = readFileSync(join(outDir, 'report.md'), 'utf8');
        expect(reporte).toContain('FIRESTORE_WRITES=0');
        expect(reporte).toContain('STORAGE_WRITES=0');
        expect(reporte).toContain('DELETIONS=0');
        expect(reporte).toContain('c1');
        expect(reporte).toContain('c2');
        expect(reporte).toContain('FRONTERIZAS_CONSERVADAS');
        expect(reporte).toContain('Post-paridad esperada');
        expect(reporte).toContain('INGESTA_F2');
        expect(reporte).toContain('ALTA_APROBACION');
        expect(reporte).toContain(evidencia.manifestSha256);

        const leido = leerManifiesto(
            join(outDir, 'manifest.json'),
            evidencia.manifestSha256
        );
        expect(leido.manifestSha256).toBe(evidencia.manifestSha256);
        expect((leido.manifest as ManifestCenso).ticket).toBe(TICKET);

        expect(() => escribirEvidenciaCenso(outDir, manifest)).toThrow(
            'EVIDENCIA_EXISTENTE'
        );
        expect(manifestTexto.endsWith('\n')).toBe(true);
    });

    it('rechaza destino de evidencia preexistente antes de escribir cualquier archivo', () => {
        const dir = nuevoTempDir();
        const outDir = join(dir, 'apply');
        const evidencia = escribirEvidenciaWriteOnce(outDir, [
            { nombre: 'apply-report.md', contenido: 'reporte\n' },
            { nombre: 'apply-result.json', contenido: '{}\n' },
        ]);
        expect(evidencia.archivos).toEqual([
            'apply-report.md',
            'apply-result.json',
        ]);
        expect(statSync(join(outDir, 'apply-report.md')).mode & 0o777).toBe(
            0o444
        );
        expect(() =>
            validarDestinoEvidenciaWriteOnce(outDir, [
                'apply-result.sha256',
                'apply-report.md',
            ])
        ).toThrow('EVIDENCIA_EXISTENTE');
        expect(() =>
            escribirEvidenciaWriteOnce(outDir, [
                { nombre: 'nuevo.json', contenido: '{}\n' },
                { nombre: 'apply-report.md', contenido: 'otro\n' },
            ])
        ).toThrow('EVIDENCIA_EXISTENTE');
        expect(existsSync(join(outDir, 'nuevo.json'))).toBe(false);
        expect(readFileSync(join(outDir, 'apply-report.md'), 'utf8')).toBe(
            'reporte\n'
        );
    });

    it('rechaza outDir dentro del repo y hash incorrecto', () => {
        const manifest = construirCenso(crearInputBase());
        expect(() =>
            escribirEvidenciaCenso(
                join(process.cwd(), 'tmp-evidencia-prohibida'),
                manifest
            )
        ).toThrow('OUT_DIR_INVALIDO');

        const dir = nuevoTempDir();
        const ruta = join(dir, 'manifest.json');
        writeFileSync(ruta, JSON.stringify(manifest), 'utf8');
        expect(() => leerManifiesto(ruta, 'a'.repeat(64))).toThrow(
            'MANIFIESTO_HASH_MISMATCH'
        );
    });

    it('genera reporte con post-paridad esperada', () => {
        const manifest = construirCenso(crearInputBase());
        const reporte = generarReporteCenso(manifest, 'b'.repeat(64));
        expect(reporte).toContain(
            `${manifest.baseline.conteos - 2}`
        );
        expect(reporte).toContain(
            `${manifest.baseline.fotos - 2}`
        );
        expect(reporte).toContain(
            `${manifest.baseline.inventario_repuestos - 1}`
        );
        expect(reporte).toContain(
            `${manifest.baseline.historial_auditoria_inventario + 1}`
        );
    });
});

describe('QWEN-WEB-20261222-001 P3 validación de manifiesto', () => {
    it('acepta manifiesto consistente con baseline real', () => {
        const manifest = manifestValidoConBaselineReal();
        const wl = comoWhitelist(manifest);
        expect(wl.conteoIds).toEqual(['c2', 'c1']);
        expect(wl.fotoDocIds).toEqual(['c1', 'c2']);
        expect(wl.fichaAltaIds).toEqual(['ficha-alta']);
        expect(wl.fichasIngestaF2.map((f) => f.id)).toEqual(['ficha-f2']);
        expect(wl.blobPaths).toEqual(
            [FOTO_PATH_1, FOTO_PATH_2, ORPHAN_PATH].sort((a, b) =>
                a.localeCompare(b)
            )
        );
    });

    it('rechaza duplicados, solapamientos, paths fuera de prefijo y patrones', () => {
        const base = manifestValidoConBaselineReal();

        const dupConteo = JSON.parse(JSON.stringify(base)) as ManifestCenso;
        dupConteo.conteos.push({ ...dupConteo.conteos[0] });
        dupConteo.counts.conteos += 1;
        expect(() => validarManifiestoApply(dupConteo)).toThrow(
            'MANIFIESTO_DUPLICADO'
        );

        const solapeFicha = JSON.parse(JSON.stringify(base)) as ManifestCenso;
        solapeFicha.fichas_alta_aprobacion.push({
            ...solapeFicha.fichas_ingesta_f2[0],
            veredicto: 'ALTA_APROBACION',
            protegida: false,
            purgable: true,
            import_key_presente: false,
        });
        solapeFicha.counts.fichas_alta_aprobacion += 1;
        expect(() => validarManifiestoApply(solapeFicha)).toThrow(
            'MANIFIESTO_SOLAPAMIENTO'
        );

        const pathFuera = JSON.parse(JSON.stringify(base)) as ManifestCenso;
        pathFuera.blobs_objetivo[2].path = 'otro_prefijo/archivo.png';
        expect(() => validarManifiestoApply(pathFuera)).toThrow(
            'MANIFIESTO_PATH_INVALIDO'
        );

        const glob = JSON.parse(JSON.stringify(base)) as ManifestCenso;
        glob.blobs_objetivo[2].path = 'inventario_repuestos/*.png';
        expect(() => validarManifiestoApply(glob)).toThrow(
            'MANIFIESTO_PATH_INVALIDO'
        );

        const escaneo = JSON.parse(JSON.stringify(base)) as ManifestCenso;
        escaneo.blobs_objetivo[2].path =
            'inventario_repuestos/conexion@tiendalasmotos.com/escaneo-999.jpg';
        expect(() => validarManifiestoApply(escaneo)).toThrow(
            'MANIFIESTO_BLOB_EXCLUIDO'
        );

        const fechaFuera = JSON.parse(JSON.stringify(base)) as ManifestCenso;
        fechaFuera.conteos[0].creado_en = '2026-12-04T05:00:00.000Z';
        expect(() => validarManifiestoApply(fechaFuera)).toThrow(
            'MANIFIESTO_CONTEOS_FUERA_WHITELIST'
        );

        const baselineDrift = JSON.parse(JSON.stringify(base)) as ManifestCenso;
        baselineDrift.baseline.conteos = 50;
        expect(() => validarManifiestoApply(baselineDrift)).toThrow(
            'MANIFIESTO_BASELINE_DRIFT'
        );

        const countsMal = JSON.parse(JSON.stringify(base)) as ManifestCenso;
        countsMal.counts.fotos = 99;
        expect(() => validarManifiestoApply(countsMal)).toThrow(
            'MANIFIESTO_COUNTS_INCONSISTENTES'
        );
    });

    it('rechaza AE4B9D81 con nombre incorrecto y foto sin blob objetivo', () => {
        const base = manifestValidoConBaselineReal();
        const aeMal = JSON.parse(JSON.stringify(base)) as ManifestCenso;
        aeMal.blobs_objetivo[2].path =
            'inventario_repuestos/conexion@tiendalasmotos.com/otro.png';
        expect(() => validarManifiestoApply(aeMal)).toThrow(
            'MANIFIESTO_BLOBS_INVALIDO'
        );

        const sinBlob = JSON.parse(JSON.stringify(base)) as ManifestCenso;
        sinBlob.blobs_objetivo = sinBlob.blobs_objetivo.filter(
            (b) => b.motivo !== 'FOTO_WHITELIST'
        );
        sinBlob.counts.blobs_objetivo = sinBlob.blobs_objetivo.length;
        expect(() => validarManifiestoApply(sinBlob)).toThrow(
            'MANIFIESTO_FOTOS_SIN_BLOB'
        );
    });
});

describe('QWEN-WEB-20261222-001 P3 batches, ledger y paridad', () => {
    function whitelistSintetica(nConteos: number): WhitelistCerrada {
        const conteos = Array.from({ length: nConteos }, (_, i) => ({
            id: `c-${String(i + 1).padStart(3, '0')}`,
            estado: 'aprobado' as const,
            creado_en: '2026-11-21T03:44:04.054Z',
            inventario_documento_id: 'ficha-f2',
            referencia_confirmada: 'REF',
            asesor_email: 'conexion@tiendalasmotos.com',
            foto_url: '',
        }));
        const fotos = conteos.map((c) => ({
            doc_id: c.id,
            conteo_id: c.id,
            storage_path: `inventario_repuestos/conexion@tiendalasmotos.com/${c.id}.png`,
            foto_url: '',
        }));
        const blobs = fotos.map((f) => ({
            path: f.storage_path,
            motivo: 'FOTO_WHITELIST' as const,
            bytes: 10,
        }));
        return {
            manifest: {} as ManifestCenso,
            conteos,
            conteoIds: conteos.map((c) => c.id),
            fotos,
            fotoDocIds: fotos.map((f) => f.doc_id),
            fichasAlta: [],
            fichaAltaIds: [],
            fichasIngestaF2: [],
            fichasConservadasIds: [],
            blobsObjetivo: blobs,
            blobPaths: blobs.map((b) => b.path),
            blobsConservados: [],
        };
    }

    it('planifica batches ≤100 conteos y ≤450 escrituras', () => {
        const wl = whitelistSintetica(101);
        const batches = construirBatches(wl);
        expect(batches).toHaveLength(2);
        expect(batches[0].conteos).toHaveLength(100);
        expect(batches[1].conteos).toHaveLength(1);
        expect(batches[0].numero).toBe(1);
        expect(batches[1].numero).toBe(2);
        expect(batches[0].fotos).toHaveLength(100);
        expect(batches[1].fotos).toHaveLength(1);
        expect(batches[0].blobs).toHaveLength(100);
        expect(batches[1].blobs).toHaveLength(1);

        const wl450 = whitelistSintetica(300);
        const batches450 = construirBatches(wl450, 100, 450);
        expect(batches450.length).toBeGreaterThanOrEqual(3);
        for (const batch of batches450) {
            expect(batch.conteos.length).toBeLessThanOrEqual(100);
            const escrituras =
                batch.conteos.length +
                batch.fotos.length +
                batch.fichas.length +
                1;
            expect(escrituras).toBeLessThanOrEqual(450);
        }

        const batches2 = construirBatches(whitelistSintetica(2));
        expect(batches2).toHaveLength(1);
        expect(batches2[0].conteos).toHaveLength(2);
    });

    it('adjunta ficha ALTA_APROBACION al batch del último conteo que la referencia', () => {
        const wl = whitelistSintetica(2);
        const ficha = {
            id: 'ficha-alta',
            veredicto: 'ALTA_APROBACION' as const,
            protegida: false,
            purgable: true,
            import_key_presente: false,
            referenciada_por: ['c-001', 'c-002'],
            motivo: 'test',
        };
        wl.fichasAlta = [ficha];
        wl.fichaAltaIds = ['ficha-alta'];
        const batches = planificarBatches(
            wl.conteos,
            wl.fotos,
            wl.fichasAlta,
            wl.blobsObjetivo,
            1,
            450
        );
        expect(batches).toHaveLength(2);
        expect(batches[0].fichas).toHaveLength(0);
        expect(batches[1].fichas.map((f) => f.id)).toEqual(['ficha-alta']);
    });

    it('construye asiento ledger D2 literal con CREATE por batch', () => {
        const wl = whitelistSintetica(2);
        const batch = construirBatches(wl)[0];
        const ahora = new Date('2026-12-21T18:00:00.000Z');
        const asiento = construirAsientoLedgerD2({
            batch,
            batchesTotal: 1,
            manifestSha256: 'c'.repeat(64),
            authorizedBy: AUTHORIZED_BY,
            actorUid: ACTOR_UID,
            actorEmail: ACTOR_EMAIL,
            ahora,
        });

        expect(asiento.coleccion_afectada).toBe(COL_CONTEOS);
        expect(asiento.documento_id).toBe(LOTE_ID);
        expect(asiento.referencia).toBeNull();
        expect(asiento.conteo_id).toBeNull();
        expect(asiento.operacion).toBe('CREATE');
        expect(asiento.datos_anteriores).toBeNull();
        expect(asiento.campos_modificados).toEqual([]);
        expect(asiento.registrado_por).toBe(ACTOR_UID);
        expect(asiento.registrado_por_email).toBe(ACTOR_EMAIL);
        expect(asiento.creado_en).toBe(ahora);
        expect(asiento.version).toBe(1);

        const datos = asiento.datos_nuevos as Record<string, unknown>;
        expect(datos.ticket).toBe(TICKET);
        expect(datos.lote).toBe(LOTE_ID);
        expect(datos.batch).toBe(1);
        expect(datos.batches_total).toBe(1);
        expect(datos.manifiesto_sha256).toBe('c'.repeat(64));
        expect(datos.autorizado_por).toBe(AUTHORIZED_BY);
        expect(datos.ratificacion).toBe(RATIFICATION);
        expect(datos.supersede).toBe('OBS-PROD-UAT-T03-RESIDUALES');
        expect(typeof datos.nota).toBe('string');
        expect(datos.conteos).toEqual(['c-001', 'c-002']);
        expect(datos.fotos).toEqual(['c-001', 'c-002']);
        expect(datos.fichas_f2).toEqual([]);
        expect(datos.blobs).toHaveLength(2);
        expect(datos.counts).toEqual({
            conteos: 2,
            fotos: 2,
            fichas_f2: 0,
            blobs: 2,
        });
    });

    it('calcula y verifica paridad post esperada', () => {
        const manifest = manifestValidoConBaselineReal();
        const esperado = calcularParidadEsperada(manifest, 1);
        expect(esperado).toEqual({
            conteos: 49,
            fotos: 49,
            inventario_repuestos: 21256,
            historial_auditoria_inventario: 21289,
        });
        expect(
            verificarParidad(esperado, {
                conteos: 49,
                fotos: 49,
                inventario_repuestos: 21256,
                historial_auditoria_inventario: 21289,
            })
        ).toEqual([]);
        const errores = verificarParidad(esperado, {
            conteos: 48,
            fotos: 49,
            inventario_repuestos: 21256,
            historial_auditoria_inventario: 21288,
        });
        expect(errores).toHaveLength(2);
    });

    it('valida actor superadmin activo en lectura', () => {
        expect(
            esActorSuperadminValido({
                rol: 'superadmin',
                active: true,
                nombre: 'Tobias',
            })
        ).toBe(true);
        expect(
            esActorSuperadminValido({ rol: 'superadmin', active: false })
        ).toBe(false);
        expect(
            esActorSuperadminValido({ rol: 'admin', active: true })
        ).toBe(false);
        expect(esActorSuperadminValido(null)).toBe(false);
        expect(esActorSuperadminValido({})).toBe(false);
    });
});

describe('QWEN-WEB-20261222-001 P2/P3 CLI flags', () => {
    it('parsea censo y rechaza --apply', () => {
        expect(parseArgsCenso(['--out=/tmp/fuera'])).toEqual({
            help: false,
            outDir: '/tmp/fuera',
            project: 'tiendalasmotos',
        });
        expect(parseArgsCenso(['--help']).help).toBe(true);
        expect(() => parseArgsCenso(['--out=/tmp/fuera', '--apply'])).toThrow(
            'MODO_NO_PERMITIDO'
        );
        expect(() => parseArgsCenso(['--apply=true'])).toThrow(
            'MODO_NO_PERMITIDO'
        );
        expect(() => parseArgsCenso([])).toThrow('OUT_REQUERIDO');
        expect(() => parseArgsCenso(['--out=/tmp/fuera', '--project=otro'])).toThrow(
            'PROYECTO_NO_AUTORIZADO'
        );
    });

    it('parsea apply y prohíbe patrones/glob/regex', () => {
        const opciones = parseArgsApply([
            '--apply',
            '--out=/tmp/fuera',
            '--manifest=/tmp/fuera/manifest.json',
            `--manifest-sha256=${'d'.repeat(64)}`,
            `--authorized-by=${AUTHORIZED_BY}`,
            `--actor-uid=${ACTOR_UID}`,
            `--actor-email=${ACTOR_EMAIL}`,
            `--ratification=${RATIFICATION}`,
        ]);
        expect(opciones.apply).toBe(true);
        expect(opciones.manifestPath).toBe('/tmp/fuera/manifest.json');
        expect(opciones.manifestSha256).toBe('d'.repeat(64));
        expect(opciones.ratification).toBe('§34.14.G');
        expect(() => parseArgsApply(['--pattern=*'])).toThrow(
            'FLAG_PROHIBIDO'
        );
        expect(() => parseArgsApply(['--glob=**/*'])).toThrow(
            'FLAG_PROHIBIDO'
        );
        expect(() => parseArgsApply(['--regex=.*'])).toThrow(
            'FLAG_PROHIBIDO'
        );
        expect(() => parseArgsApply(['--desconocido'])).toThrow(
            'ARG_NO_RECONOCIDO'
        );
    });

    it('valida flags compuestos de --apply y dry-run', () => {
        const base = parseArgsApply([
            '--manifest=/tmp/fuera/manifest.json',
        ]);
        expect(() => validarOpcionesApply(base)).not.toThrow();

        const applyBase = parseArgsApply([
            '--apply',
            '--out=/tmp/fuera',
            '--manifest=/tmp/fuera/manifest.json',
            `--manifest-sha256=${'d'.repeat(64)}`,
            `--authorized-by=${AUTHORIZED_BY}`,
            `--actor-uid=${ACTOR_UID}`,
            `--actor-email=${ACTOR_EMAIL}`,
            `--ratification=${RATIFICATION}`,
        ]);
        expect(() => validarOpcionesApply(applyBase)).not.toThrow();

        const sinOut = { ...applyBase, outDir: '' };
        expect(() => validarOpcionesApply(sinOut)).toThrow('OUT_REQUERIDO');

        const sinSha = { ...applyBase, manifestSha256: '' };
        expect(() => validarOpcionesApply(sinSha)).toThrow(
            'MANIFIESTO_SHA_REQUERIDO'
        );

        const autorizadoMal = {
            ...applyBase,
            authorizedBy: 'otro@example.com',
        };
        expect(() => validarOpcionesApply(autorizadoMal)).toThrow(
            'AUTORIZACION_INVALIDA'
        );

        const uidMal = { ...applyBase, actorUid: 'otro-uid' };
        expect(() => validarOpcionesApply(uidMal)).toThrow(
            'AUTORIZACION_INVALIDA'
        );

        const ratificacionMal = { ...applyBase, ratification: '§34.14.F' };
        expect(() => validarOpcionesApply(ratificacionMal)).toThrow(
            'AUTORIZACION_INVALIDA'
        );

        expect(APPLY_PHRASE).toBe(
            'PURGAR APROBADOS PRE-2026-12-04 IRREVERSIBLE'
        );
        expect(COL_LEDGER).toBe('historial_auditoria_inventario');

        expect(() =>
            validarConfirmacionApply(APPLY_PHRASE, true)
        ).not.toThrow();
        expect(() =>
            validarConfirmacionApply(APPLY_PHRASE, false)
        ).toThrow('TTY_REQUIRED');
        expect(() =>
            validarConfirmacionApply('confirmar', true)
        ).toThrow('CONFIRMACION_RECHAZADA');
    });
});
