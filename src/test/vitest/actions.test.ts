import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Workbook } from 'exceljs';

const mockState = vi.hoisted(() => {
    const docs = new Map<string, Record<string, unknown>>();
    const writes: Array<{
        path: string;
        kind: 'set' | 'update' | 'create' | 'delete';
        data: Record<string, unknown>;
    }> = [];
    let sequence = 0;
    let fallarSedes = false;
    let fallarLedger = false;

    type MockDocRef = {
        kind: 'doc';
        id: string;
        readonly path: string;
        get: () => Promise<{
            exists: boolean;
            data: () => Record<string, unknown> | undefined;
        }>;
        set: (
            data: Record<string, unknown>,
            options?: { merge?: boolean }
        ) => Promise<void>;
        collection: (sub: string) => {
            doc: (subId?: string) => MockDocRef;
        };
    };

    const makeRef = (collection: string, id?: string): MockDocRef => {
        const docId = id ?? `auto-${++sequence}`;
        return {
            kind: 'doc',
            id: docId,
            get path() {
                return `${collection}/${docId}`;
            },
            get: async () => {
                const data = docs.get(`${collection}/${docId}`);
                return {
                    exists: data !== undefined,
                    data: () => data,
                };
            },
            set: async (data, options) => {
                const anterior = options?.merge
                    ? docs.get(`${collection}/${docId}`) ?? {}
                    : {};
                docs.set(`${collection}/${docId}`, {
                    ...anterior,
                    ...data,
                });
                writes.push({
                    path: `${collection}/${docId}`,
                    kind: 'set',
                    data: { ...data },
                });
            },
            collection: (sub: string) => ({
                doc: (subId?: string) =>
                    makeRef(`${collection}/${docId}/${sub}`, subId),
            }),
        };
    };

    type MockRef = MockDocRef;

    interface MockDoc {
        id: string;
        ref: MockRef;
        data: () => Record<string, unknown>;
    }

    interface FiltroQuery {
        field: string;
        op: string;
        value: unknown;
    }

    interface OrdenQuery {
        field: string;
        direction: 'asc' | 'desc';
    }

    interface MockQuery {
        kind: 'query';
        get: () => Promise<{
            docs: MockDoc[];
            empty: boolean;
            size: number;
        }>;
        limit: (n: number) => MockQuery;
        where: (field: string, op: string, value: unknown) => MockQuery;
        orderBy: (field: unknown, direction?: 'asc' | 'desc') => MockQuery;
        startAfter: (...values: unknown[]) => MockQuery;
        count: () => {
            get: () => Promise<{ data: () => { count: number } }>;
        };
    }

    const leerFilas = (
        collection: string,
        filters: FiltroQuery[]
    ): MockDoc[] =>
        Array.from(docs.entries())
            .filter(([path]) => path.startsWith(`${collection}/`))
            .map(([path, data]) => {
                const id = path.slice(collection.length + 1);
                return {
                    id,
                    ref: makeRef(collection, id),
                    data: () => data,
                };
            })
            .filter((snap) =>
                filters.every(({ field, op, value }) => {
                    const actual =
                        field === '__name__' ? snap.id : snap.data()[field];
                    if (op === 'in') {
                        return (
                            Array.isArray(value) && value.includes(actual)
                        );
                    }
                    if (op === 'array-contains') {
                        return (
                            Array.isArray(actual) &&
                            actual.includes(value)
                        );
                    }
                    if (op === '>=') {
                        return String(actual ?? '') >= String(value);
                    }
                    if (op === '<=') {
                        return String(actual ?? '') <= String(value);
                    }
                    return actual === value;
                })
            );

    const valorOrden = (doc: MockDoc, field: string): string =>
        field === '__name__'
            ? doc.id
            : String(doc.data()[field] ?? '');

    const makeQuery = (
        collection: string,
        filters: FiltroQuery[],
        orders: OrdenQuery[] = [],
        after: unknown[] | null = null,
        limit?: number
    ): MockQuery => {
        const query: MockQuery = {
            kind: 'query',
            get: async () => {
                let resultados = leerFilas(collection, filters);

                if (orders.length > 0) {
                    resultados = [...resultados].sort((a, b) => {
                        for (const orden of orders) {
                            const actual = valorOrden(a, orden.field);
                            const siguiente = valorOrden(b, orden.field);
                            const comparacion = actual.localeCompare(
                                siguiente,
                                'en'
                            );
                            if (comparacion !== 0) {
                                return orden.direction === 'desc'
                                    ? -comparacion
                                    : comparacion;
                            }
                        }
                        return 0;
                    });
                }

                if (after && orders.length > 0) {
                    resultados = resultados.filter((doc) => {
                        for (let i = 0; i < after.length; i += 1) {
                            const orden = orders[i];
                            if (!orden) continue;
                            const actual = valorOrden(doc, orden.field);
                            const cursor = String(after[i] ?? '');
                            if (actual === cursor) continue;
                            return actual > cursor;
                        }
                        return false;
                    });
                }

                if (limit !== undefined) {
                    resultados = resultados.slice(0, limit);
                }

                return {
                    docs: resultados,
                    empty: resultados.length === 0,
                    size: resultados.length,
                };
            },
            limit: (n: number) =>
                makeQuery(collection, filters, orders, after, n),
            where: (field: string, op: string, value: unknown) =>
                makeQuery(
                    collection,
                    [...filters, { field, op, value }],
                    orders,
                    after,
                    limit
                ),
            orderBy: (field: unknown, direction = 'asc') =>
                makeQuery(
                    collection,
                    filters,
                    [
                        ...orders,
                        {
                            field:
                                typeof field === 'string'
                                    ? field
                                    : '__name__',
                            direction,
                        },
                    ],
                    after,
                    limit
                ),
            startAfter: (...values: unknown[]) =>
                makeQuery(collection, filters, orders, values, limit),
            count: () => ({
                get: async () => ({
                    data: () => ({
                        count: leerFilas(collection, filters).length,
                    }),
                }),
            }),
        };
        return query;
    };

    const tx = {
        get: async (target: {
            kind?: string;
            path?: string;
            get?: () => Promise<unknown>;
        }) => {
            if (target.get && (target.kind === 'query' || !target.path)) {
                return target.get();
            }
            const data = target.path ? docs.get(target.path) : undefined;
            return {
                exists: data !== undefined,
                data: () => data,
            };
        },
        set: (ref: { path: string }, data: Record<string, unknown>) => {
            docs.set(ref.path, { ...data });
            writes.push({ path: ref.path, kind: 'set', data: { ...data } });
        },
        update: (ref: { path: string }, updates: Record<string, unknown>) => {
            const anterior = docs.get(ref.path) ?? {};
            const despues = { ...anterior, ...updates };
            docs.set(ref.path, despues);
            writes.push({
                path: ref.path,
                kind: 'update',
                data: { ...updates },
            });
        },
        create: (ref: { path: string }, data: Record<string, unknown>) => {
            if (
                fallarLedger &&
                ref.path.startsWith('historial_auditoria_inventario/')
            ) {
                throw new Error('Fallo simulado creando el asiento de ledger');
            }
            docs.set(ref.path, { ...data });
            writes.push({ path: ref.path, kind: 'create', data: { ...data } });
        },
        delete: (ref: { path: string }) => {
            const anterior = docs.get(ref.path);
            docs.delete(ref.path);
            writes.push({
                path: ref.path,
                kind: 'delete',
                data: anterior ? { ...anterior } : {},
            });
        },
    };

    const db = {
        collection: (nombre: string) => {
            const base = makeQuery(nombre, []);

            return {
                ...base,
                doc: (id?: string) => makeRef(nombre, id),
                add: async (data: Record<string, unknown>) => {
                    const ref = makeRef(nombre);
                    docs.set(ref.path, { ...data });
                    writes.push({
                        path: ref.path,
                        kind: 'create',
                        data: { ...data },
                    });
                    return ref;
                },
                get: async () => {
                    if (
                        nombre === 'configuracion/general/sedes' &&
                        fallarSedes
                    ) {
                        throw new Error('Fallo simulado leyendo sedes');
                    }
                    return {
                        docs: Array.from(docs.entries())
                            .filter(([path]) =>
                                path.startsWith(`${nombre}/`)
                            )
                            .map(([path, data]) => ({
                                id: path.slice(nombre.length + 1),
                                data: () => data,
                            })),
                    };
                },
                where: (
                    field: string,
                    op: string,
                    value: unknown
                ) => {
                    if (
                        op !== '==' &&
                        op !== 'in' &&
                        op !== 'array-contains' &&
                        op !== '>=' &&
                        op !== '<='
                    ) {
                        throw new Error(`Operador no soportado: ${op}`);
                    }
                    return makeQuery(nombre, [{ field, op, value }]);
                },
            };
        },
        runTransaction: async (
            callback: (transaction: typeof tx) => Promise<unknown>
        ) => callback(tx),
    };

    return {
        docs,
        writes,
        db,
        reset() {
            docs.clear();
            writes.length = 0;
            sequence = 0;
            fallarSedes = false;
            fallarLedger = false;
        },
        setFallaSedes(value: boolean) {
            fallarSedes = value;
        },
        setFallaLedger(value: boolean) {
            fallarLedger = value;
        },
    };
});

/**
 * Estado de la session cookie `__session` para saveFinancialParams.
 * `verifySessionCookie` valida la cookie y devuelve el email configurado.
 */
const mockSession = vi.hoisted(() => {
    const state = {
        cookie: 'session-cookie' as string | null,
        email: 'admin@test.com' as string | null,
        cookieInvalida: false,
        reset() {
            state.cookie = 'session-cookie';
            state.email = 'admin@test.com';
            state.cookieInvalida = false;
        },
    };
    return state;
});

const afterCallbacks = vi.hoisted(() => [] as Array<() => unknown>);

vi.mock('next/server', () => ({
    after: (callback: () => unknown) => {
        afterCallbacks.push(callback);
    },
}));

vi.mock('next/headers', () => ({
    cookies: async () => ({
        get: (name: string) =>
            name === '__session' && mockSession.cookie !== null
                ? { name, value: mockSession.cookie }
                : undefined,
    }),
}));

vi.mock('@/lib/firebase-admin', () => ({
    getDb: () => mockState.db,
    getFieldPath: () => ({
        documentId: () => '__name__',
    }),
    getAdminAuth: () => ({
        verifyIdToken: async () => ({
            uid: 'uid-asesor',
            email: 'asesor@test.com',
        }),
        verifySessionCookie: async (cookie: string) => {
            if (mockSession.cookieInvalida || cookie !== mockSession.cookie) {
                throw new Error('session cookie inválida');
            }
            return {
                uid: 'uid-session',
                email: mockSession.email ?? undefined,
            };
        },
    }),
}));

vi.mock('@/lib/actions/inventario-actor', () => ({
    validarActor: (actor: unknown) => {
        if (
            actor &&
            typeof actor === 'object' &&
            typeof (actor as { idToken?: unknown }).idToken === 'string'
        ) {
            return actor;
        }
        return null;
    },
    requireActorInventario: vi.fn(async () => ({
        uid: 'uid-admin',
        email: 'admin@test.com',
    })),
}));

vi.mock('@/lib/auth/require-permiso', () => ({
    requirePermiso: vi.fn(async () => ({
        rol: 'admin',
        email: 'admin@test.com',
    })),
}));

vi.mock('next/cache', () => ({
    revalidatePath: vi.fn(),
}));

import { aprobarConteo } from '@/app/admin/inventario-aprobaciones/actions/aprobarConteo';
import { crearConteoPendiente } from '@/app/admin/inventario-asesor/actions/crearConteoPendiente';
import { rechazarConteo } from '@/app/admin/inventario-aprobaciones/actions/rechazarConteo';
import { buscarCandidatosRepuesto } from '@/app/admin/inventario-asesor/actions/buscarCandidatosRepuesto';
import { crearRepuesto } from '@/app/admin/inventario-repuestos/actions/crearRepuesto';
import { editarRepuesto } from '@/app/admin/inventario-repuestos/actions/editarRepuesto';
import { eliminarRepuesto } from '@/app/admin/inventario-repuestos/actions/eliminarRepuesto';
import { listarRepuestos } from '@/app/admin/inventario-repuestos/actions/listarRepuestos';
import { contarRepuestos } from '@/app/admin/inventario-repuestos/actions/contarRepuestos';
import { listarSedes } from '@/app/admin/inventario-repuestos/actions/listarSedes';
import { verificarMatchingVisual } from '@/app/admin/inventario-asesor/actions/verificarMatchingVisual';
import { extraerCodigoDeImagen } from '@/app/admin/inventario-repuestos/actions/extraerCodigoDeImagen';
import { listarPendientes } from '@/app/admin/inventario-aprobaciones/actions/listarPendientes';
import { exportarAprobadosXlsx } from '@/app/admin/inventario-aprobaciones/actions/exportarAprobadosXlsx';
import {
    COLUMNAS_WO_APROBADOS,
    aCeldasWo,
    esFechaInicialValida,
    formatearFechaBogota,
    normalizarConteoWo,
    normalizarUnidadMedidaWo,
    notaMesActual,
    vencimientoMesActual,
} from '@/lib/inventario/export-aprobados-xlsx';
import { obtenerRepuestoPorReferencia } from '@/app/admin/inventario-repuestos/actions/obtenerRepuestoPorReferencia';
import { requireActorInventario } from '@/lib/actions/inventario-actor';
import { requirePermiso } from '@/lib/auth/require-permiso';
import { claveCategoria } from '@/lib/inventario/categorias';
import { crearCategoriaRepuesto } from '@/app/admin/inventario-categorias/actions/crearCategoria';
import { editarCategoriaRepuesto } from '@/app/admin/inventario-categorias/actions/editarCategoria';
import { eliminarCategoriaRepuesto } from '@/app/admin/inventario-categorias/actions/eliminarCategoria';
import { listarCategoriasRepuestos } from '@/app/admin/inventario-categorias/actions/listarCategorias';
import { renombrarCategoriaRepuesto } from '@/app/admin/inventario-categorias/actions/renombrarCategoria';
import { RENOMBRE_LIMITE_REFERENCIAS } from '@/lib/actions/categorias-repuestos-schemas';
import { saveFinancialParams, submitLead } from '@/app/actions';
import {
    orchestrateCampaign,
    resetBotHandoff,
} from '@/app/actions/bot-bridge';
import { telefonoDeProspecto } from '@/lib/bot/prospecto';

const UUID = '550e8400-e29b-41d4-a716-446655440000';
const FOTO_URL =
    'https://firebasestorage.googleapis.com/v0/b/tiendalasmotos.appspot.com/o/inventario_repuestos%2Fasesor%40test.com%2Ffoto.jpg?alt=media&token=abc';
const IMAGEN_REF_1 =
    'https://firebasestorage.googleapis.com/v0/b/tiendalasmotos.appspot.com/o/inventario_repuestos%2Fadmin%40test.com%2Fref-1.jpg?alt=media&token=img1';
const IMAGEN_REF_2 =
    'https://firebasestorage.googleapis.com/v0/b/tiendalasmotos.appspot.com/o/inventario_repuestos%2Fadmin%40test.com%2Fref-2.jpg?alt=media&token=img2';
const FOTO_ASESOR_MATCHING =
    'https://firebasestorage.googleapis.com/v0/b/tiendalasmotos.appspot.com/o/inventario_repuestos%2Fasesor%40test.com%2Ffoto-matching.jpg?alt=media&token=match';

const ACTOR = { uid: 'uid-cliente', idToken: 'token' };

function seedConteo(estado = 'pendiente_revision') {
    mockState.docs.set(`conteos_pendientes_repuestos/${UUID}`, {
        estado,
        referencia_confirmada: 'BRK-001',
        inventario_documento_id: 'BRK-001',
        sede_id: 'sede-1',
        descripcion: 'Disco de freno',
        cantidad_contada: 4,
        ubicacion: 'A-01-05',
        foto_url: FOTO_URL,
        asesor_email: 'asesor@test.com',
        asesor_uid: 'uid-asesor',
        creado_en: new Date(),
    });
}

function seedInventario(alternativas: string[] = []) {
    mockState.docs.set('inventario_repuestos/BRK-001', {
        referencia: 'BRK-001',
        sede_id: 'sede-1',
        descripcion: 'Disco de freno',
        fabricante: 'BOSCH',
        categoria: 'FRENOS',
        aplica_a: ['Moto 125'],
        unidad_medida: 'unidad',
        precio: 1000,
        ubicacion: 'A-01-05',
        stock: 1,
        stock_minimo: 0,
        referencias_alternativas: alternativas,
        imagen_url: '',
    });
}

