'use client';

import {
    AlertTriangle,
    CheckCircle2,
    Hash,
    Loader2,
    RefreshCw,
    Sparkles,
    Tag,
} from 'lucide-react';
import type {
    MatchingVisualResult,
    RepuestoCandidato,
    SugerenciaReferenciaMotivo,
    SugerenciaReferenciaResult,
    VisionConteoData,
    VisionConteoMotivo,
    VisionSugerencia,
    VisionUnidad,
} from '@/types/inventario';

interface GuiaMotivo {
    causa: string;
    accion: string;
    recuperable: boolean;
}

/**
 * Copy contextual por motivo normalizado. El tipo Record garantiza
 * exhaustividad: agregar un motivo nuevo rompe la compilación hasta
 * definir su guía.
 */
const GUIA_MOTIVO: Readonly<Record<VisionConteoMotivo, GuiaMotivo>> =
    Object.freeze({
        imagen_saturada: {
            causa: 'La imagen está saturada o sobreexpuesta.',
            accion: 'Toma otra foto evitando luz directa sobre el repuesto.',
            recuperable: true,
        },
        unidades_superpuestas: {
            causa: 'Hay varias unidades superpuestas que no se distinguen.',
            accion: 'Separa las unidades y toma otra foto.',
            recuperable: true,
        },
        iluminacion_deficiente: {
            causa: 'La iluminación de la foto es insuficiente.',
            accion: 'Toma otra foto con mejor iluminación.',
            recuperable: true,
        },
        angulo_no_adecuado: {
            causa: 'El ángulo de la foto no permite ver todas las unidades.',
            accion: 'Toma otra foto desde un ángulo más cenital.',
            recuperable: true,
        },
        imagen_borrosa: {
            causa: 'La imagen está borrosa.',
            accion: 'Toma otra foto enfocando mejor el repuesto.',
            recuperable: true,
        },
        objeto_no_visible: {
            causa: 'El repuesto principal no se ve con claridad.',
            accion: 'Asegúrate de que el repuesto sea visible en la foto.',
            recuperable: true,
        },
        confianza_baja: {
            causa: 'El modelo no pudo contar con confianza suficiente.',
            accion: 'Cuenta manualmente o toma otra foto más clara.',
            recuperable: true,
        },
        otro: {
            causa: 'El modelo no pudo contar las unidades con confianza suficiente.',
            accion: 'Cuenta manualmente.',
            recuperable: false,
        },
    });

const TEXTO_AUTOCOMPLETADO_DESHABILITADO =
    'El autocompletado está deshabilitado; cuenta manualmente.';

const MENSAJE_SUGERENCIA: Readonly<
    Record<SugerenciaReferenciaMotivo, string>
> = Object.freeze({
    categoria_baja_confianza:
        'No pudimos determinar la categoría con confianza suficiente. Elige la referencia manualmente o repite la foto.',
    sin_candidatos:
        'No encontramos candidatos en esta categoría. Elige la referencia manualmente.',
    sin_referencias:
        'No hay fichas con imagen de referencia en esta categoría. Elige la referencia manualmente.',
    no_configurado:
        'La sugerencia visual no está configurada. Elige la referencia manualmente.',
    timeout:
        'La comparación visual tardó demasiado. Elige la referencia manualmente o reintenta.',
    error:
        'No se pudieron sugerir referencias. Elige la referencia manualmente.',
});

function mensajeDeSugerencia(
    resultado: SugerenciaReferenciaResult
): string | null {
    if (typeof resultado.message === 'string' && resultado.message.trim()) {
        return resultado.message;
    }
    if (resultado.motivo) {
        return MENSAJE_SUGERENCIA[resultado.motivo];
    }
    if (!resultado.disponible) {
        return 'La sugerencia visual no está disponible. Elige la referencia manualmente.';
    }
    if (resultado.sugerencias.length === 0) {
        return 'Ninguna ficha candidata coincide con la foto. Elige la referencia manualmente.';
    }
    return null;
}

