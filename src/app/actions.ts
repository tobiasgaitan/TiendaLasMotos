'use server';

import { z } from "zod";
import { getAdminAuth, getDb } from "@/lib/firebase-admin";
import { resolverRol } from "@/lib/auth/resolve-rol";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { after } from "next/server";

// Tipos básicos
import { Lead } from "@/types";

// ==========================================
// 1. GESTIÓN DE LEADS (Formulario Web)
// ==========================================
/**
 * BOT-SEC-PROSPECTS-RULES-IMPL-001 — submitLead es un Server Action público.
 *
 * Contrato estricto:
 *  - Allowlist cerrada: cualquier clave fuera de ella se rechaza.
 *  - Las claves de banderas/refs/estado que envían clientes legados se
 *    IGNORAN en silencio (nunca se persisten ni se dejan pasar).
 *  - Los defaults de servidor (status, chatbot_status, human_help_requested,
 *    created_at, fecha, updated_at) los fija exclusivamente este código.
 *  - Un documento existente nunca se sobreescribe: solo se completan campos
 *    ausentes y se actualiza updated_at.
 */
const booleanoForm = z.preprocess((v) => {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') {
        const s = v.trim().toLowerCase();
        if (s === 'true') return true;
        if (s === 'false') return false;
    }
    return v;
}, z.boolean());

