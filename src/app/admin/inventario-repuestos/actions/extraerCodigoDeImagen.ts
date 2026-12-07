'use server';

import { z } from 'zod';
import { requirePermiso } from '@/lib/auth/require-permiso';
import {
    requireActorInventario,
    validarActor,
} from '@/lib/actions/inventario-actor';
import { validarUrlImagenInventario } from '@/lib/actions/inventario-storage';
import {
    esMimeVisionPermitido,
    esTamanoImagenPermitido,
    normalizarMimeVision,
} from '@/lib/actions/vision-mapping';
import {
    OPENROUTER_ENDPOINT,
    VISION_MULTIMODAL_MODELO_REGEX,
    extraerTextoVisionMultimodal,
} from '@/lib/vision-client';
import {
    MENSAJE_QR_URL_UN_SOLO_USO,
    esConfianzaSuficiente,
    esUrlDeVerificacion,
    interpretarCodigoIA,
    validarCodigoEscaneado,
    type MotivoExtraccionCodigo,
    type ResultadoExtraccionCodigoIA,
} from '@/lib/inventario/codigos-escaneados';

/**
 * WEB-INV-ESCANEADOR-002 — Extracción stateless de un código QR/barras.
 *
 * Faraday Cage:
 * - verifyIdToken + requirePermiso según el origen de la captura.
 * - Solo acepta URLs HTTPS de Firebase Storage con prefijo del actor.
 * - Descarga la foto server-side con redirect:error y límites de tamaño.
 * - Llama a OpenRouter y devuelve un código normalizado.
 *
 * Cero escrituras Firestore/Storage. No importa getDb ni SDKs de escritura.
 */

const TIMEOUT_FOTO_MS = 7_000;
const TIMEOUT_OPENROUTER_MS = 18_000;
const MAX_BYTES_FOTO = 5 * 1024 * 1024;
const MODELO_POR_DEFECTO = 'z-ai/glm-5.3-flash';

const PROMPT_EXTRAER_CODIGO =
    'Extrae el código QR o de barras visible en esta imagen. Devuelve ÚNICAMENTE el string del código, sin explicaciones, sin comillas. Si no ves ningún código, responde EXACTAMENTE: SIN_CODIGO' +
    ' Si no hay código de barras legible, haz OCR del código de producto impreso. Patrón TVS: N\\d{7}. Patrón auteco/SAP: \\d{6,8} o alfanumérico. Devuelve ÚNICAMENTE el string del código de producto, o SIN_CODIGO. No devuelvas URLs, URLs de verificación de autenticidad, precios manuscritos, iRcode, nombres ni descripciones. Si un QR contiene una URL de verificación de autenticidad, ignórala y usa el código de producto impreso si es legible; en particular, para TVS lee el código impreso por ejemplo N9030250. Antes de responder SIN_CODIGO, verifica que no haya código de barras, QR con código plano ni código de producto impreso legible.';

const extraerCodigoSchema = z
    .object({
        foto_url: z.string().trim().min(1).max(2048),
        origen: z.enum([
            'filtro',
            'filtro-referencia',
            'creacion',
            'edicion',
        ]),
    })
    .strict();

function fallo(
    motivo: MotivoExtraccionCodigo,
    message: string
): ResultadoExtraccionCodigoIA {
    return { success: false, motivo, message };
}

function esTimeout(error: unknown): boolean {
    return (
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError')
    );
}

