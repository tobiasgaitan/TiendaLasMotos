import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
    esDocIdValido,
    evaluarAccesoDocumentos,
    extraerUbicacionDocumento,
    normalizarBucket,
    normalizarMimeDocumento,
    rolDocumentosDesdeUsuario,
} from '@/lib/documentos/contrato';
import {
    entregarDocumento,
    type DependenciasGatewayDocumentos,
    type EntradaAuditoriaDocumento,
} from '@/lib/documentos/gateway-core';

const adminMocks = vi.hoisted(() => ({
    add: vi.fn(),
    collection: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
    getAdminAuth: () => ({ verifyIdToken: vi.fn() }),
    getDb: () => ({ collection: adminMocks.collection }),
    getFieldValue: () => ({
        serverTimestamp: () => 'TS_SERVIDOR',
    }),
    getStorageAdmin: () => ({}),
}));

import { depsDocumentosReales } from '@/lib/documentos/gateway';

const DOC_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const BUCKET = 'tiendalasmotos.appspot.com';

function crearDeps(overrides: Partial<DependenciasGatewayDocumentos> = {}) {
    const orden: string[] = [];
    const auditorias: EntradaAuditoriaDocumento[] = [];

    const deps: DependenciasGatewayDocumentos = {
        verificarToken: async () => ({
            uid: 'uid-admin',
            email: 'Admin@Test.com',
        }),
        resolverRol: async () => 'admin',
        leerMatriz: async () => null,
        leerDocumento: async () => ({
            prospecto_id: '573001234567',
            tipo: 'CEDULA',
            bucket: BUCKET,
            object_key: `documentos/${DOC_ID}`,
            content_type: 'image/jpeg',
        }),
        verificarObjeto: async () => ({
            contentType: 'image/jpeg',
            contentLength: 3,
            abrir: () => {
                orden.push('abrir');
                return new ReadableStream<Uint8Array>();
            },
        }),
        auditar: async (entrada) => {
            orden.push('auditar');
            auditorias.push(entrada);
        },
        bucketPorDefecto: BUCKET,
        ...overrides,
    };

    return { deps, orden, auditorias };
}

