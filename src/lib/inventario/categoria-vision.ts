/**
 * WEB-INV-052 — Resolución determinista de categoría canónica a partir de las
 * etiquetas de Google Vision que ya calcula `analizarImagenRepuesto`.
 *
 * - Sin Firestore, sin React y sin llamadas de red.
 * - El mapeo vive en `categoria-vision.json` (versionado y testeable).
 * - `LOS ORIGINALES` y `GENERICOS` nunca son categoría primaria: se alcanzan
 *   solo como familia de `REPUESTOS`.
 */

import definicionJson from './categoria-vision.json';
import { NOMBRES_CANONICOS_V1 } from './categorias-canonicas';

export interface ReglaCategoriaVision {
    categoria: string;
    peso: number;
    terminos: string[];
}

export interface DefinicionCategoriaVision {
    version: number;
    umbral_confianza: number;
    denominador_confianza: number;
    penalizacion_ambiguedad: number;
    familias: Record<string, string[]>;
    etiquetas: Record<string, ReglaCategoriaVision[]>;
}

export interface CategoriaVisionResuelta {
    categoria: string | null;
    confianza: number;
    evidencia: string[];
    terminos: string[];
    categorias_consulta: string[];
    version: number;
}

const DEFINICION = definicionJson as DefinicionCategoriaVision;

export const CATEGORIA_VISION_VERSION = DEFINICION.version;

const CATEGORIAS_CANONICAS = new Set<string>(NOMBRES_CANONICOS_V1);

const CATEGORIAS_PRIMARIAS = Object.freeze(
    Object.keys(DEFINICION.familias).filter((categoria) =>
        CATEGORIAS_CANONICAS.has(categoria)
    )
);

const ORDEN_PRIMARIAS = new Map<string, number>(
    CATEGORIAS_PRIMARIAS.map((categoria, indice) => [categoria, indice])
);

const REGLAS_POR_ETIQUETA = new Map<string, readonly ReglaCategoriaVision[]>();

for (const [etiqueta, reglas] of Object.entries(DEFINICION.etiquetas)) {
    const normalizada = normalizarEtiquetaVision(etiqueta);
    if (!normalizada || REGLAS_POR_ETIQUETA.has(normalizada)) continue;
    REGLAS_POR_ETIQUETA.set(normalizada, reglas);
}

function esCategoriaPrimaria(categoria: string): boolean {
    return ORDEN_PRIMARIAS.has(categoria);
}

function numeroPositivo(value: unknown, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) && value > 0
        ? value
        : fallback;
}

const DENOMINADOR = numeroPositivo(DEFINICION.denominador_confianza, 3);
const PENALIZACION = (() => {
    const valor = DEFINICION.penalizacion_ambiguedad;
    if (typeof valor !== 'number' || !Number.isFinite(valor)) return 0.5;
    return Math.min(1, Math.max(0, valor));
})();

/**
 * Normaliza una etiqueta para compararla con el JSON: minúsculas, sin acentos,
 * separadores colapsados a un espacio y extremos recortados.
 */
export function normalizarEtiquetaVision(valor: string): string {
    return valor
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .replace(/\s+/g, ' ');
}

function tokensEtiqueta(normalizada: string): string[] {
    return normalizada.split(' ').filter((token) => token.length > 1);
}

function agregarUnico(destino: string[], vistos: Set<string>, valor: string): void {
    const limpio = valor.trim();
    if (!limpio) return;
    const clave = normalizarEtiquetaVision(limpio);
    if (!clave || vistos.has(clave)) return;
    vistos.add(clave);
    destino.push(limpio);
}

function familiaDe(categoria: string): string[] {
    if (!CATEGORIAS_CANONICAS.has(categoria)) return [];
    const familia = DEFINICION.familias[categoria];
    if (!Array.isArray(familia) || familia.length === 0) return [categoria];

    const resultado: string[] = [];
    const vistos = new Set<string>();
    for (const nombre of familia) {
        if (typeof nombre !== 'string') continue;
        const limpio = nombre.trim();
        if (!CATEGORIAS_CANONICAS.has(limpio) || vistos.has(limpio)) continue;
        vistos.add(limpio);
        resultado.push(limpio);
    }
    if (resultado.length === 0) return [categoria];
    if (!resultado.includes(categoria)) resultado.unshift(categoria);
    return resultado;
}

/**
 * Devuelve la familia de consulta de una categoría canónica:
 * - REPUESTOS → REPUESTOS + LOS ORIGINALES + GENERICOS.
 * - Las demás → solo su propia categoría.
 * - Categoría no canónica → [] (fail-closed).
 */