const textoOpcional = (max: number) =>
    z.preprocess(
        (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
        z.string().trim().max(max).optional()
    );

const numeroOpcional = (min: number, max: number, entero = false) =>
    z.preprocess((v) => {
        if (typeof v === 'number') return v;
        if (typeof v === 'string' && v.trim() !== '') {
            const n = Number(v);
            return Number.isNaN(n) ? v : n;
        }
        return undefined;
    }, (entero ? z.number().int() : z.number()).min(min).max(max).optional());

const leadSchema = z.object({
    nombre: z.string().trim().min(3, { message: "El nombre debe tener al menos 3 caracteres" }).max(120),
    celular: z.preprocess(
        (v) => (typeof v === 'string' ? v.replace(/\D/g, '') : v),
        z.string().regex(/^(3\d{9}|573\d{9})$/, { message: "El celular debe ser válido (10 dígitos)" })
    ),
    moto_interes: z.string().trim().min(1).max(120).default("General"), // [FIXED] Standardized
    motivo_inscripcion: z.string().trim().min(1, { message: "Por favor selecciona un motivo válido" }).max(120),
    origen: z.string().trim().min(1).max(60).default("WEB_BETA"),
    habeas_data: booleanoForm.refine(val => val === true, {
        message: "Debes aceptar la política de tratamiento de datos."
    }),
    ciudad: textoOpcional(50),
    edad: numeroOpcional(0, 120, true),
    ingresos_mensuales: numeroOpcional(0, 1_000_000_000_000),
    actividad_economica: textoOpcional(100),
    reportado_datacredito: booleanoForm.optional(),
    precio_moto: numeroOpcional(0, 1_000_000_000_000),
    cuota_mensual: numeroOpcional(0, 1_000_000_000_000),
    plazo: numeroOpcional(0, 120, true),
    cuota_inicial: numeroOpcional(0, 1_000_000_000_000),
    eligibility_status: z.enum(['APTO', 'RECHAZADO_AUTO', 'N/A']).optional(),
}).strict();

/** Claves que el cliente puede enviar y que SÍ se persisten. */
const LEAD_ALLOWED_KEYS = new Set(Object.keys(leadSchema.shape));

/**
 * Banderas que envían los formularios vigentes: se ignoran en silencio y
 * jamás se persisten (los fija el servidor). Cualquier otra clave fuera de
 * la allowlist se rechaza.
 */
const LEAD_IGNORED_KEYS = new Set([
    'human_help_requested',
    'chatbot_status',
]);

function normalizarCelularLead(raw: unknown): string {
    const digits = String(raw ?? '').replace(/\D/g, '');
    return digits.length === 10 ? `57${digits}` : digits;
}

function extraerLeadFormData(formData: FormData): Record<string, unknown> | null {
    const raw: Record<string, unknown> = {};
    for (const [key, value] of formData.entries()) {
        if (typeof value !== 'string') return null; // archivos/blobs: fuera de contrato
        const k = key.trim();
        if (k === 'moto_interest') {
            if (!formData.has('moto_interes')) raw.moto_interes = value;
            continue;
        }
        if (LEAD_IGNORED_KEYS.has(k)) continue;
        if (!LEAD_ALLOWED_KEYS.has(k)) return null;
        raw[k] = value;
    }
    return raw;
}

export type LeadState = {
    success?: boolean;
    errors?: {
        nombre?: string[];
        celular?: string[];
        moto_interes?: string[];
        motivo_inscripcion?: string[];
        habeas_data?: string[];
        general?: string[];
    };
    message?: string;
}

/**
 * WEB-SEC-BOT-KEY-EXPOSURE-001 — Disparo al bot para flujos públicos.
 *
 * LeadForm (WEB_COTIZADOR_MODAL) y SmartQuotaSlider (WEB_COTIZADOR_PRO) son
 * visitantes sin sesión admin: no pueden usar `orchestrateCampaign`
 * (admin/superadmin). Por eso el aviso al bot vive aquí, server-side, tras
 * persistir el lead, y se preservan los payloads exactos que antes viajaban
 * desde el cliente. La clave es server-only (`BOT_API_KEY`) y se inyecta en
 * el header canónico `X-Admin-API-Key`. Cualquier fallo se loguea sin
 * secretos y jamás altera el resultado de `submitLead`.
 */
async function dispararBotLeadPublico(params: {
    origen: string;
    phone: string;
    name: string;
    moto: string;
}): Promise<void> {
    const isLeadForm = params.origen === 'WEB_COTIZADOR_MODAL';
    const isSlider = params.origen === 'WEB_COTIZADOR_PRO';
    if (!isLeadForm && !isSlider) return;

    const apiKey = process.env.BOT_API_KEY;
    const baseUrl = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');
    if (!apiKey || !baseUrl) {
        console.error(
            '[submitLead] Puente al bot abortado: variables del servidor ausentes.'
        );
        return;
    }

    const body = isLeadForm
        ? {
              phone: params.phone,
              name: params.name,
              moto: params.moto,
              template_name: 'contactos_impulsa',
          }
        : {
              campaign_id: 'contactos_impulsa',
              phones: [params.phone],
          };

    try {
        await fetch(`${baseUrl}/api/admin/campaign/start`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Admin-API-Key': apiKey,
            },
            body: JSON.stringify(body),
        });
    } catch (botError) {
        console.error('Error disparando el webhook del bot:', botError);
    }
}