describe('contrato de documentos privados', () => {
    it('acepta IDs opacos válidos y rechaza rutas o vacíos', () => {
        expect(esDocIdValido(DOC_ID)).toBe(true);
        expect(esDocIdValido('doc-opaco_123')).toBe(true);
        expect(esDocIdValido('')).toBe(false);
        expect(esDocIdValido('.')).toBe(false);
        expect(esDocIdValido('..')).toBe(false);
        expect(esDocIdValido('a/b')).toBe(false);
        expect(esDocIdValido('a\0b')).toBe(false);
        expect(esDocIdValido('x'.repeat(129))).toBe(false);
        expect(esDocIdValido(42)).toBe(false);
    });

    it('normaliza buckets GCS válidos y descarta inválidos', () => {
        expect(normalizarBucket('tiendalasmotos.appspot.com')).toBe(
            'tiendalasmotos.appspot.com'
        );
        expect(normalizarBucket('tiendalasmotos-documents')).toBe(
            'tiendalasmotos-documents'
        );
        expect(normalizarBucket('AB')).toBeNull();
        expect(normalizarBucket('mayusculas-Bucket')).toBeNull();
        expect(normalizarBucket('')).toBeNull();
        expect(normalizarBucket(null)).toBeNull();
    });

    it('extrae la ubicación canónica object_key + bucket', () => {
        expect(
            extraerUbicacionDocumento(
                { bucket: BUCKET, object_key: `documentos/${DOC_ID}` },
                null
            )
        ).toEqual({ bucket: BUCKET, objectKey: `documentos/${DOC_ID}` });
    });

    it('tolera alias de ruta y bucket por defecto', () => {
        expect(
            extraerUbicacionDocumento(
                { storage_path: `documentos/${DOC_ID}` },
                BUCKET
            )
        ).toEqual({ bucket: BUCKET, objectKey: `documentos/${DOC_ID}` });

        expect(
            extraerUbicacionDocumento(
                { ruta: `documentos/${DOC_ID}` },
                BUCKET
            )
        ).toEqual({ bucket: BUCKET, objectKey: `documentos/${DOC_ID}` });
    });

    it('parsea gs:// sin conservar el esquema', () => {
        expect(
            extraerUbicacionDocumento({
                object_key: `gs://${BUCKET}/documentos/${DOC_ID}`,
            })
        ).toEqual({ bucket: BUCKET, objectKey: `documentos/${DOC_ID}` });
    });

    it('ignora URLs y campos que no son rutas de Storage', () => {
        expect(
            extraerUbicacionDocumento(
                {
                    bucket: BUCKET,
                    object_key: `https://${BUCKET}/documentos/${DOC_ID}`,
                    doc_cedula_url: `https://${BUCKET}/documentos/${DOC_ID}`,
                },
                BUCKET
            )
        ).toBeNull();
    });

    it('rechaza path traversal, prefijos ajenos y segmentos vacíos', () => {
        expect(
            extraerUbicacionDocumento(
                { object_key: 'documentos/../../otros/secreto' },
                BUCKET
            )
        ).toBeNull();
        expect(
            extraerUbicacionDocumento(
                { object_key: 'inventario_repuestos/foto.jpg' },
                BUCKET
            )
        ).toBeNull();
        expect(
            extraerUbicacionDocumento(
                { object_key: 'documentos//doble' },
                BUCKET
            )
        ).toBeNull();
    });

    it('exige un bucket resoluble', () => {
        expect(
            extraerUbicacionDocumento(
                { object_key: `documentos/${DOC_ID}` },
                null
            )
        ).toBeNull();
    });

    it('autoriza solo admin/superadmin y deja fuera asesor/auditor', () => {
        expect(evaluarAccesoDocumentos('admin', null)).toBe(true);
        expect(evaluarAccesoDocumentos('superadmin', null)).toBe(true);
        expect(evaluarAccesoDocumentos('asesor', null)).toBe(false);
        expect(evaluarAccesoDocumentos('auditor', null)).toBe(false);
        expect(evaluarAccesoDocumentos('guest', null)).toBe(false);
        expect(evaluarAccesoDocumentos(null, null)).toBe(false);
    });

    it('la matriz solo restringe: activo=false o documentos sin read deniegan', () => {
        expect(
            evaluarAccesoDocumentos('admin', { activo: false })
        ).toBe(false);
        expect(
            evaluarAccesoDocumentos('admin', {
                permisos: { documentos: { acciones: ['create'] } },
            })
        ).toBe(false);
        expect(
            evaluarAccesoDocumentos('admin', {
                permisos: { documentos: { acciones: ['read'] } },
            })
        ).toBe(true);
        expect(
            evaluarAccesoDocumentos('admin', {
                permisos: { creditos: { acciones: ['read'] } },
            })
        ).toBe(true);
        // La matriz nunca habilita a un rol no permitido.
        expect(
            evaluarAccesoDocumentos('auditor', {
                permisos: { documentos: { acciones: ['read'] } },
            })
        ).toBe(false);
    });

    it('normaliza MIME a una lista segura', () => {
        expect(normalizarMimeDocumento('image/jpeg')).toBe('image/jpeg');
        expect(normalizarMimeDocumento('image/png; charset=x')).toBe(
            'image/png'
        );
        expect(normalizarMimeDocumento('text/html')).toBe(
            'application/octet-stream'
        );
        expect(normalizarMimeDocumento(null)).toBe(
            'application/octet-stream'
        );
    });

    it('degrada a guest usuarios dados de baja lógica', () => {
        expect(rolDocumentosDesdeUsuario({ rol: 'admin' })).toBe('admin');
        expect(rolDocumentosDesdeUsuario({ role: 'superadmin' })).toBe(
            'superadmin'
        );
        expect(
            rolDocumentosDesdeUsuario({ rol: 'admin', active: false })
        ).toBe('guest');
        expect(
            rolDocumentosDesdeUsuario({ rol: 'admin', activo: false })
        ).toBe('guest');
        expect(rolDocumentosDesdeUsuario({ rol: 'auditor' })).toBe(
            'auditor'
        );
        expect(rolDocumentosDesdeUsuario(null)).toBe('guest');
    });
});