function texto(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

export async function extraerCodigoDeImagen(
    input: unknown,
    actor: unknown
): Promise<ResultadoExtraccionCodigoIA> {
    const a = validarActor(actor);
    if (!a) {
        return fallo('no_autorizado', 'No autorizado. Sesión inválida.');
    }

    const parsed = extraerCodigoSchema.safeParse(input);
    if (!parsed.success) {
        return fallo(
            'url_invalida',
            'La foto no es una URL válida de Firebase Storage.'
        );
    }

    const data = parsed.data;

    try {
        const me = await requireActorInventario(a.idToken);

        const esFiltro =
            data.origen === 'filtro' || data.origen === 'filtro-referencia';

        const accion = esFiltro
            ? 'read'
            : data.origen === 'creacion'
              ? 'create'
              : 'update';

        const permiso = await requirePermiso(
            me,
            'inventario_repuestos',
            accion
        );

        const rolesPermitidos = esFiltro
            ? ['admin', 'superadmin', 'asesor']
            : ['admin', 'superadmin'];

        if (!rolesPermitidos.includes(permiso.rol)) {
            return fallo('no_autorizado', 'No autorizado.');
        }

        const url = validarUrlImagenInventario(data.foto_url, me.email);
        if (!url.ok || !url.storagePath) {
            return fallo(
                'url_invalida',
                'La foto no es una URL válida de Firebase Storage.'
            );
        }

        const apiKey = texto(process.env.OPENROUTER_API_KEY);
        const modelo =
            texto(process.env.VISION_MODEL_SLUG) || MODELO_POR_DEFECTO;

        if (!apiKey) {
            console.error('[escaneo-ia] OPENROUTER_API_KEY no configurada');
            return fallo(
                'error',
                'La extracción por IA no está configurada.'
            );
        }

        if (!VISION_MULTIMODAL_MODELO_REGEX.test(modelo)) {
            console.error('[escaneo-ia] VISION_MODEL_SLUG inválido');
            return fallo(
                'error',
                'El modelo de visión no está configurado.'
            );
        }

        let fotoResponse: Response;
        let fotoBuffer: Buffer;

        try {
            fotoResponse = await fetch(data.foto_url, {
                method: 'GET',
                headers: {
                    Accept: 'image/jpeg,image/png,image/webp',
                },
                redirect: 'error',
                cache: 'no-store',
                signal: AbortSignal.timeout(TIMEOUT_FOTO_MS),
            });

            if (!fotoResponse.ok) {
                console.error(
                    '[escaneo-ia] fetch de foto HTTP',
                    fotoResponse.status
                );
                return fallo(
                    'error',
                    'No se pudo leer la foto. Inténtalo de nuevo.'
                );
            }

            const mime = normalizarMimeVision(
                fotoResponse.headers.get('content-type')
            );
            if (!esMimeVisionPermitido(mime)) {
                return fallo(
                    'error',
                    'La imagen debe ser JPG, PNG o WEBP.'
                );
            }

            const contentLength = Number(
                fotoResponse.headers.get('content-length') ?? '0'
            );
            if (
                Number.isFinite(contentLength) &&
                contentLength > MAX_BYTES_FOTO
            ) {
                return fallo(
                    'error',
                    'La imagen debe pesar máximo 5 MB.'
                );
            }

            fotoBuffer = Buffer.from(await fotoResponse.arrayBuffer());
        } catch (error) {
            console.error(
                '[escaneo-ia] fetch de foto falló:',
                error instanceof Error ? error.message : 'error desconocido'
            );
            return fallo(
                esTimeout(error) ? 'timeout' : 'error',
                esTimeout(error)
                    ? 'La foto tardó demasiado en descargarse.'
                    : 'No se pudo leer la foto. Inténtalo de nuevo.'
            );
        }

        if (!esTamanoImagenPermitido(fotoBuffer.byteLength)) {
            return fallo(
                'error',
                'La imagen debe pesar máximo 5 MB.'
            );
        }

        const mime = normalizarMimeVision(
            fotoResponse.headers.get('content-type')
        );
        const base64 = fotoBuffer.toString('base64');

        const payload = {
            model: modelo,
            messages: [
                {
                    role: 'user',
                    content: [
                        {
                            type: 'text',
                            text: PROMPT_EXTRAER_CODIGO,
                        },
                        {
                            type: 'image_url',
                            image_url: {
                                url: `data:${mime};base64,${base64}`,
                            },
                        },
                    ],
                },
            ],
            temperature: 0,
            max_tokens: 512,
            reasoning_effort: 'minimal',
            provider: {
                data_collection: 'deny',
                allow_fallbacks: true,
            },
        };

        let visionResponse: Response;
        try {
            visionResponse = await fetch(OPENROUTER_ENDPOINT, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                    'X-Title': 'Tienda Las Motos',
                },
                body: JSON.stringify(payload),
                redirect: 'error',
                cache: 'no-store',
                signal: AbortSignal.timeout(TIMEOUT_OPENROUTER_MS),
            });
        } catch (error) {
            console.error(
                '[escaneo-ia] OpenRouter falló:',
                error instanceof Error ? error.message : 'error desconocido'
            );
            return fallo(
                esTimeout(error) ? 'timeout' : 'error',
                esTimeout(error)
                    ? 'La IA tardó demasiado en responder. Inténtalo de nuevo.'
                    : 'La IA no respondió. Inténtalo de nuevo.'
            );
        }

        if (!visionResponse.ok) {
            console.error(
                '[escaneo-ia] OpenRouter HTTP',
                visionResponse.status
            );
            return fallo(
                'error',
                'La IA no pudo analizar la foto. Inténtalo de nuevo.'
            );
        }

        let visionPayload: unknown;
        try {
            visionPayload = (await visionResponse.json()) as unknown;
        } catch (error) {
            console.error(
                '[escaneo-ia] JSON de OpenRouter inválido:',
                error instanceof Error ? error.message : 'parse error'
            );
            return fallo(
                'error',
                'La IA devolvió una respuesta inválida.'
            );
        }

        const textoModelo = extraerTextoVisionMultimodal(visionPayload);
        if (!textoModelo) {
            return fallo(
                'error',
                'La IA no devolvió un código. Inténtalo de nuevo.'
            );
        }

        const interpretado = interpretarCodigoIA(textoModelo);

        if (interpretado.tipo === 'sin_codigo') {
            return fallo(
                'sin_codigo',
                'No se detectó ningún código en la foto.'
            );
        }

        if (
            interpretado.tipo === 'baja_confianza' ||
            !esConfianzaSuficiente(interpretado.confianza)
        ) {
            return fallo(
                'baja_confianza',
                esUrlDeVerificacion(textoModelo)
                    ? MENSAJE_QR_URL_UN_SOLO_USO
                    : 'No se pudo leer el código con suficiente confianza. Intenta de nuevo o escríbelo manualmente.'
            );
        }

        const validado = validarCodigoEscaneado(interpretado.codigo);
        if (!validado.ok) {
            return fallo(
                'baja_confianza',
                validado.mensaje ??
                    'No se pudo leer un código válido en la foto.'
            );
        }

        return {
            success: true,
            codigo: validado.codigo,
            confianza: interpretado.confianza,
        };
    } catch (error) {
        console.error(
            '[escaneo-ia] error inesperado:',
            error instanceof Error ? error.message : 'error desconocido'
        );
        return fallo(
            'no_autorizado',
            'No autorizado o no se pudo procesar la solicitud.'
        );
    }
}