export async function submitLead(prevState: LeadState, formData: FormData): Promise<LeadState> {
    // 1. Allowlist estricta: claves desconocidas o valores no textuales se rechazan.
    const rawData = extraerLeadFormData(formData);
    if (!rawData) {
        return {
            success: false,
            errors: { general: ["El formulario contiene campos no permitidos."] },
            message: "El formulario contiene campos no permitidos."
        };
    }

    const validated = leadSchema.safeParse(rawData);
    if (!validated.success) {
        return {
            success: false,
            errors: validated.error.flatten().fieldErrors as LeadState["errors"],
            message: "Por favor corrige los errores del formulario."
        };
    }

    try {
        const adminDb = getDb();

        // 2. [ESTRICTO] Normalización Contrato 12 Dígitos (UNE v7.0.2)
        const normalizedCelular = normalizarCelularLead(validated.data.celular);
        const docRef = adminDb.collection("prospectos").doc(normalizedCelular);

        // 3. [ADMIN SDK] Defaults de servidor: el cliente no fija banderas,
        //    estado, refs ni fechas.
        const ahora = new Date();
        const datos = Object.fromEntries(
            Object.entries(validated.data).filter(([, v]) => v !== undefined)
        ) as Record<string, unknown>;
        datos.nombre = String(datos.nombre).slice(0, 50);
        if (typeof datos.ciudad === 'string') datos.ciudad = datos.ciudad.slice(0, 50);

        const nuevoPayload = {
            ...datos,
            celular: normalizedCelular,
            created_at: ahora,
            fecha: ahora, // Paridad con bulkImport
            status: "PENDING",
            chatbot_status: "ACTIVE",
            human_help_requested: false,
            updated_at: ahora,
        };

        // 4. Transacción: un documento existente no se pisa con datos de otro.
        await adminDb.runTransaction(async (tx: any) => {
            const snap = await tx.get(docRef);
            if (!snap.exists) {
                tx.set(docRef, nuevoPayload);
                return;
            }

            const existente = (snap.data() ?? {}) as Record<string, unknown>;
            const celularExistente = normalizarCelularLead(existente.celular);
            if (celularExistente && celularExistente !== normalizedCelular) {
                // El docId ya está ocupado por otro titular: no se toca.
                throw new Error("LEAD_DOC_MISMATCH");
            }

            // Acotar: solo completar campos ausentes; nunca sobreescribir.
            const soloFaltantes: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(datos)) {
                if (existente[k] === undefined) soloFaltantes[k] = v;
            }
            soloFaltantes.updated_at = ahora;
            tx.set(docRef, soloFaltantes, { merge: true });
        });

        // WEB-SEC-BOT-KEY-EXPOSURE-001: aviso al bot server-side, sin bloquear
        // la confirmación. Solo los dos orígenes públicos con contrato de bot;
        // el resto (p. ej. ADMIN_QUOTE_GENERATOR) no detona nada.
        if (
            validated.data.origen === 'WEB_COTIZADOR_MODAL' ||
            validated.data.origen === 'WEB_COTIZADOR_PRO'
        ) {
            const botParams = {
                origen: validated.data.origen,
                phone: validated.data.celular.replace(/\D/g, ''),
                name: validated.data.nombre,
                moto: validated.data.moto_interes,
            };
            try {
                after(async () => {
                    await dispararBotLeadPublico(botParams);
                });
            } catch (afterError) {
                console.error(
                    'after() no disponible; disparo al bot en segundo plano:',
                    afterError
                );
                void dispararBotLeadPublico(botParams);
            }
        }

        return { success: true, message: "¡Gracias! Un asesor te contactará pronto." };
    } catch (error: any) {
        console.error("Error saving lead (strict contract):", error);
        return {
            success: false,
            message: "No fue posible registrar la solicitud. Intenta de nuevo."
        };
    }
}

// ==========================================
// 2. GESTIÓN DE INVENTARIO (Admin V2)
// ==========================================

// Schema completo para la edición del producto
// Incluye la CORRECCIÓN DE IMAGEN (Estándar: imagen_url)
const productSchema = z.object({
    motoId: z.string(),
    // ESTÁNDAR: imagen_url (snake_case)
    imagen_url: z.string().optional(),
    precio: z.coerce.number().min(0),
    marca: z.string().optional(),
    modelo: z.string().optional(),
    anio: z.coerce.number().optional(),
    isVisible: z.boolean().optional(),
    bono: z.object({
        activo: z.boolean(),
        titulo: z.string(),
        monto: z.coerce.number().min(0),
        fecha_limite: z.string(),
    }).optional(),
});

/**
 * saveProduct (Antiguo updateMotoAction)
 * Función maestra para guardar cambios desde el panel de administración.
 * AHORA: Usa exclusivamente imagen_url
 */
