'use server';

/**
 * WEB-SEC-BOT-KEY-EXPOSURE-001 — Puente servidor → Cloud Run del bot.
 *
 * Reemplaza los fetches cliente que exponían la antigua variable pública del
 * bot en el bundle (visible en DevTools). La clave pasa a ser server-only
 * (`BOT_API_KEY`) y solo se inyecta aquí, en el header canónico
 * `X-Admin-API-Key` (NAMING LOCK).
 *
 * Autorización (fail-closed), antes de validar input o tocar la red:
 *  - Cookie `__session` obligatoria, validada con `verifySessionCookie`.
 *  - `sys_admin_users/{email}` leído por docId: debe existir, `active === true`
 *    (chequeo estricto) y rol canónico `admin`/`superadmin` (`resolverRol`).
 *  - `requirePermiso(actor, 'sys_admin_users', 'read')` como capacidad de matriz.
 * Cualquier fallo devuelve un rechazo genérico; nunca se filtran cookie, clave
 * ni cabeceras del backend al cliente.
 */

import { z } from 'zod';
import { cookies } from 'next/headers';
import { getAdminAuth, getDb } from '@/lib/firebase-admin';
import { resolverRol } from '@/lib/auth/resolve-rol';
import { requirePermiso } from '@/lib/auth/require-permiso';

const MENSAJE_PERMISO_DENEGADO =
    'Permiso denegado: se requiere rol admin o superadmin activo';

type GuardBotBridge =
    | { ok: true; uid: string; email: string; rol: string }
    | { ok: false; message: string };

async function requireAdminBotActivo(): Promise<GuardBotBridge> {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get('__session')?.value;

    if (!sessionCookie) {
        return { ok: false, message: 'No autorizado (Session Cookie Missing)' };
    }

    try {
        const decoded = await getAdminAuth().verifySessionCookie(sessionCookie);
        const email =
            typeof decoded.email === 'string'
                ? decoded.email.toLowerCase().trim()
                : '';

        if (!email) {
            return { ok: false, message: 'No autorizado. Sesión inválida.' };
        }

        const snap = await getDb().collection('sys_admin_users').doc(email).get();
        if (!snap.exists) {
            return { ok: false, message: MENSAJE_PERMISO_DENEGADO };
        }

        const data = (snap.data() ?? {}) as Record<string, unknown>;
        const rol = resolverRol(data);
        if (data.active !== true || (rol !== 'admin' && rol !== 'superadmin')) {
            return { ok: false, message: MENSAJE_PERMISO_DENEGADO };
        }

        const permiso = await requirePermiso(
            { uid: decoded.uid, email },
            'sys_admin_users',
            'read'
        );
        if (permiso.rol !== 'admin' && permiso.rol !== 'superadmin') {
            return { ok: false, message: MENSAJE_PERMISO_DENEGADO };
        }

        return { ok: true, uid: decoded.uid, email, rol };
    } catch (error) {
        console.error('[bot-bridge] Verificación de sesión falló:', error);
        return { ok: false, message: 'No autorizado. Sesión inválida.' };
    }
}

export type BotBridgeResult = {
    success: boolean;
    status?: number;
    data?: unknown;
    errorBody?: string;
    message?: string;
};

/**
 * POST server-side al bot. Lee `BOT_API_KEY` solo en el servidor y la inyecta
 * en `X-Admin-API-Key`; la respuesta se normaliza sin exponer la clave.
 */