function seedRepuesto(
    id: string,
    referencia: string,
    extra: Record<string, unknown> = {}
) {
    const ahora = new Date();
    mockState.docs.set(`inventario_repuestos/${id}`, {
        referencia,
        sede_id: 'sede-1',
        descripcion: `Repuesto ${id}`,
        fabricante: 'BOSCH',
        categoria: 'FRENOS',
        aplica_a: [],
        unidad_medida: 'unidad',
        precio: 1000,
        ubicacion: 'A-01-05',
        stock: 1,
        stock_minimo: 0,
        referencias_alternativas: [],
        imagen_url: '',
        creado_en: ahora,
        actualizado_en: ahora,
        ...extra,
    });
}

function seedCategoria(
    nombre: string,
    extra: Record<string, unknown> = {}
) {
    const clave = claveCategoria(nombre);
    const ahora = new Date();
    mockState.docs.set(`categorias_repuestos/${clave}`, {
        clave,
        nombre,
        descripcion: '',
        orden: 100,
        activo: true,
        creado_por: 'admin@test.com',
        creado_en: ahora,
        actualizado_por: 'admin@test.com',
        actualizado_en: ahora,
        version: 1,
        ...extra,
    });
}

function seedAsesor() {    vi.mocked(requireActorInventario).mockResolvedValueOnce({
        uid: 'uid-asesor',
        email: 'asesor@test.com',
    });
    vi.mocked(requirePermiso).mockResolvedValue({
        rol: 'asesor',
        email: 'asesor@test.com',
    });
}

function seedAdminUser(
    email: string,
    data: Record<string, unknown> = { email, rol: 'admin', active: true }
) {
    mockState.docs.set(`sys_admin_users/${email}`, data);
}

function prepararAdmin() {
    vi.mocked(requireActorInventario).mockResolvedValue({
        uid: 'uid-admin',
        email: 'admin@test.com',
    });
    vi.mocked(requirePermiso).mockResolvedValue({
        rol: 'admin',
        email: 'admin@test.com',
    });
}

function inputCrearConteo() {
    return {
        conteo_id: UUID,
        referencia_sugerida: '',
        referencia_confirmada: 'BRK-001',
        inventario_documento_id: 'BRK-001',
        sede_id: 'sede-1',
        descripcion: 'Disco de freno',
        cantidad_contada: 4,
        ubicacion: 'A-01-05',
        anotaciones: '',
        foto_url: FOTO_URL,
        storage_path: 'inventario_repuestos/asesor@test.com/foto.jpg',
        nombre_archivo: 'foto.jpg',
        mime_type: 'image/jpeg',
        tamano_bytes: 1024,
        etiquetas_vision: [],
    };
}

function repuestosPorReferencia(referencia: string) {
    return Array.from(mockState.docs.entries())
        .filter(
            ([path, data]) =>
                path.startsWith('inventario_repuestos/') &&
                data.referencia === referencia
        )
        .map(([path, data]) => ({
            path,
            documentoId: path.slice('inventario_repuestos/'.length),
            data,
        }));
}

function ledgerWrites() {
    return mockState.writes.filter((write) =>
        write.path.startsWith('historial_auditoria_inventario/')
    );
}

beforeEach(() => {
    mockState.reset();
    mockSession.reset();
    mockState.docs.set('configuracion/general/sedes/sede-1', {
        id: 'sede-1',
        name: 'Sede Principal',
        department: 'Caldas',
        isActive: true,
    });
    mockState.docs.set('configuracion/general/sedes/sede-2', {
        id: 'sede-2',
        name: 'Sede Norte',
        department: 'Caldas',
        isActive: true,
    });
    mockState.docs.set('configuracion/general/sedes/sede-inactiva', {
        id: 'sede-inactiva',
        name: 'Sede Inactiva',
        department: 'Caldas',
        isActive: false,
    });
    for (const nombre of [
        'FRENOS',
        'REPUESTOS',
        'LOS ORIGINALES',
        'ACCESORIOS',
        'LUBRICANTES',
        'GENERICOS',
        'LINEA DE CUIDADO',
    ]) {
        seedCategoria(nombre);
    }
    vi.mocked(requirePermiso).mockResolvedValue({
        rol: 'admin',
        email: 'admin@test.com',
    });
});

