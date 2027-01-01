import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => {
    interface Doc {
        id: string;
        data: Record<string, unknown>;
    }

    const colecciones = new Map<string, Map<string, Record<string, unknown>>>();
    const writes: Array<{ path: string; data: Record<string, unknown> }> = [];
    const queryCalls: Array<{
        field: string;
        op: string;
        value: string;
        orderBy: string | null;
        limit: number;
    }> = [];
    const matchingCalls: Array<{ urlA: string; urlB: string }> = [];

    const state = {
        rol: 'asesor',
        me: { uid: 'uid-asesor', email: 'asesor@test.com' },
        fallarAuth: false,
        fallarPermiso: false,
        fallarTodasLasConsultas: false,
        fallarCategoria: '',
        fallarAuditoria: false,
        matchingCalls,
        queryCalls,
        writes,
        matchingImpl: async (_opciones: {
            urlA: string;
            urlB: string;
        }): Promise<{
            estado: 'coincide' | 'no_coincide' | 'timeout' | 'error';
            coincide: boolean;
            confianza: number;
            justificacion: string;
            latencia_ms: number;
        }> => ({
            estado: 'coincide',
            coincide: true,
            confianza: 0.8,
            justificacion: 'Misma pieza.',
            latencia_ms: 100,
        }),
    };

    function docsDe(coleccion: string): Map<string, Record<string, unknown>> {
        let docs = colecciones.get(coleccion);
        if (!docs) {
            docs = new Map();
            colecciones.set(coleccion, docs);
        }
        return docs;
    }

    const db = {
        collection(nombre: string) {
            const filtros: Array<{
                field: string;
                op: string;
                value: unknown;
            }> = [];
            let limite: number | null = null;
            let orden: string | null = null;

            const api = {
                where(field: string, op: string, value: unknown) {
                    filtros.push({ field, op, value });
                    return api;
                },
                orderBy(field: string) {
                    orden = field;
                    return api;
                },
                limit(n: number) {
                    limite = n;
                    const primero = filtros[0];
                    queryCalls.push({
                        field: primero ? primero.field : '',
                        op: primero ? primero.op : '',
                        value: primero ? String(primero.value) : '',
                        orderBy: orden,
                        limit: n,
                    });
                    return api;
                },
                async get() {
                    const primerFiltro = filtros[0];
                    const categoria = String(
                        primerFiltro ? primerFiltro.value : ''
                    );
                    if (state.fallarTodasLasConsultas) {
                        throw new Error('Fallo simulado de Firestore');
                    }
                    if (
                        state.fallarCategoria &&
                        state.fallarCategoria === categoria
                    ) {
                        throw new Error('Fallo simulado de categoría');
                    }

                    let docs: Doc[] = Array.from(
                        docsDe(nombre).entries()
                    ).map(([id, data]) => ({ id, data }));
                    for (const filtro of filtros) {
                        if (filtro.op === '==') {
                            docs = docs.filter(
                                (doc) =>
                                    doc.data[filtro.field] === filtro.value
                            );
                        } else if (filtro.op === '>=') {
                            docs = docs.filter(
                                (doc) =>
                                    typeof doc.data[filtro.field] ===
                                        'string' &&
                                    String(doc.data[filtro.field]) >=
                                        String(filtro.value)
                            );
                        } else if (filtro.op === '<=') {
                            docs = docs.filter(
                                (doc) =>
                                    typeof doc.data[filtro.field] ===
                                        'string' &&
                                    String(doc.data[filtro.field]) <=
                                        String(filtro.value)
                            );
                        }
                    }
                    if (orden !== null) {
                        const campo = orden;
                        docs = [...docs].sort((a, b) =>
                            String(a.data[campo] ?? '').localeCompare(
                                String(b.data[campo] ?? ''),
                                'es'
                            )
                        );
                    }
                    if (limite !== null) {
                        docs = docs.slice(0, limite);
                    }
                    return {
                        docs: docs.map((doc) => ({
                            id: doc.id,
                            data: () => doc.data,
                        })),
                    };
                },
                doc(id?: string) {
                    return {
                        path: `${nombre}/${id ?? 'auto'}`,
                        id: id ?? 'auto',
                    };
                },
            };
            return api;
        },
        batch() {
            const operaciones: Array<{
                path: string;
                data: Record<string, unknown>;
            }> = [];
            return {
                set(
                    ref: { path: string },
                    data: Record<string, unknown>
                ) {
                    operaciones.push({ path: ref.path, data });
                },
                async commit() {
                    if (state.fallarAuditoria) {
                        throw new Error('Fallo simulado de auditoría');
                    }
                    writes.push(...operaciones);
                },
            };
        },
    };

    return {
        state,
        db,
        seed(
            coleccion: string,
            id: string,
            data: Record<string, unknown>
        ) {
            docsDe(coleccion).set(id, data);
        },
        reset() {
            colecciones.clear();
            writes.length = 0;
            queryCalls.length = 0;
            matchingCalls.length = 0;
            state.rol = 'asesor';
            state.me = { uid: 'uid-asesor', email: 'asesor@test.com' };
            state.fallarAuth = false;
            state.fallarPermiso = false;
            state.fallarTodasLasConsultas = false;
            state.fallarCategoria = '';
            state.fallarAuditoria = false;
            state.matchingImpl = async () => ({
                estado: 'coincide',
                coincide: true,
                confianza: 0.8,
                justificacion: 'Misma pieza.',
                latencia_ms: 100,
            });
        },
    };
});