async function postBotJson(
    path: '/api/admin/campaign/start' | '/api/admin/reset-handoff',
    payload: Record<string, unknown>
): Promise<BotBridgeResult> {
    const apiKey = process.env.BOT_API_KEY;
    if (!apiKey) {
        return {
            success: false,
            message: 'BOT_API_KEY no está configurada en el servidor.',
        };
    }

    const baseUrl = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');
    if (!baseUrl) {
        return {
            success: false,
            message: 'NEXT_PUBLIC_API_URL no está configurada en el servidor.',
        };
    }

    try {
        const response = await fetch(`${baseUrl}${path}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Admin-API-Key': apiKey,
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

const textoCorto = (max: number) => z.string().trim().min(1).max(max);

/**
 * WEB-SEC-BOT-KEY-EXPOSURE-001-HOTFIX-001: los documentos legacy del pipeline
 * BULK_IMPORT persisten `prospectos.celular` como number. Solo los campos
 * telefónicos coercen number finito → string antes de validar; el resto de
 * campos conserva `textoCorto` estricto. La salida validada es siempre string.
 */
const telefonoCorto = (max: number) =>
    z.preprocess(
        (value) =>
            typeof value === 'number' && Number.isFinite(value)
                ? String(value)
                : value,
        textoCorto(max)
    );

/**
 * Contrato individual (prospectos/page.tsx handleOrchestrate) y contrato
 * masivo por límite (CampaignControl.tsx handleLaunch). Se preservan ambos
 * bodies exactos: el backend no está en este repo y no se normalizan formas.
 */
const orchestrateIndividualSchema = z
    .object({
        targets: z
            .array(z.object({ celular: telefonoCorto(32) }).strict())
            .min(1)
            .max(500),
        template_a: textoCorto(120),
        template_b: textoCorto(120),
        phone_id: textoCorto(64),
        language: textoCorto(16),
    })
    .strict();

const orchestrateBulkSchema = z
    .object({
        limit: z.number().int().min(1).max(500),
        template_a: textoCorto(120),
        template_b: textoCorto(120),
        language: textoCorto(16),
        phone_id: textoCorto(64),
    })
    .strict();

const orchestrateCampaignSchema = z.union([
    orchestrateIndividualSchema,
    orchestrateBulkSchema,
]);

type TelefonoEntrada = string | number;

type OrchestrateIndividualInput = Omit<
    z.infer<typeof orchestrateIndividualSchema>,
    'targets'
> & {
    targets: Array<{ celular: TelefonoEntrada }>;
};

export type OrchestrateCampaignInput =
    | OrchestrateIndividualInput
    | z.infer<typeof orchestrateBulkSchema>;

/**
 * Dispara una campaña del bot (individual o masiva) desde el servidor.
 * Solo admin/superadmin activo. El cliente nunca ve la clave del bot.
 */
export async function orchestrateCampaign(
    input: OrchestrateCampaignInput
): Promise<BotBridgeResult> {
    const guard = await requireAdminBotActivo();
    if (!guard.ok) {
        return { success: false, message: guard.message };
    }

    const validated = orchestrateCampaignSchema.safeParse(input);
    if (!validated.success) {
        return {
            success: false,
            message: 'Datos de campaña inválidos.',
        };
    }

    return postBotJson(
        '/api/admin/campaign/start',
        validated.data as Record<string, unknown>
    );
}

const resetBotHandoffSchema = z
    .object({
        phone: telefonoCorto(32),
        status: z.boolean(),
    })
    .strict();

export type ResetBotHandoffInput = Omit<
    z.infer<typeof resetBotHandoffSchema>,
    'phone'
> & {
    phone: TelefonoEntrada;
};

/**
 * Sincroniza el estado de handoff humano/bot del prospecto en el backend.
 * Solo admin/superadmin activo. La persistencia en Firestore la sigue haciendo
 * el llamador tras un resultado exitoso (orden secuencial preservado).
 */
export async function resetBotHandoff(
    input: ResetBotHandoffInput
): Promise<BotBridgeResult> {
    const guard = await requireAdminBotActivo();
    if (!guard.ok) {
        return { success: false, message: guard.message };
    }

    const validated = resetBotHandoffSchema.safeParse(input);
    if (!validated.success) {
        return {
            success: false,
            message: 'Datos de handoff inválidos.',
        };
    }

    return postBotJson(
        '/api/admin/reset-handoff',
        validated.data as Record<string, unknown>
    );
}