export async function saveProduct(data: z.infer<typeof productSchema>) {
    // 1. Validar Sesión (Seguridad)
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get('__session');

    if (!sessionCookie) {
        return { success: false, message: "No autorizado. Sesión inválida." };
    }

    // 2. Validar Datos de Entrada
    const validated = productSchema.safeParse(data);
    if (!validated.success) {
        console.error("Validation Error:", validated.error);
        return { success: false, message: "Datos inválidos. Revisa los campos." };
    }

    try {
        const adminDb = getDb();
        const { motoId, precio, imagen_url, marca, modelo, anio, isVisible, bono } = validated.data;

        // Configuración de fecha para last_updated (Zona horaria Colombia aprox)
        const offset = 5 * 60 * 60 * 1000; //-5 UTC
        const now = new Date();
        const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
        const colTime = new Date(utc - offset);

        const docRef = adminDb.collection("pagina").doc("catalogo").collection("items").doc(motoId);

        // Objeto de actualización base
        const updatePayload: any = {
            precio: precio,
            last_updated: colTime
        };

        // --- ESTANDARIZACIÓN ---
        // Guardamos 'imagen_url' explícitamente
        if (imagen_url && imagen_url.length > 0) {
            updatePayload.imagen_url = imagen_url;
        }

        // Mapeo de campos opcionales (solo actualizamos si existen)
        if (marca) updatePayload.marca = marca;
        // Nota: A veces el ID es el modelo, pero si tienes campo modelo visual, lo guardamos:
        if (modelo) updatePayload.modelo = modelo;
        if (anio) updatePayload.anio = anio;

        // Manejo de booleano isVisible (mapeado a isVisible en BD)
        if (typeof isVisible === 'boolean') {
            updatePayload.isVisible = isVisible;
        }

        // Actualización de Bonos (si viene el objeto bono)
        if (bono) {
            updatePayload["bono.activo"] = bono.activo;
            updatePayload["bono.titulo"] = bono.titulo;
            updatePayload["bono.monto"] = bono.monto;
            // El Admin SDK no requiere Timestamp.fromDate, acepta Date directamente o string ISO si se guarda así
            updatePayload["bono.fecha_limite"] = new Date(bono.fecha_limite);
        }

        // 3. Escribir en Firestore (Admin SDK update)
        await docRef.update(updatePayload);

        // 4. Limpiar Caché (Para que se vea la remolacha al instante)
        revalidatePath('/pagina/catalogo');
        revalidatePath('/');
        revalidatePath('/admin/inventory');

        return { success: true, message: "Producto actualizado correctamente" };

    } catch (error: any) {
        console.error("Error saving product:", error);
        return { success: false, message: `Error al guardar producto: ${error.message || 'Excepción desconocida'}` };
    }
}

// ==========================================
// 3. AUTENTICACIÓN (Login Beta)
// ==========================================

export async function loginAction(prevState: any, formData: FormData) {
    const email = formData.get("email");
    const password = formData.get("password");

    // Credenciales Hardcoded (Fase Beta)
    if (email === "admin@tiendalasmotos.com" && password === "admin123") {
        const cookieStore = await cookies();

        cookieStore.set('__session', 'authenticated', {
            httpOnly: true,
            secure: true,
            path: '/',
            maxAge: 60 * 60 * 24, // 1 día
            sameSite: 'lax',
        });

        return { success: true, message: "Ingreso exitoso" };
    }

    return { success: false, message: "Credenciales incorrectas. Intenta de nuevo." };
}
// ==========================================
// 4. CONFIGURACIÓN FINANCIERA (Matrículas)
// ==========================================

const matrixRowSchema = z.object({
    id: z.string(),
    label: z.string(),
    category: z.string().optional(),
    minCC: z.coerce.number().optional(),
    maxCC: z.coerce.number().optional(),
    registrationCredit: z.coerce.number().min(0),
    registrationCash: z.coerce.number().min(0),
});

const financialMatrixSchema = z.object({
    rows: z.array(matrixRowSchema),
    lastUpdated: z.string().optional(),
});

/** Mensaje único de rechazo por rol/estado para la mutación de configuración financiera. */
const MENSAJE_PERMISO_DENEGADO = 'Permiso denegado: se requiere rol admin o superadmin activo';

type GuardAdminFinanciero =
    | { ok: true; uid: string; email: string }
    | { ok: false; message: string };