vi.mock('@/lib/firebase-admin', () => ({
    getDb: () => mockState.db,
    getAdminAuth: () => ({
        verifyIdToken: async () => ({
            uid: 'uid-asesor',
            email: 'asesor@test.com',
        }),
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
    requireActorInventario: vi.fn(async () => {
        if (mockState.state.fallarAuth) {
            throw new Error('No autorizado');
        }
        return mockState.state.me;
    }),
}));

vi.mock('@/lib/auth/require-permiso', () => ({
    requirePermiso: vi.fn(async () => {
        if (mockState.state.fallarPermiso) {
            throw new Error('Permiso denegado');
        }
        return {
            rol: mockState.state.rol,
            email: mockState.state.me.email,
        };
    }),
}));

vi.mock('@/lib/inventario/matching-visual', async (importOriginal) => {
    const actual =
        await importOriginal<
            typeof import('@/lib/inventario/matching-visual')
        >();
    return {
        ...actual,
        analizarMatchingVisual: vi.fn(
            async (
                opciones: Parameters<typeof actual.analizarMatchingVisual>[0]
            ) => {
                mockState.state.matchingCalls.push({
                    urlA: opciones.urlA,
                    urlB: opciones.urlB,
                });
                return mockState.state.matchingImpl({
                    urlA: opciones.urlA,
                    urlB: opciones.urlB,
                });
            }
        ),
    };
});

import { sugerirReferenciasPorFoto } from '@/app/admin/inventario-asesor/actions/sugerirReferenciasPorFoto';
import { requireActorInventario } from '@/lib/actions/inventario-actor';
import { requirePermiso } from '@/lib/auth/require-permiso';
import { crearRepuestoSchema } from '@/lib/actions/inventario-repuestos-schemas';

const ACTOR = { uid: 'uid-asesor', idToken: 'token' };
const FOTO_URL =
    'https://firebasestorage.googleapis.com/v0/b/tiendalasmotos.appspot.com/o/inventario_repuestos%2Fasesor%40test.com%2Ffoto.jpg?alt=media&token=foto';

function urlReferencia(referencia: string): string {
    return `https://firebasestorage.googleapis.com/v0/b/tiendalasmotos.appspot.com/o/inventario_repuestos%2Fadmin%40test.com%2Fref-${referencia}.jpg?alt=media&token=${referencia}`;
}

function seedRepuesto(
    id: string,
    referencia: string,
    overrides: Record<string, unknown> = {}
): void {
    mockState.seed('inventario_repuestos', id, {
        referencia,
        descripcion: `Repuesto ${referencia}`,
        fabricante: 'BOSCH',
        categoria: 'REPUESTOS',
        aplica_a: [],
        referencias_alternativas: [],
        stock: 1,
        imagenes_referencia: [urlReferencia(referencia)],
        ...overrides,
    });
}

function seedRepuestos(cantidad: number, categoria = 'REPUESTOS'): void {
    for (let indice = 1; indice <= cantidad; indice += 1) {
        const referencia = `REF-${String(indice).padStart(3, '0')}`;
        seedRepuesto(`doc-${indice}`, referencia, {
            categoria,
            descripcion:
                indice === 1
                    ? 'Llanta delantera de motocicleta'
                    : `Repuesto ${referencia}`,
        });
    }
}

const CATEGORIAS_ACTIVAS = [
    'REPUESTOS',
    'LOS ORIGINALES',
    'ACCESORIOS',
    'LUBRICANTES',
    'GENERICOS',
    'LINEA DE CUIDADO',
] as const;

function seedCategoriasActivas(): void {
    CATEGORIAS_ACTIVAS.forEach((nombre, indice) => {
        mockState.seed('categorias_repuestos', nombre, {
            nombre,
            activo: true,
            orden: (indice + 1) * 10,
        });
    });
}

function consultasCategoria() {
    return mockState.state.queryCalls.filter(
        (llamada) => llamada.field === 'categoria'
    );
}

function consultasDescripcion() {
    return mockState.state.queryCalls.filter(
        (llamada) => llamada.field === 'descripcion'
    );
}

function input(etiquetas: string[] = ['Tire']) {
    return { foto_url: FOTO_URL, etiquetas };
}

beforeEach(() => {
    mockState.reset();
    seedCategoriasActivas();
    vi.stubEnv('OPENROUTER_API_KEY', 'test-key');
    vi.stubEnv('VISION_MODEL_SLUG', 'z-ai/glm-5.3-flash');
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

describe('sugerirReferenciasPorFoto — Faraday Cage', () => {
    it('rechaza un actor inválido sin tocar Firebase', async () => {
        const resultado = await sugerirReferenciasPorFoto(input(), {});
        expect(resultado.success).toBe(false);
        expect(resultado.disponible).toBe(false);
        expect(requireActorInventario).not.toHaveBeenCalled();
        expect(mockState.state.queryCalls).toHaveLength(0);
    });

    it('rechaza un token inválido', async () => {
        mockState.state.fallarAuth = true;
        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(resultado.success).toBe(false);
        expect(resultado.message).toMatch(/No autorizado/i);
    });

    it('rechaza un rol distinto de asesor', async () => {
        mockState.state.rol = 'admin';
        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(resultado.success).toBe(false);
        expect(resultado.message).toMatch(/Solo un asesor/i);
    });

    it('rechaza un permiso denegado antes de tocar Firestore', async () => {
        mockState.state.fallarPermiso = true;
        seedRepuestos(3);
        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(resultado.success).toBe(false);
        expect(resultado.message).toMatch(/No autorizado/i);
        expect(mockState.state.queryCalls).toHaveLength(0);
        expect(mockState.state.matchingCalls).toHaveLength(0);
    });

    it('exige el permiso de fotos y de lectura del inventario', async () => {
        seedRepuestos(3);
        await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(requirePermiso).toHaveBeenCalledWith(
            mockState.state.me,
            'fotos_inventario',
            'create',
            { asesor_email: 'asesor@test.com' }
        );
        expect(requirePermiso).toHaveBeenCalledWith(
            mockState.state.me,
            'inventario_repuestos',
            'read'
        );
    });

    it('rechaza una foto fuera del prefijo del asesor', async () => {
        const resultado = await sugerirReferenciasPorFoto(
            {
                foto_url:
                    'https://firebasestorage.googleapis.com/v0/b/tiendalasmotos.appspot.com/o/inventario_repuestos%2Fotro%40test.com%2Ffoto.jpg?alt=media',
                etiquetas: ['Tire'],
            },
            ACTOR
        );
        expect(resultado.success).toBe(false);
        expect(resultado.message).toMatch(/no pertenece/i);
    });

    it('rechaza una URL de foto que no es de Firebase Storage', async () => {
        const resultado = await sugerirReferenciasPorFoto(
            {
                foto_url: 'https://example.com/foto.jpg',
                etiquetas: ['Tire'],
            },
            ACTOR
        );
        expect(resultado.success).toBe(false);
    });

    it('rechaza una URL sin HTTPS', async () => {
        const resultado = await sugerirReferenciasPorFoto(
            {
                foto_url: FOTO_URL.replace('https://', 'http://'),
                etiquetas: ['Tire'],
            },
            ACTOR
        );
        expect(resultado.success).toBe(false);
    });

    it('rechaza una URL con credenciales embebidas', async () => {
        const resultado = await sugerirReferenciasPorFoto(
            {
                foto_url: FOTO_URL.replace(
                    'https://',
                    'https://usuario:clave@'
                ),
                etiquetas: ['Tire'],
            },
            ACTOR
        );
        expect(resultado.success).toBe(false);
    });

    it('rechaza un path con segmento ..', async () => {
        const resultado = await sugerirReferenciasPorFoto(
            {
                foto_url:
                    'https://firebasestorage.googleapis.com/v0/b/tiendalasmotos.appspot.com/o/inventario_repuestos%2Fasesor%40test.com%2F..%2Ffoto.jpg?alt=media',
                etiquetas: ['Tire'],
            },
            ACTOR
        );
        expect(resultado.success).toBe(false);
    });

    it('rechaza una etiqueta de más de 80 caracteres', async () => {
        const resultado = await sugerirReferenciasPorFoto(
            input(['x'.repeat(81)]),
            ACTOR
        );
        expect(resultado.success).toBe(false);
        expect(mockState.state.queryCalls).toHaveLength(0);
    });

    it('rechaza un input sin etiquetas', async () => {
        const resultado = await sugerirReferenciasPorFoto(
            { foto_url: FOTO_URL },
            ACTOR
        );
        expect(resultado.success).toBe(false);
        expect(mockState.state.queryCalls).toHaveLength(0);
    });

    it('rechaza más de 10 etiquetas', async () => {
        const resultado = await sugerirReferenciasPorFoto(
            input(Array.from({ length: 11 }, (_, i) => `tag-${i}`)),
            ACTOR
        );
        expect(resultado.success).toBe(false);
        expect(resultado.message).toMatch(/inválida/i);
        expect(mockState.state.queryCalls).toHaveLength(0);
    });
});

describe('sugerirReferenciasPorFoto — guardas pre-LLM', () => {
    it('no consulta ni llama al modelo con categoría de baja confianza', async () => {
        seedRepuestos(3);
        const resultado = await sugerirReferenciasPorFoto(
            input(['Motorcycle', 'Vehicle']),
            ACTOR
        );
        expect(resultado.success).toBe(true);
        expect(resultado.disponible).toBe(false);
        expect(resultado.motivo).toBe('categoria_baja_confianza');
        expect(mockState.state.queryCalls).toHaveLength(0);
        expect(mockState.state.matchingCalls).toHaveLength(0);
    });

    it('devuelve solo categorías activas incluso en el fallback de baja confianza', async () => {
        seedRepuestos(3);
        mockState.seed('categorias_repuestos', 'LINEA DE CUIDADO', {
            nombre: 'LINEA DE CUIDADO',
            activo: false,
            orden: 60,
        });

        const resultado = await sugerirReferenciasPorFoto(
            input(['Motorcycle', 'Vehicle']),
            ACTOR
        );

        expect(resultado.motivo).toBe('categoria_baja_confianza');
        expect(resultado.categorias_disponibles).toEqual([
            'REPUESTOS',
            'LOS ORIGINALES',
            'ACCESORIOS',
            'LUBRICANTES',
            'GENERICOS',
        ]);
    });

    it('no consulta ni llama al modelo sin configuración de OpenRouter', async () => {
        vi.stubEnv('OPENROUTER_API_KEY', '');
        seedRepuestos(3);
        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(resultado.success).toBe(true);
        expect(resultado.motivo).toBe('no_configurado');
        expect(mockState.state.queryCalls).toHaveLength(0);
        expect(mockState.state.matchingCalls).toHaveLength(0);
    });

    it('devuelve sin_candidatos sin llamar al modelo', async () => {
        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(resultado.success).toBe(true);
        expect(resultado.motivo).toBe('sin_candidatos');
        expect(consultasCategoria()).toHaveLength(3);
        expect(consultasDescripcion().length).toBeGreaterThan(0);
        expect(mockState.state.matchingCalls).toHaveLength(0);
    });

    it('devuelve sin_referencias cuando ninguna ficha tiene imagen válida', async () => {
        seedRepuesto('doc-1', 'REF-001', { imagenes_referencia: [] });
        seedRepuesto('doc-2', 'REF-002', {
            imagenes_referencia: ['https://example.com/ref.jpg'],
        });
        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(resultado.success).toBe(true);
        expect(resultado.motivo).toBe('sin_referencias');
        expect(mockState.state.matchingCalls).toHaveLength(0);
    });

    it('devuelve error cuando todas las consultas fallan', async () => {
        mockState.state.fallarTodasLasConsultas = true;
        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(resultado.success).toBe(true);
        expect(resultado.motivo).toBe('error');
        expect(mockState.state.matchingCalls).toHaveLength(0);
    });
});

describe('sugerirReferenciasPorFoto — ventana y matching', () => {
    it('consulta la familia de REPUESTOS con límite 120 y términos por descripción', async () => {
        seedRepuestos(3);
        await sugerirReferenciasPorFoto(input(), ACTOR);
        const porCategoria = consultasCategoria();
        expect(porCategoria).toHaveLength(3);
        expect(porCategoria.map((llamada) => llamada.value)).toEqual([
            'REPUESTOS',
            'LOS ORIGINALES',
            'GENERICOS',
        ]);
        expect(
            porCategoria.every((llamada) => llamada.limit === 120)
        ).toBe(true);

        const porDescripcion = consultasDescripcion();
        expect(porDescripcion.length).toBeGreaterThan(0);
        expect(
            porDescripcion.every(
                (llamada) =>
                    llamada.op === '>=' &&
                    llamada.orderBy === 'descripcion' &&
                    llamada.limit === 120
            )
        ).toBe(true);
    });

    it('consulta solo una categoría para ACCESORIOS', async () => {
        seedRepuestos(3, 'ACCESORIOS');
        await sugerirReferenciasPorFoto(input(['Helmet']), ACTOR);
        const porCategoria = consultasCategoria();
        expect(porCategoria).toHaveLength(1);
        expect(porCategoria[0].value).toBe('ACCESORIOS');
    });

    it('sigue con las demás categorías si una consulta de la familia falla', async () => {
        seedRepuestos(3);
        mockState.state.fallarCategoria = 'LOS ORIGINALES';
        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(resultado.success).toBe(true);
        expect(resultado.disponible).toBe(true);
        expect(consultasCategoria()).toHaveLength(3);
        expect(mockState.state.matchingCalls).toHaveLength(3);
    });

    it('recupera la ficha 11039126 con crowding BOMBI y ventana de 120', async () => {
        for (let indice = 1; indice <= 200; indice += 1) {
            const referencia = String(indice).padStart(8, '0');
            seedRepuesto(`doc-rec-${indice}`, referencia, {
                categoria: 'REPUESTOS',
                descripcion: `REPUESTO REF-${referencia}`,
            });
        }
        for (let indice = 1; indice <= 119; indice += 1) {
            const sufijo = String(indice).padStart(3, '0');
            seedRepuesto(`doc-bombi-${indice}`, `BOMBI-${sufijo}`, {
                categoria: 'REPUESTOS',
                descripcion: `BOMBILLA REF-${sufijo}`,
            });
        }
        seedRepuesto('doc-target', '11039126', {
            categoria: 'REPUESTOS',
            descripcion: 'BOMBILLO FAROLA 12V - 35W',
        });
        mockState.state.matchingImpl = async ({ urlB }) => ({
            estado: 'coincide',
            coincide: true,
            confianza: urlB.includes('11039126') ? 0.95 : 0.5,
            justificacion: 'Misma pieza.',
            latencia_ms: 100,
        });

        const resultado = await sugerirReferenciasPorFoto(
            input(['Headlamp', 'Automotive Light Bulb']),
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.disponible).toBe(true);
        expect(mockState.state.matchingCalls).toHaveLength(10);
        expect(
            mockState.state.matchingCalls.some((llamada) =>
                llamada.urlB.includes('11039126')
            )
        ).toBe(true);
        expect(
            resultado.sugerencias.some(
                (sugerencia) =>
                    sugerencia.par.referencia === '11039126'
            )
        ).toBe(true);

        const porDescripcion = consultasDescripcion();
        expect(porDescripcion).toHaveLength(4);
        expect(
            porDescripcion.every((llamada) => llamada.limit === 120)
        ).toBe(true);
        expect(
            porDescripcion.every(
                (llamada) => llamada.orderBy === 'descripcion'
            )
        ).toBe(true);
        expect(
            porDescripcion.every(
                (llamada) =>
                    llamada.value === llamada.value.toUpperCase()
            )
        ).toBe(true);
        expect(consultasCategoria()).toHaveLength(0);
    });

    it('recupera ficha 11039126 almacenada desde input lowercase vía schema (OBS-WEB-INV-052)', async () => {
        for (let indice = 1; indice <= 200; indice += 1) {
            const referencia = String(indice).padStart(8, '0');
            seedRepuesto(`doc-rec-${indice}`, referencia, {
                categoria: 'REPUESTOS',
                descripcion: `REPUESTO REF-${referencia}`,
            });
        }
        for (let indice = 1; indice <= 119; indice += 1) {
            const sufijo = String(indice).padStart(3, '0');
            seedRepuesto(`doc-bombi-${indice}`, `BOMBI-${sufijo}`, {
                categoria: 'REPUESTOS',
                descripcion: `BOMBILLA REF-${sufijo}`,
            });
        }
        const descripcionPersistida = crearRepuestoSchema.parse({
            referencia: '11039126',
            descripcion: 'bombillo farola 12v - 35w',
            categoria: 'REPUESTOS',
        }).descripcion;
        expect(descripcionPersistida).toBe('BOMBILLO FAROLA 12V - 35W');
        seedRepuesto('doc-target', '11039126', {
            categoria: 'REPUESTOS',
            descripcion: descripcionPersistida,
        });
        mockState.state.matchingImpl = async ({ urlB }) => ({
            estado: 'coincide',
            coincide: true,
            confianza: urlB.includes('11039126') ? 0.95 : 0.5,
            justificacion: 'Misma pieza.',
            latencia_ms: 100,
        });

        const resultado = await sugerirReferenciasPorFoto(
            input(['Headlamp', 'Automotive Light Bulb']),
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.disponible).toBe(true);
        expect(mockState.state.matchingCalls).toHaveLength(10);
        expect(
            mockState.state.matchingCalls.some((llamada) =>
                llamada.urlB.includes('11039126')
            )
        ).toBe(true);
        expect(
            resultado.sugerencias.some(
                (sugerencia) => sugerencia.par.referencia === '11039126'
            )
        ).toBe(true);
    });

    it('evalúa como máximo 10 candidatos y devuelve top-3', async () => {
        seedRepuestos(12);
        mockState.state.matchingImpl = async ({ urlB }) => {
            const referencia =
                urlB.match(/ref-(REF-\d+)\.jpg/)?.[1] ?? 'REF-000';
            const confianza =
                referencia === 'REF-001'
                    ? 0.9
                    : referencia === 'REF-002'
                      ? 0.8
                      : referencia === 'REF-003'
                        ? 0.7
                        : 0.3;
            return {
                estado: 'coincide',
                coincide: true,
                confianza,
                justificacion: 'Misma pieza.',
                latencia_ms: 100,
            };
        };

        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);

        expect(resultado.success).toBe(true);
        expect(resultado.disponible).toBe(true);
        expect(mockState.state.matchingCalls).toHaveLength(10);
        expect(resultado.pares_evaluados).toBe(10);
        expect(resultado.sugerencias).toHaveLength(3);
        expect(resultado.sugerencias.map((s) => s.par.referencia)).toEqual([
            'REF-001',
            'REF-002',
            'REF-003',
        ]);
        expect(resultado.mejor?.par.referencia).toBe('REF-001');
        expect(resultado.categoria).toBe('REPUESTOS');
        expect(resultado.categoria_confianza).toBe(1);
        expect(resultado.categorias_consulta).toEqual([
            'REPUESTOS',
            'LOS ORIGINALES',
            'GENERICOS',
        ]);
        expect(resultado.categorias_disponibles).toHaveLength(6);
        expect(resultado.latencia_ms).toBeGreaterThanOrEqual(0);
        expect(Number.isFinite(resultado.latencia_ms)).toBe(true);
    });

    it('prioriza el candidato que coincide con los términos en español', async () => {
        seedRepuestos(12);
        await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(mockState.state.matchingCalls[0].urlB).toContain('REF-001');
    });

    it('rellena hasta 10 aunque el ranking textual no encuentre coincidencias', async () => {
        seedRepuestos(12, 'ACCESORIOS');
        const resultado = await sugerirReferenciasPorFoto(
            input(['Helmet']),
            ACTOR
        );
        expect(resultado.success).toBe(true);
        expect(mockState.state.matchingCalls).toHaveLength(10);
    });

    it('marca timeout cuando todos los pares agotan el tiempo', async () => {
        seedRepuestos(3);
        mockState.state.matchingImpl = async () => ({
            estado: 'timeout',
            coincide: false,
            confianza: 0,
            justificacion: '',
            latencia_ms: 2_800,
        });
        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(resultado.success).toBe(true);
        expect(resultado.disponible).toBe(false);
        expect(resultado.motivo).toBe('timeout');
        expect(resultado.sugerencias).toEqual([]);
    });

    it('tolera timeouts parciales y conserva las coincidencias evaluables', async () => {
        seedRepuestos(3);
        mockState.state.matchingImpl = async ({ urlB }) => {
            if (urlB.includes('REF-002')) {
                return {
                    estado: 'timeout',
                    coincide: false,
                    confianza: 0,
                    justificacion: '',
                    latencia_ms: 2_800,
                };
            }
            return {
                estado: 'coincide',
                coincide: true,
                confianza: 0.8,
                justificacion: 'Misma pieza.',
                latencia_ms: 100,
            };
        };
        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(resultado.success).toBe(true);
        expect(resultado.disponible).toBe(true);
        expect(resultado.motivo).toBeUndefined();
        expect(resultado.pares_evaluados).toBe(2);
        expect(resultado.sugerencias).toHaveLength(2);
        expect(
            resultado.sugerencias.map((s) => s.par.referencia)
        ).not.toContain('REF-002');
    });

    it('mantiene disponible=true sin sugerencias cuando nadie coincide', async () => {
        seedRepuestos(3);
        mockState.state.matchingImpl = async () => ({
            estado: 'no_coincide',
            coincide: false,
            confianza: 0.2,
            justificacion: 'No es la misma pieza.',
            latencia_ms: 100,
        });
        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(resultado.success).toBe(true);
        expect(resultado.disponible).toBe(true);
        expect(resultado.motivo).toBeUndefined();
        expect(resultado.sugerencias).toEqual([]);
        expect(resultado.message).toMatch(/Ninguna ficha candidata/i);
    });

    it('incluye coincidencias de confianza baja sin preseleccionar', async () => {
        seedRepuestos(2);
        mockState.state.matchingImpl = async () => ({
            estado: 'coincide',
            coincide: true,
            confianza: 0.45,
            justificacion: 'Parecida.',
            latencia_ms: 100,
        });
        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(resultado.sugerencias).toHaveLength(2);
        expect(resultado.sugerencias[0].par.confianza).toBe(0.45);
        expect(resultado.mejor).not.toBeNull();
    });
});

describe('sugerirReferenciasPorFoto — override de categoría', () => {
    it('usa la categoría corregida y su familia', async () => {
        seedRepuestos(3);
        const resultado = await sugerirReferenciasPorFoto(
            {
                ...input(['Helmet']),
                categoria_override: 'REPUESTOS',
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.categoria).toBe('ACCESORIOS');
        expect(resultado.categoria_override).toBe('REPUESTOS');
        expect(resultado.categorias_consulta).toEqual([
            'REPUESTOS',
            'LOS ORIGINALES',
            'GENERICOS',
        ]);
        expect(mockState.state.matchingCalls.length).toBeGreaterThan(0);
    });

    it('omite el guard de baja confianza cuando hay override humano', async () => {
        seedRepuestos(3);
        const resultado = await sugerirReferenciasPorFoto(
            {
                ...input(['Foo', 'Bar']),
                categoria_override: 'REPUESTOS',
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.disponible).toBe(true);
        expect(resultado.motivo).toBeUndefined();
        expect(resultado.categoria).toBeNull();
        expect(resultado.categoria_override).toBe('REPUESTOS');
        expect(resultado.categorias_consulta).toEqual([
            'REPUESTOS',
            'LOS ORIGINALES',
            'GENERICOS',
        ]);
        expect(mockState.state.matchingCalls).toHaveLength(3);
    });

    it('permite override a una categoría no primaria', async () => {
        seedRepuestos(2, 'LOS ORIGINALES');
        const resultado = await sugerirReferenciasPorFoto(
            {
                ...input(['Tire']),
                categoria_override: 'LOS ORIGINALES',
            },
            ACTOR
        );

        expect(resultado.success).toBe(true);
        expect(resultado.categoria_override).toBe('LOS ORIGINALES');
        expect(resultado.categorias_consulta).toEqual([
            'LOS ORIGINALES',
        ]);
        expect(mockState.state.matchingCalls).toHaveLength(2);
    });

    it('rechaza un override que no está en NOMBRES_CANONICOS_V1', async () => {
        const resultado = await sugerirReferenciasPorFoto(
            {
                ...input(['Tire']),
                categoria_override: 'INVENTADO',
            },
            ACTOR
        );

        expect(resultado.success).toBe(false);
        expect(mockState.state.queryCalls).toHaveLength(0);
        expect(mockState.state.matchingCalls).toHaveLength(0);
    });
});

describe('sugerirReferenciasPorFoto — auditoría y contrato', () => {
    it('escribe un batch con origen proactivo y campos de categoría', async () => {
        seedRepuestos(3);
        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(resultado.success).toBe(true);
        expect(mockState.state.writes).toHaveLength(3);
        expect(
            mockState.state.writes.every((write) =>
                write.path.startsWith('auditoria_matching_visual/')
            )
        ).toBe(true);

        const primero = mockState.state.writes[0].data;
        expect(primero.origen).toBe('proactivo');
        expect(primero.categoria_sugerida).toBe('REPUESTOS');
        expect(primero.categoria_override).toBeNull();
        expect(primero.categoria_confianza).toBe(1);
        expect(primero.categorias_consulta).toEqual([
            'REPUESTOS',
            'LOS ORIGINALES',
            'GENERICOS',
        ]);
        expect(primero.etiquetas_vision).toEqual(['Tire']);
        expect(primero.version).toBe(1);
    });

    it('audita la categoría detectada y el override por separado', async () => {
        seedRepuestos(3);
        await sugerirReferenciasPorFoto(
            {
                ...input(['Helmet']),
                categoria_override: 'REPUESTOS',
            },
            ACTOR
        );

        const primero = mockState.state.writes[0].data;
        expect(primero.categoria_sugerida).toBe('ACCESORIOS');
        expect(primero.categoria_override).toBe('REPUESTOS');
        expect(primero.categorias_consulta).toEqual([
            'REPUESTOS',
            'LOS ORIGINALES',
            'GENERICOS',
        ]);
    });

    it('no rompe la sugerencia si la auditoría falla', async () => {
        seedRepuestos(3);
        mockState.state.fallarAuditoria = true;
        const errorSpy = vi
            .spyOn(console, 'error')
            .mockImplementation(() => undefined);
        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(resultado.success).toBe(true);
        expect(resultado.sugerencias).toHaveLength(3);
        expect(errorSpy).toHaveBeenCalled();
    });

    it('no escribe en colecciones transaccionales', async () => {
        seedRepuestos(3);
        await sugerirReferenciasPorFoto(input(), ACTOR);
        const colecciones = new Set(
            mockState.state.writes.map((write) =>
                write.path.split('/')[0]
            )
        );
        expect(colecciones).toEqual(new Set(['auditoria_matching_visual']));
    });

    it('no devuelve referencia_confirmada ni campos de escritura', async () => {
        seedRepuestos(3);
        const resultado = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect('referencia_confirmada' in resultado).toBe(false);
        expect('inventario_documento_id' in resultado).toBe(false);
    });

    it('marca success=false solo para actor o input inválido', async () => {
        const invalido = await sugerirReferenciasPorFoto(input(), {});
        expect(invalido.success).toBe(false);

        const sinCandidatos = await sugerirReferenciasPorFoto(input(), ACTOR);
        expect(sinCandidatos.success).toBe(true);
        expect(sinCandidatos.disponible).toBe(false);
    });
});
