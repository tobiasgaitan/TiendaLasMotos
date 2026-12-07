import { referenciaSchema } from '@/lib/actions/inventario-schemas';

/**
 * WEB-INV-ESCANEADOR-002 — Helpers puros de captura dual.
 *
 * Este archivo NO importa React, Firebase ni Next. La normalización ocurre
 * antes de validar con `referenciaSchema` (NAMING LOCK inmutable). El parser
 * IA es determinista porque el prompt del ticket exige únicamente el string
 * del código, sin un campo numérico de confianza.
 */

export const CONFIANZA_MINIMA_CODIGO = 0.65;
export const MAX_ALTERNATIVAS = 50;

export const MENSAJE_QR_URL_UN_SOLO_USO =
    'Este QR es un enlace de verificación de autenticidad de TVS (de un solo uso), no un código de repuesto. Apuntá la cámara al código de barras o usá el código impreso (ej. N9030250).';

export const CODIGO_TVS_REGEX = /^N\d{7}$/i;

const HTTP_URL_REGEX = /^https?:\/\//i;
const CODIGO_NUMERICO_AUTECO_SAP_REGEX = /^\d{6,8}$/;
const CODIGO_ALFANUMERICO_REGEX =
    /^(?=.*[A-Z])(?=.*\d)[A-Z0-9][A-Z0-9._-]{0,63}$/i;

export type OrigenEscaneoCodigo =
    | 'filtro'
    | 'filtro-referencia'
    | 'creacion'
    | 'edicion';

export type MotivoExtraccionCodigo =
    | 'no_autorizado'
    | 'url_invalida'
    | 'sin_codigo'
    | 'baja_confianza'
    | 'timeout'
    | 'error';

export type ResultadoExtraccionCodigoIA =
    | {
          success: true;
          codigo: string;
          confianza: number;
      }
    | {
          success: false;
          motivo: MotivoExtraccionCodigo;
          message: string;
      };

export type EstadoAgregarCodigo =
    | 'agregado'
    | 'duplicado'
    | 'maestra'
    | 'invalido'
    | 'limite';

export interface ResultadoAgregarCodigo {
    estado: EstadoAgregarCodigo;
    codigo: string;
    alternativas: string[];
    mensaje: string;
}

export interface CodigoValidado {
    ok: boolean;
    codigo: string;
    mensaje: string | null;
}

export type ResultadoCodigoIA =
    | {
          tipo: 'codigo';
          codigo: string;
          confianza: number;
      }
    | {
          tipo: 'sin_codigo';
          confianza: 0;
      }
    | {
          tipo: 'baja_confianza';
          codigo: string | null;
          confianza: number;
          candidatos: string[];
      };

const MENSAJE_CODIGO_INVALIDO =
    'Código inválido. Usa A-Z, 0-9, ., _, -; sin espacios; máximo 64 caracteres.';