/**
 * Guard de autorización para mutaciones de `financial_config`.
 *
 * El Admin SDK ignora `firestore.rules` (que ya exige `esAdminActivo()`), por lo
 * que esta Server Action es la barrera efectiva. Contrato:
 *  - Cookie `__session` obligatoria (session cookie oficial creada en login).
 *  - `verifySessionCookie` valida la firma; el email se canonicaliza.
 *  - `sys_admin_users/{email}` por docId debe existir, tener `active === true`
 *    (chequeo estricto) y rol canónico `admin` o `superadmin` (`resolverRol`
 *    tolera el campo legacy `role`).
 * Fail-closed: cualquier excepción o dato ausente deniega la escritura.
 */
async function requireAdminFinancieroActivo(): Promise<GuardAdminFinanciero> {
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

        return { ok: true, uid: decoded.uid, email };
    } catch (error) {
        console.error('[financial-params] Verificación de sesión falló:', error);
        return { ok: false, message: 'No autorizado. Sesión inválida.' };
    }
}

/**
 * saveFinancialParams
 * Acción de servidor para guardar la matriz de parámetros financieros.
 * Implementa guard de rol+activo, validación estructural mediante Zod y
 * reporte de errores detallado.
 */
export async function saveFinancialParams(data: any) {
    try {
        // Guard de rol ANTES de validar y de cualquier escritura: solo
        // admin/superadmin activos pueden mutar configuración financiera.
        const guard = await requireAdminFinancieroActivo();
        if (!guard.ok) {
            return { success: false, message: guard.message };
        }

        const validated = financialMatrixSchema.safeParse(data);
        if (!validated.success) {
            const errorDetails = validated.error.errors.map(e => `${e.path.join('.')}: ${e.message}`).join(', ');
            return { success: false, message: `Datos de matriz inválidos: ${errorDetails}` };
        }

        // [ADMIN SDK LOCK] Bypassing security rules for trusted config mutation.
        // El bypass es intencional SOLO después de requireAdminFinancieroActivo():
        // el Admin SDK ignora firestore.rules (allow write: if esAdminActivo()),
        // por lo que el guard de rol/activo de arriba es la barrera efectiva.
        const adminDb = getDb();
        const docRef = adminDb.collection('financial_config').doc('general').collection('global_params').doc('global_params');
        
        await docRef.set({ rows: validated.data.rows }, { merge: true });

        // revalidatePath temporalmente deshabilitado para descartar fallos de caché/renderizado post-mutación
        return { success: true, message: "Parámetros actualizados correctamente" };
    } catch (error: any) {
        // Reporte de diagnóstico crudo para forzar transparencia en el error
        const errMsg = error?.message || "Excepción sin mensaje";
        const errStack = (error?.stack || "").substring(0, 100);
        return { 
            success: false, 
            message: `CRASH_REPORT: ${errMsg} | ${errStack}` 
        };
    }
}
// ==========================================
// 5. GESTIÓN DE PROSPECTOS (UNE v7.0.0)
// ==========================================

const prospectUpdateSchema = z.object({
    document_id: z.string(),
    updates: z.object({
        // PII
        nombre: z.string().max(50).optional(),
        ciudad: z.string().max(50).optional(),

        // Compliance
        habeas_data: z.boolean().optional(),
        habeas_data_sent: z.boolean().optional(),

        // Funnel
        moto_interes: z.string().optional(),
        moto_offered: z.string().optional(),
        moto_confirmada: z.boolean().optional(),
        forma_pago: z.string().optional(),

        // Crédito
        ocupacion: z.string().optional(),
        ingresos: z.coerce.number().optional(),
        gastos: z.coerce.number().optional(),
        datacredito: z.string().optional(),
        vivienda: z.enum(['Propia', 'Familiar', 'Arrendada']).optional(),
        servicios_publicos: z.string().optional(),
        plan_celular: z.string().optional(),

        // Simulación
        cuota_simulada: z.coerce.number().optional(),
        plazo_simulado: z.literal(24).default(24),
        score_resultado: z.coerce.number().optional(),
        entidad_simulada: z.literal("Crediorbe").default("Crediorbe"),

        // Gestión
        // [WEB-OBS-1.3] Estandarización de Estados v8.1.1: DONE → CLOSED
        status: z.enum(['PENDING', 'IN_PROGRESS', 'CLOSED', 'DISCARDED']).optional(),
        chatbot_status: z.enum(['ACTIVE', 'PAUSED']).optional(),
        notes: z.any().optional(), // Allow arrayUnion or array of objects

        // [WEB-OBS-1.3] Observabilidad de Herramientas IA (Bot v9.7.0)
        active_tool: z.string().optional(),
        tool_status: z.enum(['IDLE', 'RUNNING', 'COMPLETED', 'FAILED']).optional(),
    }).passthrough(), // [PASSTHROUGH] Permitir campos inyectados por el Bot (ai_summary, etc.)
});

