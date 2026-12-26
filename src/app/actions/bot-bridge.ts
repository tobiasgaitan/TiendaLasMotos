'use server';

/**
 * WEB-SEC-BOT-KEY-EXPOSURE-001 / WEB-REFACTOR-BOT-BRIDGE-001 — Puente servidor → Cloud Run del bot.
 *
 * La clave del bot es server-only (`BOT_API_KEY`) y el transporte vive en
 * `src/lib/bot/server.ts`, que la inyecta en el header canónico
 * `X-Admin-API-Key` (NAMING LOCK). Este módulo conserva el Faraday Cage:
 *  - Cookie `__session` obligatoria, validada con `verifySessionCookie`.
 *  - `sys_admin_users/{email}` leído por docId: debe existir, `active === true`
 *    (chequeo estricto) y rol canónico `admin`/`superadmin` (`resolverRol`).
 *  - `requirePermiso(actor, 'sys_admin_users', 'read')` como capacidad de matriz.
 * El guard corre antes de validar input y antes de tocar la red; cualquier
 * fallo devuelve un rechazo genérico sin filtrar cookie, clave ni cabeceras.
 */

import { z } from 'zod';
import { cookies } from 'next/headers';
import { getAdminAuth, getDb } from '@/lib/firebase-admin';
import { resolverRol } from '@/lib/auth/resolve-rol';
import { requirePermiso } from '@/lib/auth/require-permiso';
import {
    BOT_CAMPAIGN_ENDPOINT,
    BOT_RESET_HANDOFF_ENDPOINT,
    postBotJson,
    type BotBridgeResult,
    type BotEndpoint,
} from '@/lib/bot/server';

export type { BotBridgeResult };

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

const textoCorto = (max: number) => z.string().trim().min(1).max(max);

/**
 * Campos telefónicos: los documentos legacy del pipeline BULK_IMPORT
 * persisten `prospectos.celular` como number. Solo aquí se coerciona un
 * number finito a string; el resto de campos conserva `textoCorto` estricto
 * y la salida validada es siempre string.
 */
const telefono = z
    .union([z.string(), z.number().finite()])
    .transform((value) => String(value))
    .pipe(textoCorto(32));

const orchestrateIndividualSchema = z
    .object({
        targets: z
            .array(z.object({ celular: telefono }).strict())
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

const resetBotHandoffSchema = z
    .object({
        phone: telefono,
        status: z.boolean(),
    })
    .strict();

export type OrchestrateCampaignInput = z.input<typeof orchestrateCampaignSchema>;
export type ResetBotHandoffInput = z.input<typeof resetBotHandoffSchema>;

/**
 * Orden inmutable: guard → validación → red. Un único punto para las dos
 * acciones administrativas del puente.
 */
async function ejecutarAccionAdmin<S extends z.ZodTypeAny>(
    endpoint: BotEndpoint,
    schema: S,
    input: unknown,
    mensajeInvalido: string
): Promise<BotBridgeResult> {
    const guard = await requireAdminBotActivo();
    if (!guard.ok) {
        return { success: false, message: guard.message };
    }

    const validated = schema.safeParse(input);
    if (!validated.success) {
        return { success: false, message: mensajeInvalido };
    }

    return postBotJson(endpoint, validated.data as Record<string, unknown>);
}

/**
 * Dispara una campaña del bot (individual o masiva) desde el servidor.
 * Solo admin/superadmin activo; el cliente nunca ve la clave del bot.
 */
export async function orchestrateCampaign(
    input: OrchestrateCampaignInput
): Promise<BotBridgeResult> {
    return ejecutarAccionAdmin(
        BOT_CAMPAIGN_ENDPOINT,
        orchestrateCampaignSchema,
        input,
        'Datos de campaña inválidos.'
    );
}

/**
 * Sincroniza el estado de handoff humano/bot del prospecto en el backend.
 * Solo admin/superadmin activo; la persistencia en Firestore la hace el
 * llamador tras un resultado exitoso (orden secuencial preservado).
 */
export async function resetBotHandoff(
    input: ResetBotHandoffInput
): Promise<BotBridgeResult> {
    return ejecutarAccionAdmin(
        BOT_RESET_HANDOFF_ENDPOINT,
        resetBotHandoffSchema,
        input,
        'Datos de handoff inválidos.'
    );
}