const FENCE_REGEX = /^```[a-zA-Z0-9_-]*\s*\n?([\s\S]*?)\n?```$/;
const COMILLAS_REGEX = /^["'`“”‘’]+|["'`“”‘’]+$/g;
const SIN_CODIGO_REGEX = /^SIN_CODIGO[.!。]*$/i;
const CANDIDATO_REGEX = /[A-Z0-9][A-Z0-9._-]{2,63}/gi;

export function normalizarCodigoEscaneado(valor: unknown): string {
    return typeof valor === 'string' ? valor.trim().toUpperCase() : '';
}

export function validarCodigoEscaneado(valor: unknown): CodigoValidado {
    const original = typeof valor === 'string' ? valor.trim() : '';

    if (esUrlDeVerificacion(original)) {
        const codigoUrl = extraerCodigoDeUrl(original);
        if (codigoUrl) {
            return {
                ok: true,
                codigo: codigoUrl,
                mensaje: null,
            };
        }

        return {
            ok: false,
            codigo: '',
            mensaje: MENSAJE_QR_URL_UN_SOLO_USO,
        };
    }

    const codigo = normalizarCodigoEscaneado(valor);

    if (!codigo) {
        return {
            ok: false,
            codigo,
            mensaje: 'El código está vacío.',
        };
    }

    const parsed = referenciaSchema.safeParse(codigo);
    if (!parsed.success) {
        return {
            ok: false,
            codigo,
            mensaje: MENSAJE_CODIGO_INVALIDO,
        };
    }

    return {
        ok: true,
        codigo: parsed.data,
        mensaje: null,
    };
}

export function esUrlDeVerificacion(valor: unknown): boolean {
    return typeof valor === 'string' && HTTP_URL_REGEX.test(valor.trim());
}

export function extraerCodigoDeUrl(valor: string): string | null {
    const original = valor.trim();
    if (!esUrlDeVerificacion(original)) return null;

    let url: URL;
    try {
        url = new URL(original);
    } catch {
        return null;
    }

    for (const valorParam of url.searchParams.values()) {
        const candidato = normalizarCodigoEscaneado(valorParam);
        if (!candidato) continue;

        const parsed = referenciaSchema.safeParse(candidato);
        if (!parsed.success) continue;
        if (!esPatronCodigoProducto(parsed.data)) continue;

        return parsed.data;
    }

    return null;
}

function esPatronCodigoProducto(codigo: string): boolean {
    return (
        CODIGO_TVS_REGEX.test(codigo) ||
        CODIGO_NUMERICO_AUTECO_SAP_REGEX.test(codigo) ||
        CODIGO_ALFANUMERICO_REGEX.test(codigo)
    );
}

export function agregarCodigoEscaneado(
    actuales: readonly string[],
    valor: unknown,
    referenciaMaestra?: string
): ResultadoAgregarCodigo {
    const alternativas = Array.isArray(actuales) ? [...actuales] : [];
    const validado = validarCodigoEscaneado(valor);

    if (!validado.ok) {
        return {
            estado: 'invalido',
            codigo: validado.codigo,
            alternativas,
            mensaje: validado.mensaje ?? MENSAJE_CODIGO_INVALIDO,
        };
    }

    const codigo = validado.codigo;
    const maestra = normalizarCodigoEscaneado(referenciaMaestra);

    if (maestra && codigo === maestra) {
        return {
            estado: 'maestra',
            codigo,
            alternativas,
            mensaje: 'La referencia maestra no se repite como alternativa.',
        };
    }

    const duplicado = alternativas.some(
        (item) => normalizarCodigoEscaneado(item) === codigo
    );
    if (duplicado) {
        return {
            estado: 'duplicado',
            codigo,
            alternativas,
            mensaje: 'Esa referencia alternativa ya está en la lista.',
        };
    }

    if (alternativas.length >= MAX_ALTERNATIVAS) {
        return {
            estado: 'limite',
            codigo,
            alternativas,
            mensaje: `Máximo ${MAX_ALTERNATIVAS} referencias alternativas por repuesto.`,
        };
    }

    return {
        estado: 'agregado',
        codigo,
        alternativas: [...alternativas, codigo],
        mensaje: 'Código agregado.',
    };
}

export function esConfianzaSuficiente(confianza: unknown): boolean {
    return (
        typeof confianza === 'number' &&
        Number.isFinite(confianza) &&
        confianza >= CONFIANZA_MINIMA_CODIGO
    );
}

/**
 * Interpreta la respuesta literal del modelo.
 *
 * - Token exacto: 0.99
 * - Bloque Markdown: 0.90
 * - Token entre comillas: 0.80
 * - Prosa o múltiples candidatos: < 0.65 (rechazo)
 * - SIN_CODIGO: rechazo explícito
 */
export function interpretarCodigoIA(texto: unknown): ResultadoCodigoIA {
    const bruto = typeof texto === 'string' ? texto.trim() : '';
    if (!bruto) {
        return { tipo: 'sin_codigo', confianza: 0 };
    }

    const fence = bruto.match(FENCE_REGEX);
    const enFence = Boolean(fence);
    let contenido = (fence ? fence[1] : bruto).trim();
    contenido = contenido.replace(COMILLAS_REGEX, '').trim();

    if (!contenido) {
        return { tipo: 'sin_codigo', confianza: 0 };
    }

    if (esUrlDeVerificacion(contenido)) {
        const codigoUrl = extraerCodigoDeUrl(contenido);
        if (codigoUrl) {
            return {
                tipo: 'codigo',
                codigo: codigoUrl,
                confianza: 0.99,
            };
        }

        return {
            tipo: 'baja_confianza',
            codigo: null,
            confianza: 0.0,
            candidatos: [],
        };
    }

    if (SIN_CODIGO_REGEX.test(contenido)) {
        return { tipo: 'sin_codigo', confianza: 0 };
    }

    const exacto = validarCodigoEscaneado(contenido);
    if (exacto.ok) {
        return {
            tipo: 'codigo',
            codigo: exacto.codigo,
            confianza: enFence ? 0.9 : contenido === bruto ? 0.99 : 0.8,
        };
    }

    const candidatos = Array.from(contenido.matchAll(CANDIDATO_REGEX))
        .map((coincidencia) => normalizarCodigoEscaneado(coincidencia[0]))
        .filter((candidato) => validarCodigoEscaneado(candidato).ok);

    const unicos = Array.from(new Set(candidatos));
    const confianza = unicos.length === 1 ? 0.6 : 0.4;

    return {
        tipo: 'baja_confianza',
        codigo: unicos.length === 1 ? unicos[0] : null,
        confianza,
        candidatos: unicos,
    };
}