export function categoriasConsultaDe(categoria: string): string[] {
    return familiaDe(categoria);
}

/**
 * Resuelve la categoría canónica con mayor puntaje. La confianza se normaliza
 * contra `denominador_confianza`; si la segunda categoría empata o casi empata
 * (≥80% del mejor puntaje) se aplica la penalización por ambigüedad.
 */
export function resolverCategoriaDesdeEtiquetas(
    etiquetas: readonly string[]
): CategoriaVisionResuelta {
    const puntajes = new Map<string, number>();
    const terminosPorCategoria = new Map<string, string[]>();
    const evidenciaPorCategoria = new Map<string, string[]>();
    const etiquetasVistas = new Set<string>();
    const etiquetasOriginales: string[] = [];

    for (const etiqueta of etiquetas) {
        if (typeof etiqueta !== 'string') continue;
        const normalizada = normalizarEtiquetaVision(etiqueta);
        if (!normalizada || etiquetasVistas.has(normalizada)) continue;
        etiquetasVistas.add(normalizada);
        agregarUnico(etiquetasOriginales, new Set<string>(), etiqueta);

        const exactas = REGLAS_POR_ETIQUETA.get(normalizada);
        const reglas: ReglaCategoriaVision[] = [];
        if (exactas) {
            reglas.push(...exactas);
        } else {
            const vistasRegla = new Set<ReglaCategoriaVision>();
            for (const token of tokensEtiqueta(normalizada)) {
                const porToken = REGLAS_POR_ETIQUETA.get(token);
                if (!porToken) continue;
                for (const regla of porToken) {
                    if (vistasRegla.has(regla)) continue;
                    vistasRegla.add(regla);
                    reglas.push(regla);
                }
            }
        }

        for (const regla of reglas) {
            if (!esCategoriaPrimaria(regla.categoria)) continue;
            const peso = numeroPositivo(regla.peso, 1);
            puntajes.set(
                regla.categoria,
                (puntajes.get(regla.categoria) ?? 0) + peso
            );

            const terminos = terminosPorCategoria.get(regla.categoria) ?? [];
            const vistosTerminos = new Set(terminos.map(normalizarEtiquetaVision));
            for (const termino of regla.terminos ?? []) {
                if (typeof termino !== 'string') continue;
                agregarUnico(terminos, vistosTerminos, termino);
            }
            terminosPorCategoria.set(regla.categoria, terminos);

            const evidencia = evidenciaPorCategoria.get(regla.categoria) ?? [];
            if (!evidencia.includes(etiqueta.trim())) {
                evidencia.push(etiqueta.trim());
            }
            evidenciaPorCategoria.set(regla.categoria, evidencia);
        }
    }

    let mejor: string | null = null;
    let mejorPuntaje = 0;
    let segundoPuntaje = 0;

    for (const categoria of CATEGORIAS_PRIMARIAS) {
        const puntaje = puntajes.get(categoria) ?? 0;
        if (puntaje > mejorPuntaje) {
            segundoPuntaje = mejorPuntaje;
            mejor = categoria;
            mejorPuntaje = puntaje;
        } else if (puntaje > 0 && puntaje > segundoPuntaje) {
            segundoPuntaje = puntaje;
        }
    }

    if (mejor === null || mejorPuntaje <= 0) {
        return {
            categoria: null,
            confianza: 0,
            evidencia: [],
            terminos: [],
            categorias_consulta: [],
            version: DEFINICION.version,
        };
    }

    let confianza = Math.min(1, mejorPuntaje / DENOMINADOR);
    if (segundoPuntaje > 0 && segundoPuntaje / mejorPuntaje >= 0.8) {
        confianza *= PENALIZACION;
    }
    confianza = Number(confianza.toFixed(3));

    const terminos: string[] = [];
    const vistosTerminos = new Set<string>();
    for (const termino of terminosPorCategoria.get(mejor) ?? []) {
        agregarUnico(terminos, vistosTerminos, termino);
        if (terminos.length >= 10) break;
    }
    for (const etiqueta of etiquetasOriginales) {
        if (terminos.length >= 10) break;
        agregarUnico(terminos, vistosTerminos, etiqueta);
    }

    return {
        categoria: mejor,
        confianza,
        evidencia: (evidenciaPorCategoria.get(mejor) ?? []).slice(0, 5),
        terminos,
        categorias_consulta: familiaDe(mejor),
        version: DEFINICION.version,
    };
}