function obtenerGuiaMotivo(conteo: VisionConteoData): GuiaMotivo {
    if (conteo.saturada) {
        return GUIA_MOTIVO.imagen_saturada;
    }
    return GUIA_MOTIVO[conteo.motivo_no_conteo ?? 'otro'];
}

interface SugerenciasVisionProps {
    sugerencias: VisionSugerencia[];
    etiquetas: string[];
    unidades: VisionUnidad[];
    analizando: boolean;
    error: string | null;
    conteoMultimodal: VisionConteoData | null;
    analizandoMultimodal: boolean;
    errorMultimodal: string | null;
    onUsarCantidad: (cantidad: number) => void;
    onReintentar: () => void;
    onUsarCantidadMultimodal: (cantidad: number) => void;
    onReintentarMultimodal: () => void;
    matchingVisual?: MatchingVisualResult | null;
    analizandoMatching?: boolean;
    errorMatching?: string | null;
    puedeVerificarMatching?: boolean;
    onVerificarMatching?: () => void;
    sugerenciaReferencia?: SugerenciaReferenciaResult | null;
    analizandoSugerencia?: boolean;
    errorSugerencia?: string | null;
    seleccionDeshabilitada?: boolean;
    referenciaConfirmada?: string;
    onSeleccionarSugerencia?: (candidato: RepuestoCandidato) => void;
    onReintentarSugerencia?: () => void;
    onCambiarCategoriaSugerencia?: (categoria: string) => void;
}

