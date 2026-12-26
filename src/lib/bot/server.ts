import 'server-only';

/**
 * Transporte server-only hacia el bot de WhatsApp.
 *
 * WEB-REFACTOR-BOT-BRIDGE-001 consolida aquí la inyección de `BOT_API_KEY` y el
 * header canónico `X-Admin-API-Key` (NAMING LOCK) que antes duplicaban
 * `src/app/actions/bot-bridge.ts` y `src/app/actions.ts`. Este módulo no valida
 * sesión ni permisos: el Faraday Cage (`verifySessionCookie`, `requirePermiso`)
 * permanece en el módulo `'use server'` que lo invoca.
 */

export const BOT_CAMPAIGN_ENDPOINT = '/api/admin/campaign/start' as const;
export const BOT_RESET_HANDOFF_ENDPOINT = '/api/admin/reset-handoff' as const;

export type BotEndpoint =
    | typeof BOT_CAMPAIGN_ENDPOINT
    | typeof BOT_RESET_HANDOFF_ENDPOINT;

export type BotBridgeResult = {
    success: boolean;
    status?: number;
    data?: unknown;
    errorBody?: string;
    message?: string;
};

export type BotConfig =
    | { ok: true; apiKey: string; baseUrl: string }
    | { ok: false; reason: 'api_key' | 'api_url' };

/** Única lectura de las variables de entorno del bot en el servidor. */
export function leerConfigBot(): BotConfig {
    const apiKey = process.env.BOT_API_KEY;
    if (!apiKey) return { ok: false, reason: 'api_key' };

    const baseUrl = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');
    if (!baseUrl) return { ok: false, reason: 'api_url' };

    return { ok: true, apiKey, baseUrl };
}

function mensajeConfigAusente(config: Extract<BotConfig, { ok: false }>): string {
    return config.reason === 'api_key'
        ? 'BOT_API_KEY no está configurada en el servidor.'
        : 'NEXT_PUBLIC_API_URL no está configurada en el servidor.';
}

/**
 * POST autenticado al bot para flujos administrativos. Normaliza la respuesta
 * sin exponer la clave ni las cabeceras del backend al cliente.
 */
export async function postBotJson(
    endpoint: BotEndpoint,
    payload: Record<string, unknown>
): Promise<BotBridgeResult> {
    const config = leerConfigBot();
    if (!config.ok) {
        return { success: false, message: mensajeConfigAusente(config) };
    }

    try {
        const response = await fetch(`${config.baseUrl}${endpoint}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Admin-API-Key': config.apiKey,
            },
            body: JSON.stringify(payload),
        });

        const text = await response.text();
        let data: unknown = text;
        if (text) {
            try {
                data = JSON.parse(text);
            } catch {
                data = text;
            }
        }

        if (!response.ok) {
            return {
                success: false,
                status: response.status,
                data,
                errorBody: text,
                message: `Bot respondió ${response.status}: ${text}`,
            };
        }

        return { success: true, status: response.status, data };
    } catch (error) {
        console.error('[bot-bridge] Error de red hacia el bot:', error);
        return {
            success: false,
            message:
                error instanceof Error
                    ? `Error de red hacia el bot: ${error.message}`
                    : 'Error de red hacia el bot.',
        };
    }
}

/**
 * POST best-effort para flujos públicos (LeadForm / SmartQuotaSlider). Nunca
 * lanza: la confirmación del lead no depende del bot.
 */
export async function postBotPublico(
    endpoint: BotEndpoint,
    payload: Record<string, unknown>,
    contexto: string
): Promise<void> {
    const config = leerConfigBot();
    if (!config.ok) {
        console.error(
            `[${contexto}] Puente al bot abortado: variables del servidor ausentes.`
        );
        return;
    }

    try {
        await fetch(`${config.baseUrl}${endpoint}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Admin-API-Key': config.apiKey,
            },
            body: JSON.stringify(payload),
        });
    } catch (error) {
        console.error('Error disparando el webhook del bot:', error);
    }
}
