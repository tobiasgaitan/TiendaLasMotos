'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
    AlertCircle,
    Camera,
    Loader2,
    Pencil,
    Plus,
    RefreshCw,
    Save,
    Search,
    Trash2,
    X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import CrearRepuestoModal from '@/components/inventario/CrearRepuestoModal';
import EliminarRepuestoModal from '@/components/inventario/EliminarRepuestoModal';
import SelectorCategoriaRepuesto from '@/components/inventario/SelectorCategoriaRepuesto';
import { useCategoriasRepuestos } from '@/hooks/useCategoriasRepuestos';
import ImagenesReferenciaModal from './components/ImagenesReferenciaModal';
import { listarRepuestos } from './actions/listarRepuestos';
import { contarRepuestos } from './actions/contarRepuestos';
import { editarRepuesto } from './actions/editarRepuesto';
import {
    construirCambiosRepuesto,
    hayFiltrosActivos,
} from '@/lib/inventario/repuestos';
import {
    agregarCodigoEscaneado,
    normalizarCodigoEscaneado,
    type OrigenEscaneoCodigo,
} from '@/lib/inventario/codigos-escaneados';
import { LIMITE_REPUESTOS_POR_PAGINA } from '@/lib/actions/inventario-repuestos-schemas';
import {
    UNIDADES_MEDIDA,
    type UnidadMedida,
} from '@/types/inventario';
import type {
    BorradorRepuesto,
    CursorRepuestos,
    FiltrosRepuesto,
    RepuestoInventarioDTO,
} from '@/types/inventario-repuestos';

const EscanerCodigo = dynamic(
    () => import('@/components/inventario/EscanerCodigo'),
    { ssr: false }
);

type CampoBorrador = Exclude<
    keyof BorradorRepuesto,
    'referencias_alternativas' | 'unidad_medida' | 'imagenes_referencia'
>;

interface EdicionRepuesto {
    documento_id: string;
    referencia: string;
    borrador: BorradorRepuesto;
}

const FILTROS_INICIALES: FiltrosRepuesto = {
    referencia: '',
    categoria: '',
    fabricante: '',
    referencia_alternativa: '',
};

function formatearPrecio(valor: number): string {
    try {
        return new Intl.NumberFormat('es-CO', {
            style: 'currency',
            currency: 'COP',
            maximumFractionDigits: 0,
        }).format(valor);
    } catch (error) {
        console.error('[inventario-repuestos-ui] formatearPrecio falló:', error);
        return `$ ${valor}`;
    }
}

function mensajeDeRespuesta(
    message: string | undefined,
    fallback: string
): string {
    if (typeof message === 'string' && message.trim()) {
        return message;
    }
    return fallback;
}

function mensajeDeError(error: unknown, fallback: string): string {
    if (error instanceof Error && error.message.trim()) {
        return error.message;
    }
    return fallback;
}

function contarImagenesReferencia(repuesto: RepuestoInventarioDTO): number {
    const imagenes = repuesto.imagenes_referencia;
    return Array.isArray(imagenes) ? imagenes.length : 0;
}

