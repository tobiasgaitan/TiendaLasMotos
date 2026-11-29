'use server';

/**
 * WEB-INV-052 — Sugerencia proactiva de referencias por foto.
 *
 * Faraday Cage:
 * 1. `validarActor`.
 * 2. `requireActorInventario` (verifyIdToken).
 * 3. `requirePermiso(fotos_inventario, create)` con scope del asesor.
 * 4. `requirePermiso(inventario_repuestos, read)`.
 * 5. Rol estrictamente `asesor`.
 * 6. Zod del input.
 * 7. URL de foto HTTPS, host de Storage y prefijo del asesor.
 * 8. Admin SDK para catálogo y auditoría.
 *
 * La categoría se resuelve en el servidor a partir de las etiquetas. El cliente
 * nunca la envía. La acción no escribe en colecciones transaccionales y nunca
 * setea `referencia_confirmada`.
 */

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getDb } from '@/lib/firebase-admin';
import { requirePermiso } from '@/lib/auth/require-permiso';
import {
    requireActorInventario,
    validarActor,
} from '@/lib/actions/inventario-actor';
import { validarUrlImagenInventario } from '@/lib/actions/inventario-storage';
import { resolverCategoriaDesdeEtiquetas } from '@/lib/inventario/categoria-vision';
import {
    rankearCandidatos,
    type CandidatoFuente,
} from '@/lib/inventario/matching';
import { analizarMatchingVisual } from '@/lib/inventario/matching-visual';
import {
    SUGERENCIA_CONFIANZA_MINIMA,
    SUGERENCIA_MAX_CANDIDATOS_MATCHING,
    SUGERENCIA_TIMEOUT_AUDITORIA_MS,
    SUGERENCIA_TIMEOUT_SERVIDOR_MS,
    SUGERENCIA_VENTANA_POR_CATEGORIA,
    seleccionarSugerencias,
    type SugerenciaSeleccionada,
} from '@/lib/inventario/sugerencias-matching';
import { VISION_MULTIMODAL_MODELO_REGEX } from '@/lib/vision-client';
import type {
    MatchingVisualPar,
    RepuestoCandidato,
    SugerenciaReferenciaMotivo,
    SugerenciaReferenciaResult,
} from '@/types/inventario';

const sugerirSchema = z
    .object({
        foto_url: z.string().trim().max(2048).url(),
        etiquetas: z
            .array(z.string().trim().min(1).max(80))
            .max(10),
    })
    .strict();

const MENSAJE_CATEGORIA_BAJA =
    'No pudimos determinar la categoría con confianza suficiente. Elige la referencia manualmente o repite la foto.';
const MENSAJE_SIN_CANDIDATOS =
    'No encontramos candidatos en esta categoría. Elige la referencia manualmente.';
const MENSAJE_SIN_REFERENCIAS =
    'No hay fichas con imagen de referencia en esta categoría. Elige la referencia manualmente.';
const MENSAJE_NO_CONFIGURADO =
    'La sugerencia visual no está configurada. Elige la referencia manualmente.';
const MENSAJE_TIMEOUT =
    'La comparación visual tardó demasiado. Elige la referencia manualmente o reintenta.';
const MENSAJE_ERROR =
    'No se pudieron sugerir referencias. Elige la referencia manualmente.';
const MENSAJE_SIN_COINCIDENCIAS =
    'Ninguna ficha candidata coincide con la foto. Elige la referencia manualmente.';

interface DocumentoCrudo {
    id: string;
    data: Record<string, unknown>;
}

interface EntradaCandidato {
    fuente: CandidatoFuente;
    candidato: RepuestoCandidato;
    urlB: string;
    referenciaStoragePath: string;
}

function texto(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

function arregloTexto(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is string => typeof item === 'string');
}