export default function SugerenciasVision({
    sugerencias,
    etiquetas,
    unidades,
    analizando,
    error,
    conteoMultimodal,
    analizandoMultimodal,
    errorMultimodal,
    onUsarCantidad,
    onReintentar,
    onUsarCantidadMultimodal,
    onReintentarMultimodal,
    matchingVisual = null,
    analizandoMatching = false,
    errorMatching = null,
    puedeVerificarMatching = false,
    onVerificarMatching,
    sugerenciaReferencia = null,
    analizandoSugerencia = false,
    errorSugerencia = null,
    seleccionDeshabilitada = false,
    referenciaConfirmada = '',
    onSeleccionarSugerencia,
    onReintentarSugerencia,
    onCambiarCategoriaSugerencia,
}: SugerenciasVisionProps) {
    const cantidadMultimodal =
        conteoMultimodal === null
            ? null
            : conteoMultimodal.cantidad_sugerida_multimodal;
    const confidenceMultimodal =
        conteoMultimodal === null ? null : conteoMultimodal.confidence_multimodal;
    const puedeUsarMultimodal =
        conteoMultimodal !== null &&
        conteoMultimodal.puede_contar &&
        cantidadMultimodal !== null &&
        !analizandoMultimodal;
    const mostrarAlertaMultimodal =
        conteoMultimodal !== null &&
        (conteoMultimodal.saturada || !conteoMultimodal.puede_contar);
    const guiaMotivo =
        conteoMultimodal !== null && mostrarAlertaMultimodal
            ? obtenerGuiaMotivo(conteoMultimodal)
            : null;
    const mostrarPoliticaAutocompletado =
        guiaMotivo !== null &&
        !guiaMotivo.accion.toLowerCase().includes('cuenta manualmente');
    const justificacionMultimodal =
        conteoMultimodal === null
            ? null
            : conteoMultimodal.justificacion_multimodal;

    const mostrarSugerenciaProactiva =
        analizandoSugerencia ||
        errorSugerencia !== null ||
        sugerenciaReferencia !== null;
    const mensajeSugerencia =
        sugerenciaReferencia === null
            ? null
            : mensajeDeSugerencia(sugerenciaReferencia);
    const categoriaEfectivaSugerencia =
        sugerenciaReferencia === null
            ? ''
            : sugerenciaReferencia.categoria_override !== null
              ? sugerenciaReferencia.categoria_override
              : sugerenciaReferencia.categoria !== null
                ? sugerenciaReferencia.categoria
                : '';
    const categoriasDisponiblesSugerencia =
        sugerenciaReferencia === null
            ? []
            : sugerenciaReferencia.categorias_disponibles;
    const mostrarSelectorCategoria =
        Boolean(onCambiarCategoriaSugerencia) &&
        categoriasDisponiblesSugerencia.length > 0;
    const otrasCategoriasSugerencia =
        sugerenciaReferencia === null
            ? []
            : sugerenciaReferencia.categorias_consulta.filter(
                  (categoriaConsulta) =>
                      categoriaConsulta !== categoriaEfectivaSugerencia
              );
    const notaOtrasCategorias =
        otrasCategoriasSugerencia.length === 0
            ? ''
            : otrasCategoriasSugerencia.length === 1
              ? otrasCategoriasSugerencia[0]
              : `${otrasCategoriasSugerencia
                    .slice(0, -1)
                    .join(', ')} y ${
                    otrasCategoriasSugerencia[
                        otrasCategoriasSugerencia.length - 1
                    ]
                }`;
    const sugerenciasSinCoincidencia =
        sugerenciaReferencia !== null &&
        sugerenciaReferencia.disponible &&
        sugerenciaReferencia.sugerencias.length === 0;
    const motivoSugerencia =
        sugerenciaReferencia === null
            ? null
            : sugerenciaReferencia.motivo;
    const puedeReintentarSugerencia =
        Boolean(onReintentarSugerencia) &&
        !analizandoSugerencia &&
        !seleccionDeshabilitada &&
        (errorSugerencia !== null ||
            motivoSugerencia === 'timeout' ||
            motivoSugerencia === 'error' ||
            sugerenciasSinCoincidencia);

    return (
        <section className="rounded-2xl border border-gray-800 bg-gray-900/60 p-4 shadow-lg">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-gray-300">
                        <Sparkles
                            aria-hidden="true"
                            className="h-4 w-4 text-amber-400"
                        />
                        Sugerencias de Vision
                    </h2>
                    <p className="mt-1 text-xs text-gray-500">
                        Las unidades son una estimación para ayudarte a contar.
                        La referencia se elige del catálogo existente.
                    </p>
                </div>
                {error ? (
                    <button
                        type="button"
                        onClick={onReintentar}
                        disabled={analizando}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 px-3 py-2 text-xs font-semibold text-gray-200 transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <RefreshCw
                            aria-hidden="true"
                            className="h-4 w-4"
                        />
                        Reintentar
                    </button>
                ) : null}
            </div>

            {analizando ? (
                <div
                    role="status"
                    className="mt-4 flex items-center gap-3 rounded-xl border border-amber-900/50 bg-amber-950/20 px-3 py-3 text-sm text-amber-100"
                >
                    <Loader2
                        aria-hidden="true"
                        className="h-5 w-5 animate-spin"
                    />
                    Subiendo foto y analizando la imagen…
                </div>
            ) : null}

            {error ? (
                <p
                    role="alert"
                    className="mt-4 rounded-xl border border-amber-900/60 bg-amber-950/30 px-3 py-2 text-xs leading-relaxed text-amber-100"
                >
                    {error}
                </p>
            ) : null}

            {!analizando &&
            !error &&
            sugerencias.length === 0 &&
            unidades.length === 0 ? (
                <p className="mt-4 text-xs text-gray-500">
                    Aún no hay detecciones. Toma una foto nítida o selecciona
                    una referencia del catálogo manualmente.
                </p>
            ) : null}

            {unidades.length > 0 ? (
                <div className="mt-4 space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                        Unidades detectadas (estimación)
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {unidades.map((unidad, indice) => (
                            <button
                                key={`${unidad.etiqueta}-${indice}`}
                                type="button"
                                onClick={() => onUsarCantidad(unidad.cantidad)}
                                disabled={analizando}
                                className="inline-flex items-center gap-2 rounded-full border border-emerald-700/60 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-100 transition hover:border-emerald-400 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                                title="Usar esta cantidad detectada"
                            >
                                <Hash
                                    aria-hidden="true"
                                    className="h-3.5 w-3.5"
                                />
                                <span>
                                    {unidad.cantidad} × {unidad.etiqueta}
                                </span>
                                <span className="rounded-full bg-black/30 px-1.5 py-0.5 text-[10px] text-emerald-200">
                                    {Math.round(unidad.score * 100)}%
                                </span>
                            </button>
                        ))}
                    </div>
                    <p className="text-[11px] leading-relaxed text-gray-600">
                        La cantidad detectada no se guarda automáticamente:
                        debes confirmarla en el campo Cantidad contada.
                    </p>
                </div>
            ) : null}

            {sugerencias.length > 0 ? (
                <div className="mt-4 space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                        Etiquetas detectadas
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {sugerencias.map((sugerencia, indice) => (
                            <span
                                key={`${sugerencia.etiqueta}-${indice}`}
                                className="inline-flex items-center gap-2 rounded-full border border-amber-700/60 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-100"
                            >
                                <Tag aria-hidden="true" className="h-3.5 w-3.5" />
                                <span>{sugerencia.etiqueta}</span>
                                <span className="rounded-full bg-black/30 px-1.5 py-0.5 text-[10px] text-amber-200">
                                    {Math.round(sugerencia.score * 100)}%
                                </span>
                            </span>
                        ))}
                    </div>
                </div>
            ) : null}

            {etiquetas.length > 0 ? (
                <div className="mt-4 border-t border-gray-800 pt-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                        Etiquetas para el matching
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                        {etiquetas.map((etiqueta, indice) => (
                            <span
                                key={`${etiqueta}-${indice}`}
                                className="rounded-full border border-gray-700 bg-gray-950/70 px-2 py-1 text-[11px] text-gray-300"
                            >
                                {etiqueta}
                            </span>
                        ))}
                    </div>
                </div>
            ) : null}

            {mostrarSugerenciaProactiva ? (
                <div className="mt-4 border-t border-gray-800 pt-4">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-300">
                                <Sparkles
                                    aria-hidden="true"
                                    className="h-4 w-4 text-amber-400"
                                />
                                Referencias sugeridas por foto
                            </h3>
                            <p className="mt-1 text-xs text-gray-500">
                                Comparamos tu foto con las fichas de la
                                categoría detectada. La decisión sigue siendo
                                tuya.
                            </p>
                        </div>
                        {puedeReintentarSugerencia ? (
                            <button
                                type="button"
                                onClick={onReintentarSugerencia}
                                disabled={analizandoSugerencia}
                                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-700 px-3 py-2 text-xs font-semibold text-gray-200 transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                <RefreshCw
                                    aria-hidden="true"
                                    className="h-4 w-4"
                                />
                                Reintentar
                            </button>
                        ) : null}
                    </div>

                    {analizandoSugerencia ? (
                        <div
                            role="status"
                            className="mt-3 flex items-center gap-2 rounded-xl border border-amber-900/50 bg-amber-950/20 px-3 py-2 text-xs text-amber-100"
                        >
                            <Loader2
                                aria-hidden="true"
                                className="h-4 w-4 animate-spin"
                            />
                            Buscando coincidencias en el catálogo…
                        </div>
                    ) : null}

                    {errorSugerencia ? (
                        <p
                            role="alert"
                            className="mt-3 rounded-xl border border-amber-900/60 bg-amber-950/30 px-3 py-2 text-xs leading-relaxed text-amber-100"
                        >
                            {errorSugerencia}
                        </p>
                    ) : null}

                    {sugerenciaReferencia !== null &&
                    mostrarSelectorCategoria ? (
                        <div className="mt-3 rounded-lg border border-gray-800 bg-gray-950/50 p-3">
                            <label
                                htmlFor="categoria-sugerencia"
                                className="block text-[11px] font-semibold uppercase tracking-wide text-gray-400"
                            >
                                Corregir categoría
                            </label>
                            <select
                                id="categoria-sugerencia"
                                value={categoriaEfectivaSugerencia}
                                disabled={
                                    analizandoSugerencia ||
                                    seleccionDeshabilitada
                                }
                                onChange={(event) => {
                                    const valor = event.target.value;
                                    if (
                                        valor &&
                                        onCambiarCategoriaSugerencia
                                    ) {
                                        onCambiarCategoriaSugerencia(valor);
                                    }
                                }}
                                className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-white outline-none focus:border-amber-500 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                <option value="">
                                    Selecciona una categoría…
                                </option>
                                {categoriasDisponiblesSugerencia.map(
                                    (categoria) => (
                                        <option
                                            key={categoria}
                                            value={categoria}
                                        >
                                            {categoria}
                                        </option>
                                    )
                                )}
                            </select>
                            <p className="mt-1 text-[11px] leading-relaxed text-gray-500">
                                Si la IA no acertó, cambia la categoría y
                                volvemos a buscar.
                            </p>
                            {sugerenciaReferencia.categoria_override !==
                            null ? (
                                <p className="mt-1 text-[11px] text-amber-200">
                                    Usando categoría corregida:{' '}
                                    {sugerenciaReferencia.categoria_override}.
                                </p>
                            ) : null}
                        </div>
                    ) : null}

                    {sugerenciaReferencia !== null &&
                    !analizandoSugerencia ? (
                        <div
                            aria-live="polite"
                            className="mt-3 space-y-3 rounded-xl border border-amber-900/40 bg-amber-950/10 p-3"
                        >
                            {sugerenciaReferencia.categoria !== null ? (
                                <div className="space-y-1">
                                    <p className="text-xs font-semibold text-amber-100">
                                        Categoría detectada:{' '}
                                        {sugerenciaReferencia.categoria} ·{' '}
                                        {Math.round(
                                            sugerenciaReferencia.categoria_confianza *
                                                100
                                        )}
                                        %
                                    </p>
                                    {otrasCategoriasSugerencia.length > 0 ? (
                                        <p className="text-[11px] leading-relaxed text-gray-400">
                                            También se buscó en{' '}
                                            {notaOtrasCategorias}.
                                        </p>
                                    ) : null}
                                    {sugerenciaReferencia
                                        .categoria_evidencia.length > 0 ? (
                                        <details className="rounded-lg border border-gray-800 bg-gray-950/40 px-3 py-2">
                                            <summary className="cursor-pointer text-[11px] font-semibold text-gray-300">
                                                Ver etiquetas que aportaron
                                            </summary>
                                            <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
                                                {sugerenciaReferencia.categoria_evidencia.join(
                                                    ', '
                                                )}
                                            </p>
                                        </details>
                                    ) : null}
                                </div>
                            ) : null}

                            {mensajeSugerencia ? (
                                <p
                                    role="status"
                                    className="rounded-lg border border-amber-900/50 bg-amber-950/20 px-3 py-2 text-xs leading-relaxed text-amber-100"
                                >
                                    {mensajeSugerencia}
                                </p>
                            ) : null}

                            {sugerenciaReferencia.sugerencias.length > 0 ? (
                                <ul className="space-y-2">
                                    {sugerenciaReferencia.sugerencias.map(
                                        (sugerencia) => {
                                            const esSeleccionada =
                                                referenciaConfirmada ===
                                                sugerencia.par.referencia;
                                            return (
                                                <li
                                                    key={
                                                        sugerencia.par
                                                            .documento_id
                                                    }
                                                    className="rounded-lg border border-gray-800 bg-gray-950/60 p-3"
                                                >
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="min-w-0">
                                                            <p className="font-mono text-sm font-semibold text-white">
                                                                {
                                                                    sugerencia
                                                                        .par
                                                                        .referencia
                                                                }
                                                            </p>
                                                            <p className="mt-1 text-xs leading-relaxed text-gray-300">
                                                                {
                                                                    sugerencia
                                                                        .candidato
                                                                        .descripcion
                                                                }
                                                            </p>
                                                            {sugerencia
                                                                .candidato
                                                                .fabricante ? (
                                                                <p className="mt-0.5 text-[11px] text-gray-500">
                                                                    {
                                                                        sugerencia
                                                                            .candidato
                                                                            .fabricante
                                                                    }
                                                                </p>
                                                            ) : null}
                                                            <p className="mt-1 text-[11px] text-gray-400">
                                                                Categoría:{' '}
                                                                {
                                                                    sugerencia
                                                                        .candidato
                                                                        .categoria
                                                                }
                                                            </p>
                                                        </div>
                                                        <span className="shrink-0 rounded-full bg-black/30 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                                                            {Math.round(
                                                                sugerencia.par
                                                                    .confianza *
                                                                    100
                                                            )}
                                                            %
                                                        </span>
                                                    </div>

                                                    {sugerencia.par
                                                        .confianza < 0.6 ? (
                                                        <p className="mt-2 text-[11px] leading-relaxed text-amber-200">
                                                            Confianza baja:
                                                            verifica la
                                                            referencia
                                                            manualmente antes
                                                            de guardar.
                                                        </p>
                                                    ) : null}

                                                    {sugerencia.par
                                                        .justificacion ? (
                                                        <details className="mt-2 rounded-lg border border-gray-800 bg-gray-950/40 px-3 py-2">
                                                            <summary className="cursor-pointer text-[11px] font-semibold text-gray-300">
                                                                Ver
                                                                justificación
                                                            </summary>
                                                            <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
                                                                {
                                                                    sugerencia
                                                                        .par
                                                                        .justificacion
                                                                }
                                                            </p>
                                                        </details>
                                                    ) : null}

                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            if (
                                                                onSeleccionarSugerencia
                                                            ) {
                                                                onSeleccionarSugerencia(
                                                                    sugerencia.candidato
                                                                );
                                                            }
                                                        }}
                                                        disabled={
                                                            seleccionDeshabilitada ||
                                                            !onSeleccionarSugerencia
                                                        }
                                                        aria-pressed={
                                                            esSeleccionada
                                                        }
                                                        className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-700/70 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                                                    >
                                                        <CheckCircle2
                                                            aria-hidden="true"
                                                            className="h-4 w-4"
                                                        />
                                                        {esSeleccionada
                                                            ? 'Seleccionada'
                                                            : 'Seleccionar'}
                                                    </button>
                                                </li>
                                            );
                                        }
                                    )}
                                </ul>
                            ) : null}

                            <p className="text-[11px] leading-relaxed text-gray-500">
                                Sugerencia no vinculante. La selección de la
                                referencia sigue siendo tuya.
                            </p>
                        </div>
                    ) : null}
                </div>
            ) : null}

            <div className="mt-4 border-t border-gray-800 pt-4">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-sky-300">
                            <Sparkles
                                aria-hidden="true"
                                className="h-4 w-4 text-sky-400"
                            />
                            Conteo multimodal (IA)
                        </h3>
                        <p className="mt-1 text-xs text-gray-500">
                            Sugerencia automática de unidades. No reemplaza tu
                            conteo.
                        </p>
                    </div>
                    {errorMultimodal ? (
                        <button
                            type="button"
                            onClick={onReintentarMultimodal}
                            disabled={analizandoMultimodal}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 px-3 py-2 text-xs font-semibold text-gray-200 transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <RefreshCw
                                aria-hidden="true"
                                className="h-4 w-4"
                            />
                            Reintentar
                        </button>
                    ) : null}
                </div>

                {analizandoMultimodal ? (
                    <div
                        role="status"
                        className="mt-3 flex items-center gap-3 rounded-xl border border-sky-900/50 bg-sky-950/20 px-3 py-3 text-sm text-sky-100"
                    >
                        <Loader2
                            aria-hidden="true"
                            className="h-5 w-5 animate-spin"
                        />
                        Analizando unidades con IA…
                    </div>
                ) : null}

                {errorMultimodal ? (
                    <p
                        role="alert"
                        className="mt-3 rounded-xl border border-amber-900/60 bg-amber-950/30 px-3 py-2 text-xs leading-relaxed text-amber-100"
                    >
                        {errorMultimodal}
                    </p>
                ) : null}

                {conteoMultimodal !== null && !analizandoMultimodal ? (
                    <div
                        aria-live="polite"
                        className="mt-3 space-y-3 rounded-xl border border-sky-900/40 bg-sky-950/10 p-3"
                    >
                        {mostrarAlertaMultimodal && guiaMotivo !== null ? (
                            <div
                                role="alert"
                                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                                    conteoMultimodal.saturada
                                        ? 'border-red-900/60 bg-red-950/30 text-red-100'
                                        : 'border-amber-900/60 bg-amber-950/30 text-amber-100'
                                }`}
                            >
                                <AlertTriangle
                                    aria-hidden="true"
                                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                                        conteoMultimodal.saturada
                                            ? 'text-red-400'
                                            : 'text-amber-400'
                                    }`}
                                />
                                <div className="space-y-1">
                                    <p className="font-semibold">
                                        {guiaMotivo.causa}
                                    </p>
                                    <p>{guiaMotivo.accion}</p>
                                    {mostrarPoliticaAutocompletado ? (
                                        <p className="text-[11px] opacity-80">
                                            {
                                                TEXTO_AUTOCOMPLETADO_DESHABILITADO
                                            }
                                        </p>
                                    ) : null}
                                    {guiaMotivo.recuperable ? (
                                        <p className="text-[11px] opacity-80">
                                            Puedes usar «Repetir foto» en el
                                            paso 1.
                                        </p>
                                    ) : null}
                                </div>
                            </div>
                        ) : null}

                        {cantidadMultimodal !== null ? (
                            <div>
                                <p className="text-2xl font-bold text-white">
                                    {cantidadMultimodal} unidades{' '}
                                    <span className="text-sm font-medium text-gray-400">
                                        (estimación)
                                    </span>
                                </p>
                                {confidenceMultimodal !== null ? (
                                    <p className="mt-1 text-xs font-semibold text-sky-200">
                                        Confianza del modelo:{' '}
                                        {Math.round(
                                            confidenceMultimodal * 100
                                        )}
                                        %
                                    </p>
                                ) : null}
                            </div>
                        ) : null}

                        {mostrarAlertaMultimodal &&
                        justificacionMultimodal ? (
                            <details className="rounded-lg border border-gray-800 bg-gray-950/40 px-3 py-2">
                                <summary className="cursor-pointer text-xs font-semibold text-gray-300">
                                    Ver detalle del modelo
                                </summary>
                                <p className="mt-2 text-xs leading-relaxed text-gray-400">
                                    {justificacionMultimodal}
                                </p>
                            </details>
                        ) : null}

                        {!mostrarAlertaMultimodal &&
                        justificacionMultimodal ? (
                            <p className="text-xs leading-relaxed text-gray-300">
                                {justificacionMultimodal}
                            </p>
                        ) : null}

                        <button
                            type="button"
                            onClick={() => {
                                if (cantidadMultimodal !== null) {
                                    onUsarCantidadMultimodal(
                                        cantidadMultimodal
                                    );
                                }
                            }}
                            disabled={!puedeUsarMultimodal}
                            className="inline-flex items-center gap-2 rounded-lg border border-sky-700/70 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-100 transition hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <Hash aria-hidden="true" className="h-4 w-4" />
                            Usar cantidad sugerida
                        </button>
                        <p className="text-[11px] leading-relaxed text-gray-500">
                            Es una estimación. Verifica y ajusta el valor antes
                            de guardar.
                        </p>
                    </div>
                ) : null}
            </div>

            {onVerificarMatching ? (
                <div className="mt-4 border-t border-gray-800 pt-4">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-300">
                                <Tag
                                    aria-hidden="true"
                                    className="h-4 w-4 text-emerald-400"
                                />
                                Coincidencia visual (IA)
                            </h3>
                            <p className="mt-1 text-xs text-gray-500">
                                Compara tu foto con las imágenes de referencia
                                de las fichas candidatas. Es una ayuda, no una
                                decisión.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={onVerificarMatching}
                            disabled={
                                !puedeVerificarMatching || analizandoMatching
                            }
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-800/70 bg-emerald-950/30 px-3 py-2 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-900/40 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <RefreshCw
                                aria-hidden="true"
                                className={`h-4 w-4 ${
                                    analizandoMatching ? 'animate-spin' : ''
                                }`}
                            />
                            Verificar coincidencia visual
                        </button>
                    </div>

                    {analizandoMatching ? (
                        <div
                            role="status"
                            className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-900/50 bg-emerald-950/20 px-3 py-2 text-xs text-emerald-100"
                        >
                            <Loader2
                                aria-hidden="true"
                                className="h-4 w-4 animate-spin"
                            />
                            Comparando con las fichas candidatas…
                        </div>
                    ) : null}

                    {errorMatching ? (
                        <p
                            role="status"
                            className="mt-3 rounded-xl border border-gray-800 bg-gray-950/40 px-3 py-2 text-xs leading-relaxed text-gray-400"
                        >
                            {errorMatching}
                        </p>
                    ) : null}

                    {matchingVisual !== null && !analizandoMatching ? (
                        <div
                            aria-live="polite"
                            className="mt-3 space-y-2 rounded-xl border border-emerald-900/40 bg-emerald-950/10 p-3"
                        >
                            {matchingVisual.mejor !== null ? (
                                <div>
                                    <p className="text-sm font-semibold text-white">
                                        La IA sugiere{' '}
                                        {matchingVisual.mejor.referencia} (
                                        {Math.round(
                                            matchingVisual.mejor.confianza * 100
                                        )}
                                        %)
                                    </p>
                                    {matchingVisual.mejor.confianza < 0.6 ? (
                                        <p className="mt-1 text-xs leading-relaxed text-amber-200">
                                            Confianza baja: verifica la
                                            referencia manualmente antes de
                                            guardar.
                                        </p>
                                    ) : null}
                                    {matchingVisual.mejor.justificacion ? (
                                        <p className="mt-1 text-xs leading-relaxed text-gray-400">
                                            {matchingVisual.mejor.justificacion}
                                        </p>
                                    ) : null}
                                </div>
                            ) : (
                                <p className="text-xs leading-relaxed text-amber-100">
                                    Ninguna de las fichas candidatas coincide
                                    con la foto. Elige la referencia
                                    manualmente.
                                </p>
                            )}

                            {matchingVisual.pares.length > 0 ? (
                                <ul className="space-y-1 border-t border-emerald-900/40 pt-2">
                                    {matchingVisual.pares.map((par) => (
                                        <li
                                            key={par.documento_id}
                                            className="flex items-center justify-between gap-2 text-[11px] text-gray-400"
                                        >
                                            <span className="font-mono">
                                                {par.referencia}
                                            </span>
                                            <span>
                                                {par.estado === 'coincide'
                                                    ? `Coincide ${Math.round(
                                                          par.confianza * 100
                                                      )}%`
                                                    : par.estado ===
                                                        'no_coincide'
                                                      ? 'No coincide'
                                                      : par.estado ===
                                                          'sin_referencia'
                                                        ? 'Sin imagen de referencia'
                                                        : par.estado ===
                                                            'timeout'
                                                          ? 'Timeout'
                                                          : 'Error'}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            ) : null}

                            <p className="text-[11px] leading-relaxed text-gray-500">
                                Sugerencia no vinculante. La selección de la
                                referencia sigue siendo tuya.
                            </p>
                        </div>
                    ) : null}
                </div>
            ) : null}
        </section>
    );
}