export default function InventarioRepuestosClient() {
    const { user, role, puedeAccion } = useAuth();
    const [repuestos, setRepuestos] = useState<RepuestoInventarioDTO[]>([]);
    const [filtros, setFiltros] = useState<FiltrosRepuesto>(FILTROS_INICIALES);
    const [edicion, setEdicion] = useState<EdicionRepuesto | null>(null);
    const [loading, setLoading] = useState(true);
    const [cargandoMas, setCargandoMas] = useState(false);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [total, setTotal] = useState(0);
    const [siguienteCursor, setSiguienteCursor] =
        useState<CursorRepuestos | null>(null);
    const [mostrarCrear, setMostrarCrear] = useState(false);
    const [repuestoAEliminar, setRepuestoAEliminar] =
        useState<RepuestoInventarioDTO | null>(null);
    const [modalImagenesAbierto, setModalImagenesAbierto] = useState(false);
    const [escaneo, setEscaneo] = useState<{
        origen: OrigenEscaneoCodigo;
        indice: number | null;
    } | null>(null);
    const cargaRef = useRef(0);
    const {
        categorias,
        cargando: cargandoCategorias,
        error: errorCategorias,
        recargar: recargarCategorias,
    } = useCategoriasRepuestos();

    const categoriasActivas = useMemo(
        () => categorias.filter((categoria) => categoria.activo),
        [categorias]
    );
    const categoriasEdicion = useMemo(() => {
        if (!edicion) return categoriasActivas;
        const actual = categorias.find(
            (categoria) => categoria.nombre === edicion.borrador.categoria
        );
        if (
            actual &&
            !actual.activo &&
            !categoriasActivas.some(
                (categoria) => categoria.clave === actual.clave
            )
        ) {
            return [...categoriasActivas, actual];
        }
        return categoriasActivas;
    }, [categorias, categoriasActivas, edicion]);

    const puedeCrear = puedeAccion('inventario_repuestos', 'create');
    const puedeEditar = puedeAccion('inventario_repuestos', 'update');
    const puedeEliminar = puedeAccion('inventario_repuestos', 'delete');
    const esAdmin = role === 'admin' || role === 'superadmin';

    const cargarRepuestos = useCallback(
        async (opciones?: {
            append?: boolean;
            cursor?: CursorRepuestos | null;
        }) => {
            const append =
                opciones !== undefined && opciones.append === true;
            const cursor =
                opciones !== undefined && opciones.cursor !== undefined
                    ? opciones.cursor
                    : null;

            if (!user) {
                setError('Sesión inválida. Vuelve a iniciar sesión.');
                setLoading(false);
                setCargandoMas(false);
                return;
            }

            const cargaActual = cargaRef.current + 1;
            cargaRef.current = cargaActual;

            if (append) {
                setCargandoMas(true);
            } else {
                setLoading(true);
                setError(null);
            }

            try {
                const idToken = await user.getIdToken();
                const actor = { uid: user.uid, idToken };
                const filtrosInput = {
                    referencia: filtros.referencia.trim(),
                    categoria: filtros.categoria.trim(),
                    fabricante: filtros.fabricante.trim(),
                    referencia_alternativa:
                        filtros.referencia_alternativa.trim(),
                };

                const [resultado, conteo] = await Promise.all([
                    listarRepuestos(
                        {
                            ...filtrosInput,
                            limite: LIMITE_REPUESTOS_POR_PAGINA,
                            cursor: cursor ?? undefined,
                        },
                        actor
                    ),
                    append
                        ? Promise.resolve(null)
                        : contarRepuestos(filtrosInput, actor),
                ]);

                if (cargaActual !== cargaRef.current) return;

                if (!resultado.success) {
                    setError(
                        mensajeDeRespuesta(
                            resultado.message,
                            'No se pudo cargar el inventario de repuestos.'
                        )
                    );
                    return;
                }

                if (append) {
                    setRepuestos((actuales) => {
                        const mapa = new Map(
                            actuales.map((repuesto) => [
                                repuesto.documento_id,
                                repuesto,
                            ])
                        );
                        for (const repuesto of resultado.repuestos) {
                            mapa.set(repuesto.documento_id, repuesto);
                        }
                        return Array.from(mapa.values());
                    });
                } else {
                    setRepuestos(resultado.repuestos);
                }

                setSiguienteCursor(resultado.siguienteCursor);

                if (conteo) {
                    if (conteo.success) {
                        setTotal(conteo.total);
                    } else if (!append) {
                        setTotal(resultado.repuestos.length);
                    }
                }
            } catch (errorCarga) {
                if (cargaActual !== cargaRef.current) return;
                console.error(
                    '[inventario-repuestos-ui] No se pudo cargar el inventario:',
                    errorCarga
                );
                setError(
                    mensajeDeError(
                        errorCarga,
                        'No se pudo cargar el inventario de repuestos.'
                    )
                );
            } finally {
                if (cargaActual === cargaRef.current) {
                    if (append) {
                        setCargandoMas(false);
                    } else {
                        setLoading(false);
                    }
                }
            }
        },
        [user, filtros]
    );

    useEffect(() => {
        const timer = setTimeout(() => {
            void cargarRepuestos({ append: false });
        }, 300);

        return () => clearTimeout(timer);
    }, [cargarRepuestos]);

    useEffect(() => {
        if (repuestos.length === 0) return;

        const hash = window.location.hash;
        if (!hash.startsWith('#doc-')) return;

        const objetivo = document.getElementById(hash.slice(1));
        if (objetivo) {
            objetivo.scrollIntoView({ block: 'center' });
        }
    }, [repuestos]);

    function iniciarEdicion(repuesto: RepuestoInventarioDTO): void {
        if (guardando) return;
        setEdicion({
            documento_id: repuesto.documento_id,
            referencia: repuesto.referencia,
            borrador: {
                descripcion: repuesto.descripcion,
                categoria: repuesto.categoria,
                stock: String(repuesto.stock),
                stock_minimo: String(repuesto.stock_minimo),
                precio: String(repuesto.precio),
                unidad_medida: repuesto.unidad_medida,
                ubicacion: repuesto.ubicacion ?? '',
                referencias_alternativas:
                    repuesto.referencias_alternativas ?? [],
                imagenes_referencia: repuesto.imagenes_referencia ?? [],
            },
        });
        setError(null);
    }

    function cancelarEdicion(): void {
        if (guardando) return;
        setModalImagenesAbierto(false);
        setEscaneo(null);
        setEdicion(null);
    }

    function actualizarBorrador(campo: CampoBorrador, valor: string): void {
        setEdicion((actual) => {
            if (!actual) return actual;
            return {
                ...actual,
                borrador: {
                    ...actual.borrador,
                    [campo]: valor,
                },
            };
        });
    }

    function actualizarUnidadMedida(valor: UnidadMedida): void {
        setEdicion((actual) => {
            if (!actual) return actual;
            return {
                ...actual,
                borrador: {
                    ...actual.borrador,
                    unidad_medida: valor,
                },
            };
        });
    }

    function actualizarAlternativas(
        actualizar: (actuales: string[]) => string[]
    ): void {
        setEdicion((actual) => {
            if (!actual) return actual;
            return {
                ...actual,
                borrador: {
                    ...actual.borrador,
                    referencias_alternativas: actualizar(
                        actual.borrador.referencias_alternativas
                    ),
                },
            };
        });
    }

    function aplicarCodigoEscaneado(codigo: string): void {
        if (!escaneo) return;

        if (escaneo.origen === 'filtro') {
            setFiltros((actual) => ({
                ...actual,
                referencia_alternativa: codigo,
            }));
            return;
        }

        if (!edicion) return;

        const actuales = edicion.borrador.referencias_alternativas;

        if (escaneo.indice === null) {
            const resultado = agregarCodigoEscaneado(
                actuales,
                codigo,
                edicion.referencia
            );

            if (resultado.estado !== 'agregado') {
                toast.error(resultado.mensaje);
                return;
            }

            actualizarAlternativas(() => resultado.alternativas);
            toast.success(`Código ${resultado.codigo} agregado.`);
            return;
        }

        const indice = escaneo.indice;
        const normalizado = normalizarCodigoEscaneado(codigo);

        if (normalizado === normalizarCodigoEscaneado(edicion.referencia)) {
            toast.error('La referencia maestra no se repite como alternativa.');
            return;
        }

        const duplicado = actuales.some(
            (item, posicion) =>
                posicion !== indice &&
                normalizarCodigoEscaneado(item) === normalizado
        );

        if (duplicado) {
            toast.error('Esa referencia alternativa ya está en la lista.');
            return;
        }

        actualizarAlternativas((lista) =>
            lista.map((item, posicion) =>
                posicion === indice ? normalizado : item
            )
        );
    }

    function actualizarImagenesReferencia(
        actualizar: (actuales: string[]) => string[]
    ): void {
        setEdicion((actual) => {
            if (!actual) return actual;
            return {
                ...actual,
                borrador: {
                    ...actual.borrador,
                    imagenes_referencia: actualizar(
                        actual.borrador.imagenes_referencia ?? []
                    ),
                },
            };
        });
    }

    async function guardarEdicion(): Promise<void> {
        if (!edicion || !user || guardando) return;

        const original = repuestos.find(
            (repuesto) => repuesto.documento_id === edicion.documento_id
        );
        if (!original) {
            setError(
                'El repuesto ya no está en la lista. Actualiza e inténtalo de nuevo.'
            );
            return;
        }

        setGuardando(true);
        setError(null);

        try {
            const cambios = construirCambiosRepuesto(
                original,
                edicion.borrador
            );

            if (Object.keys(cambios).length === 0) {
                setEdicion(null);
                return;
            }

            const idToken = await user.getIdToken();
            const resultado = await editarRepuesto(
                {
                    documento_id: original.documento_id,
                    referencia: original.referencia,
                    cambios,
                },
                { uid: user.uid, idToken }
            );

            if (!resultado.success) {
                setError(
                    mensajeDeRespuesta(
                        resultado.message,
                        'No se pudo guardar la edición.'
                    )
                );
                return;
            }

            setEdicion(null);
            setModalImagenesAbierto(false);
            await cargarRepuestos();
        } catch (errorGuardar) {
            console.error(
                '[inventario-repuestos-ui] No se pudo guardar la edición:',
                errorGuardar
            );
            setError(
                mensajeDeError(
                    errorGuardar,
                    'No se pudo guardar la edición.'
                )
            );
        } finally {
            setGuardando(false);
        }
    }

    function renderAcciones(repuesto: RepuestoInventarioDTO) {
        const enEdicion =
            edicion !== null &&
            edicion.documento_id === repuesto.documento_id;

        if (!puedeEditar && !puedeEliminar) return null;

        if (enEdicion) {
            return (
                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            void guardarEdicion();
                        }}
                        disabled={guardando}
                        aria-label={`Guardar cambios de ${repuesto.referencia}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <Save aria-hidden="true" className="h-4 w-4" />
                        {guardando ? 'Guardando…' : 'Guardar'}
                    </button>
                    <button
                        type="button"
                        onClick={cancelarEdicion}
                        disabled={guardando}
                        aria-label={`Cancelar edición de ${repuesto.referencia}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 px-3 py-2 text-xs font-semibold text-gray-200 transition-colors hover:border-gray-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <X aria-hidden="true" className="h-4 w-4" />
                        Cancelar
                    </button>
                </div>
            );
        }

        return (
            <div className="flex flex-wrap gap-2">
                {puedeEditar ? (
                    <button
                        type="button"
                        onClick={() => iniciarEdicion(repuesto)}
                        disabled={guardando}
                        aria-label={`Editar ${repuesto.referencia}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 px-3 py-2 text-xs font-semibold text-gray-200 transition-colors hover:border-gray-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <Pencil aria-hidden="true" className="h-4 w-4" />
                        Editar
                    </button>
                ) : null}

                {puedeEliminar ? (
                    <button
                        type="button"
                        onClick={() => setRepuestoAEliminar(repuesto)}
                        disabled={guardando || edicion !== null}
                        aria-label={`Eliminar ${repuesto.referencia}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-900/70 bg-red-950/30 px-3 py-2 text-xs font-semibold text-red-100 transition-colors hover:bg-red-900/50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                        Eliminar
                    </button>
                ) : null}
            </div>
        );
    }

    const filtrosActivos = hayFiltrosActivos(filtros);

    return (
        <div className="mx-auto w-full max-w-7xl space-y-5 pb-12">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-red-400">
                        Inventario de repuestos
                    </p>
                    <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
                        Repuestos
                    </h1>
                    <p className="mt-2 text-sm leading-relaxed text-gray-400">
                        Consulta y edita stock, stock mínimo, precio, unidad de
                        medida, ubicación, categoría, descripción y referencias
                        alternativas. Cada cambio queda auditado.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {puedeCrear ? (
                        <button
                            type="button"
                            onClick={() => setMostrarCrear(true)}
                            disabled={
                                guardando ||
                                cargandoCategorias ||
                                categoriasActivas.length === 0
                            }
                            aria-label="Crear nuevo repuesto"
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-red-950/30 transition-colors hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <Plus aria-hidden="true" className="h-4 w-4" />
                            Nuevo Repuesto
                        </button>
                    ) : null}

                    <button
                        type="button"
                        onClick={() => {
                            void cargarRepuestos({ append: false });
                        }}
                        disabled={loading || guardando}
                        aria-label="Actualizar lista de repuestos"
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-700 bg-gray-900 px-4 py-2.5 text-sm font-semibold text-gray-200 transition-colors hover:border-gray-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <RefreshCw
                            aria-hidden="true"
                            className={`h-4 w-4 ${
                                loading ? 'animate-spin' : ''
                            }`}
                        />
                        Actualizar
                    </button>
                </div>
            </header>

            {errorCategorias ? (
                <div
                    role="status"
                    className="rounded-2xl border border-amber-900/70 bg-amber-950/30 p-4 text-sm text-amber-100"
                >
                    <div className="flex flex-wrap items-center gap-2">
                        <span>{errorCategorias}</span>
                        <button
                            type="button"
                            onClick={() => {
                                void recargarCategorias();
                            }}
                            className="font-semibold underline underline-offset-2 hover:text-white"
                        >
                            Reintentar
                        </button>
                    </div>
                </div>
            ) : null}

            {!cargandoCategorias && categoriasActivas.length === 0 ? (
                <div
                    role="status"
                    className="rounded-2xl border border-amber-900/70 bg-amber-950/30 p-4 text-sm text-amber-100"
                >
                    No hay categorías activas. Un administrador debe crear o
                    reactivar una en Inventario &gt; Categorías antes de dar de
                    alta repuestos.
                </div>
            ) : null}

            {error ? (
                <div
                    role="alert"
                    className="rounded-2xl border border-red-900/70 bg-red-950/30 p-4 text-sm text-red-100"
                >
                    <div className="flex items-start gap-3">
                        <AlertCircle
                            aria-hidden="true"
                            className="mt-0.5 h-5 w-5 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-3">
                            <p className="leading-relaxed">{error}</p>
                            <button
                                type="button"
                                onClick={() => {
                                    void cargarRepuestos({ append: false });
                                }}
                                disabled={loading || guardando}
                                aria-label="Reintentar carga de repuestos"
                                className="inline-flex items-center gap-2 rounded-lg border border-red-700 bg-red-900/40 px-3 py-2 text-xs font-semibold text-red-100 transition-colors hover:bg-red-900/70 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                <RefreshCw
                                    aria-hidden="true"
                                    className={`h-3.5 w-3.5 ${
                                        loading ? 'animate-spin' : ''
                                    }`}
                                />
                                Reintentar
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}

            <div className="grid gap-3 rounded-2xl border border-gray-800 bg-gray-900/60 p-4 sm:grid-cols-4">
                <label className="space-y-1.5 text-xs font-semibold uppercase tracking-wide text-gray-400">
                    Referencia
                    <span className="relative block">
                        <Search
                            aria-hidden="true"
                            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
                        />
                        <input
                            id="filtro-referencia"
                            name="referencia"
                            type="search"
                            value={filtros.referencia}
                            maxLength={64}
                            onChange={(event) =>
                                setFiltros((actual) => ({
                                    ...actual,
                                    referencia: event.target.value,
                                }))
                            }
                            aria-label="Filtrar por referencia"
                            placeholder="Prefijo de referencia…"
                            className="w-full rounded-lg border border-gray-700 bg-gray-950 py-2.5 pl-9 pr-3 text-sm font-normal normal-case text-white placeholder-gray-500 outline-none focus:border-red-500"
                        />
                    </span>
                </label>

                <label className="space-y-1.5 text-xs font-semibold uppercase tracking-wide text-gray-400">
                    Referencia Alternativa
                    <span className="relative block">
                        <input
                            id="filtro-referencia-alternativa"
                            name="referencia_alternativa"
                            type="search"
                            value={filtros.referencia_alternativa}
                            maxLength={64}
                            onChange={(event) =>
                                setFiltros((actual) => ({
                                    ...actual,
                                    referencia_alternativa: event.target.value,
                                }))
                            }
                            aria-label="Filtrar por referencia alternativa"
                            placeholder="Alternativa exacta…"
                            className="w-full rounded-lg border border-gray-700 bg-gray-950 py-2.5 pl-3 pr-10 text-sm font-normal normal-case text-white placeholder-gray-500 outline-none focus:border-red-500"
                        />
                        <button
                            type="button"
                            onClick={() =>
                                setEscaneo({ origen: 'filtro', indice: null })
                            }
                            aria-label="Escanear referencia alternativa"
                            title="Escanear QR o código de barras"
                            className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-gray-400 transition-colors hover:bg-gray-800 hover:text-red-300"
                        >
                            <Camera
                                aria-hidden="true"
                                className="h-4 w-4"
                            />
                        </button>
                    </span>
                </label>

                <SelectorCategoriaRepuesto
                    id="filtro-categoria"
                    name="categoria"
                    label="Categoría"
                    categorias={categorias}
                    value={filtros.categoria}
                    onChange={(valor) =>
                        setFiltros((actual) => ({
                            ...actual,
                            categoria: valor,
                        }))
                    }
                    incluirTodas
                    ariaLabel="Filtrar por categoría"
                />

                <label className="space-y-1.5 text-xs font-semibold uppercase tracking-wide text-gray-400">
                    Fabricante
                    <input
                        id="filtro-fabricante"
                        name="fabricante"
                        type="search"
                        value={filtros.fabricante}
                        maxLength={100}
                        onChange={(event) =>
                            setFiltros((actual) => ({
                                ...actual,
                                fabricante: event.target.value,
                            }))
                        }
                        aria-label="Filtrar por fabricante"
                        placeholder="Fabricante exacto…"
                        className="w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2.5 text-sm font-normal normal-case text-white placeholder-gray-500 outline-none focus:border-red-500"
                    />
                </label>
            </div>

            {loading && repuestos.length === 0 ? (
                <div
                    role="status"
                    className="flex items-center justify-center gap-3 rounded-2xl border border-gray-800 bg-gray-900/60 p-10 text-sm text-gray-300"
                >
                    <Loader2
                        aria-hidden="true"
                        className="h-5 w-5 animate-spin text-red-400"
                    />
                    Cargando repuestos…
                </div>
            ) : null}

            {!loading && !error && repuestos.length === 0 ? (
                <div className="rounded-2xl border border-gray-800 bg-gray-900/60 p-10 text-center">
                    {filtrosActivos ? (
                        <>
                            <p className="text-sm font-semibold text-gray-200">
                                No hay repuestos que coincidan con los filtros.
                            </p>
                            <p className="mt-2 text-xs text-gray-500">
                                Ajusta o limpia los filtros para ver otros
                                resultados.
                            </p>
                        </>
                    ) : (
                        <>
                            <p className="text-sm font-semibold text-gray-200">
                                No hay repuestos registrados.
                            </p>
                            <p className="mt-2 text-xs text-gray-500">
                                Los repuestos aprobados aparecerán aquí.
                            </p>
                        </>
                    )}
                </div>
            ) : null}

            {repuestos.length > 0 ? (
                <div className="overflow-x-auto rounded-2xl border border-gray-800 bg-gray-900/60 shadow-lg">
                    <div className="border-b border-gray-800 px-4 py-3 text-xs text-gray-400">
                        Mostrando{' '}
                        <span className="font-semibold text-white">
                            {repuestos.length}
                        </span>{' '}
                        de{' '}
                        <span className="font-semibold text-white">
                            {total > 0 ? total : repuestos.length}
                        </span>{' '}
                        repuestos.
                    </div>
                    <table className="w-full min-w-[1150px] text-left text-sm">
                        <thead className="border-b border-gray-800 text-xs uppercase tracking-wide text-gray-400">
                            <tr>
                                <th scope="col" className="px-4 py-3">
                                    Referencia
                                </th>
                                <th scope="col" className="px-4 py-3">
                                    Descripción
                                </th>
                                <th scope="col" className="px-4 py-3">
                                    Categoría
                                </th>
                                <th scope="col" className="px-4 py-3">
                                    Unidad
                                </th>
                                <th scope="col" className="px-4 py-3">
                                    Fabricante
                                </th>
                                <th
                                    scope="col"
                                    className="px-4 py-3 text-right"
                                >
                                    Stock
                                </th>
                                <th
                                    scope="col"
                                    className="px-4 py-3 text-right"
                                >
                                    Stock mínimo
                                </th>
                                <th scope="col" className="px-4 py-3">
                                    Ubicación
                                </th>
                                <th
                                    scope="col"
                                    className="px-4 py-3 text-right"
                                >
                                    Precio de compra
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-800">
                            {repuestos.map((repuesto) => {
                                const borrador =
                                    edicion !== null &&
                                    edicion.documento_id === repuesto.documento_id
                                        ? edicion.borrador
                                        : null;

                                return (
                                    <tr
                                        key={repuesto.documento_id}
                                        id={`doc-${repuesto.documento_id}`}
                                        className="align-top hover:bg-gray-900/80"
                                    >
                                        <td className="min-w-[150px] px-4 py-4">
                                            <p className="font-mono text-sm font-semibold text-white">
                                                {repuesto.referencia}
                                            </p>
                                            <p className="mt-1 text-xs text-gray-500">
                                                Sede: {repuesto.sede_nombre}
                                            </p>
                                            {borrador ? (
                                                <div className="mt-2 space-y-1.5">
                                                    {borrador.referencias_alternativas.map(
                                                        (alternativa, indice) => (
                                                            <div
                                                                key={`alternativa-${indice}`}
                                                                className="flex items-center gap-1"
                                                            >
                                                                <input
                                                                    type="text"
                                                                    value={alternativa}
                                                                    maxLength={64}
                                                                    onChange={(
                                                                        event
                                                                    ) =>
                                                                        actualizarAlternativas(
                                                                            (
                                                                                actuales
                                                                            ) =>
                                                                                actuales.map(
                                                                                    (
                                                                                        item,
                                                                                        posicion
                                                                                    ) =>
                                                                                        posicion ===
                                                                                        indice
                                                                                            ? event
                                                                                                  .target
                                                                                                  .value
                                                                                            : item
                                                                                )
                                                                        )
                                                                    }
                                                                    onBlur={() =>
                                                                        actualizarAlternativas(
                                                                            (
                                                                                actuales
                                                                            ) =>
                                                                                actuales.map(
                                                                                    (
                                                                                        item,
                                                                                        posicion
                                                                                    ) =>
                                                                                        posicion ===
                                                                                        indice
                                                                                            ? item.toUpperCase()
                                                                                            : item
                                                                                )
                                                                        )
                                                                    }
                                                                    aria-label={`Referencia alternativa ${indice + 1} de ${repuesto.referencia}`}
                                                                    className="w-full rounded border border-gray-700 bg-gray-950 px-2 py-1 font-mono text-[11px] uppercase text-white outline-none focus:border-red-500"
                                                                />
                                                                <button
                                                                    type="button"
                                                                    disabled={
                                                                        guardando
                                                                    }
                                                                    onClick={() =>
                                                                        setEscaneo(
                                                                            {
                                                                                origen: 'edicion',
                                                                                indice,
                                                                            }
                                                                        )
                                                                    }
                                                                    aria-label={`Escanear alternativa ${indice + 1} de ${repuesto.referencia}`}
                                                                    title="Escanear QR o código de barras"
                                                                    className="shrink-0 rounded border border-gray-700 px-1.5 py-1 text-gray-300 hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
                                                                >
                                                                    <Camera
                                                                        aria-hidden="true"
                                                                        className="h-3.5 w-3.5"
                                                                    />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        actualizarAlternativas(
                                                                            (
                                                                                actuales
                                                                            ) =>
                                                                                actuales.filter(
                                                                                    (
                                                                                        _,
                                                                                        posicion
                                                                                    ) =>
                                                                                        posicion !==
                                                                                        indice
                                                                                )
                                                                        )
                                                                    }
                                                                    aria-label={`Quitar alternativa ${indice + 1} de ${repuesto.referencia}`}
                                                                    className="shrink-0 rounded border border-gray-700 px-1.5 py-1 text-[10px] text-gray-300 hover:bg-gray-800"
                                                                >
                                                                    ×
                                                                </button>
                                                            </div>
                                                        )
                                                    )}
                                                    <div className="flex flex-wrap items-center gap-3">
                                                        <button
                                                            type="button"
                                                            disabled={
                                                                borrador
                                                                    .referencias_alternativas
                                                                    .length >= 50
                                                            }
                                                            onClick={() =>
                                                                actualizarAlternativas(
                                                                    (
                                                                        actuales
                                                                    ) => [
                                                                        ...actuales,
                                                                        '',
                                                                    ]
                                                                )
                                                            }
                                                            className="text-[11px] font-semibold text-red-300 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                                                        >
                                                            + Alternativa
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={
                                                                guardando
                                                            }
                                                            onClick={() =>
                                                                setEscaneo({
                                                                    origen: 'edicion',
                                                                    indice: null,
                                                                })
                                                            }
                                                            aria-label={`Escanear nueva alternativa de ${repuesto.referencia}`}
                                                            title="Escanear QR o código de barras"
                                                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-300 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                                                        >
                                                            <Camera
                                                                aria-hidden="true"
                                                                className="h-3.5 w-3.5"
                                                            />
                                                            Escanear
                                                        </button>
                                                    </div>
                                                    <p className="text-[10px] leading-relaxed text-gray-600">
                                                        Sin espacios · A-Z, 0-9,
                                                        ., _, - · máx. 64
                                                    </p>
                                                </div>
                                            ) : repuesto
                                                  .referencias_alternativas
                                                  .length > 0 ? (
                                                <p className="mt-1 text-[11px] text-amber-200/80">
                                                    Alternativas:{' '}
                                                    {repuesto.referencias_alternativas.join(
                                                        ', '
                                                    )}
                                                </p>
                                            ) : null}
                                            {borrador ? (
                                                <div className="mt-2 space-y-1.5">
                                                    {(borrador.imagenes_referencia ??
                                                        []).length > 0 ? (
                                                        <ul className="flex flex-wrap gap-1.5">
                                                            {(
                                                                borrador.imagenes_referencia ??
                                                                []
                                                            ).map(
                                                                (
                                                                    url,
                                                                    indice
                                                                ) => (
                                                                    <li
                                                                        key={`${url}-${indice}`}
                                                                        className="inline-flex items-center gap-1 rounded-full border border-sky-900/60 bg-sky-950/30 px-2 py-1 text-[10px] text-sky-100"
                                                                    >
                                                                        <span>
                                                                            Imagen{' '}
                                                                            {indice +
                                                                                1}
                                                                        </span>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                actualizarImagenesReferencia(
                                                                                    (
                                                                                        actuales
                                                                                    ) =>
                                                                                        actuales.filter(
                                                                                            (
                                                                                                _,
                                                                                                posicion
                                                                                            ) =>
                                                                                                posicion !==
                                                                                                indice
                                                                                        )
                                                                                )
                                                                            }
                                                                            disabled={
                                                                                guardando
                                                                            }
                                                                            aria-label={`Quitar imagen de referencia ${indice + 1} de ${repuesto.referencia}`}
                                                                            className="rounded px-1 text-[10px] text-gray-300 hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
                                                                        >
                                                                            ×
                                                                        </button>
                                                                    </li>
                                                                )
                                                            )}
                                                        </ul>
                                                    ) : (
                                                        <p className="text-[10px] text-gray-600">
                                                            Sin imágenes de
                                                            referencia.
                                                        </p>
                                                    )}
                                                    {esAdmin && puedeEditar ? (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setModalImagenesAbierto(
                                                                    true
                                                                )
                                                            }
                                                            disabled={
                                                                guardando
                                                            }
                                                            className="text-[11px] font-semibold text-sky-300 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                                                        >
                                                            {
                                                                'Añadir imagen de referencia'
                                                            }
                                                        </button>
                                                    ) : null}
                                                </div>
                                            ) : (
                                                contarImagenesReferencia(
                                                    repuesto
                                                )
                                            ) > 0 ? (
                                                <p className="mt-1 text-[11px] text-sky-200/80">
                                                    Imágenes de referencia:{' '}
                                                    {contarImagenesReferencia(
                                                        repuesto
                                                    )}
                                                </p>
                                            ) : null}
                                            <div className="mt-2">
                                                {renderAcciones(repuesto)}
                                            </div>
                                        </td>
                                        <td className="max-w-[240px] px-4 py-4 text-gray-300">
                                            {borrador ? (
                                                <input
                                                    type="text"
                                                    value={borrador.descripcion}
                                                    maxLength={500}
                                                    onChange={(event) =>
                                                        actualizarBorrador(
                                                            'descripcion',
                                                            event.target.value
                                                        )
                                                    }
                                                    aria-label={`Descripción de ${repuesto.referencia}`}
                                                    className="w-full rounded-lg border border-gray-700 bg-gray-950 px-2 py-1.5 text-sm text-white outline-none focus:border-red-500"
                                                />
                                            ) : (
                                                <p className="break-words">
                                                    {repuesto.descripcion ||
                                                        '—'}
                                                </p>
                                            )}
                                        </td>
                                        <td className="px-4 py-4 text-gray-300">
                                            {borrador ? (
                                                <SelectorCategoriaRepuesto
                                                    id={`categoria-${repuesto.documento_id}`}
                                                    categorias={
                                                        categoriasEdicion
                                                    }
                                                    value={borrador.categoria}
                                                    onChange={(valor) =>
                                                        actualizarBorrador(
                                                            'categoria',
                                                            valor
                                                        )
                                                    }
                                                    disabled={guardando}
                                                    compacto
                                                    ariaLabel={`Categoría de ${repuesto.referencia}`}
                                                />
                                            ) : (
                                                repuesto.categoria || '—'
                                            )}
                                        </td>
                                        <td className="px-4 py-4 text-gray-300">
                                            {borrador ? (
                                                <select
                                                    value={
                                                        borrador.unidad_medida
                                                    }
                                                    onChange={(event) =>
                                                        actualizarUnidadMedida(
                                                            event.target
                                                                .value as UnidadMedida
                                                        )
                                                    }
                                                    aria-label={`Unidad de medida de ${repuesto.referencia}`}
                                                    className="w-24 rounded-lg border border-gray-700 bg-gray-950 px-2 py-1.5 text-sm text-white outline-none focus:border-red-500"
                                                >
                                                    {UNIDADES_MEDIDA.map(
                                                        (unidad) => (
                                                            <option
                                                                key={unidad}
                                                                value={unidad}
                                                            >
                                                                {unidad ===
                                                                'litro'
                                                                    ? 'Litro'
                                                                    : 'Unidad'}
                                                            </option>
                                                        )
                                                    )}
                                                </select>
                                            ) : repuesto.unidad_medida ===
                                              'litro' ? (
                                                'Litro'
                                            ) : (
                                                'Unidad'
                                            )}
                                        </td>
                                        <td className="px-4 py-4 text-gray-300">
                                            {repuesto.fabricante || '—'}
                                        </td>
                                        <td className="px-4 py-4 text-right">
                                            {borrador ? (
                                                <input
                                                    type="number"
                                                    min={0}
                                                    step={1}
                                                    value={borrador.stock}
                                                    onChange={(event) =>
                                                        actualizarBorrador(
                                                            'stock',
                                                            event.target.value
                                                        )
                                                    }
                                                    aria-label={`Stock de ${repuesto.referencia}`}
                                                    className="w-24 rounded-lg border border-gray-700 bg-gray-950 px-2 py-1.5 text-right text-sm text-white outline-none focus:border-red-500"
                                                />
                                            ) : (
                                                <span className="font-semibold text-white">
                                                    {repuesto.stock}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-4 text-right">
                                            {borrador ? (
                                                <input
                                                    type="number"
                                                    min={0}
                                                    step={1}
                                                    value={
                                                        borrador.stock_minimo
                                                    }
                                                    onChange={(event) =>
                                                        actualizarBorrador(
                                                            'stock_minimo',
                                                            event.target.value
                                                        )
                                                    }
                                                    aria-label={`Stock mínimo de ${repuesto.referencia}`}
                                                    className="w-24 rounded-lg border border-gray-700 bg-gray-950 px-2 py-1.5 text-right text-sm text-white outline-none focus:border-red-500"
                                                />
                                            ) : (
                                                <span className="text-gray-200">
                                                    {repuesto.stock_minimo}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-4">
                                            {borrador ? (
                                                <input
                                                    type="text"
                                                    value={borrador.ubicacion}
                                                    onChange={(event) =>
                                                        actualizarBorrador(
                                                            'ubicacion',
                                                            event.target.value
                                                        )
                                                    }
                                                    aria-label={`Ubicación de ${repuesto.referencia}`}
                                                    placeholder="A-01-05"
                                                    className="w-28 rounded-lg border border-gray-700 bg-gray-950 px-2 py-1.5 font-mono text-xs text-white outline-none focus:border-red-500"
                                                />
                                            ) : (
                                                <span className="font-mono text-xs text-gray-300">
                                                    {repuesto.ubicacion || '—'}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-4 text-right">
                                            {borrador ? (
                                                <input
                                                    type="number"
                                                    min={0}
                                                    step="0.01"
                                                    value={borrador.precio}
                                                    onChange={(event) =>
                                                        actualizarBorrador(
                                                            'precio',
                                                            event.target.value
                                                        )
                                                    }
                                                    aria-label={`Precio de ${repuesto.referencia}`}
                                                    className="w-28 rounded-lg border border-gray-700 bg-gray-950 px-2 py-1.5 text-right text-sm text-white outline-none focus:border-red-500"
                                                />
                                            ) : (
                                                <span className="font-mono text-sm text-emerald-400">
                                                    {formatearPrecio(
                                                        repuesto.precio
                                                    )}
                                                </span>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>

                    {siguienteCursor ? (
                        <div className="flex justify-center border-t border-gray-800 p-4">
                            <button
                                type="button"
                                onClick={() => {
                                    void cargarRepuestos({
                                        append: true,
                                        cursor: siguienteCursor,
                                    });
                                }}
                                disabled={cargandoMas || loading}
                                aria-label="Cargar más repuestos"
                                className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-700 bg-gray-950 px-4 py-2.5 text-sm font-semibold text-gray-200 transition-colors hover:border-gray-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                {cargandoMas ? (
                                    <Loader2
                                        aria-hidden="true"
                                        className="h-4 w-4 animate-spin"
                                    />
                                ) : null}
                                {cargandoMas ? 'Cargando…' : 'Cargar más'}
                            </button>
                        </div>
                    ) : null}
                </div>
            ) : null}

            {edicion && esAdmin && puedeEditar ? (
                <ImagenesReferenciaModal
                    isOpen={modalImagenesAbierto}
                    documentoId={edicion.documento_id}
                    referencia={edicion.referencia}
                    imagenes={edicion.borrador.imagenes_referencia ?? []}
                    onClose={() => setModalImagenesAbierto(false)}
                    onAplicar={(imagenes) =>
                        actualizarImagenesReferencia(() => imagenes)
                    }
                />
            ) : null}

            {puedeCrear ? (
                <CrearRepuestoModal
                    isOpen={mostrarCrear}
                    categorias={categorias}
                    onClose={() => setMostrarCrear(false)}
                    onCreado={cargarRepuestos}
                />
            ) : null}

            {puedeEliminar ? (
                <EliminarRepuestoModal
                    isOpen={repuestoAEliminar !== null}
                    repuesto={repuestoAEliminar}
                    onClose={() => setRepuestoAEliminar(null)}
                    onEliminado={cargarRepuestos}
                />
            ) : null}

            {escaneo ? (
                <EscanerCodigo
                    isOpen
                    origen={escaneo.origen}
                    onClose={() => setEscaneo(null)}
                    onDetected={aplicarCodigoEscaneado}
                />
            ) : null}
        </div>
    );
}