function numero(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function resultadoBase(): SugerenciaReferenciaResult {
    return {
        success: true,
        disponible: false,
        categoria: null,
        categoria_confianza: 0,
        categoria_evidencia: [],
        categorias_consulta: [],
        modelo: null,
        sugerencias: [],
        mejor: null,
        pares_evaluados: 0,
        latencia_ms: 0,
    };
}

function falloAuth(message: string): SugerenciaReferenciaResult {
    return {
        ...resultadoBase(),
        success: false,
        message,
    };
}

function falloNegocio(
    motivo: SugerenciaReferenciaMotivo,
    message: string,
    extra: Partial<SugerenciaReferenciaResult> = {}
): SugerenciaReferenciaResult {
    return {
        ...resultadoBase(),
        disponible: false,
        motivo,
        message,
        ...extra,
    };
}

async function conTimeoutTotal<T>(
    promesa: Promise<T>,
    ms: number
): Promise<T | null> {
    let temporizador: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<null>((resolve) => {
        temporizador = setTimeout(() => resolve(null), ms);
    });

    try {
        return await Promise.race([promesa, timeout]);
    } finally {
        if (temporizador !== null) {
            clearTimeout(temporizador);
        }
    }
}

function candidatoDesdeFuente(
    fuente: CandidatoFuente,
    score: number,
    coincidencias: string[]
): RepuestoCandidato {
    return {
        documento_id: fuente.documento_id ?? '',
        referencia: fuente.referencia,
        referencias_alternativas: fuente.referencias_alternativas ?? [],
        descripcion: fuente.descripcion,
        fabricante: fuente.fabricante,
        categoria: fuente.categoria,
        aplica_a: fuente.aplica_a ?? [],
        stock: fuente.stock,
        score,
        coincidencias,
    };
}

function construirEntradas(documentos: readonly DocumentoCrudo[]): EntradaCandidato[] {
    const entradas: EntradaCandidato[] = [];
    const vistos = new Set<string>();

    for (const documento of documentos) {
        if (vistos.has(documento.id)) continue;
        vistos.add(documento.id);

        const data = documento.data;
        const referencia = texto(data.referencia);
        if (!referencia) continue;

        let urlB: string | null = null;
        let referenciaStoragePath: string | null = null;
        for (const url of arregloTexto(data.imagenes_referencia)) {
            const validada = validarUrlImagenInventario(url, null);
            if (validada.ok && validada.storagePath) {
                urlB = url;
                referenciaStoragePath = validada.storagePath;
                break;
            }
        }
        if (!urlB || !referenciaStoragePath) continue;

        const fuente: CandidatoFuente = {
            documento_id: documento.id,
            referencia,
            referencias_alternativas: arregloTexto(
                data.referencias_alternativas
            ),
            descripcion: texto(data.descripcion),
            fabricante: texto(data.fabricante),
            categoria: texto(data.categoria),
            aplica_a: arregloTexto(data.aplica_a),
            stock: numero(data.stock),
        };

        entradas.push({
            fuente,
            candidato: candidatoDesdeFuente(fuente, 0, []),
            urlB,
            referenciaStoragePath,
        });
    }

    return entradas;
}

function ordenarCandidatos(
    entradas: readonly EntradaCandidato[],
    terminos: readonly string[]
): EntradaCandidato[] {
    const porDocumento = new Map<string, EntradaCandidato>();
    for (const entrada of entradas) {
        porDocumento.set(entrada.fuente.documento_id ?? '', entrada);
    }

    const rankeados = rankearCandidatos(
        entradas.map((entrada) => entrada.fuente),
        { etiquetas: terminos }
    );

    const ordenados: EntradaCandidato[] = [];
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
        .filter((entrada) => !vistos.has(entrada.fuente.documento_id ?? ''))
        .sort((a, b) =>
            a.fuente.referencia.localeCompare(b.fuente.referencia, 'es')
        );
    ordenados.push(...resto);

    return ordenados.slice(0, SUGERENCIA_MAX_CANDIDATOS_MATCHING);
}

async function auditarSugerencia(
    adminDb: ReturnType<typeof getDb>,
    parametros: {
        asesorUid: string;
        asesorEmail: string;
        fotoStoragePath: string;
        modelo: string;
        categoria: string;
        categoriaConfianza: number;
        categoriasConsulta: string[];
        etiquetasVision: string[];
        pares: MatchingVisualPar[];
        entradas: EntradaCandidato[];
    }
): Promise<void> {
    if (parametros.pares.length === 0) return;

    try {
        const batch = adminDb.batch();
        const porDocumento = new Map(
            parametros.entradas.map((entrada) => [
                entrada.fuente.documento_id ?? '',
                entrada,
            ])
        );

        for (const par of parametros.pares) {
            const entrada = porDocumento.get(par.documento_id);
            batch.set(
                adminDb.collection('auditoria_matching_visual').doc(randomUUID()),
                {
                    creado_en: new Date(),
                    asesor_uid: parametros.asesorUid,
                    asesor_email: parametros.asesorEmail,
                    foto_storage_path: parametros.fotoStoragePath,
                    documento_id: par.documento_id,
                    referencia: par.referencia,
                    referencia_storage_path: entrada
                        ? entrada.referenciaStoragePath
                        : null,
                    modelo: parametros.modelo,
                    estado: par.estado,
                    coincide: par.coincide,
                    confianza: par.confianza,
                    justificacion: par.justificacion,
                    latencia_ms: par.latencia_ms,
                    origen: 'proactivo',
                    categoria_sugerida: parametros.categoria,
                    categoria_confianza: parametros.categoriaConfianza,
                    categorias_consulta: parametros.categoriasConsulta,
                    etiquetas_vision: parametros.etiquetasVision,
                    version: 1,
                }
            );
        }

        await Promise.race([
            batch.commit(),
            new Promise<void>((resolve) => {
                setTimeout(resolve, SUGERENCIA_TIMEOUT_AUDITORIA_MS);
            }),
        ]);
    } catch (errorAuditoria) {
        console.error(
            '[sugerencia-referencia] auditoría best-effort falló:',
            errorAuditoria instanceof Error
                ? errorAuditoria.message
                : 'error desconocido'
        );
    }
}

export async function sugerirReferenciasPorFoto(
    input: unknown,
    actor: unknown
): Promise<SugerenciaReferenciaResult> {
    const inicio = Date.now();

    const a = validarActor(actor);
    if (!a) {
        console.error('[sugerencia-referencia] actor inválido');
        return falloAuth('No autorizado. Sesión inválida.');
    }

    let me: { uid: string; email: string };
    try {
        me = await requireActorInventario(a.idToken);
        const permisoFotos = await requirePermiso(
            me,
            'fotos_inventario',
            'create',
            { asesor_email: me.email }
        );
        await requirePermiso(me, 'inventario_repuestos', 'read');
        if (permisoFotos.rol !== 'asesor') {
            return falloAuth(
                'Solo un asesor puede sugerir referencias por foto.'
            );
        }
    } catch (errorAuth) {
        console.error(
            '[sugerencia-referencia] autenticación falló:',
            errorAuth instanceof Error ? errorAuth.message : 'error desconocido'
        );
        return falloAuth('No autorizado. Sesión inválida.');
    }

    const parsed = sugerirSchema.safeParse(input);
    if (!parsed.success) {
        console.error('[sugerencia-referencia] input inválido');
        return falloAuth('La solicitud de sugerencia es inválida.');
    }

    const foto = validarUrlImagenInventario(
        parsed.data.foto_url,
        me.email
    );
    if (!foto.ok || !foto.storagePath) {
        return falloAuth('La foto no pertenece a tu carpeta de asesor.');
    }

    try {
        const resolucion = resolverCategoriaDesdeEtiquetas(
            parsed.data.etiquetas
        );
        const categoria = resolucion.categoria;
        const extraCategoria = {
            categoria,
            categoria_confianza: resolucion.confianza,
            categoria_evidencia: resolucion.evidencia,
            categorias_consulta: resolucion.categorias_consulta,
        };

        if (
            categoria === null ||
            resolucion.confianza < SUGERENCIA_CONFIANZA_MINIMA
        ) {
            return {
                ...falloNegocio(
                    'categoria_baja_confianza',
                    MENSAJE_CATEGORIA_BAJA,
                    extraCategoria
                ),
                latencia_ms: Math.max(0, Date.now() - inicio),
            };
        }

        const modelo = texto(process.env.VISION_MODEL_SLUG);
        const apiKey = texto(process.env.OPENROUTER_API_KEY);
        const modeloValido =
            Boolean(modelo) && VISION_MULTIMODAL_MODELO_REGEX.test(modelo);
        if (!apiKey || !modeloValido) {
            return {
                ...falloNegocio('no_configurado', MENSAJE_NO_CONFIGURADO, {
                    ...extraCategoria,
                    modelo: modelo || null,
                }),
                latencia_ms: Math.max(0, Date.now() - inicio),
            };
        }

        const adminDb = getDb();
        const consultas = resolucion.categorias_consulta.map(
            async (categoriaConsulta): Promise<DocumentoCrudo[]> => {
                const snap = await adminDb
                    .collection('inventario_repuestos')
                    .where('categoria', '==', categoriaConsulta)
                    .orderBy('referencia')
                    .limit(SUGERENCIA_VENTANA_POR_CATEGORIA)
                    .get();
                return snap.docs.map(
                    (doc: { id: string; data: () => unknown }) => ({
                        id: doc.id,
                        data: doc.data() as Record<string, unknown>,
                    })
                );
            }
        );

        const resultadosConsulta = await Promise.allSettled(consultas);
        const documentos = new Map<string, DocumentoCrudo>();
        for (const resultado of resultadosConsulta) {
            if (resultado.status !== 'fulfilled') continue;
            for (const documento of resultado.value) {
                if (!documentos.has(documento.id)) {
                    documentos.set(documento.id, documento);
                }
            }
        }

        if (documentos.size === 0) {
            const todasFallaron = resultadosConsulta.every(
                (resultado) => resultado.status === 'rejected'
            );
            const motivo: SugerenciaReferenciaMotivo = todasFallaron
                ? 'error'
                : 'sin_candidatos';
            return {
                ...falloNegocio(
                    motivo,
                    todasFallaron
                        ? MENSAJE_ERROR
                        : MENSAJE_SIN_CANDIDATOS,
                    extraCategoria
                ),
                modelo,
                latencia_ms: Math.max(0, Date.now() - inicio),
            };
        }

        const entradas = construirEntradas(Array.from(documentos.values()));
        if (entradas.length === 0) {
            return {
                ...falloNegocio(
                    'sin_referencias',
                    MENSAJE_SIN_REFERENCIAS,
                    extraCategoria
                ),
                modelo,
                latencia_ms: Math.max(0, Date.now() - inicio),
            };
        }

        const candidatos = ordenarCandidatos(entradas, resolucion.terminos);

        const resultadosMatching = await conTimeoutTotal(
            Promise.allSettled(
                candidatos.map(async (entrada) => {
                    const resultado = await analizarMatchingVisual({
                        apiKey,
                        modelo,
                        urlA: parsed.data.foto_url,
                        urlB: entrada.urlB,
                    });
                    return { entrada, resultado };
                })
            ),
            SUGERENCIA_TIMEOUT_SERVIDOR_MS
        );

        if (resultadosMatching === null) {
            return {
                ...falloNegocio('timeout', MENSAJE_TIMEOUT, extraCategoria),
                modelo,
                latencia_ms: Math.max(0, Date.now() - inicio),
            };
        }

        const pares: MatchingVisualPar[] = resultadosMatching.map(
            (resultado, indice) => {
                const entrada = candidatos[indice];
                const documentoId = entrada
                    ? entrada.fuente.documento_id ?? ''
                    : '';
                const referencia = entrada
                    ? entrada.fuente.referencia
                    : '';

                if (resultado.status === 'rejected' || !entrada) {
                    return {
                        documento_id: documentoId,
                        referencia,
                        estado: 'error',
                        coincide: false,
                        confianza: 0,
                        justificacion: '',
                        latencia_ms: 0,
                    };
                }

                return {
                    documento_id: documentoId,
                    referencia,
                    estado: resultado.value.resultado.estado,
                    coincide: resultado.value.resultado.coincide,
                    confianza: resultado.value.resultado.confianza,
                    justificacion: resultado.value.resultado.justificacion,
                    latencia_ms: resultado.value.resultado.latencia_ms,
                };
            }
        );

        const disponible = pares.some(
            (par) => par.estado === 'coincide' || par.estado === 'no_coincide'
        );
        const paresEvaluados = pares.filter(
            (par) => par.estado === 'coincide' || par.estado === 'no_coincide'
        ).length;

        const paresConCandidato: SugerenciaSeleccionada[] = pares.map(
            (par, indice) => ({
                par,
                candidato:
                    candidatos[indice]?.candidato ??
                    candidatoDesdeFuente(
                        {
                            documento_id: par.documento_id,
                            referencia: par.referencia,
                            descripcion: '',
                            fabricante: '',
                            categoria: '',
                            stock: 0,
                        },
                        0,
                        []
                    ),
            })
        );
        const sugerencias = seleccionarSugerencias(paresConCandidato);
        const mejor = sugerencias.length > 0 ? sugerencias[0] : null;

        let motivo: SugerenciaReferenciaMotivo | undefined;
        let message: string | undefined;
        if (!disponible) {
            const todosTimeout =
                pares.length > 0 &&
                pares.every((par) => par.estado === 'timeout');
            motivo = todosTimeout ? 'timeout' : 'error';
            message = todosTimeout ? MENSAJE_TIMEOUT : MENSAJE_ERROR;
        } else if (sugerencias.length === 0) {
            message = MENSAJE_SIN_COINCIDENCIAS;
        }

        await auditarSugerencia(adminDb, {
            asesorUid: me.uid,
            asesorEmail: me.email,
            fotoStoragePath: foto.storagePath,
            modelo,
            categoria,
            categoriaConfianza: resolucion.confianza,
            categoriasConsulta: resolucion.categorias_consulta,
            etiquetasVision: parsed.data.etiquetas.slice(0, 10),
            pares,
            entradas: candidatos,
        });

        const resultado: SugerenciaReferenciaResult = {
            success: true,
            disponible,
            categoria,
            categoria_confianza: resolucion.confianza,
            categoria_evidencia: resolucion.evidencia,
            categorias_consulta: resolucion.categorias_consulta,
            modelo,
            sugerencias,
            mejor,
            pares_evaluados: paresEvaluados,
            latencia_ms: Math.max(0, Date.now() - inicio),
        };
        if (motivo) resultado.motivo = motivo;
        if (message) resultado.message = message;

        console.info('[sugerencia-referencia]', {
            categoria,
            categoria_confianza: resolucion.confianza,
            categorias_consulta: resolucion.categorias_consulta,
            candidatos: candidatos.map(
                (entrada) => entrada.fuente.referencia
            ),
            pares: pares.map((par) => ({
                referencia: par.referencia,
                estado: par.estado,
                confianza: par.confianza,
            })),
            pares_evaluados: paresEvaluados,
            latencia_ms: resultado.latencia_ms,
        });

        return resultado;
    } catch (error) {
        console.error(
            '[sugerencia-referencia] sugerirReferenciasPorFoto falló:',
            error instanceof Error ? error.message : 'error desconocido'
        );
        return {
            ...falloNegocio('error', MENSAJE_ERROR),
            latencia_ms: Math.max(0, Date.now() - inicio),
        };
    }
}