describe('gateway de documentos privados', () => {
    it('la UI no consume las URLs públicas legadas', () => {
        const fuentesUi = [
            'src/app/admin/prospectos/page.tsx',
            'src/components/admin/ProspectModal.tsx',
            'src/components/admin/DocumentoPrivado.tsx',
        ]
            .map((ruta) => readFileSync(ruta, 'utf8'))
            .join('\n');

        expect(fuentesUi).not.toMatch(/\.doc_(cedula|recibo_gas)_url\b/);
        expect(fuentesUi).toContain('doc_cedula_id');
        expect(fuentesUi).toContain('doc_recibo_gas_id');
    });

    it('401 sin Authorization o con esquema distinto de Bearer', async () => {
        const { deps } = crearDeps();
        await expect(
            entregarDocumento(DOC_ID, null, deps)
        ).resolves.toMatchObject({ tipo: 'error', status: 401 });
        await expect(
            entregarDocumento(DOC_ID, 'Basic abc', deps)
        ).resolves.toMatchObject({ tipo: 'error', status: 401 });
    });

    it('400 con un docId inválido antes de verificar el token', async () => {
        const verificarToken = vi.fn();
        const { deps } = crearDeps({ verificarToken });
        await expect(
            entregarDocumento('../secreto', 'Bearer token', deps)
        ).resolves.toMatchObject({ tipo: 'error', status: 400 });
        expect(verificarToken).not.toHaveBeenCalled();
    });

    it('401 si el token no verifica', async () => {
        const { deps } = crearDeps({
            verificarToken: async () => {
                throw new Error('token inválido');
            },
        });
        await expect(
            entregarDocumento(DOC_ID, 'Bearer token', deps)
        ).resolves.toMatchObject({ tipo: 'error', status: 401 });
    });

    it.each(['asesor', 'auditor', 'cobrador', 'guest'])(
        '403 para rol %s sin leer el documento',
        async (rol) => {
            const leerDocumento = vi.fn();
            const { deps, auditorias } = crearDeps({
                resolverRol: async () => rol,
                leerDocumento,
            });
            await expect(
                entregarDocumento(DOC_ID, 'Bearer token', deps)
            ).resolves.toMatchObject({ tipo: 'error', status: 403 });
            expect(leerDocumento).not.toHaveBeenCalled();
            expect(auditorias[0]).toMatchObject({
                doc_id: DOC_ID,
                rol,
                resultado: 'denegado',
                actor: 'admin@test.com',
                actor_uid: 'uid-admin',
                accion: 'read',
            });
        }
    );

    it('403 si la matriz restringe documentos a un admin', async () => {
        const leerDocumento = vi.fn();
        const { deps } = crearDeps({
            leerMatriz: async () => ({
                permisos: { documentos: { acciones: ['create'] } },
            }),
            leerDocumento,
        });
        await expect(
            entregarDocumento(DOC_ID, 'Bearer token', deps)
        ).resolves.toMatchObject({ tipo: 'error', status: 403 });
        expect(leerDocumento).not.toHaveBeenCalled();
    });

    it('admin autorizado recibe el archivo y audita antes de abrir el stream', async () => {
        const { deps, orden, auditorias } = crearDeps();
        const resultado = await entregarDocumento(
            DOC_ID,
            'Bearer token',
            deps
        );

        expect(resultado.tipo).toBe('archivo');
        if (resultado.tipo !== 'archivo') return;

        expect(orden).toEqual(['auditar']);
        expect(auditorias).toHaveLength(1);
        expect(auditorias[0]).toMatchObject({
            doc_id: DOC_ID,
            prospecto_id: '573001234567',
            tipo: 'CEDULA',
            actor: 'admin@test.com',
            actor_uid: 'uid-admin',
            rol: 'admin',
            accion: 'read',
            resultado: 'entregado',
        });
        expect(JSON.stringify(auditorias[0])).not.toMatch(/https?:\/\//);

        // El stream solo se materializa cuando el consumidor lo pide,
        // después de que la auditoría ya quedó registrada.
        resultado.archivo.abrir();
        expect(orden).toEqual(['auditar', 'abrir']);
    });

    it('superadmin autorizado también recibe el archivo', async () => {
        const { deps } = crearDeps({
            resolverRol: async () => 'superadmin',
        });
        await expect(
            entregarDocumento(DOC_ID, 'Bearer token', deps)
        ).resolves.toMatchObject({ tipo: 'archivo', docId: DOC_ID });
    });

    it('404 si documentos/{doc_id} no existe y audita no_encontrado', async () => {
        const { deps, auditorias } = crearDeps({
            leerDocumento: async () => null,
        });
        await expect(
            entregarDocumento(DOC_ID, 'Bearer token', deps)
        ).resolves.toMatchObject({ tipo: 'error', status: 404 });
        expect(auditorias[0]).toMatchObject({
            doc_id: DOC_ID,
            resultado: 'no_encontrado',
        });
    });

    it('500 y auditoría de error si la metadata no se puede leer', async () => {
        const { deps, auditorias } = crearDeps({
            leerDocumento: async () => {
                throw new Error('firestore down');
            },
        });
        await expect(
            entregarDocumento(DOC_ID, 'Bearer token', deps)
        ).resolves.toMatchObject({ tipo: 'error', status: 500 });
        expect(auditorias[0]).toMatchObject({
            doc_id: DOC_ID,
            resultado: 'error',
        });
    });

    it('404 si la metadata solo trae URLs (nunca se usan)', async () => {
        const verificarObjeto = vi.fn();
        const { deps } = crearDeps({
            leerDocumento: async () => ({
                prospecto_id: '573001234567',
                tipo: 'CEDULA',
                bucket: BUCKET,
                doc_cedula_url: `https://${BUCKET}/documentos/${DOC_ID}`,
            }),
            verificarObjeto,
        });
        await expect(
            entregarDocumento(DOC_ID, 'Bearer token', deps)
        ).resolves.toMatchObject({ tipo: 'error', status: 404 });
        expect(verificarObjeto).not.toHaveBeenCalled();
    });

    it('404 si el objeto no existe en Storage', async () => {
        const { deps, auditorias } = crearDeps({
            verificarObjeto: async () => null,
        });
        await expect(
            entregarDocumento(DOC_ID, 'Bearer token', deps)
        ).resolves.toMatchObject({ tipo: 'error', status: 404 });
        expect(auditorias[0]).toMatchObject({ resultado: 'no_encontrado' });
    });

    it('fail-closed: si la auditoría de entrega falla no se entrega el stream', async () => {
        const abrir = vi.fn(() => new ReadableStream<Uint8Array>());
        const { deps } = crearDeps({
            verificarObjeto: async () => ({
                contentType: 'image/jpeg',
                abrir,
            }),
            auditar: async () => {
                throw new Error('firestore down');
            },
        });

        await expect(
            entregarDocumento(DOC_ID, 'Bearer token', deps)
        ).resolves.toMatchObject({ tipo: 'error', status: 503 });
        expect(abrir).not.toHaveBeenCalled();
    });

    it('403 fail-closed si la matriz no se puede leer', async () => {
        const leerDocumento = vi.fn();
        const { deps } = crearDeps({
            leerMatriz: async () => {
                throw new Error('firestore down');
            },
            leerDocumento,
        });
        await expect(
            entregarDocumento(DOC_ID, 'Bearer token', deps)
        ).resolves.toMatchObject({ tipo: 'error', status: 403 });
        expect(leerDocumento).not.toHaveBeenCalled();
    });

    it('403 si el actor no tiene email verificado', async () => {
        const { deps } = crearDeps({
            verificarToken: async () => ({ uid: 'uid-admin', email: null }),
        });
        await expect(
            entregarDocumento(DOC_ID, 'Bearer token', deps)
        ).resolves.toMatchObject({ tipo: 'error', status: 403 });
    });

    it('el resolvedor real degrada a guest una cuenta inactiva', async () => {
        adminMocks.collection.mockReturnValue({
            where: () => ({
                limit: () => ({
                    get: async () => ({
                        empty: false,
                        docs: [
                            {
                                data: () => ({
                                    email: 'admin@test.com',
                                    rol: 'admin',
                                    active: false,
                                }),
                            },
                        ],
                    }),
                }),
            }),
        });

        await expect(
            depsDocumentosReales().resolverRol('admin@test.com')
        ).resolves.toBe('guest');
    });

    it('el asiento real es append-only, con timestamp del servidor y sin URLs', async () => {
        adminMocks.collection.mockReturnValue({ add: adminMocks.add });
        adminMocks.add.mockResolvedValue(undefined);

        await depsDocumentosReales().auditar({
            doc_id: DOC_ID,
            prospecto_id: '573001234567',
            tipo: 'CEDULA',
            actor: 'admin@test.com',
            actor_uid: 'uid-admin',
            rol: 'admin',
            accion: 'read',
            resultado: 'entregado',
        });

        expect(adminMocks.collection).toHaveBeenCalledWith(
            'auditoria_documentos'
        );
        const asiento = adminMocks.add.mock.calls[0][0];
        expect(asiento).toMatchObject({
            doc_id: DOC_ID,
            prospecto_id: '573001234567',
            tipo: 'CEDULA',
            actor: 'admin@test.com',
            actor_uid: 'uid-admin',
            rol: 'admin',
            accion: 'read',
            resultado: 'entregado',
            timestamp: 'TS_SERVIDOR',
        });
        expect(JSON.stringify(asiento)).not.toMatch(/https?:\/\//);
    });
});
