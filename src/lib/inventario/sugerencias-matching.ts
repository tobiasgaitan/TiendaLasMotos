/**
 * WEB-INV-052 — Selección pura de sugerencias de referencia.
 *
 * Solo las comparaciones que declararon coincidencia pueden mostrarse. El
 * orden es determinista y no se rellena con pares dudosos: si hay menos de tres
 * coincidencias, se muestran menos.
 */

import type {
    MatchingVisualPar,
    RepuestoCandidato,
} from '@/types/inventario';

export const SUGERENCIA_MAX_REFERENCIAS = 3;
export const SUGERENCIA_MAX_CANDIDATOS_MATCHING = 10;
export const SUGERENCIA_VENTANA_POR_CATEGORIA = 120;
export const SUGERENCIA_CONFIANZA_MINIMA = 0.6;
export const SUGERENCIA_TIMEOUT_SERVIDOR_MS = 4_500;
export const SUGERENCIA_TIMEOUT_AUDITORIA_MS = 500;

export interface SugerenciaSeleccionada {
    par: MatchingVisualPar;
    candidato: RepuestoCandidato;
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