/**
 * updateProspectAction
 * Actualiza un prospecto siguiendo el estándar UNE v7.0.1 (Estructura document_id + updates).
 */
export async function updateProspectAction(data: any) {
    // 1. Validar Sesión
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get('__session');

    if (!sessionCookie) {
        return { success: false, message: "No autorizado." };
    }

    // 2. Validar Datos (Contrato v7.0.1)
    const validated = prospectUpdateSchema.safeParse(data);
    if (!validated.success) {
        console.error("Validation Error (Prospect v7.0.1):", validated.error.format());
        return { success: false, message: "Error de contrato UNE v7.0.1 (Verificar document_id y updates)" };
    }

    try {
        const adminDb = getDb();
        const { document_id, updates } = validated.data;

        // Truncar PII (Regla de Negocio)
        if (updates.nombre) updates.nombre = updates.nombre.substring(0, 50);
        if (updates.ciudad) updates.ciudad = updates.ciudad.substring(0, 50);

        // Inyectar Metadatos Obligatorios en el Servidor
        const finalPayload = {
            ...updates,
            updated_at: new Date() // Sincronización automática con Firestore
        };

        const docRef = adminDb.collection("prospectos").doc(document_id);
        await docRef.update(finalPayload);

        revalidatePath('/admin/prospectos');
        return { success: true, message: "Prospecto actualizado correctamente" };

    } catch (error: any) {
        console.error("Error updating prospect (v7.0.1):", error);
        return { success: false, message: `Error de servidor: ${error.message || 'Excepción desconocida'}` };
    }
}

// ==========================================
// 6. CARGA MASIVA (Bulk Import v1.1)
// ==========================================