describe('MT-07 Server Actions contracts', () => {
    it('aprobarConteo persiste revisado_por UID y ledger UID+email', async () => {
        seedConteo();
        seedInventario();

        const resultado = await aprobarConteo(
            { conteo_id: UUID, revisado_por: 'atacante' },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(
            mockState.docs.get(`conteos_pendientes_repuestos/${UUID}`)
                ?.revisado_por
        ).toBe('uid-admin');
        expect(
            mockState.docs.get(`conteos_pendientes_repuestos/${UUID}`)
                ?.revisado_por
        ).not.toBe('admin@test.com');

        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(ledger[0].data.registrado_por).toBe('uid-admin');
        expect(ledger[0].data.registrado_por_email).toBe('admin@test.com');
        expect(JSON.stringify(ledger[0].data)).not.toContain('atacante');
    });

    it('aprobarConteo no actualiza stock del catálogo', async () => {
        seedConteo();
        seedInventario();
        mockState.docs.set('conteos_pendientes_repuestos/' + UUID, {
            ...(mockState.docs.get(
                `conteos_pendientes_repuestos/${UUID}`
            ) ?? {}),
            inventario_documento_id: 'BRK-001',
            sede_id: 'sede-1',
        });

        const resultado = await aprobarConteo(
            { conteo_id: UUID },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(
            mockState.docs.get('inventario_repuestos/BRK-001')?.stock
        ).toBe(1);
        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(ledger[0].data.coleccion_afectada).toBe(
            'conteos_pendientes_repuestos'
        );
    });

    it('rechazarConteo persiste revisado_por UID en conteo y ledger', async () => {
        seedConteo();

        const resultado = await rechazarConteo(
            {
                conteo_id: UUID,
                motivo_rechazo: 'Foto borrosa',
                revisado_por: 'atacante',
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        const conteo = mockState.docs.get(
            `conteos_pendientes_repuestos/${UUID}`
        );
        expect(conteo?.revisado_por).toBe('uid-admin');
        expect(conteo?.revisado_por).not.toBe('admin@test.com');

        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(
            (ledger[0].data.datos_nuevos as Record<string, unknown>)
                .revisado_por
        ).toBe('uid-admin');
        expect(ledger[0].data.registrado_por).toBe('uid-admin');
        expect(ledger[0].data.registrado_por_email).toBe('admin@test.com');
    });

    it('crearRepuesto usa auto-ID y ledger CREATE atómico', async () => {
        const resultado = await crearRepuesto(
            {
                referencia: 'BRK-010',
                descripcion: 'Pastillas',
                sede_id: 'sede-1',
                fabricante: 'Bosch',
                aplica_a: ['Moto 125'],
                categoria: 'Frenos',
                precio: 1000,
                ubicacion: 'A-01-05',
                stock: 2,
                stock_minimo: 1,
                imagen_url: null,
            },
            ACTOR
        );

        const creados = repuestosPorReferencia('BRK-010');
        expect(resultado.success).toBe(true);
        expect(creados).toHaveLength(1);
        expect(creados[0].documentoId).not.toBe('BRK-010');
        expect(creados[0].data.imagen_url).toBe('');
        expect(creados[0].data.sede_id).toBe('sede-1');
        expect(creados[0].data.fabricante).toBe('BOSCH');
        expect(creados[0].data.categoria).toBe('FRENOS');
        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(ledger[0].kind).toBe('create');
        expect(ledger[0].data.operacion).toBe('CREATE');
        expect(ledger[0].data.datos_anteriores).toBeNull();
        expect(ledger[0].data.documento_id).toBe(creados[0].documentoId);
        expect(ledger[0].data.registrado_por).toBe('uid-admin');
        const datosNuevos = ledger[0].data.datos_nuevos as Record<
            string,
            unknown
        >;
        expect(datosNuevos.fabricante).toBe('BOSCH');
        expect(datosNuevos.categoria).toBe('FRENOS');
    });

    it('crearRepuesto persiste descripción en mayúsculas (OBS-WEB-INV-052)', async () => {
        const resultado = await crearRepuesto(
            {
                referencia: 'BRK-052',
                descripcion: 'bombillo farola 12v - 35w',
                sede_id: 'sede-1',
                categoria: 'Frenos',
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        const creados = repuestosPorReferencia('BRK-052');
        expect(creados).toHaveLength(1);
        expect(creados[0].data.descripcion).toBe(
            'BOMBILLO FAROLA 12V - 35W'
        );
        const ledger = ledgerWrites();
        expect(
            (ledger[0].data.datos_nuevos as Record<string, unknown>)
                .descripcion
        ).toBe('BOMBILLO FAROLA 12V - 35W');
    });

    it('editarRepuesto normaliza descripción a mayúsculas y la audita (OBS-WEB-INV-052)', async () => {
        seedInventario();

        const resultado = await editarRepuesto(
            {
                documento_id: 'BRK-001',
                referencia: 'BRK-001',
                cambios: { descripcion: '  pastillas de freno  ' },
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(
            mockState.docs.get('inventario_repuestos/BRK-001')
                ?.descripcion
        ).toBe('PASTILLAS DE FRENO');
        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(ledger[0].data.campos_modificados).toContain(
            'descripcion'
        );
    });

    it('crearRepuesto persiste imagen_url vacía para null, vacío u omitido', async () => {
        const base = {
            descripcion: 'Pastillas',
            sede_id: 'sede-1',
            fabricante: 'Bosch',
            aplica_a: ['Moto 125'],
            categoria: 'Frenos',
            precio: 1000,
            ubicacion: 'A-01-05',
            stock: 2,
            stock_minimo: 1,
        };
        const casos = [
            { referencia: 'BRK-011', imagen_url: '' },
            { referencia: 'BRK-012', imagen_url: null },
            { referencia: 'BRK-013' },
        ];

        for (const caso of casos) {
            const resultado = await crearRepuesto(
                { ...base, ...caso },
                ACTOR
            );
            const creados = repuestosPorReferencia(caso.referencia);
            expect(resultado.success).toBe(true);
            expect(creados).toHaveLength(1);
            expect(creados[0].data.imagen_url).toBe('');
        }
    });

    it('crearRepuesto permite duplicar referencia por sede y ubicación', async () => {
        const base = {
            referencia: 'BRK-020',
            descripcion: 'Pastillas',
            sede_id: 'sede-1',
            ubicacion: 'Pasillo 1',
            categoria: 'Frenos',
        };

        const primero = await crearRepuesto(base, ACTOR);
        const segundo = await crearRepuesto(
            {
                ...base,
                sede_id: 'sede-2',
                ubicacion: 'Pasillo 2',
            },
            ACTOR
        );

        expect(primero.success).toBe(true);
        expect(segundo.success).toBe(true);
        expect(primero.id).not.toBe(segundo.id);
        const creados = repuestosPorReferencia('BRK-020');
        expect(creados).toHaveLength(2);
        expect(creados.map((r) => r.data.sede_id)).toEqual(
            expect.arrayContaining(['sede-1', 'sede-2'])
        );
    });

    it('crearRepuesto acepta campos opcionales omitidos con categoría canónica', async () => {
        const resultado = await crearRepuesto(
            {
                referencia: 'BRK-030',
                descripcion: 'Repuesto mínimo',
                categoria: 'Frenos',
            },
            ACTOR
        );

        const creados = repuestosPorReferencia('BRK-030');
        expect(resultado.success).toBe(true);
        expect(creados).toHaveLength(1);
        expect(creados[0].data.sede_id).toBe('');
        expect(creados[0].data.ubicacion).toBe('');
        expect(creados[0].data.precio).toBe(0);
        expect(creados[0].data.stock).toBe(0);
        expect(creados[0].data.referencias_alternativas).toEqual([]);
        expect(creados[0].data.unidad_medida).toBe('unidad');
    });

    it('crearRepuesto persiste unidad_medida litro y la audita', async () => {
        const resultado = await crearRepuesto(
            {
                referencia: 'BRK-032',
                descripcion: 'Aceite 20W-50',
                categoria: 'Lubricantes',
                unidad_medida: 'litro',
            },
            ACTOR
        );

        const creados = repuestosPorReferencia('BRK-032');
        expect(resultado.success).toBe(true);
        expect(creados[0].data.unidad_medida).toBe('litro');
        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(
            (ledger[0].data.datos_nuevos as Record<string, unknown>)
                .unidad_medida
        ).toBe('litro');
        expect(ledger[0].data.campos_modificados).toContain(
            'unidad_medida'
        );
    });

    it('crearRepuesto normaliza y deduplica referencias alternativas', async () => {
        const resultado = await crearRepuesto(
            {
                referencia: 'BRK-031',
                descripcion: 'Repuesto con alternativas',
                categoria: 'Frenos',
                referencias_alternativas: [
                    'alt-1',
                    'BRK-031',
                    'ALT-1',
                ],
            },
            ACTOR
        );

        const creados = repuestosPorReferencia('BRK-031');
        expect(resultado.success).toBe(true);
        expect(creados[0].data.referencias_alternativas).toEqual([
            'ALT-1',
        ]);
    });

    it('listarRepuestos devuelve documento_id, referencia comercial y sede', async () => {
        seedInventario(['ALT-1']);

        const resultado = await listarRepuestos({}, ACTOR);

        expect(resultado.success).toBe(true);
        expect(resultado.repuestos).toHaveLength(1);
        expect(resultado.repuestos[0].documento_id).toBe('BRK-001');
        expect(resultado.repuestos[0].referencia).toBe('BRK-001');
        expect(resultado.repuestos[0].sede_id).toBe('sede-1');
        expect(resultado.repuestos[0].sede_nombre).toBe('Sede Principal');
        expect(resultado.repuestos[0].referencias_alternativas).toEqual([
            'ALT-1',
        ]);
        expect(resultado.repuestos[0].unidad_medida).toBe('unidad');
    });

    it('listarRepuestos lee unidad legacy como unidad sin escribir', async () => {
        seedInventario();
        const legacy = mockState.docs.get(
            'inventario_repuestos/BRK-001'
        );
        if (!legacy) throw new Error('seedInventario no creó el repuesto');
        delete legacy.unidad_medida;

        const resultado = await listarRepuestos({}, ACTOR);

        expect(resultado.success).toBe(true);
        expect(resultado.repuestos[0].unidad_medida).toBe('unidad');
        expect(mockState.writes).toHaveLength(0);
    });

    it('editarRepuesto actualiza unidad_medida y la incluye en el ledger', async () => {
        seedInventario();

        const resultado = await editarRepuesto(
            {
                documento_id: 'BRK-001',
                referencia: 'BRK-001',
                cambios: { unidad_medida: 'litro' },
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(
            mockState.docs.get('inventario_repuestos/BRK-001')
                ?.unidad_medida
        ).toBe('litro');
        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(ledger[0].data.campos_modificados).toContain(
            'unidad_medida'
        );
    });

    it('editarRepuesto no escribe si unidad_medida no cambia', async () => {
        seedInventario();

        const resultado = await editarRepuesto(
            {
                documento_id: 'BRK-001',
                referencia: 'BRK-001',
                cambios: { unidad_medida: 'unidad' },
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.idempotente).toBe(true);
        expect(ledgerWrites()).toHaveLength(0);
        expect(mockState.writes).toHaveLength(0);
    });

    it('listarRepuestos usa fallback para sede vacía o no resuelta', async () => {
        seedInventario();
        const sinSede = mockState.docs.get('inventario_repuestos/BRK-001');
        if (!sinSede) throw new Error('seedInventario no creó el repuesto');
        sinSede.sede_id = '';

        const vacia = await listarRepuestos({}, ACTOR);
        expect(vacia.repuestos[0].sede_nombre).toBe('Sin sede');

        sinSede.sede_id = 'sede-inexistente';
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const noResuelta = await listarRepuestos({}, ACTOR);

        expect(noResuelta.repuestos[0].sede_nombre).toBe(
            'Sede no disponible'
        );
        expect(warn).toHaveBeenCalledWith(
            '[inventario-repuestos] Sede no resuelta:',
            expect.objectContaining({ sedeId: 'sede-inexistente' })
        );
    });

    it('editarRepuesto usa documento_id como identidad', async () => {
        seedInventario();

        const resultado = await editarRepuesto(
            {
                documento_id: 'BRK-001',
                referencia: 'BRK-001',
                cambios: { stock: 7 },
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(
            mockState.docs.get('inventario_repuestos/BRK-001')?.stock
        ).toBe(7);
        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(ledger[0].data.documento_id).toBe('BRK-001');
    });

    it('editarRepuesto actualiza y normaliza referencias alternativas', async () => {
        seedInventario(['ALT-1']);

        const resultado = await editarRepuesto(
            {
                documento_id: 'BRK-001',
                referencia: 'BRK-001',
                cambios: {
                    referencias_alternativas: [
                        'alt-2',
                        'ALT-2',
                        'BRK-001',
                    ],
                },
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(
            mockState.docs.get('inventario_repuestos/BRK-001')
                ?.referencias_alternativas
        ).toEqual(['ALT-2']);
    });

    it('crearRepuesto persiste imagenes_referencia y las audita', async () => {
        const resultado = await crearRepuesto(
            {
                referencia: 'BRK-IMG',
                descripcion: 'Repuesto con imágenes',
                categoria: 'Frenos',
                imagenes_referencia: [IMAGEN_REF_1, IMAGEN_REF_2],
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        const creados = repuestosPorReferencia('BRK-IMG');
        expect(creados).toHaveLength(1);
        expect(creados[0].data.imagenes_referencia).toEqual([
            IMAGEN_REF_1,
            IMAGEN_REF_2,
        ]);
        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(ledger[0].data.campos_modificados).toContain(
            'imagenes_referencia'
        );
    });

    it('crearRepuesto sin imágenes persiste array vacío', async () => {
        const resultado = await crearRepuesto(
            {
                referencia: 'BRK-SIN-IMG',
                descripcion: 'Repuesto sin imágenes',
                categoria: 'Frenos',
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(
            repuestosPorReferencia('BRK-SIN-IMG')[0]?.data
                .imagenes_referencia
        ).toEqual([]);
    });

    it('editarRepuesto persiste imagenes_referencia y las audita', async () => {
        seedInventario();

        const resultado = await editarRepuesto(
            {
                documento_id: 'BRK-001',
                referencia: 'BRK-001',
                cambios: { imagenes_referencia: [IMAGEN_REF_1] },
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(
            mockState.docs.get('inventario_repuestos/BRK-001')
                ?.imagenes_referencia
        ).toEqual([IMAGEN_REF_1]);
        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(ledger[0].data.campos_modificados).toContain(
            'imagenes_referencia'
        );
    });

    it('editarRepuesto no escribe si imagenes_referencia no cambia', async () => {
        seedInventario();
        const doc = mockState.docs.get('inventario_repuestos/BRK-001');
        if (!doc) throw new Error('seedInventario no creó el repuesto');
        doc.imagenes_referencia = [IMAGEN_REF_1];

        const resultado = await editarRepuesto(
            {
                documento_id: 'BRK-001',
                referencia: 'BRK-001',
                cambios: { imagenes_referencia: [IMAGEN_REF_1] },
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.idempotente).toBe(true);
        expect(ledgerWrites()).toHaveLength(0);
        expect(mockState.writes).toHaveLength(0);
        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(0);
    });

    it('editarRepuesto permite eliminar todas las imágenes de referencia', async () => {
        seedInventario();
        const doc = mockState.docs.get('inventario_repuestos/BRK-001');
        if (!doc) throw new Error('seedInventario no creó el repuesto');
        doc.imagenes_referencia = [IMAGEN_REF_1, IMAGEN_REF_2];

        const resultado = await editarRepuesto(
            {
                documento_id: 'BRK-001',
                referencia: 'BRK-001',
                cambios: { imagenes_referencia: [] },
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(
            mockState.docs.get('inventario_repuestos/BRK-001')
                ?.imagenes_referencia
        ).toEqual([]);
    });

    it('editarRepuesto rechaza más de 5 imágenes antes de Firebase', async () => {
        seedInventario();
        const seis = [1, 2, 3, 4, 5, 6].map(
            (indice) =>
                `https://firebasestorage.googleapis.com/v0/b/tiendalasmotos.appspot.com/o/inventario_repuestos%2Fadmin%40test.com%2Fref-${indice}.jpg?alt=media&token=t${indice}`
        );

        const resultado = await editarRepuesto(
            {
                documento_id: 'BRK-001',
                referencia: 'BRK-001',
                cambios: { imagenes_referencia: seis },
            },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(mockState.writes).toHaveLength(0);
    });

    it('editarRepuesto rechaza host no canónico antes de Firebase', async () => {
        seedInventario();

        const resultado = await editarRepuesto(
            {
                documento_id: 'BRK-001',
                referencia: 'BRK-001',
                cambios: {
                    imagenes_referencia: [
                        'https://evil.example.com/foto.jpg',
                    ],
                },
            },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(mockState.writes).toHaveLength(0);
    });

    it('listarRepuestos expone imagenes_referencia y array vacío legacy', async () => {
        seedInventario();
        seedRepuesto('BRK-IMG', 'BRK-IMG', {
            imagenes_referencia: [IMAGEN_REF_1],
        });

        const conImagenes = await listarRepuestos(
            { referencia: 'BRK-IMG' },
            ACTOR
        );
        expect(conImagenes.success).toBe(true);
        expect(conImagenes.repuestos[0]?.imagenes_referencia).toEqual([
            IMAGEN_REF_1,
        ]);

        const legacy = await listarRepuestos(
            { referencia: 'BRK-001' },
            ACTOR
        );
        expect(legacy.repuestos[0]?.imagenes_referencia).toEqual([]);
    });

    it('editarRepuesto rechaza al asesor aunque intente imágenes', async () => {
        seedInventario();
        seedAsesor();

        const resultado = await editarRepuesto(
            {
                documento_id: 'BRK-001',
                referencia: 'BRK-001',
                cambios: { imagenes_referencia: [IMAGEN_REF_1] },
            },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain('Solo un administrador');
    });

    it('listarSedes devuelve solo sedes activas', async () => {
        const resultado = await listarSedes({}, ACTOR);

        expect(resultado.success).toBe(true);
        expect(resultado.sedes.map((sede) => sede.id)).toEqual(
            expect.arrayContaining(['sede-1', 'sede-2'])
        );
        expect(resultado.sedes.map((sede) => sede.id)).not.toContain(
            'sede-inactiva'
        );
    });

    it('listarPendientes resuelve sede_nombre', async () => {
        seedConteo();

        const resultado = await listarPendientes(
            { estado: 'pendiente_revision' },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.pendientes[0].sede_nombre).toBe('Sede Principal');
        expect(resultado.pendientes[0].sede_id).toBe('sede-1');
        expect(resultado.pendientes[0].inventario_documento_id).toBe(
            'BRK-001'
        );
    });

    it('listarPendientes usa fallbacks para sede vacía o no resuelta', async () => {
        seedConteo();
        const conteo = mockState.docs.get(
            `conteos_pendientes_repuestos/${UUID}`
        );
        if (!conteo) throw new Error('seedConteo no creó el conteo');
        conteo.sede_id = '';

        const vacia = await listarPendientes(
            { estado: 'pendiente_revision' },
            ACTOR
        );
        expect(vacia.pendientes[0].sede_nombre).toBe('Sin sede');

        conteo.sede_id = 'sede-inexistente';
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const noResuelta = await listarPendientes(
            { estado: 'pendiente_revision' },
            ACTOR
        );

        expect(noResuelta.pendientes[0].sede_nombre).toBe(
            'Sede no disponible'
        );
        expect(warn).toHaveBeenCalledWith(
            '[inventario] Sede no resuelta en pendiente:',
            expect.objectContaining({
                sedeId: 'sede-inexistente',
                inventarioDocumentoId: 'BRK-001',
            })
        );
    });

    it('listarPendientes continúa si falla la lectura de sedes', async () => {
        seedConteo();
        mockState.setFallaSedes(true);
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});

        const resultado = await listarPendientes(
            { estado: 'pendiente_revision' },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.pendientes[0].sede_nombre).toBe(
            'Sede no disponible'
        );
        expect(error).toHaveBeenCalledWith(
            '[inventario] No se pudieron cargar las sedes; se usará fallback:',
            expect.any(Error)
        );
    });

    it('obtenerRepuestoPorReferencia consulta la referencia comercial', async () => {
        seedInventario();

        const resultado = await obtenerRepuestoPorReferencia(
            { referencia: 'BRK-001' },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.existe).toBe(true);
    });

    it('obtenerRepuestoPorReferencia encuentra una referencia alternativa', async () => {
        seedInventario(['ALT-001']);

        const resultado = await obtenerRepuestoPorReferencia(
            { referencia: 'ALT-001' },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.existe).toBe(true);
    });

    it('buscarCandidatosRepuesto devuelve documento_id y no escribe', async () => {
        seedInventario();

        const resultado = await buscarCandidatosRepuesto(
            { etiquetas: ['freno'], consulta: '', limite: 10 },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.candidatos[0]?.referencia).toBe('BRK-001');
        expect(resultado.candidatos[0]?.documento_id).toBe('BRK-001');
        expect(mockState.writes).toHaveLength(0);
    });

    it('buscarCandidatosRepuesto encuentra una referencia alternativa', async () => {
        seedInventario(['ALT-001']);

        const resultado = await buscarCandidatosRepuesto(
            { etiquetas: [], consulta: 'ALT-001', limite: 10 },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.candidatos[0]?.referencia).toBe('BRK-001');
        expect(resultado.candidatos[0]?.referencias_alternativas).toEqual([
            'ALT-001',
        ]);
    });

    it('crearConteoPendiente ignora identidad cliente forjada', async () => {
        seedInventario();
        vi.mocked(requireActorInventario).mockResolvedValueOnce({
            uid: 'uid-asesor',
            email: 'asesor@test.com',
        });
        vi.mocked(requirePermiso).mockResolvedValue({
            rol: 'asesor',
            email: 'asesor@test.com',
        });

        const resultado = await crearConteoPendiente(
            {
                conteo_id: UUID,
                referencia_sugerida: '',
                referencia_confirmada: 'BRK-001',
                inventario_documento_id: 'BRK-001',
                sede_id: 'sede-1',
                descripcion: 'Disco de freno',
                cantidad_contada: 4,
                ubicacion: 'A-01-05',
                anotaciones: '',
                foto_url: FOTO_URL,
                storage_path:
                    'inventario_repuestos/asesor@test.com/foto.jpg',
                nombre_archivo: 'foto.jpg',
                mime_type: 'image/jpeg',
                tamano_bytes: 1024,
                etiquetas_vision: [],
                revisado_por: 'atacante',
                asesor_uid: 'uid-atacante',
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        const conteo = mockState.docs.get(
            `conteos_pendientes_repuestos/${UUID}`
        );
        expect(conteo?.asesor_uid).toBe('uid-asesor');
        expect(conteo?.revisado_por).toBe('');
        expect(JSON.stringify(conteo)).not.toContain('atacante');
    });

    it('crearConteoPendiente usa documento_id para desambiguar referencias', async () => {
        seedInventario();
        mockState.docs.set('inventario_repuestos/auto-2', {
            referencia: 'BRK-001',
            sede_id: 'sede-2',
            descripcion: 'Disco de freno',
            ubicacion: 'Pasillo 2',
        });
        vi.mocked(requireActorInventario).mockResolvedValueOnce({
            uid: 'uid-asesor',
            email: 'asesor@test.com',
        });
        vi.mocked(requirePermiso).mockResolvedValue({
            rol: 'asesor',
            email: 'asesor@test.com',
        });

        const resultado = await crearConteoPendiente(
            {
                conteo_id: UUID,
                referencia_sugerida: '',
                referencia_confirmada: 'BRK-001',
                inventario_documento_id: 'BRK-001',
                sede_id: 'sede-1',
                descripcion: 'Disco de freno',
                cantidad_contada: 4,
                ubicacion: 'A-01-05',
                anotaciones: '',
                foto_url: FOTO_URL,
                storage_path:
                    'inventario_repuestos/asesor@test.com/foto.jpg',
                nombre_archivo: 'foto.jpg',
                mime_type: 'image/jpeg',
                tamano_bytes: 1024,
                etiquetas_vision: [],
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(
            mockState.docs.get(`conteos_pendientes_repuestos/${UUID}`)
                ?.inventario_documento_id
        ).toBe('BRK-001');
        expect(
            mockState.docs.get(`conteos_pendientes_repuestos/${UUID}`)
                ?.sede_id
        ).toBe('sede-1');
    });

    it('crearConteoPendiente persiste precio_etiqueta_fisica', async () => {
        seedInventario();
        seedAsesor();

        const resultado = await crearConteoPendiente(
            {
                ...inputCrearConteo(),
                precio_etiqueta_fisica: 87500,
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        const conteo = mockState.docs.get(
            `conteos_pendientes_repuestos/${UUID}`
        );
        expect(conteo?.precio_etiqueta_fisica).toBe(87500);
        expect(ledgerWrites()).toHaveLength(0);
        expect(
            mockState.docs.get('inventario_repuestos/BRK-001')?.precio
        ).toBe(1000);
    });

    it('crearConteoPendiente persiste 0 y no lo convierte en null', async () => {
        seedInventario();
        seedAsesor();

        const resultado = await crearConteoPendiente(
            {
                ...inputCrearConteo(),
                precio_etiqueta_fisica: 0,
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        const conteo = mockState.docs.get(
            `conteos_pendientes_repuestos/${UUID}`
        );
        expect(conteo?.precio_etiqueta_fisica).toBe(0);
        expect(conteo?.precio_etiqueta_fisica).not.toBeNull();
    });

    it('crearConteoPendiente persiste null con cadena vacía', async () => {
        seedInventario();
        seedAsesor();

        const resultado = await crearConteoPendiente(
            {
                ...inputCrearConteo(),
                precio_etiqueta_fisica: '',
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(
            mockState.docs.get(`conteos_pendientes_repuestos/${UUID}`)
                ?.precio_etiqueta_fisica
        ).toBeNull();
    });

    it('crearConteoPendiente persiste null con valor nulo', async () => {
        seedInventario();
        seedAsesor();

        const resultado = await crearConteoPendiente(
            {
                ...inputCrearConteo(),
                precio_etiqueta_fisica: null,
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(
            mockState.docs.get(`conteos_pendientes_repuestos/${UUID}`)
                ?.precio_etiqueta_fisica
        ).toBeNull();
    });

    it('crearConteoPendiente persiste null cuando el campo se omite', async () => {
        seedInventario();
        seedAsesor();

        const resultado = await crearConteoPendiente(
            inputCrearConteo(),
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(
            mockState.docs.get(`conteos_pendientes_repuestos/${UUID}`)
                ?.precio_etiqueta_fisica
        ).toBeNull();
    });

    it('crearConteoPendiente persiste multimodales solo en fotos_inventario', async () => {
        seedInventario();
        seedAsesor();

        const resultado = await crearConteoPendiente(
            {
                ...inputCrearConteo(),
                cantidad_sugerida_multimodal: 7,
                justificacion_multimodal: 'Siete unidades visibles.',
                confidence_multimodal: 0.82,
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        const foto = mockState.docs.get(`fotos_inventario/${UUID}`);
        const conteo = mockState.docs.get(
            `conteos_pendientes_repuestos/${UUID}`
        );

        expect(foto?.cantidad_sugerida_multimodal).toBe(7);
        expect(foto?.justificacion_multimodal).toBe(
            'Siete unidades visibles.'
        );
        expect(foto?.confidence_multimodal).toBe(0.82);
        expect(conteo?.cantidad_contada).toBe(4);
        expect(conteo).not.toHaveProperty('cantidad_sugerida_multimodal');
        expect(conteo).not.toHaveProperty('justificacion_multimodal');
        expect(conteo).not.toHaveProperty('confidence_multimodal');
    });

    it('crearConteoPendiente conserva 0 multimodal y no altera cantidad_contada', async () => {
        seedInventario();
        seedAsesor();

        const resultado = await crearConteoPendiente(
            {
                ...inputCrearConteo(),
                cantidad_contada: 9,
                cantidad_sugerida_multimodal: 0,
                justificacion_multimodal: 'No se observan unidades.',
                confidence_multimodal: 0,
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        const foto = mockState.docs.get(`fotos_inventario/${UUID}`);
        const conteo = mockState.docs.get(
            `conteos_pendientes_repuestos/${UUID}`
        );
        expect(foto?.cantidad_sugerida_multimodal).toBe(0);
        expect(foto?.confidence_multimodal).toBe(0);
        expect(conteo?.cantidad_contada).toBe(9);
    });

    it('crearConteoPendiente persiste null multimodal cuando se omite', async () => {
        seedInventario();
        seedAsesor();

        const resultado = await crearConteoPendiente(
            inputCrearConteo(),
            ACTOR
        );

        expect(resultado.success).toBe(true);
        const foto = mockState.docs.get(`fotos_inventario/${UUID}`);
        expect(foto?.cantidad_sugerida_multimodal).toBeNull();
        expect(foto?.justificacion_multimodal).toBeNull();
        expect(foto?.confidence_multimodal).toBeNull();
    });

    it.each([
        ['cantidad negativa', { cantidad_sugerida_multimodal: -1 }],
        ['cantidad decimal', { cantidad_sugerida_multimodal: 1.5 }],
        ['cantidad string', { cantidad_sugerida_multimodal: '7' }],
        ['confidence fuera de rango', { confidence_multimodal: 1.01 }],
        [
            'justificación demasiado larga',
            { justificacion_multimodal: 'a'.repeat(501) },
        ],
    ])(
        'crearConteoPendiente rechaza multimodal inválido: %s',
        async (_nombre, extra) => {
            seedInventario();

            const resultado = await crearConteoPendiente(
                {
                    ...inputCrearConteo(),
                    ...extra,
                },
                ACTOR
            );

            expect(resultado.success).toBe(false);
            expect(
                mockState.docs.get(
                    `conteos_pendientes_repuestos/${UUID}`
                )
            ).toBeUndefined();
            expect(
                mockState.docs.get(`fotos_inventario/${UUID}`)
            ).toBeUndefined();
        }
    );

    it.each([
        ['negativo', -1],
        ['cadena numérica', '1500'],
        ['booleano', true],
        ['NaN', Number.NaN],
        ['infinito', Number.POSITIVE_INFINITY],
    ])(
        'crearConteoPendiente rechaza precio_etiqueta_fisica %s',
        async (_nombre, valor) => {
            seedInventario();
            seedAsesor();

            const resultado = await crearConteoPendiente(
                {
                    ...inputCrearConteo(),
                    precio_etiqueta_fisica: valor,
                },
                ACTOR
            );

            expect(resultado.success).toBe(false);
            expect(
                mockState.docs.get(
                    `conteos_pendientes_repuestos/${UUID}`
                )
            ).toBeUndefined();
            expect(ledgerWrites()).toHaveLength(0);
        }
    );

    it('aprobarConteo no propaga precio_etiqueta_fisica al ledger', async () => {
        seedConteo();
        seedInventario();
        const conteo = mockState.docs.get(
            `conteos_pendientes_repuestos/${UUID}`
        );
        if (!conteo) throw new Error('seedConteo no creó el conteo');
        conteo.precio_etiqueta_fisica = 87500;

        const resultado = await aprobarConteo(
            { conteo_id: UUID },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(JSON.stringify(ledger[0].data)).not.toContain(
            'precio_etiqueta_fisica'
        );
        expect(
            mockState.docs.get('inventario_repuestos/BRK-001')?.precio
        ).toBe(1000);
    });

    it('listarPendientes transporta precio_etiqueta_fisica y conserva null', async () => {
        seedConteo();
        const conteo = mockState.docs.get(
            `conteos_pendientes_repuestos/${UUID}`
        );
        if (!conteo) throw new Error('seedConteo no creó el conteo');

        conteo.precio_etiqueta_fisica = 12345;
        const conValor = await listarPendientes(
            { estado: 'pendiente_revision' },
            ACTOR
        );
        expect(conValor.pendientes[0].precio_etiqueta_fisica).toBe(12345);

        conteo.precio_etiqueta_fisica = 0;
        const conCero = await listarPendientes(
            { estado: 'pendiente_revision' },
            ACTOR
        );
        expect(conCero.pendientes[0].precio_etiqueta_fisica).toBe(0);

        delete conteo.precio_etiqueta_fisica;
        const sinCampo = await listarPendientes(
            { estado: 'pendiente_revision' },
            ACTOR
        );
        expect(
            sinCampo.pendientes[0].precio_etiqueta_fisica
        ).toBeNull();
    });

    it('aprobarConteo rechaza referencia ambigua', async () => {
        seedConteo();
        seedInventario();
        const conteo = mockState.docs.get(
            `conteos_pendientes_repuestos/${UUID}`
        );
        if (!conteo) throw new Error('seedConteo no creó el conteo');
        delete conteo.inventario_documento_id;
        mockState.docs.set('inventario_repuestos/auto-2', {
            referencia: 'BRK-001',
            sede_id: 'sede-2',
            descripcion: 'Disco de freno',
            ubicacion: 'Pasillo 2',
        });

        const resultado = await aprobarConteo(
            { conteo_id: UUID },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain('múltiples registros');
    });

    it('eliminarRepuesto bloquea por FK de conteos sin writes', async () => {
        prepararAdmin();
        seedInventario();
        seedConteo();

        const resultado = await eliminarRepuesto(
            { documento_id: 'BRK-001', referencia: 'BRK-001' },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.codigo).toBe('FK_CONTEOS');
        expect(resultado.message).toContain('conteos pendientes');
        expect(mockState.docs.has('inventario_repuestos/BRK-001')).toBe(
            true
        );
        expect(mockState.writes).toHaveLength(0);
    });

    it('eliminarRepuesto elimina y crea un único asiento DELETE', async () => {
        prepararAdmin();
        seedInventario();

        const resultado = await eliminarRepuesto(
            { documento_id: 'BRK-001', referencia: 'BRK-001' },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.idempotente).toBe(false);
        expect(mockState.docs.has('inventario_repuestos/BRK-001')).toBe(
            false
        );

        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(ledger[0].kind).toBe('create');
        expect(ledger[0].data.operacion).toBe('DELETE');
        expect(ledger[0].data.documento_id).toBe('BRK-001');
        expect(ledger[0].data.referencia).toBe('BRK-001');
        expect(ledger[0].data.datos_nuevos).toBeNull();
        expect(ledger[0].data.campos_modificados).toEqual([]);
        expect(
            (ledger[0].data.datos_anteriores as Record<string, unknown>)
                .referencia
        ).toBe('BRK-001');
        expect(ledger[0].data.registrado_por).toBe('uid-admin');

        const deletes = mockState.writes.filter(
            (write) => write.kind === 'delete'
        );
        expect(deletes).toHaveLength(1);
        expect(deletes[0].path).toBe('inventario_repuestos/BRK-001');
    });

    it('eliminarRepuesto es atómico si falla el asiento del ledger', async () => {
        prepararAdmin();
        seedInventario();
        mockState.setFallaLedger(true);

        const resultado = await eliminarRepuesto(
            { documento_id: 'BRK-001', referencia: 'BRK-001' },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(mockState.docs.has('inventario_repuestos/BRK-001')).toBe(
            true
        );
        expect(ledgerWrites()).toHaveLength(0);
        expect(
            mockState.writes.filter((write) => write.kind === 'delete')
        ).toHaveLength(0);
    });

    it('eliminarRepuesto es idempotente si el documento no existe', async () => {
        prepararAdmin();

        const resultado = await eliminarRepuesto(
            { documento_id: 'NO-EXISTE', referencia: 'NO-EXISTE' },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.idempotente).toBe(true);
        expect(mockState.writes).toHaveLength(0);
    });

    it('eliminarRepuesto rechaza referencia que no coincide', async () => {
        prepararAdmin();
        seedInventario();

        const resultado = await eliminarRepuesto(
            { documento_id: 'BRK-001', referencia: 'OTRA-REF' },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(mockState.docs.has('inventario_repuestos/BRK-001')).toBe(
            true
        );
        expect(mockState.writes).toHaveLength(0);
    });

    it('eliminarRepuesto rechaza actor o input inválido antes de Firebase', async () => {
        const sinActor = await eliminarRepuesto(
            { documento_id: 'BRK-001', referencia: 'BRK-001' },
            {}
        );
        expect(sinActor.success).toBe(false);

        const inputInvalido = await eliminarRepuesto(
            { documento_id: '', referencia: 'BRK-001' },
            ACTOR
        );
        expect(inputInvalido.success).toBe(false);
        expect(mockState.writes).toHaveLength(0);
    });

    it('eliminarRepuesto exige permiso delete y rol admin/superadmin', async () => {
        seedInventario();
        vi.mocked(requireActorInventario).mockResolvedValue({
            uid: 'uid-asesor',
            email: 'asesor@test.com',
        });
        vi.mocked(requirePermiso).mockResolvedValue({
            rol: 'asesor',
            email: 'asesor@test.com',
        });

        const resultado = await eliminarRepuesto(
            { documento_id: 'BRK-001', referencia: 'BRK-001' },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain('Solo un administrador');
        expect(mockState.docs.has('inventario_repuestos/BRK-001')).toBe(
            true
        );
        expect(mockState.writes).toHaveLength(0);
    });

    it('eliminarRepuesto propaga el rechazo de requirePermiso', async () => {
        seedInventario();
        vi.mocked(requireActorInventario).mockResolvedValue({
            uid: 'uid-admin',
            email: 'admin@test.com',
        });
        vi.mocked(requirePermiso).mockRejectedValueOnce(
            new Error('No autorizado: permiso insuficiente.')
        );

        const resultado = await eliminarRepuesto(
            { documento_id: 'BRK-001', referencia: 'BRK-001' },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain('permiso insuficiente');
        expect(mockState.docs.has('inventario_repuestos/BRK-001')).toBe(
            true
        );
        expect(mockState.writes).toHaveLength(0);
    });

    it('listarRepuestos pagina con cursor estable sin duplicados', async () => {
        prepararAdmin();
        const referencias = [
            'A-001',
            'A-002',
            'A-003',
            'A-003',
            'A-004',
        ];
        referencias.forEach((referencia, indice) => {
            seedRepuesto(`doc-${indice}`, referencia);
        });

        const pagina1 = await listarRepuestos({ limite: 2 }, ACTOR);
        expect(pagina1.success).toBe(true);
        expect(pagina1.repuestos.map((r) => r.documento_id)).toEqual([
            'doc-0',
            'doc-1',
        ]);
        expect(pagina1.siguienteCursor).not.toBeNull();

        const pagina2 = await listarRepuestos(
            {
                limite: 2,
                cursor: pagina1.siguienteCursor ?? undefined,
            },
            ACTOR
        );
        expect(pagina2.success).toBe(true);
        expect(pagina2.repuestos.map((r) => r.documento_id)).toEqual([
            'doc-2',
            'doc-3',
        ]);

        const pagina3 = await listarRepuestos(
            {
                limite: 2,
                cursor: pagina2.siguienteCursor ?? undefined,
            },
            ACTOR
        );
        expect(pagina3.success).toBe(true);
        expect(pagina3.repuestos.map((r) => r.documento_id)).toEqual([
            'doc-4',
        ]);
        expect(pagina3.siguienteCursor).toBeNull();

        const ids = [
            ...pagina1.repuestos,
            ...pagina2.repuestos,
            ...pagina3.repuestos,
        ].map((repuesto) => repuesto.documento_id);
        expect(ids).toHaveLength(5);
        expect(new Set(ids).size).toBe(5);
    });

    it('listarRepuestos aplica filtros server-side', async () => {
        prepararAdmin();
        seedRepuesto('a', 'A-001', {
            categoria: 'FRENOS',
            fabricante: 'BOSCH',
        });
        seedRepuesto('b', 'A-002', {
            categoria: 'FRENOS',
            fabricante: 'HONDA',
        });
        seedRepuesto('c', 'A-003', {
            categoria: 'LUBRICANTES',
            fabricante: 'MOTUL',
        });

        const porCategoria = await listarRepuestos(
            { categoria: 'FRENOS', limite: 50 },
            ACTOR
        );
        expect(
            porCategoria.repuestos.map((r) => r.documento_id)
        ).toEqual(['a', 'b']);

        const porFabricante = await listarRepuestos(
            { fabricante: 'Honda', limite: 50 },
            ACTOR
        );
        expect(porFabricante.repuestos.map((r) => r.documento_id)).toEqual([
            'b',
        ]);

        const porCategoriaMinusculas = await listarRepuestos(
            { categoria: 'frenos', limite: 50 },
            ACTOR
        );
        expect(
            porCategoriaMinusculas.repuestos.map((r) => r.documento_id)
        ).toEqual(['a', 'b']);

        const porFabricanteMinusculas = await listarRepuestos(
            { fabricante: 'honda', limite: 50 },
            ACTOR
        );
        expect(
            porFabricanteMinusculas.repuestos.map((r) => r.documento_id)
        ).toEqual(['b']);

        const porFiltrosMinusculas = await listarRepuestos(
            { categoria: 'frenos', fabricante: 'bosch', limite: 50 },
            ACTOR
        );
        expect(
            porFiltrosMinusculas.repuestos.map((r) => r.documento_id)
        ).toEqual(['a']);

        const porPrefijo = await listarRepuestos(
            { referencia: 'A-00', limite: 50 },
            ACTOR
        );
        expect(porPrefijo.repuestos).toHaveLength(3);
    });

    it('listarRepuestos filtra por referencia alternativa exacta', async () => {
        prepararAdmin();
        seedRepuesto('a', 'A-001', {
            categoria: 'FRENOS',
            fabricante: 'BOSCH',
            referencias_alternativas: ['ALT-001'],
        });
        seedRepuesto('b', 'A-002', {
            categoria: 'FRENOS',
            fabricante: 'HONDA',
            referencias_alternativas: ['ALT-002', 'ALT-003'],
        });
        seedRepuesto('c', 'A-003', {
            categoria: 'LUBRICANTES',
            fabricante: 'MOTUL',
        });

        const porAlternativa = await listarRepuestos(
            { referencia_alternativa: 'alt-001', limite: 50 },
            ACTOR
        );
        expect(
            porAlternativa.repuestos.map((r) => r.documento_id)
        ).toEqual(['a']);

        const porSegundaAlternativa = await listarRepuestos(
            { referencia_alternativa: 'ALT-003', limite: 50 },
            ACTOR
        );
        expect(
            porSegundaAlternativa.repuestos.map((r) => r.documento_id)
        ).toEqual(['b']);

        const combinado = await listarRepuestos(
            {
                referencia_alternativa: 'alt-002',
                categoria: 'frenos',
                fabricante: 'honda',
                limite: 50,
            },
            ACTOR
        );
        expect(combinado.repuestos.map((r) => r.documento_id)).toEqual([
            'b',
        ]);

        const inexistente = await listarRepuestos(
            { referencia_alternativa: 'ALT-999', limite: 50 },
            ACTOR
        );
        expect(inexistente.repuestos).toHaveLength(0);

        const prefijo = await listarRepuestos(
            { referencia_alternativa: 'ALT', limite: 50 },
            ACTOR
        );
        expect(prefijo.repuestos).toHaveLength(0);
    });

    it('contarRepuestos cuenta por referencia alternativa exacta', async () => {
        prepararAdmin();
        seedRepuesto('a', 'A-001', {
            categoria: 'FRENOS',
            fabricante: 'BOSCH',
            referencias_alternativas: ['ALT-001'],
        });
        seedRepuesto('b', 'A-002', {
            categoria: 'FRENOS',
            fabricante: 'HONDA',
            referencias_alternativas: ['ALT-002'],
        });
        seedRepuesto('c', 'A-003', {
            categoria: 'LUBRICANTES',
            fabricante: 'MOTUL',
        });

        const porAlternativa = await contarRepuestos(
            { referencia_alternativa: 'alt-001' },
            ACTOR
        );
        expect(porAlternativa.total).toBe(1);

        const combinado = await contarRepuestos(
            {
                referencia_alternativa: 'ALT-002',
                categoria: 'frenos',
                fabricante: 'honda',
            },
            ACTOR
        );
        expect(combinado.total).toBe(1);

        const inexistente = await contarRepuestos(
            { referencia_alternativa: 'ALT-999' },
            ACTOR
        );
        expect(inexistente.total).toBe(0);
        expect(mockState.writes).toHaveLength(0);
    });

    it('contarRepuestos usa count() con filtros y no devuelve documentos', async () => {
        prepararAdmin();
        seedRepuesto('a', 'A-001', {
            categoria: 'FRENOS',
            fabricante: 'BOSCH',
        });
        seedRepuesto('b', 'A-002', {
            categoria: 'FRENOS',
            fabricante: 'HONDA',
        });
        seedRepuesto('c', 'A-003', {
            categoria: 'LUBRICANTES',
            fabricante: 'MOTUL',
        });

        const total = await contarRepuestos({}, ACTOR);
        expect(total.success).toBe(true);
        expect(total.total).toBe(3);

        const frenos = await contarRepuestos(
            { categoria: 'frenos' },
            ACTOR
        );
        expect(frenos.total).toBe(2);

        const bosch = await contarRepuestos(
            { fabricante: 'bosch' },
            ACTOR
        );
        expect(bosch.total).toBe(1);

        const prefijo = await contarRepuestos(
            { referencia: 'A-00' },
            ACTOR
        );
        expect(prefijo.total).toBe(3);
        expect(mockState.writes).toHaveLength(0);
    });

    it('contarRepuestos rechaza actor inválido antes de Firebase', async () => {
        const resultado = await contarRepuestos({}, {});

        expect(resultado.success).toBe(false);
        expect(resultado.total).toBe(0);
        expect(mockState.writes).toHaveLength(0);
    });

    it('buscarCandidatosRepuesto resuelve exacto, prefijo y alternativa', async () => {
        prepararAdmin();
        seedRepuesto('brk-1', 'BRK-001', {
            referencias_alternativas: ['ALT-001'],
        });
        seedRepuesto('brk-2', 'BRK-002');

        const exacto = await buscarCandidatosRepuesto(
            { consulta: 'BRK-001', etiquetas: [], limite: 10 },
            ACTOR
        );
        expect(exacto.candidatos[0]?.documento_id).toBe('brk-1');

        const prefijo = await buscarCandidatosRepuesto(
            { consulta: 'BRK-00', etiquetas: [], limite: 10 },
            ACTOR
        );
        expect(
            prefijo.candidatos.map((c) => c.documento_id)
        ).toEqual(expect.arrayContaining(['brk-1', 'brk-2']));

        const alternativa = await buscarCandidatosRepuesto(
            { consulta: 'ALT-001', etiquetas: [], limite: 10 },
            ACTOR
        );
        expect(alternativa.candidatos[0]?.documento_id).toBe('brk-1');
        expect(mockState.writes).toHaveLength(0);
    });
});

describe('WEB-INV-050 matching visual', () => {
    const candidato = {
        documento_id: 'BRK-MATCH',
        referencia: 'BRK-MATCH',
    };

    function respuestaMatching(): Response {
        return new Response(
            JSON.stringify({
                choices: [
                    {
                        message: {
                            content: JSON.stringify({
                                coincide: true,
                                confianza: 0.87,
                                justificacion: 'Misma carcasa.',
                            }),
                        },
                        finish_reason: 'stop',
                    },
                ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
        );
    }

    beforeEach(() => {
        vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
        vi.stubEnv('VISION_MODEL_SLUG', 'z-ai/glm-5.3-flash');
        mockState.docs.set('inventario_repuestos/BRK-MATCH', {
            referencia: 'BRK-MATCH',
            imagenes_referencia: [IMAGEN_REF_1],
        });
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it('rechaza actor o input inválido antes de Firebase', async () => {
        const sinActor = await verificarMatchingVisual({}, {});
        expect(sinActor.success).toBe(false);

        const demasiados = await verificarMatchingVisual(
            {
                foto_url: FOTO_ASESOR_MATCHING,
                candidatos: [1, 2, 3, 4].map((indice) => ({
                    documento_id: `BRK-${indice}`,
                    referencia: `BRK-${indice}`,
                })),
            },
            ACTOR
        );
        expect(demasiados.success).toBe(false);
        expect(mockState.writes).toHaveLength(0);
    });

    it('compara hasta 3 candidatos y devuelve el mejor con auditoría', async () => {
        seedAsesor();
        const fetchMock = vi.fn(async () => respuestaMatching());
        vi.stubGlobal('fetch', fetchMock);

        const resultado = await verificarMatchingVisual(
            {
                foto_url: FOTO_ASESOR_MATCHING,
                candidatos: [candidato],
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.disponible).toBe(true);
        expect(resultado.mejor?.documento_id).toBe('BRK-MATCH');
        expect(resultado.mejor?.estado).toBe('coincide');
        expect(fetchMock).toHaveBeenCalledTimes(1);

        const auditoria = mockState.writes.filter((write) =>
            write.path.startsWith('auditoria_matching_visual/')
        );
        expect(auditoria).toHaveLength(1);
        expect(auditoria[0].data.estado).toBe('coincide');
        expect(auditoria[0].data.foto_storage_path).toContain(
            'inventario_repuestos/asesor@test.com/'
        );
    });

    it('no llama al modelo si la ficha no tiene imágenes de referencia', async () => {
        seedAsesor();
        mockState.docs.set('inventario_repuestos/BRK-MATCH', {
            referencia: 'BRK-MATCH',
            imagenes_referencia: [],
        });
        const fetchMock = vi.fn(async () => respuestaMatching());
        vi.stubGlobal('fetch', fetchMock);

        const resultado = await verificarMatchingVisual(
            {
                foto_url: FOTO_ASESOR_MATCHING,
                candidatos: [candidato],
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.disponible).toBe(false);
        expect(resultado.mejor).toBeNull();
        expect(resultado.pares[0]?.estado).toBe('sin_referencia');
        expect(fetchMock).not.toHaveBeenCalled();
        expect(
            mockState.writes.filter((write) =>
                write.path.startsWith('auditoria_matching_visual/')
            )
        ).toHaveLength(1);
    });

    it('un timeout no rompe la acción y queda auditado', async () => {
        seedAsesor();
        const errorTimeout = new Error('timeout');
        errorTimeout.name = 'TimeoutError';
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                throw errorTimeout;
            })
        );

        const resultado = await verificarMatchingVisual(
            {
                foto_url: FOTO_ASESOR_MATCHING,
                candidatos: [candidato],
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.disponible).toBe(false);
        expect(resultado.pares[0]?.estado).toBe('timeout');
        const auditoria = mockState.writes.find((write) =>
            write.path.startsWith('auditoria_matching_visual/')
        );
        expect(auditoria?.data.estado).toBe('timeout');
    });
});

describe('WEB-INV-053 categorías canónicas', () => {
    beforeEach(() => {
        vi.mocked(requireActorInventario)
            .mockReset()
            .mockResolvedValue({
                uid: 'uid-admin',
                email: 'admin@test.com',
            });
        vi.mocked(requirePermiso).mockReset().mockResolvedValue({
            rol: 'admin',
            email: 'admin@test.com',
        });
    });

    it('crearCategoriaRepuesto crea la categoría y un asiento CREATE', async () => {
        prepararAdmin();

        const resultado = await crearCategoriaRepuesto(
            {
                nombre: '  filtros  ',
                descripcion: 'Filtros de aire y aceite',
                orden: 70,
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.id).toBe('FILTROS');
        const doc = mockState.docs.get('categorias_repuestos/FILTROS');
        expect(doc?.nombre).toBe('FILTROS');
        expect(doc?.activo).toBe(true);
        expect(doc?.orden).toBe(70);
        expect(doc?.creado_por).toBe('admin@test.com');

        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(ledger[0].kind).toBe('create');
        expect(ledger[0].data.coleccion_afectada).toBe(
            'categorias_repuestos'
        );
        expect(ledger[0].data.operacion).toBe('CREATE');
        expect(ledger[0].data.registrado_por).toBe('uid-admin');
    });

    it('crearCategoriaRepuesto rechaza duplicados sin escribir', async () => {
        prepararAdmin();

        const resultado = await crearCategoriaRepuesto(
            { nombre: 'Frenos' },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain('ya existe');
        expect(mockState.writes).toHaveLength(0);
    });

    it('crearCategoriaRepuesto rechaza al asesor', async () => {
        seedAsesor();

        const resultado = await crearCategoriaRepuesto(
            { nombre: 'Filtros' },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain('administrador');
        expect(mockState.writes).toHaveLength(0);
    });

    it('editarCategoriaRepuesto actualiza campos editables y audita UPDATE', async () => {
        prepararAdmin();

        const resultado = await editarCategoriaRepuesto(
            {
                clave: 'FRENOS',
                nombre: 'FRENOS',
                cambios: {
                    descripcion: 'Sistema de frenos',
                    orden: 5,
                    activo: false,
                },
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.idempotente).toBe(false);
        const doc = mockState.docs.get('categorias_repuestos/FRENOS');
        expect(doc?.descripcion).toBe('Sistema de frenos');
        expect(doc?.orden).toBe(5);
        expect(doc?.activo).toBe(false);
        expect(doc?.nombre).toBe('FRENOS');

        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(ledger[0].data.operacion).toBe('UPDATE');
        expect(ledger[0].data.coleccion_afectada).toBe(
            'categorias_repuestos'
        );
        expect(ledger[0].data.datos_anteriores).not.toBeNull();
    });

    it('editarCategoriaRepuesto es idempotente si no hay cambios', async () => {
        prepararAdmin();

        const resultado = await editarCategoriaRepuesto(
            {
                clave: 'FRENOS',
                nombre: 'FRENOS',
                cambios: { descripcion: '', orden: 100, activo: true },
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.idempotente).toBe(true);
        expect(mockState.writes).toHaveLength(0);
    });

    it('editarCategoriaRepuesto rechaza nombre que no coincide con el documento', async () => {
        prepararAdmin();

        const resultado = await editarCategoriaRepuesto(
            {
                clave: 'FRENOS',
                nombre: 'LUBRICANTES',
                cambios: { orden: 7 },
            },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain('no coincide');
        expect(mockState.writes).toHaveLength(0);
    });

    it('eliminarCategoriaRepuesto bloquea si está en uso', async () => {
        prepararAdmin();
        seedInventario();

        const resultado = await eliminarCategoriaRepuesto(
            { clave: 'FRENOS', nombre: 'FRENOS' },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain('en uso');
        expect(
            mockState.docs.get('categorias_repuestos/FRENOS')
        ).toBeDefined();
        expect(mockState.writes).toHaveLength(0);
    });

    it('eliminarCategoriaRepuesto borra si no está en uso y audita DELETE', async () => {
        prepararAdmin();

        const resultado = await eliminarCategoriaRepuesto(
            { clave: 'GENERICOS', nombre: 'GENERICOS' },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(
            mockState.docs.get('categorias_repuestos/GENERICOS')
        ).toBeUndefined();
        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(ledger[0].data.operacion).toBe('DELETE');
        expect(ledger[0].data.datos_nuevos).toBeNull();
    });

    it('listarCategoriasRepuestos ordena por orden y respeta archivadas', async () => {
        prepararAdmin();
        seedCategoria('FILTROS', { orden: 1 });

        const resultado = await listarCategoriasRepuestos(
            { incluirArchivadas: true },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.categorias[0]?.nombre).toBe('FILTROS');
        expect(
            resultado.categorias.some((c) => c.nombre === 'FRENOS')
        ).toBe(true);
    });

    it('renombrarCategoriaRepuesto migra inventario y audita 2 asientos', async () => {
        prepararAdmin();
        seedCategoria('BOMBILLERIA', { orden: 70 });
        mockState.docs.set('inventario_repuestos/BOM-001', {
            referencia: 'BOM-001',
            categoria: 'BOMBILLERIA',
        });
        mockState.docs.set('inventario_repuestos/BOM-002', {
            referencia: 'BOM-002',
            categoria: 'BOMBILLERIA',
        });

        const resultado = await renombrarCategoriaRepuesto(
            {
                clave: 'BOMBILLERIA',
                nombre: 'BOMBILLERIA',
                nuevoNombre: '  bombillería ',
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.id).toBe('BOMBILLERIA');
        expect(resultado.idempotente).toBe(false);

        const categoria = mockState.docs.get(
            'categorias_repuestos/BOMBILLERIA'
        );
        expect(categoria?.nombre).toBe('BOMBILLERÍA');
        expect(categoria?.clave).toBe('BOMBILLERIA');
        expect(
            mockState.docs.get('categorias_repuestos/BOMBILLERÍA')
        ).toBeUndefined();
        expect(
            mockState.docs.get('inventario_repuestos/BOM-001')?.categoria
        ).toBe('BOMBILLERÍA');
        expect(
            mockState.docs.get('inventario_repuestos/BOM-002')?.categoria
        ).toBe('BOMBILLERÍA');

        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(2);
        const asientoCategoria = ledger.find(
            (write) =>
                write.data.coleccion_afectada === 'categorias_repuestos'
        );
        const asientoInventario = ledger.find(
            (write) => write.data.coleccion_afectada === 'inventario_repuestos'
        );
        expect(asientoCategoria?.kind).toBe('create');
        expect(asientoCategoria?.data.operacion).toBe('UPDATE');
        expect(asientoCategoria?.data.datos_anteriores).toMatchObject({
            nombre: 'BOMBILLERIA',
        });
        expect(asientoCategoria?.data.datos_nuevos).toMatchObject({
            nombre: 'BOMBILLERÍA',
        });
        expect(asientoInventario?.kind).toBe('create');
        expect(asientoInventario?.data.documento_id).toBe(
            'BATCH_RENAME:BOMBILLERIA'
        );
        expect(asientoInventario?.data.operacion).toBe('UPDATE');
        expect(asientoInventario?.data.datos_anteriores).toMatchObject({
            categoria: 'BOMBILLERIA',
            documentos_afectados: 2,
            documento_ids: ['BOM-001', 'BOM-002'],
        });
        expect(asientoInventario?.data.datos_nuevos).toMatchObject({
            categoria: 'BOMBILLERÍA',
            documentos_afectados: 2,
        });
        expect(mockState.writes).toHaveLength(5);
    });

    it('renombrarCategoriaRepuesto es idempotente si el nombre no cambia', async () => {
        prepararAdmin();
        seedCategoria('FRENOS');

        const resultado = await renombrarCategoriaRepuesto(
            { clave: 'FRENOS', nombre: 'FRENOS', nuevoNombre: 'frenos' },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.idempotente).toBe(true);
        expect(mockState.writes).toHaveLength(0);
    });

    it('renombrarCategoriaRepuesto rechaza al asesor', async () => {
        seedAsesor();

        const resultado = await renombrarCategoriaRepuesto(
            {
                clave: 'FRENOS',
                nombre: 'FRENOS',
                nuevoNombre: 'FRENOS NUEVOS',
            },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain('administrador');
        expect(mockState.writes).toHaveLength(0);
    });

    it('renombrarCategoriaRepuesto rechaza 491 referencias con fail-closed', async () => {
        prepararAdmin();
        seedCategoria('MASIVA');
        for (let i = 0; i < RENOMBRE_LIMITE_REFERENCIAS + 1; i += 1) {
            mockState.docs.set(`inventario_repuestos/MAS-${i}`, {
                referencia: `MAS-${i}`,
                categoria: 'MASIVA',
            });
        }

        const resultado = await renombrarCategoriaRepuesto(
            {
                clave: 'MASIVA',
                nombre: 'MASIVA',
                nuevoNombre: 'MASIVA NUEVA',
            },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain(
            'Demasiados documentos referenciados (491 > 490). Requiere ticket propio de migración masiva.'
        );
        expect(
            mockState.docs.get('categorias_repuestos/MASIVA')?.nombre
        ).toBe('MASIVA');
        expect(
            mockState.docs.get('inventario_repuestos/MAS-0')?.categoria
        ).toBe('MASIVA');
        expect(mockState.writes).toHaveLength(0);
    });

    it('renombrarCategoriaRepuesto rechaza un nombre ya usado por otra categoría', async () => {
        prepararAdmin();
        seedCategoria('LUBRICANTES');
        seedCategoria('ACEITES');

        const resultado = await renombrarCategoriaRepuesto(
            {
                clave: 'LUBRICANTES',
                nombre: 'LUBRICANTES',
                nuevoNombre: 'ACEITES',
            },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain('Ya existe');
        expect(mockState.writes).toHaveLength(0);
    });

    it('renombrarCategoriaRepuesto rechaza nombre que no coincide con el documento', async () => {
        prepararAdmin();

        const resultado = await renombrarCategoriaRepuesto(
            {
                clave: 'FRENOS',
                nombre: 'LUBRICANTES',
                nuevoNombre: 'FRENOS NUEVOS',
            },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain('no coincide');
        expect(mockState.writes).toHaveLength(0);
    });

    it('crearRepuesto rechaza una categoría inexistente antes de escribir', async () => {
        prepararAdmin();

        const resultado = await crearRepuesto(
            {
                referencia: 'BRK-900',
                descripcion: 'Repuesto sin categoría canónica',
                categoria: 'NO EXISTE',
            },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain('no existe');
        expect(repuestosPorReferencia('BRK-900')).toHaveLength(0);
        expect(ledgerWrites()).toHaveLength(0);
    });

    it('crearRepuesto rechaza una categoría archivada', async () => {
        prepararAdmin();
        seedCategoria('FILTROS', { activo: false });

        const resultado = await crearRepuesto(
            {
                referencia: 'BRK-901',
                descripcion: 'Repuesto con categoría archivada',
                categoria: 'FILTROS',
            },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain('archivada');
        expect(repuestosPorReferencia('BRK-901')).toHaveLength(0);
    });

    it('crearRepuesto rechaza categoría omitida por schema', async () => {
        prepararAdmin();

        const resultado = await crearRepuesto(
            {
                referencia: 'BRK-902',
                descripcion: 'Repuesto sin categoría',
            },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(repuestosPorReferencia('BRK-902')).toHaveLength(0);
    });

    it('editarRepuesto cambia categoria canónica y audita el cambio', async () => {
        prepararAdmin();
        seedRepuesto('doc-brk-001', 'BRK-001');

        const resultado = await editarRepuesto(
            {
                documento_id: 'doc-brk-001',
                referencia: 'BRK-001',
                cambios: { categoria: 'Lubricantes' },
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(
            mockState.docs.get('inventario_repuestos/doc-brk-001')?.categoria
        ).toBe('LUBRICANTES');
        const ledger = ledgerWrites();
        expect(ledger).toHaveLength(1);
        expect(ledger[0].data.operacion).toBe('UPDATE');
        expect(
            (ledger[0].data.datos_nuevos as Record<string, unknown>).categoria
        ).toBe('LUBRICANTES');
    });

    it('editarRepuesto rechaza categoria archivada', async () => {
        prepararAdmin();
        seedRepuesto('doc-brk-001', 'BRK-001');
        seedCategoria('GENERICOS', { activo: false });

        const resultado = await editarRepuesto(
            {
                documento_id: 'doc-brk-001',
                referencia: 'BRK-001',
                cambios: { categoria: 'GENERICOS' },
            },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain('archivada');
        expect(
            mockState.docs.get('inventario_repuestos/doc-brk-001')?.categoria
        ).toBe('FRENOS');
    });

    it('las 4 acciones piden permiso sobre categorias_repuestos', async () => {
        prepararAdmin();

        await crearCategoriaRepuesto({ nombre: 'Encendido' }, ACTOR);
        await editarCategoriaRepuesto(
            { clave: 'FRENOS', nombre: 'FRENOS', cambios: { orden: 5 } },
            ACTOR
        );
        await eliminarCategoriaRepuesto(
            { clave: 'GENERICOS', nombre: 'GENERICOS' },
            ACTOR
        );
        await listarCategoriasRepuestos({}, ACTOR);

        const actor = { uid: 'uid-admin', email: 'admin@test.com' };
        expect(requirePermiso).toHaveBeenCalledWith(
            actor,
            'categorias_repuestos',
            'create'
        );
        expect(requirePermiso).toHaveBeenCalledWith(
            actor,
            'categorias_repuestos',
            'update'
        );
        expect(requirePermiso).toHaveBeenCalledWith(
            actor,
            'categorias_repuestos',
            'delete'
        );
        expect(requirePermiso).toHaveBeenCalledWith(
            actor,
            'categorias_repuestos',
            'read'
        );
        for (const llamada of vi.mocked(requirePermiso).mock.calls) {
            expect(llamada[1]).toBe('categorias_repuestos');
        }
    });

    it('auditor con read en la matriz sigue bloqueado a nivel de action', async () => {
        vi.mocked(requireActorInventario).mockResolvedValue({
            uid: 'uid-auditor',
            email: 'auditor@test.com',
        });
        vi.mocked(requirePermiso).mockResolvedValue({
            rol: 'auditor',
            email: 'auditor@test.com',
        });

        const crear = await crearCategoriaRepuesto(
            { nombre: 'Encendido' },
            ACTOR
        );
        const editar = await editarCategoriaRepuesto(
            { clave: 'FRENOS', nombre: 'FRENOS', cambios: { orden: 5 } },
            ACTOR
        );
        const eliminar = await eliminarCategoriaRepuesto(
            { clave: 'GENERICOS', nombre: 'GENERICOS' },
            ACTOR
        );
        const listar = await listarCategoriasRepuestos({}, ACTOR);

        for (const resultado of [crear, editar, eliminar, listar]) {
            expect(resultado.success).toBe(false);
            expect(resultado.message).toContain('administrador');
        }
        expect(mockState.writes).toHaveLength(0);
    });
});

describe('WEB-INV-ESCANEADOR-002 extraerCodigoDeImagen', () => {
    const PROMPT_EXACTO =
        'Extrae el código QR o de barras visible en esta imagen. Devuelve ÚNICAMENTE el string del código, sin explicaciones, sin comillas. Si no ves ningún código, responde EXACTAMENTE: SIN_CODIGO';

    function respuestaFoto(): Response {
        return new Response(new Uint8Array([1, 2, 3]), {
            status: 200,
            headers: {
                'content-type': 'image/jpeg',
                'content-length': '3',
            },
        });
    }

    function respuestaVision(texto: string): Response {
        return new Response(
            JSON.stringify({
                choices: [
                    {
                        message: { content: texto },
                        finish_reason: 'stop',
                    },
                ],
            }),
            {
                status: 200,
                headers: { 'content-type': 'application/json' },
            }
        );
    }

    beforeEach(() => {
        prepararAdmin();
        vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
        vi.stubEnv('VISION_MODEL_SLUG', 'z-ai/glm-5.3-flash');
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it('rechaza actor inválido antes de tocar red o Firestore', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);

        const resultado = await extraerCodigoDeImagen(
            { foto_url: IMAGEN_REF_1, origen: 'filtro' },
            {}
        );

        expect(resultado.success).toBe(false);
        if (!resultado.success) {
            expect(resultado.motivo).toBe('no_autorizado');
        }
        expect(fetchMock).not.toHaveBeenCalled();
        expect(mockState.writes).toHaveLength(0);
    });

    it('rechaza una URL de otro usuario sin descargarla', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);

        const resultado = await extraerCodigoDeImagen(
            { foto_url: FOTO_URL, origen: 'filtro' },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        if (!resultado.success) {
            expect(resultado.motivo).toBe('url_invalida');
        }
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('extrae un código exacto, conserva el prompt original + extensión OCR y no escribe', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(respuestaFoto())
            .mockResolvedValueOnce(respuestaVision('N5040900'));
        vi.stubGlobal('fetch', fetchMock);

        const resultado = await extraerCodigoDeImagen(
            { foto_url: IMAGEN_REF_1, origen: 'edicion' },
            ACTOR
        );

        expect(resultado).toEqual({
            success: true,
            codigo: 'N5040900',
            confianza: 0.99,
        });
        expect(mockState.writes).toHaveLength(0);

        const [urlFoto, initFoto] = fetchMock.mock.calls[0];
        expect(urlFoto).toBe(IMAGEN_REF_1);
        expect(initFoto.redirect).toBe('error');

        const [, initVision] = fetchMock.mock.calls[1];
        const payload = JSON.parse(initVision.body as string) as {
            model: string;
            temperature: number;
            messages: Array<{
                content: Array<{ type: string; text?: string }>;
            }>;
            provider: { data_collection: string };
        };
        expect(payload.model).toBe('z-ai/glm-5.3-flash');
        expect(payload.temperature).toBe(0);
        expect(payload.provider.data_collection).toBe('deny');

        const promptRuntime = payload.messages[0]?.content[0]?.text ?? '';
        expect(promptRuntime).toContain(PROMPT_EXACTO);
        expect(promptRuntime).toContain('SIN_CODIGO');
        expect(promptRuntime).toContain('OCR');
        expect(promptRuntime).toContain('código de producto impreso');
        expect(promptRuntime).toContain('código QR o de barras');
        expect(promptRuntime).toContain('N\\d{7}');
        expect(promptRuntime).toContain('\\d{6,8}');
        expect(promptRuntime).toContain('auteco/SAP');
        expect(promptRuntime).toContain('alfanumérico');
        expect(promptRuntime).toContain('URLs');
        expect(promptRuntime).toContain('URLs de verificación de autenticidad');
        expect(promptRuntime).toContain('precios manuscritos');
        expect(promptRuntime).toContain('iRcode');
        expect(promptRuntime).toContain('N9030250');
        expect(promptRuntime).toContain('Si no hay código de barras legible');
    });

    it('extrae por OCR el código impreso TVS N\\d{7}: N9030250 solo, no URL ni iRcode ni precio', async () => {
        vi.stubGlobal(
            'fetch',
            vi
                .fn()
                .mockResolvedValueOnce(respuestaFoto())
                .mockResolvedValueOnce(respuestaVision('n9030250'))
        );

        const resultado = await extraerCodigoDeImagen(
            { foto_url: IMAGEN_REF_1, origen: 'filtro' },
            ACTOR
        );

        expect(resultado).toEqual({
            success: true,
            codigo: 'N9030250',
            confianza: 0.99,
        });
        const serializado = JSON.stringify(resultado);
        expect(serializado).not.toContain('https://');
        expect(serializado).not.toContain('iRcode');
        expect(serializado).not.toContain('240330727975');
        expect(serializado).not.toContain('$343.000');
        expect(serializado).not.toContain('GASKET CLUTCH COVER');
    });

    it('URL verificación TVS devuelta por OCR/QR no se valida ni contamina referencia; muestra hint', async () => {
        const qrTvs =
            'https://www.advantagetvs.com/Client/SP/frmValidtPart.aspx?iRcode=240330727975';
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(respuestaFoto())
            .mockResolvedValueOnce(respuestaVision(qrTvs));
        vi.stubGlobal('fetch', fetchMock);

        const resultado = await extraerCodigoDeImagen(
            { foto_url: IMAGEN_REF_1, origen: 'filtro' },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        if (!resultado.success) {
            expect(resultado.motivo).toBe('baja_confianza');
            expect(resultado.message).toContain('un solo uso');
            expect(resultado.message).toContain('N9030250');
            expect(resultado.message).not.toContain('240330727975');
        }
        expect(JSON.stringify(resultado)).not.toContain('240330727975');
        expect(JSON.stringify(resultado)).not.toContain('FRMVALIDTPART');

        for (const llamada of fetchMock.mock.calls) {
            expect(String(llamada[0])).not.toContain('advantagetvs.com');
            expect(String(llamada[0])).not.toContain('iRcode');
        }
    });

    it('rechaza SIN_CODIGO con alerta de negocio', async () => {
        vi.stubGlobal(
            'fetch',
            vi
                .fn()
                .mockResolvedValueOnce(respuestaFoto())
                .mockResolvedValueOnce(respuestaVision('SIN_CODIGO'))
        );

        const resultado = await extraerCodigoDeImagen(
            { foto_url: IMAGEN_REF_1, origen: 'filtro' },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        if (!resultado.success) {
            expect(resultado.motivo).toBe('sin_codigo');
            expect(resultado.message).toContain('No se detectó');
        }
    });

    it('rechaza prosa con confianza menor a 0.65', async () => {
        vi.stubGlobal(
            'fetch',
            vi
                .fn()
                .mockResolvedValueOnce(respuestaFoto())
                .mockResolvedValueOnce(
                    respuestaVision('El código es N5040900')
                )
        );

        const resultado = await extraerCodigoDeImagen(
            { foto_url: IMAGEN_REF_1, origen: 'filtro' },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        if (!resultado.success) {
            expect(resultado.motivo).toBe('baja_confianza');
            expect(resultado.message).toContain('confianza');
        }
    });

    it('rechaza asesor en origen edicion antes de descargar la foto', async () => {
        seedAsesor();
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);

        const resultado = await extraerCodigoDeImagen(
            { foto_url: FOTO_URL, origen: 'edicion' },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        if (!resultado.success) {
            expect(resultado.motivo).toBe('no_autorizado');
        }
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('permite asesor en origen filtro con su propia foto', async () => {
        seedAsesor();
        vi.stubGlobal(
            'fetch',
            vi
                .fn()
                .mockResolvedValueOnce(respuestaFoto())
                .mockResolvedValueOnce(respuestaVision('11029238'))
        );

        const resultado = await extraerCodigoDeImagen(
            { foto_url: FOTO_URL, origen: 'filtro' },
            ACTOR
        );

        expect(resultado).toEqual({
            success: true,
            codigo: '11029238',
            confianza: 0.99,
        });
        expect(mockState.writes).toHaveLength(0);
    });

    it('permite asesor en origen filtro-referencia con su propia foto', async () => {
        seedAsesor();
        vi.stubGlobal(
            'fetch',
            vi
                .fn()
                .mockResolvedValueOnce(respuestaFoto())
                .mockResolvedValueOnce(respuestaVision('11029238'))
        );

        const resultado = await extraerCodigoDeImagen(
            { foto_url: FOTO_URL, origen: 'filtro-referencia' },
            ACTOR
        );

        expect(resultado).toEqual({
            success: true,
            codigo: '11029238',
            confianza: 0.99,
        });
        expect(mockState.writes).toHaveLength(0);
    });

    it('mapea el timeout de descarga de la foto', async () => {
        const errorTimeout = new Error('timeout');
        errorTimeout.name = 'TimeoutError';
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                throw errorTimeout;
            })
        );

        const resultado = await extraerCodigoDeImagen(
            { foto_url: IMAGEN_REF_1, origen: 'filtro' },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        if (!resultado.success) {
            expect(resultado.motivo).toBe('timeout');
        }
    });
});

describe('WEB-INV-EXPORT-WORLD-OFFICE-001 exportarAprobadosXlsx World Office', () => {
    function seedAprobados() {
        mockState.docs.set('conteos_pendientes_repuestos/APROB-1', {
            estado: 'aprobado',
            sede_id: 'sede-1',
            referencia_confirmada: 'BRK-001',
            cantidad_contada: 4,
            inventario_documento_id: 'BRK-001',
            revisado_en: new Date('2026-11-21T15:30:00.000Z'),
            creado_en: new Date('2026-11-21T05:00:00.000Z'),
        });
        mockState.docs.set('conteos_pendientes_repuestos/APROB-2', {
            estado: 'aprobado',
            referencia_confirmada: 'FIL-002',
            cantidad_contada: 1,
            inventario_documento_id: 'FIL-002',
            revisado_en: null,
            creado_en: new Date('2026-11-20T05:00:00.000Z'),
        });
        mockState.docs.set('conteos_pendientes_repuestos/PEND-1', {
            estado: 'pendiente_revision',
            referencia_confirmada: 'PEND-001',
            cantidad_contada: 9,
            inventario_documento_id: 'PEND-001',
            creado_en: new Date('2026-11-22T05:00:00.000Z'),
        });
        mockState.docs.set('inventario_repuestos/BRK-001', {
            referencia: 'BRK-001',
            bodega: 'BODEGA NORTE',
            unidad_medida: 'unidad',
        });
        mockState.docs.set('inventario_repuestos/FIL-002', {
            referencia: 'FIL-002',
            bodega: 'GAIRA',
            unidad_medida: 'litro',
        });
    }

    async function leerHoja(contenidoBase64: string | undefined) {
        const wb = new Workbook();
        await wb.xlsx.load(
            Buffer.from(
                contenidoBase64 ?? '',
                'base64'
            ) as unknown as Parameters<typeof wb.xlsx.load>[0]
        );
        const hoja = wb.getWorksheet('Aprobados');
        if (!hoja) throw new Error('sin hoja Aprobados');
        return hoja;
    }

    it('exporta solo aprobados con 21 columnas World Office, estáticos y orden desc', async () => {
        seedAprobados();
        const resultado = await exportarAprobadosXlsx({}, ACTOR);

        expect(resultado.success).toBe(true);
        expect(resultado.total).toBe(2);
        expect(resultado.nombreArchivo).toMatch(
            /^conteos-aprobados-\d{8}-\d{6}\.xlsx$/
        );

        const hoja = await leerHoja(resultado.contenidoBase64);

        expect(COLUMNAS_WO_APROBADOS).toHaveLength(21);
        expect(
            COLUMNAS_WO_APROBADOS.map((_, indice) =>
                hoja.getCell(1, indice + 1).value
            )
        ).toEqual([...COLUMNAS_WO_APROBADOS]);

        const ahora = new Date();
        expect(hoja.getCell(2, 1).value).toBe('GAIRA MOTOS S.A.S');
        expect(hoja.getCell(2, 2).value).toBe('AI');
        expect(hoja.getCell(2, 3).value).toBe('1');
        expect(hoja.getCell(2, 4).value).toBe('2026-11-21 00:00:00');
        expect(hoja.getCell(2, 5).value).toBe('900581684');
        expect(hoja.getCell(2, 6).value).toBe('1082883146');
        expect(hoja.getCell(2, 7).value).toBe(notaMesActual(ahora));
        expect(String(hoja.getCell(2, 7).value)).toMatch(
            /^AJUSTE MES DE [A-Z]+$/
        );
        expect(hoja.getCell(2, 8).value).toBe(0);
        expect(hoja.getCell(2, 9).value).toBe(0);
        expect(hoja.getCell(2, 10).value).toBe('BRK-001');
        expect(hoja.getCell(2, 11).value).toBe('BODEGA NORTE');
        expect(hoja.getCell(2, 12).value).toBe('Und.');
        expect(hoja.getCell(2, 13).value).toBe(4);
        expect(hoja.getCell(2, 14).value).toBe(0);
        expect(hoja.getCell(2, 15).value).toBe(0);
        expect(hoja.getCell(2, 16).value).toBe(0);
        expect(hoja.getCell(2, 17).value).toBe(0);
        expect(hoja.getCell(2, 18).value).toBe(vencimientoMesActual(ahora));
        expect(hoja.getCell(2, 19).value).toBeNull();
        expect(hoja.getCell(2, 20).value).toBeNull();
        expect(hoja.getCell(2, 21).value).toBeNull();

        expect(hoja.getCell(3, 4).value).toBe('2026-11-20 00:00:00');
        expect(hoja.getCell(3, 10).value).toBe('FIL-002');
        expect(hoja.getCell(3, 11).value).toBe('GAIRA');
        expect(hoja.getCell(3, 12).value).toBe('Lt');
        expect(hoja.getCell(3, 13).value).toBe(1);
        expect(hoja.getCell(4, 1).value).toBeNull();

        expect(mockState.writes).toHaveLength(0);
    });

    it('filtra en memoria por revisado_en >= fecha_inicial y vacío exporta todos', async () => {
        seedAprobados();

        const conFiltro = await exportarAprobadosXlsx(
            { fecha_inicial: '2026-11-21' },
            ACTOR
        );
        expect(conFiltro.success).toBe(true);
        expect(conFiltro.total).toBe(1);
        const hoja = await leerHoja(conFiltro.contenidoBase64);
        expect(hoja.getCell(2, 10).value).toBe('BRK-001');
        expect(hoja.getCell(3, 1).value).toBeNull();

        const fueraDeRango = await exportarAprobadosXlsx(
            { fecha_inicial: '2026-11-22' },
            ACTOR
        );
        expect(fueraDeRango.success).toBe(true);
        expect(fueraDeRango.total).toBe(0);

        const vacio = await exportarAprobadosXlsx(
            { fecha_inicial: '' },
            ACTOR
        );
        expect(vacio.total).toBe(2);

        const invalido = await exportarAprobadosXlsx(
            { fecha_inicial: '21/11/2026' },
            ACTOR
        );
        expect(invalido.success).toBe(false);

        const invalidoCalendario = await exportarAprobadosXlsx(
            { fecha_inicial: '2026-02-30' },
            ACTOR
        );
        expect(invalidoCalendario.success).toBe(false);

        const parametrosInvalidos = await exportarAprobadosXlsx([], ACTOR);
        expect(parametrosInvalidos.success).toBe(false);
    });

    it('resuelve legacy por referencia y acepta revisado_en Timestamp-like en el filtro', async () => {
        mockState.docs.set('conteos_pendientes_repuestos/LEGACY-1', {
            estado: 'aprobado',
            referencia_confirmada: 'LEG-001',
            cantidad_contada: 2,
            revisado_en: {
                toDate: () => new Date('2026-12-01T15:00:00.000Z'),
            },
            creado_en: new Date('2026-12-01T05:00:00.000Z'),
        });
        mockState.docs.set('inventario_repuestos/REP-LEG-1', {
            referencia: 'LEG-001',
            bodega: 'BODEGA LEGACY',
            unidad_medida: 'unidad',
        });

        const resultado = await exportarAprobadosXlsx(
            { fecha_inicial: '2026-12-01' },
            ACTOR
        );
        expect(resultado.success).toBe(true);
        expect(resultado.total).toBe(1);
        const hoja = await leerHoja(resultado.contenidoBase64);
        expect(hoja.getCell(2, 10).value).toBe('LEG-001');
        expect(hoja.getCell(2, 11).value).toBe('BODEGA LEGACY');
        expect(hoja.getCell(2, 12).value).toBe('Und.');
    });

    it('aplica fallback GAIRA/Und. con warn forense cuando no resuelve repuesto', async () => {
        mockState.docs.set('conteos_pendientes_repuestos/HUERFANO-1', {
            estado: 'aprobado',
            referencia_confirmada: 'NO-EXISTE',
            cantidad_contada: 3,
            inventario_documento_id: 'NO-EXISTE',
            creado_en: new Date('2026-11-30T05:00:00.000Z'),
        });
        mockState.docs.set('conteos_pendientes_repuestos/AMBIGUO-1', {
            estado: 'aprobado',
            referencia_confirmada: 'DUP-001',
            cantidad_contada: 5,
            creado_en: new Date('2026-11-29T05:00:00.000Z'),
        });
        mockState.docs.set('inventario_repuestos/DUP-A', {
            referencia: 'DUP-001',
            bodega: 'BODEGA A',
            unidad_medida: 'unidad',
        });
        mockState.docs.set('inventario_repuestos/DUP-B', {
            referencia: 'DUP-001',
            bodega: 'BODEGA B',
            unidad_medida: 'litro',
        });
        mockState.docs.set('conteos_pendientes_repuestos/UNIDAD-RARA', {
            estado: 'aprobado',
            referencia_confirmada: 'RARA-001',
            cantidad_contada: 1,
            inventario_documento_id: 'RARA-001',
            creado_en: new Date('2026-11-28T05:00:00.000Z'),
        });
        mockState.docs.set('inventario_repuestos/RARA-001', {
            referencia: 'RARA-001',
            bodega: 'BODEGA RARA',
            unidad_medida: 'caja',
        });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

        const resultado = await exportarAprobadosXlsx({}, ACTOR);
        expect(resultado.success).toBe(true);
        expect(resultado.total).toBe(3);
        const hoja = await leerHoja(resultado.contenidoBase64);

        const filas = [2, 3, 4].map((fila) => ({
            producto: hoja.getCell(fila, 10).value,
            bodega: hoja.getCell(fila, 11).value,
            unidad: hoja.getCell(fila, 12).value,
        }));
        expect(filas).toEqual(
            expect.arrayContaining([
                {
                    producto: 'NO-EXISTE',
                    bodega: 'GAIRA',
                    unidad: 'Und.',
                },
                {
                    producto: 'DUP-001',
                    bodega: 'GAIRA',
                    unidad: 'Und.',
                },
                {
                    producto: 'RARA-001',
                    bodega: 'BODEGA RARA',
                    unidad: 'Und.',
                },
            ])
        );

        expect(warn).toHaveBeenCalledWith(
            '[inventario] Repuesto no encontrado por inventario_documento_id en export WO; se usará fallback:',
            expect.objectContaining({
                id: 'HUERFANO-1',
                inventario_documento_id: 'NO-EXISTE',
            })
        );
        expect(warn).toHaveBeenCalledWith(
            '[inventario] Referencia legacy ambigua en export WO; se usará fallback:',
            expect.objectContaining({
                id: 'AMBIGUO-1',
                referencia_confirmada: 'DUP-001',
                coincidencias: 2,
            })
        );
        expect(warn).toHaveBeenCalledWith(
            '[inventario] Bodega no resuelta en export WO; se usará fallback:',
            expect.objectContaining({
                id: 'HUERFANO-1',
                campo: 'bodega',
                fallback: 'GAIRA',
            })
        );
        expect(warn).toHaveBeenCalledWith(
            '[inventario] Unidad de medida no resuelta en export WO; se usará fallback:',
            expect.objectContaining({
                id: 'UNIDAD-RARA',
                referencia_confirmada: 'RARA-001',
                campo: 'unidad_medida',
                valor: 'caja',
                fallback: 'Und.',
            })
        );
        expect(mockState.writes).toHaveLength(0);
    });

    it('rechaza actor inválido y rol no administrador', async () => {
        const invalido = await exportarAprobadosXlsx({}, { uid: 'x' });
        expect(invalido.success).toBe(false);

        vi.mocked(requirePermiso).mockResolvedValueOnce({
            rol: 'asesor',
            email: 'asesor@test.com',
        });
        const asesor = await exportarAprobadosXlsx({}, ACTOR);
        expect(asesor.success).toBe(false);
        expect(asesor.message).toContain('administrador');
        expect(mockState.writes).toHaveLength(0);
    });

    it('helpers WO: nota, vencimiento, unidad, celdas y validación', () => {
        expect(
            notaMesActual(new Date('2026-12-15T12:00:00.000Z'))
        ).toBe('AJUSTE MES DE DICIEMBRE');
        expect(
            notaMesActual(new Date('2026-12-31T15:00:00.000Z'))
        ).toBe('AJUSTE MES DE DICIEMBRE');
        expect(
            notaMesActual(new Date('2027-01-05T12:00:00.000Z'))
        ).toBe('AJUSTE MES DE ENERO');

        expect(
            vencimientoMesActual(new Date('2026-12-15T12:00:00.000Z'))
        ).toBe('31/12/2026');
        expect(
            vencimientoMesActual(new Date('2027-01-05T12:00:00.000Z'))
        ).toBe('31/01/2027');
        expect(
            vencimientoMesActual(new Date('2028-02-10T12:00:00.000Z'))
        ).toBe('29/02/2028');
        // 2027-01-01T02:00Z sigue siendo 31/12/2026 en America/Bogota.
        expect(
            vencimientoMesActual(new Date('2027-01-01T02:00:00.000Z'))
        ).toBe('31/12/2026');

        expect(normalizarUnidadMedidaWo('unidad')).toBe('Und.');
        expect(normalizarUnidadMedidaWo('litro')).toBe('Lt');
        expect(normalizarUnidadMedidaWo('caja')).toBe('Und.');
        expect(normalizarUnidadMedidaWo(null)).toBe('Und.');

        expect(esFechaInicialValida('')).toBe(true);
        expect(esFechaInicialValida('2026-12-01')).toBe(true);
        expect(esFechaInicialValida('2026-02-30')).toBe(false);
        expect(esFechaInicialValida('01/12/2026')).toBe(false);
        expect(esFechaInicialValida(undefined)).toBe(false);

        const fila = normalizarConteoWo(
            'APROB-1',
            {
                creado_en: new Date('2026-11-21T05:00:00.000Z'),
                referencia_confirmada: 'BRK-001',
                cantidad_contada: 4,
            },
            {
                bodega: 'BODEGA NORTE',
                unidadMedida: 'Und.',
                nota: 'AJUSTE MES DE DICIEMBRE',
                vencimiento: '31/12/2026',
            }
        );
        const celdas = aCeldasWo(fila);
        expect(celdas).toHaveLength(21);
        expect(celdas[0]).toBe('GAIRA MOTOS S.A.S');
        expect(celdas[9]).toBe('BRK-001');
        expect(celdas[12]).toBe(4);
        expect(celdas[18]).toBeNull();
        expect(celdas[19]).toBeNull();
        expect(celdas[20]).toBeNull();
    });

    it('formatea fechas Bogotá y convierte Timestamp-like', () => {
        expect(formatearFechaBogota('2026-11-21T05:00:00.000Z')).toBe(
            '2026-11-21 00:00:00'
        );
        expect(
            formatearFechaBogota({
                toDate: () => new Date('2026-12-04T04:59:59.000Z'),
            })
        ).toBe('2026-12-03 23:59:59');
        expect(formatearFechaBogota(null)).toBe('');
        expect(formatearFechaBogota('no-es-fecha')).toBe('');
    });
});

describe('saveFinancialParams guard de rol', () => {
    const MATRIZ_VALIDA = {
        rows: [
            {
                id: '0-99',
                label: '0 - 99 cc',
                minCC: 0,
                maxCC: 99,
                registrationCredit: 700000,
                registrationCash: 530000,
            },
        ],
    };

    function writesFinancial() {
        return mockState.writes.filter((write) =>
            write.path.startsWith('financial_config/')
        );
    }

    it('asesor activo autenticado -> permiso denegado y cero escrituras', async () => {
        mockSession.email = 'asesor@test.com';
        seedAdminUser('asesor@test.com', {
            email: 'asesor@test.com',
            rol: 'asesor',
            active: true,
        });

        const resultado = await saveFinancialParams(MATRIZ_VALIDA);

        expect(resultado.success).toBe(false);
        expect(resultado.message).toBe(
            'Permiso denegado: se requiere rol admin o superadmin activo'
        );
        expect(writesFinancial()).toHaveLength(0);
    });

    it('admin activo -> persiste la matriz en financial_config', async () => {
        seedAdminUser('admin@test.com');

        const resultado = await saveFinancialParams(MATRIZ_VALIDA);

        expect(resultado.success).toBe(true);
        const writes = writesFinancial();
        expect(writes).toHaveLength(1);
        expect(writes[0].path).toBe(
            'financial_config/general/global_params/global_params'
        );
        expect(writes[0].data.rows).toEqual(MATRIZ_VALIDA.rows);
        expect(
            mockState.docs.get(
                'financial_config/general/global_params/global_params'
            )?.rows
        ).toEqual(MATRIZ_VALIDA.rows);
    });

    it('admin inactivo -> permiso denegado y cero escrituras', async () => {
        seedAdminUser('admin@test.com', {
            email: 'admin@test.com',
            rol: 'admin',
            active: false,
        });

        const resultado = await saveFinancialParams(MATRIZ_VALIDA);

        expect(resultado.success).toBe(false);
        expect(resultado.message).toBe(
            'Permiso denegado: se requiere rol admin o superadmin activo'
        );
        expect(writesFinancial()).toHaveLength(0);
    });

    it('superadmin activo -> persiste la matriz', async () => {
        seedAdminUser('admin@test.com', {
            email: 'admin@test.com',
            rol: 'superadmin',
            active: true,
        });

        const resultado = await saveFinancialParams(MATRIZ_VALIDA);

        expect(resultado.success).toBe(true);
        expect(writesFinancial()).toHaveLength(1);
    });

    it('cookie __session ausente -> no autorizado y cero escrituras', async () => {
        mockSession.cookie = null;
        seedAdminUser('admin@test.com');

        const resultado = await saveFinancialParams(MATRIZ_VALIDA);

        expect(resultado.success).toBe(false);
        expect(resultado.message).toBe(
            'No autorizado (Session Cookie Missing)'
        );
        expect(writesFinancial()).toHaveLength(0);
    });

    it('cookie inválida -> no autorizado, loguea y cero escrituras', async () => {
        const error = vi
            .spyOn(console, 'error')
            .mockImplementation(() => {});
        mockSession.cookieInvalida = true;
        seedAdminUser('admin@test.com');

        const resultado = await saveFinancialParams(MATRIZ_VALIDA);

        expect(resultado.success).toBe(false);
        expect(resultado.message).toBe('No autorizado. Sesión inválida.');
        expect(error).toHaveBeenCalledWith(
            '[financial-params] Verificación de sesión falló:',
            expect.any(Error)
        );
        expect(writesFinancial()).toHaveLength(0);
    });

    it('usuario inexistente en sys_admin_users -> permiso denegado', async () => {
        mockSession.email = 'fantasma@test.com';

        const resultado = await saveFinancialParams(MATRIZ_VALIDA);

        expect(resultado.success).toBe(false);
        expect(resultado.message).toBe(
            'Permiso denegado: se requiere rol admin o superadmin activo'
        );
        expect(writesFinancial()).toHaveLength(0);
    });

    it('admin con active ausente -> permiso denegado (chequeo estricto)', async () => {
        seedAdminUser('admin@test.com', {
            email: 'admin@test.com',
            rol: 'admin',
        });

        const resultado = await saveFinancialParams(MATRIZ_VALIDA);

        expect(resultado.success).toBe(false);
        expect(resultado.message).toBe(
            'Permiso denegado: se requiere rol admin o superadmin activo'
        );
        expect(writesFinancial()).toHaveLength(0);
    });

    it('admin activo con payload inválido -> rechazo Zod y cero escrituras', async () => {
        seedAdminUser('admin@test.com');

        const resultado = await saveFinancialParams({
            rows: [
                {
                    id: '0-99',
                    label: '0 - 99 cc',
                    registrationCredit: -1,
                    registrationCash: 0,
                },
            ],
        });

        expect(resultado.success).toBe(false);
        expect(resultado.message).toContain('Datos de matriz inválidos');
        expect(writesFinancial()).toHaveLength(0);
    });

    it('admin activo con campo legacy role -> persiste (tolerancia resolverRol)', async () => {
        seedAdminUser('admin@test.com', {
            email: 'admin@test.com',
            role: 'admin',
            active: true,
        });

        const resultado = await saveFinancialParams(MATRIZ_VALIDA);

        expect(resultado.success).toBe(true);
        expect(writesFinancial()).toHaveLength(1);
    });
});

describe('WEB-SEC-BOT-KEY-EXPOSURE-001 puente server-side del bot', () => {
    const SECRETO = 'clave-servidor-prueba';

    function formularioLead(
        overrides: Record<string, string | null> = {}
    ): FormData {
        const base: Record<string, string> = {
            nombre: 'Juan Pérez',
            celular: '3001234567',
            moto_interes: 'TVS Sport 100',
            motivo_inscripcion: 'Solicitud de Crédito',
            habeas_data: 'true',
        };
        const fd = new FormData();
        for (const [k, v] of Object.entries({ ...base, ...overrides })) {
            if (v !== null) fd.append(k, v);
        }
        return fd;
    }

    function fetchOk(data: unknown = { ok: true }) {
        return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
            new Response(JSON.stringify(data), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
            })
        );
    }

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        afterCallbacks.length = 0;
    });

    it('submitLead WEB_COTIZADOR_MODAL agenda after() con payload exacto de LeadForm y clave server-only', async () => {
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test/');
        const fetchSpy = fetchOk();

        const result = await submitLead(
            { success: false },
            formularioLead({ origen: 'WEB_COTIZADOR_MODAL' })
        );

        expect(result.success).toBe(true);
        expect(afterCallbacks).toHaveLength(1);

        await afterCallbacks[0]();

        expect(fetchSpy).toHaveBeenCalledTimes(1);
        const [url, init] = fetchSpy.mock.calls[0];
        expect(url).toBe('https://bot.example.test/api/admin/campaign/start');
        expect(init?.method).toBe('POST');
        expect(init?.headers).toEqual({
            'Content-Type': 'application/json',
            'X-Admin-API-Key': SECRETO,
        });
        expect(JSON.parse(String(init?.body))).toEqual({
            phone: '3001234567',
            name: 'Juan Pérez',
            moto: 'TVS Sport 100',
            template_name: 'contactos_impulsa',
        });
        expect(JSON.stringify(result)).not.toContain(SECRETO);
    });

    it('submitLead WEB_COTIZADOR_PRO agenda after() con payload exacto de SmartQuotaSlider', async () => {
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const fetchSpy = fetchOk();

        const result = await submitLead(
            { success: false },
            formularioLead({ origen: 'WEB_COTIZADOR_PRO' })
        );

        expect(result.success).toBe(true);
        expect(afterCallbacks).toHaveLength(1);
        await afterCallbacks[0]();

        const [url, init] = fetchSpy.mock.calls[0];
        expect(url).toBe('https://bot.example.test/api/admin/campaign/start');
        expect(init?.headers).toEqual({
            'Content-Type': 'application/json',
            'X-Admin-API-Key': SECRETO,
        });
        expect(JSON.parse(String(init?.body))).toEqual({
            campaign_id: 'contactos_impulsa',
            phones: ['3001234567'],
        });
    });

    it('submitLead con otro origen no agenda aviso al bot', async () => {
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const fetchSpy = fetchOk();

        const result = await submitLead(
            { success: false },
            formularioLead({ origen: 'ADMIN_QUOTE_GENERATOR' })
        );

        expect(result.success).toBe(true);
        expect(afterCallbacks).toHaveLength(0);
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('submitLead fallido no agenda aviso al bot', async () => {
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const fetchSpy = fetchOk();
        mockState.docs.set('prospectos/573001234567', {
            celular: '573009999999',
        });

        const result = await submitLead(
            { success: false },
            formularioLead({ origen: 'WEB_COTIZADOR_MODAL' })
        );

        expect(result.success).toBe(false);
        expect(afterCallbacks).toHaveLength(0);
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('submitLead sin BOT_API_KEY aborta el aviso sin romper la confirmación', async () => {
        vi.stubEnv('BOT_API_KEY', '');
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const fetchSpy = fetchOk();

        const result = await submitLead(
            { success: false },
            formularioLead({ origen: 'WEB_COTIZADOR_MODAL' })
        );

        expect(result.success).toBe(true);
        expect(afterCallbacks).toHaveLength(1);
        await afterCallbacks[0]();

        expect(fetchSpy).not.toHaveBeenCalled();
        expect(error).toHaveBeenCalled();
    });

    it('submitLead no falla si el fetch del bot rechaza', async () => {
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const fetchSpy = vi
            .spyOn(globalThis, 'fetch')
            .mockRejectedValue(new Error('network down'));

        const result = await submitLead(
            { success: false },
            formularioLead({ origen: 'WEB_COTIZADOR_MODAL' })
        );

        expect(result.success).toBe(true);
        await expect(afterCallbacks[0]()).resolves.toBeUndefined();
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(error).toHaveBeenCalled();
    });

    it('orchestrateCampaign individual: admin activo, body exacto y header canónico', async () => {
        seedAdminUser('admin@test.com');
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const fetchSpy = fetchOk({ sent: 1 });

        const result = await orchestrateCampaign({
            targets: [{ celular: '573001234567' }],
            template_a: 'envio_mensaje_prospectos',
            template_b: 'envio_mensaje_prospectos',
            phone_id: '1021779847693778',
            language: 'es_CO',
        });

        expect(result).toEqual({
            success: true,
            status: 200,
            data: { sent: 1 },
        });
        expect(requirePermiso).toHaveBeenCalledWith(
            { uid: 'uid-session', email: 'admin@test.com' },
            'sys_admin_users',
            'read'
        );
        const [url, init] = fetchSpy.mock.calls[0];
        expect(url).toBe(
            'https://bot.example.test/api/admin/campaign/start'
        );
        expect(init?.headers).toEqual({
            'Content-Type': 'application/json',
            'X-Admin-API-Key': SECRETO,
        });
        expect(JSON.parse(String(init?.body))).toEqual({
            targets: [{ celular: '573001234567' }],
            template_a: 'envio_mensaje_prospectos',
            template_b: 'envio_mensaje_prospectos',
            phone_id: '1021779847693778',
            language: 'es_CO',
        });
        expect(JSON.stringify(result)).not.toContain(SECRETO);
    });

    it('orchestrateCampaign masivo: contrato v3 por targets explícitos (sin limit)', async () => {
        seedAdminUser('admin@test.com');
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const fetchSpy = fetchOk();

        const result = await orchestrateCampaign({
            targets: [
                { celular: '573001234567' },
                { celular: '573001234568' },
            ],
            template_a: 'contactos_impulsa',
            template_b: 'contactos_impulsa',
            language: 'en',
            phone_id: '1021779847693778',
        });

        expect(result.success).toBe(true);
        const [url, init] = fetchSpy.mock.calls[0];
        expect(url).toBe(
            'https://bot.example.test/api/admin/campaign/start'
        );
        expect(JSON.parse(String(init?.body))).toEqual({
            targets: [
                { celular: '573001234567' },
                { celular: '573001234568' },
            ],
            template_a: 'contactos_impulsa',
            template_b: 'contactos_impulsa',
            language: 'en',
            phone_id: '1021779847693778',
        });
    });

    it('resetBotHandoff: superadmin activo llama reset-handoff con body exacto', async () => {
        mockSession.email = 'super@test.com';
        seedAdminUser('super@test.com', {
            email: 'super@test.com',
            rol: 'superadmin',
            active: true,
        });
        vi.mocked(requirePermiso).mockResolvedValueOnce({
            rol: 'superadmin',
            email: 'super@test.com',
        });
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const fetchSpy = fetchOk();

        const result = await resetBotHandoff({
            phone: '573001234567',
            status: false,
        });

        expect(result.success).toBe(true);
        const [url, init] = fetchSpy.mock.calls[0];
        expect(url).toBe(
            'https://bot.example.test/api/admin/reset-handoff'
        );
        expect(init?.headers).toEqual({
            'Content-Type': 'application/json',
            'X-Admin-API-Key': SECRETO,
        });
        expect(JSON.parse(String(init?.body))).toEqual({
            phone: '573001234567',
            status: false,
        });
    });

    it('rechaza sin cookie, cookie inválida, usuario ausente/inactivo y asesor sin tocar la red', async () => {
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const fetchSpy = fetchOk();

        mockSession.cookie = null;
        expect(
            (
                await orchestrateCampaign({
                    targets: [{ celular: '573001234567' }],
                    template_a: 't',
                    template_b: 't',
                    phone_id: 'p',
                    language: 'es_CO',
                })
            ).success
        ).toBe(false);

        mockSession.reset();
        mockSession.cookieInvalida = true;
        vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(
            (
                await resetBotHandoff({
                    phone: '573001234567',
                    status: true,
                })
            ).success
        ).toBe(false);

        mockSession.reset();
        expect(
            (
                await resetBotHandoff({
                    phone: '573001234567',
                    status: true,
                })
            ).success
        ).toBe(false);

        mockSession.reset();
        seedAdminUser('admin@test.com', {
            email: 'admin@test.com',
            rol: 'admin',
            active: false,
        });
        expect(
            (
                await resetBotHandoff({
                    phone: '573001234567',
                    status: true,
                })
            ).success
        ).toBe(false);

        mockSession.reset();
        seedAdminUser('admin@test.com', {
            email: 'admin@test.com',
            rol: 'asesor',
            active: true,
        });
        expect(
            (
                await orchestrateCampaign({
                    targets: [{ celular: '573001234567' }],
                    template_a: 't',
                    template_b: 't',
                    phone_id: 'p',
                    language: 'es_CO',
                })
            ).success
        ).toBe(false);

        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('fail-closed si requirePermiso rechaza y si falta BOT_API_KEY', async () => {
        seedAdminUser('admin@test.com');
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const fetchSpy = fetchOk();

        vi.mocked(requirePermiso).mockRejectedValueOnce(
            new Error('No autorizado: permiso insuficiente.')
        );
        vi.spyOn(console, 'error').mockImplementation(() => {});

        const denegado = await resetBotHandoff({
            phone: '573001234567',
            status: true,
        });
        expect(denegado.success).toBe(false);
        expect(denegado.message).not.toContain(SECRETO);

        vi.unstubAllEnvs();
        vi.stubEnv('BOT_API_KEY', '');
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const sinClave = await orchestrateCampaign({
            targets: [{ celular: '573001234567' }],
            template_a: 't',
            template_b: 't',
            phone_id: 'p',
            language: 'es_CO',
        });
        expect(sinClave.success).toBe(false);
        expect(sinClave.message).toContain('BOT_API_KEY');
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('rechaza input inválido antes de la red y propaga errores del backend sin filtrar la clave', async () => {
        seedAdminUser('admin@test.com');
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const fetchSpy = fetchOk();

        const invalido = await orchestrateCampaign({
            targets: [{ celular: '573001234567' }],
            // @ts-expect-error contrato v3: limit ya no existe (extra rechazado)
            limit: 501,
            template_a: 't',
            template_b: 't',
            language: 'en',
            phone_id: 'p',
        });
        expect(invalido.success).toBe(false);
        expect(fetchSpy).not.toHaveBeenCalled();

        fetchSpy.mockResolvedValueOnce(
            new Response('bad gateway', { status: 502 })
        );
        const error = await resetBotHandoff({
            phone: '573001234567',
            status: true,
        });
        expect(error.success).toBe(false);
        expect(error.status).toBe(502);
        expect(error.errorBody).toBe('bad gateway');
        expect(JSON.stringify(error)).not.toContain(SECRETO);
    });

    it('resetBotHandoff coerciona phone numérico legacy (BULK_IMPORT) a string antes de la red', async () => {
        seedAdminUser('admin@test.com');
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const fetchSpy = fetchOk();

        const result = await resetBotHandoff({
            phone: 573001234567,
            status: true,
        });

        expect(result.success).toBe(true);
        const [url, init] = fetchSpy.mock.calls[0];
        expect(url).toBe('https://bot.example.test/api/admin/reset-handoff');
        expect(JSON.parse(String(init?.body))).toEqual({
            phone: '573001234567',
            status: true,
        });
    });

    it('orchestrateCampaign individual coerciona celular numérico legacy (BULK_IMPORT) a string', async () => {
        seedAdminUser('admin@test.com');
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const fetchSpy = fetchOk();

        const result = await orchestrateCampaign({
            targets: [{ celular: 3001234567 }],
            template_a: 'envio_mensaje_prospectos',
            template_b: 'envio_mensaje_prospectos',
            phone_id: '1021779847693778',
            language: 'es_CO',
        });

        expect(result.success).toBe(true);
        const [url, init] = fetchSpy.mock.calls[0];
        expect(url).toBe('https://bot.example.test/api/admin/campaign/start');
        expect(JSON.parse(String(init?.body))).toEqual({
            targets: [{ celular: '3001234567' }],
            template_a: 'envio_mensaje_prospectos',
            template_b: 'envio_mensaje_prospectos',
            phone_id: '1021779847693778',
            language: 'es_CO',
        });
    });

    it('la coerción no se amplía a campos no telefónicos: language numérico se rechaza', async () => {
        seedAdminUser('admin@test.com');
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const fetchSpy = fetchOk();

        const result = await orchestrateCampaign({
            targets: [{ celular: '573001234567' }],
            template_a: 'envio_mensaje_prospectos',
            template_b: 'envio_mensaje_prospectos',
            phone_id: '1021779847693778',
            language: 123 as unknown as string,
        });

        expect(result.success).toBe(false);
        expect(result.message).toBe('Datos de campaña inválidos.');
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('prospectos/page.tsx resuelve el teléfono con el helper del docId', () => {
        const fuente = readFileSync('src/app/admin/prospectos/page.tsx', 'utf8');

        expect(fuente).toContain(
            'targets: [{ celular: telefonoDeProspecto(lead) }]'
        );
        expect(fuente).toContain('phone: telefonoDeProspecto(lead)');
        expect(fuente).not.toContain('lead.celular ?? lead.id');
    });

    it('ProspectModal.tsx resuelve el teléfono con el helper del docId', () => {
        const fuente = readFileSync(
            'src/components/admin/ProspectModal.tsx',
            'utf8'
        );

        expect(fuente).toContain('phone: telefonoDeProspecto(prospect)');
        expect(fuente).not.toContain('prospect.celular ?? prospect.id');
    });

    it('el guard corre antes de la validación: sin cookie e input inválido no toca la red', async () => {
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        const fetchSpy = fetchOk();
        mockSession.cookie = null;

        const result = await orchestrateCampaign({
            targets: [{ celular: '' }],
            template_a: '',
            template_b: '',
            phone_id: '',
            language: '',
        });

        expect(result.success).toBe(false);
        expect(result.message).toBe('No autorizado (Session Cookie Missing)');
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('BOT_API_KEY solo se lee en el transporte server-only; el Faraday Cage sigue en bot-bridge', () => {
        const transporte = readFileSync('src/lib/bot/server.ts', 'utf8');
        const acciones = readFileSync('src/app/actions.ts', 'utf8');
        const puente = readFileSync(
            'src/app/actions/bot-bridge.ts',
            'utf8'
        );

        expect(transporte).toContain("import 'server-only'");
        expect(transporte).toContain('process.env.BOT_API_KEY');
        expect(acciones).not.toContain('process.env.BOT_API_KEY');
        expect(puente).not.toContain('process.env.BOT_API_KEY');
        expect(transporte).not.toMatch(/\.verifySessionCookie\(/);
        expect(puente).toMatch(/\.verifySessionCookie\(/);
        expect(puente).toContain('requirePermiso');
    });

    it('el fallback al docId normalizado produce payload válido y undefined directo sigue rechazado', async () => {
        seedAdminUser('admin@test.com');
        vi.stubEnv('BOT_API_KEY', SECRETO);
        vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://bot.example.test');
        // Response nueva por llamada: el body de una Response se consume una vez.
        const fetchSpy = vi
            .spyOn(globalThis, 'fetch')
            .mockImplementation(
                async () =>
                    new Response(JSON.stringify({ ok: true }), {
                        status: 200,
                        headers: { 'Content-Type': 'application/json' },
                    })
            );

        // El docId de prospectos ES el celular normalizado (57 + 10 dígitos).
        const lead = {
            id: '573001234567',
            celular: undefined as unknown as string,
        };
        const telefonoResuelto = lead.celular ?? lead.id;
        expect(telefonoResuelto).toBe('573001234567');

        const handoff = await resetBotHandoff({
            phone: telefonoResuelto,
            status: true,
        });
        expect(handoff.success).toBe(true);

        const campaign = await orchestrateCampaign({
            targets: [{ celular: telefonoResuelto }],
            template_a: 'envio_mensaje_prospectos',
            template_b: 'envio_mensaje_prospectos',
            phone_id: '1021779847693778',
            language: 'es_CO',
        });
        expect(campaign.success).toBe(true);

        expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).toEqual({
            phone: '573001234567',
            status: true,
        });
        expect(JSON.parse(String(fetchSpy.mock.calls[1][1]?.body))).toEqual({
            targets: [{ celular: '573001234567' }],
            template_a: 'envio_mensaje_prospectos',
            template_b: 'envio_mensaje_prospectos',
            phone_id: '1021779847693778',
            language: 'es_CO',
        });

        const llamadasPrevias = fetchSpy.mock.calls.length;
        const directo = await resetBotHandoff({
            phone: undefined as unknown as string,
            status: true,
        });
        expect(directo.success).toBe(false);
        expect(directo.message).toBe('Datos de handoff inválidos.');
        expect(fetchSpy.mock.calls).toHaveLength(llamadasPrevias);
    });
});

describe('WEB-REFACTOR-BOT-BRIDGE-001 helper telefonoDeProspecto', () => {
    it('preserva la semántica ?? del fallback al docId', () => {
        expect(
            telefonoDeProspecto({ id: '573001234567', celular: '573009999999' })
        ).toBe('573009999999');
        expect(telefonoDeProspecto({ id: '573001234567' })).toBe(
            '573001234567'
        );
        expect(
            telefonoDeProspecto({ id: '573001234567', celular: null })
        ).toBe('573001234567');
        expect(
            telefonoDeProspecto({ id: '573001234567', celular: 3001234567 })
        ).toBe(3001234567);
        expect(telefonoDeProspecto({ id: '573001234567', celular: '' })).toBe(
            ''
        );
    });
});
