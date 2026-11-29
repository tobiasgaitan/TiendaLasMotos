/**
 * WEB-INV-052 — Selección pura de sugerencias de referencia.
 *
 * Solo las comparaciones que declararon coincidencia pueden mostrarse. El
 * orden es determinista y no se rellena con pares dudosos: si hay menos de tres
 * coincidencias, se muestran menos.
 */

import { rankearCandidatos, type CandidatoFuente } from '@/lib/inventario/matching';
import type {
    MatchingVisualPar,
    RepuestoCandidato,
} from '@/types/inventario';

export const SUGERENCIA_MAX_REFERENCIAS = 3;
export const SUGERENCIA_MAX_CANDIDATOS_MATCHING = 10;
export const SUGERENCIA_VENTANA_POR_CATEGORIA = 120;
export const SUGERENCIA_MAX_TERMINOS_BUSQUEDA = 4;
export const SUGERENCIA_VENTANA_POR_TERMINO = 120;
export const SUGERENCIA_CONFIANZA_MINIMA = 0.6;
export const SUGERENCIA_TIMEOUT_SERVIDOR_MS = 4_500;
export const SUGERENCIA_TIMEOUT_AUDITORIA_MS = 500;

export interface SugerenciaSeleccionada {
    par: MatchingVisualPar;
    candidato: RepuestoCandidato;
}

export interface CandidatoMatchingEntrada {
    fuente: CandidatoFuente;
    candidato: RepuestoCandidato;
    urlB: string;
    referenciaStoragePath: string;
}

/**
 * Rankea un conjunto acotado de candidatos con `rankearCandidatos` y completa
 * hasta `max` con el resto ordenado por referencia. El corte a `max` ocurre
 * SIEMPRE después del ranking, nunca antes.
 */
export function ordenarCandidatosParaMatching<T extends CandidatoMatchingEntrada>(
    entradas: readonly T[],
    terminos: readonly string[],
    max: number = SUGERENCIA_MAX_CANDIDATOS_MATCHING
): T[] {
    const solicitado = Number.isFinite(max)
        ? Math.floor(max)
        : SUGERENCIA_MAX_CANDIDATOS_MATCHING;
    const limite = Math.max(
        0,
        Math.min(SUGERENCIA_MAX_CANDIDATOS_MATCHING, solicitado)
    );
    if (limite === 0 || entradas.length === 0) return [];

    const porDocumento = new Map<string, T>();
    for (const entrada of entradas) {
        porDocumento.set(entrada.fuente.documento_id ?? '', entrada);
    }

    const rankeados = rankearCandidatos(
        entradas.map((entrada) => entrada.fuente),
        { etiquetas: terminos }
    );

    const ordenados: T[] = [];
    const vistos = new Set<string>();
    for (const rankeado of rankeados) {
        const entrada = porDocumento.get(rankeado.documento_id);
        if (!entrada || vistos.has(rankeado.documento_id)) continue;
        vistos.add(rankeado.documento_id);
        ordenados.push({
            ...entrada,
            candidato: rankeado,
        });
    }

    const resto = entradas
        .filter(
            (entrada) =>
                !vistos.has(entrada.fuente.documento_id ?? '')
        )
        .sort((a, b) =>
            a.fuente.referencia.localeCompare(b.fuente.referencia, 'es')
        );
    ordenados.push(...resto);

    return ordenados.slice(0, limite);
}

/**
 * Filtra `coincide=true` con confianza positiva, deduplica por documento y
 * ordena por confianza descendente. El desempate usa `referencia` y luego
 * `documento_id` para que el resultado sea estable entre ejecuciones.
 */
export function seleccionarSugerencias(
    pares: readonly SugerenciaSeleccionada[],
    max: number = SUGERENCIA_MAX_REFERENCIAS
): SugerenciaSeleccionada[] {
    const solicitado = Number.isFinite(max)
        ? Math.floor(max)
        : SUGERENCIA_MAX_REFERENCIAS;
    const limite = Math.max(
        0,
        Math.min(SUGERENCIA_MAX_REFERENCIAS, solicitado)
    );
    if (limite === 0) return [];

    const validos = pares.filter(
        ({ par }) =>
            par.estado === 'coincide' &&
            par.coincide === true &&
            Number.isFinite(par.confianza) &&
            par.confianza > 0 &&
            par.confianza <= 1
    );

    const ordenados = [...validos].sort((a, b) => {
        if (b.par.confianza !== a.par.confianza) {
            return b.par.confianza - a.par.confianza;
        }
        const porReferencia = a.par.referencia.localeCompare(
            b.par.referencia,
            'es'
        );
        if (porReferencia !== 0) return porReferencia;
        return a.par.documento_id.localeCompare(b.par.documento_id, 'en');
    });

    const resultado: SugerenciaSeleccionada[] = [];
    const vistos = new Set<string>();

    for (const sugerencia of ordenados) {
        const clave =
            sugerencia.par.documento_id || sugerencia.par.referencia;
        if (vistos.has(clave)) continue;
        vistos.add(clave);
        resultado.push(sugerencia);
        if (resultado.length >= limite) break;
    }

    return resultado;
}