export async function bulkImportProspectsAction(
    prospects: any[],
    wa_config?: { template_name?: string; phone_number_id?: string }
) {
    // 1. Validar Sesión
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get('__session');

    if (!sessionCookie) {
        return { success: false, message: "No autorizado." };
    }

    if (!prospects || !Array.isArray(prospects)) {
        return { success: false, message: "Datos de importación inválidos." };
    }

    // Límite de Batch de Firestore es 500
    const limitedProspects = prospects.slice(0, 500);
    const adminDb = getDb();
    const batch = adminDb.batch();

    let createdCount = 0;
    let updatedCount = 0;
    let failedCount = 0;

    try {
        // 1. [ESTRICTO] Sanitizar payload asegurando document_id y descartar inválidos antes de tocar el SDK
        const validProspects = limitedProspects.map(p => {
            p.document_id = p.document_id || p.celular; // Mapeo de seguridad final
            return p;
        }).filter(p => p.document_id && typeof p.document_id === 'string' && p.document_id.trim() !== '');

        // Sumar al contador de fallos aquellos que no pasaron el filtro nulo
        failedCount += (limitedProspects.length - validProspects.length);

        // Check de finalización anticipada si no hay registros válidos
        if (validProspects.length === 0) {
             return {
                success: true,
                report: { total: limitedProspects.length, created: 0, updated: 0, failed: failedCount }
             };
        }

        // Obtener todas las referencias y verificar existencia para el reporte
        const docRefs = validProspects.map(p => adminDb.collection("prospectos").doc(p.document_id));
        const snapshots = await adminDb.getAll(...docRefs);
        
        const existenceMap = new Map<string, boolean>();
        snapshots.forEach((snap: any) => {
            existenceMap.set(snap.id, snap.exists);
        });

        for (const prospect of validProspects) {
            let { document_id, ...data } = prospect;

            if (!document_id) {
                failedCount++;
                continue;
            }

            document_id = String(document_id).replace(/\D/g, "");
            if (document_id.length === 10) {
                document_id = "57" + document_id;
            }

            // 1. Normalización y Casting (Regla Tobias & UNE v7.0.2)
            const exists = existenceMap.get(document_id);
            const updates: any = {
                updated_at: new Date(),
                // [UI-HOMOLOGACION-PENDING-001] Estándar v2.0.0: status siempre en inglés canónico
                status: data.status || data.STATUS || "PENDING",
                // [ESTÁNDAR UNE v7.0.2] Forzar mapeo de la llave principal al campo celular
                celular: document_id,
                metadata: {
                    source: 'BULK_IMPORT_V2.0',
                    imported_at: new Date().toISOString(),
                    // [ARCH-BULK-META-008] Persistir wa_config en metadata.whatsapp SOLO si fue provisto
                    // Contrato JSON Voorhees v2.0.0: never write empty object to Firestore
                    ...(wa_config && (wa_config.template_name || wa_config.phone_number_id)
                        ? {
                            whatsapp: {
                                ...(wa_config.template_name ? { template_name: wa_config.template_name } : {}),
                                ...(wa_config.phone_number_id ? { phone_number_id: wa_config.phone_number_id } : {}),
                            }
                          }
                        : {}
                    ),
                }
            };

            // Mapeo selectivo con Lógica de Preservación (No-Sobrescritura)
            // Solo incluimos campos que no estén vacíos en el CSV
            const mapField = (csvKey: string, dbKey: string, transform?: (val: any) => any) => {
                const val = data[csvKey];
                if (val !== undefined && val !== null && val !== "") {
                    updates[dbKey] = transform ? transform(val) : val;
                }
            };

            mapField('nombre', 'nombre', (v) => String(v).substring(0, 50));
            mapField('ciudad', 'ciudad', (v) => String(v).substring(0, 50));
            // Sanitización Automática (Auto-Clean): elimiar residuales de Excel/CSV
            mapField('moto_interes', 'moto_interes', (v) => String(v).replace(/;/g, '').trim());
            mapField('forma_pago', 'forma_pago');
            mapField('ocupacion', 'ocupacion');
            mapField('ingresos', 'ingresos', Number);
            mapField('gastos', 'gastos', Number);
            mapField('datacredito', 'datacredito');
            mapField('vivienda', 'vivienda');
            mapField('servicios_publicos', 'servicios_publicos'); // String "Si"/"No"
            mapField('plan_celular', 'plan_celular'); // String "Si"/"No"
            
            // [LEGAL-V8.0.0] Direct mapping of habeas_data boolean
            mapField('habeas_data', 'habeas_data', (v) => v === 'Si' || v === true);

            // Campos obligatorios para nuevos registros
            if (!exists) {
                updates.fecha = new Date();
                updates.origen = "BULK_IMPORT_V1.2";
                updates.plazo_simulado = 24;
                updates.entidad_simulada = "Crediorbe";
                createdCount++;
            } else {
                updatedCount++;
            }

            updates.updated_at = new Date();
            // [ESTRICTO] Contrato Único de Datos: Asegurar llave ancla inmediatamente antes del merge
            updates.celular = document_id;

            const docRef = adminDb.collection("prospectos").doc(document_id);
            batch.set(docRef, updates, { merge: true });
        }

        await batch.commit();
        revalidatePath('/admin/prospectos');

        return {
            success: true,
            report: {
                total: limitedProspects.length,
                created: createdCount,
                updated: updatedCount,
                failed: failedCount
            }
        };

    } catch (error: any) {
        console.error('Error en bulkImport:', error);
        return { 
            success: false, 
            message: error instanceof Error ? error.message : "Error desconocido en la carga masiva."
        };
    }
}
