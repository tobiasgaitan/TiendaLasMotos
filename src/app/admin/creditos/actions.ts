'use server';

import { z } from "zod";
import { getDb } from "@/lib/firebase-admin";
import { moneySchema, intSchema } from "@/lib/actions/creditos-schemas";
import { runAction, withAuthAndAudit } from "@/lib/actions/run-action";
import type { ActionResult } from "@/lib/actions/result";

/**
 * Server Actions core — Módulo de Gestión de Créditos y Renting (Fase 9).
 *
 * - OVERRIDE QWEN #3: `registrado_por` = uid VERIFICADO por `verifyIdToken()`.
 *   NUNCA se acepta un uid sin verificar.
 * - OVERRIDE QWEN #4: el ledger `historial_auditoria` es append-only vía `add()`.
 *   PROHIBIDO batch.set()/set()/update()/delete() sobre el ledger.
 * - Prohibido `delete()` físico en todas las colecciones (baja lógica).
 */

// ==========================================
// 0. Tipos y núcleo compartido (movido a src/lib/actions)
// ==========================================


// ==========================================
// 2. Utilidades
// ==========================================

function normalizarCelular(raw: string): string | null {
    const digits = String(raw ?? '').replace(/\D/g, '');
    if (digits.length === 10) return '57' + digits; // tolerancia legacy
    if (digits.length === 12 && digits.startsWith('57')) return digits;
    return null; // prohibido null-masking silencioso
}

function parseFechaISO(raw: unknown): Date | null {
    if (raw === undefined || raw === null || raw === '') return null;
    const d = new Date(String(raw));
    return isNaN(d.getTime()) ? null : d;
}

// Normaliza a Date valores ya persistidos (Timestamp de Firestore, Date o ISO).
function toDateValue(v: unknown): Date | null {
    if (!v) return null;
    if (v instanceof Date) return v;
    const t = v as { toDate?: () => Date };
    if (typeof t.toDate === 'function') {
        try { return t.toDate(); } catch { return null; }
    }
    const d = new Date(String(v));
    return isNaN(d.getTime()) ? null : d;
}

async function getNextNumeroCredito(): Promise<string> {
    // Correlativo aditivo CRE-YYYY-XXXX en configuracion/counters (SSOT quotation.ts).
    // Prohibida colección nueva de contadores; { merge: true } no toca quotation*.
    const adminDb = getDb();
    const year = new Date().getFullYear();
    const counterRef = adminDb.collection('configuracion').doc('counters');
    const numero = await adminDb.runTransaction(async (t: any) => {
        const snap = await t.get(counterRef);
        let count = 0;
        if (snap.exists) {
            const data = snap.data() as { creditoCount?: number; creditoYear?: number } | undefined;
            count = data && data.creditoYear === year ? (data.creditoCount || 0) : 0;
        }
        const next = count + 1;
        t.set(counterRef, { creditoCount: next, creditoYear: year }, { merge: true });
        return `CRE-${year}-${String(next).padStart(4, '0')}`;
    });
    return numero as string;
}

// ==========================================
// 3. CRUD creditos
// ==========================================

const vehiculoSchema = z.object({
    placa: z.string().min(1).transform((s) => s.trim().toUpperCase()),
    marca: z.string().optional(),
    modelo: z.string().optional(),
    anio: intSchema.optional(),
    color: z.string().optional(),
    chasis: z.string().optional(),
    numeracion_motor: z.string().optional(),
    fecha_entrega: z.string().optional(),
});

const condicionesSchema = z.object({
    porcentaje_comision: moneySchema,
    valor_cuota: moneySchema,
    excluir_domingos: z.boolean(),
    modalidad_credito: z.enum(['renting', 'credito', 'contado']),
    fecha_inicio_cobro: z.string().optional(),
    fecha_fin_cobro: z.string().optional(),
});

const asignacionesSchema = z.object({
    email_admin: z.string().min(1),
    email_usuario: z.string().min(1),
    email_inversor: z.string().min(1),
});

const creditoSchema = z.object({
    id_cliente: z.string().min(1),
    fecha_registro: z.string().optional(),
    vehiculo: vehiculoSchema,
    condiciones: condicionesSchema,
    asignaciones: asignacionesSchema,
});

const createCreditoImpl = withAuthAndAudit<
    z.infer<typeof creditoSchema>,
    ActionResult
>(
    {
        name: 'createCredito',
        schema: creditoSchema,
        invalidMessage: 'Datos del crédito inválidos. Revisa los campos.',
        permission: { coleccion: 'creditos', accion: 'create' },
        revalidate: ['/admin/creditos'],
        errorPrefix: 'Error al crear el crédito',
    },
    async ({ db, actor: me, input: data, audit }): Promise<ActionResult> => {
        // FK: el cliente debe existir y estar activo (prohibido huérfano silencioso)
        const clienteSnap = await db
            .collection('clientes_credito')
            .doc(data.id_cliente)
            .get();
        if (
            !clienteSnap.exists ||
            (clienteSnap.data() as { activo?: boolean } | undefined)?.activo === false
        ) {
            return { success: false, message: 'El cliente no existe o está inactivo.' };
        }

        const fechaRegistro = parseFechaISO(data.fecha_registro) ?? new Date();

        // Fechas opcionales: '' = no persistir; valor no parseable = error explícito.
        const {
            fecha_entrega: rawFechaEntrega,
            chasis: rawChasis,
            numeracion_motor: rawNumeracionMotor,
            ...vehiculoBase
        } = data.vehiculo;
        const fechaEntrega = parseFechaISO(rawFechaEntrega);
        if (rawFechaEntrega && !fechaEntrega) {
            return { success: false, message: 'La fecha de entrega del vehículo no es válida.' };
        }

        const {
            fecha_inicio_cobro: rawInicioCobro,
            fecha_fin_cobro: rawFinCobro,
            ...condicionesBase
        } = data.condiciones;
        const fechaInicioCobro = parseFechaISO(rawInicioCobro);
        if (rawInicioCobro && !fechaInicioCobro) {
            return { success: false, message: 'La fecha de inicio de cobro no es válida.' };
        }
        const fechaFinCobro = parseFechaISO(rawFinCobro);
        if (rawFinCobro && !fechaFinCobro) {
            return { success: false, message: 'La fecha de fin de cobro no es válida.' };
        }
        if (fechaInicioCobro && fechaFinCobro && fechaFinCobro < fechaInicioCobro) {
            return { success: false, message: 'La fecha fin de cobro no puede ser anterior a la fecha inicio de cobro.' };
        }

        // Mapas sin strings vacíos: los campos nuevos solo se escriben si tienen valor.
        const vehiculo = {
            ...vehiculoBase,
            ...(rawChasis?.trim() ? { chasis: rawChasis.trim() } : {}),
            ...(rawNumeracionMotor?.trim() ? { numeracion_motor: rawNumeracionMotor.trim() } : {}),
            ...(fechaEntrega ? { fecha_entrega: fechaEntrega } : {}),
        };
        const condiciones = {
            ...condicionesBase,
            ...(fechaInicioCobro ? { fecha_inicio_cobro: fechaInicioCobro } : {}),
            ...(fechaFinCobro ? { fecha_fin_cobro: fechaFinCobro } : {}),
        };

        const numero_credito = await getNextNumeroCredito();
        const payload = {
            id_cliente: data.id_cliente.trim(),
            fecha_registro: fechaRegistro,
            vehiculo,
            condiciones,
            asignaciones: data.asignaciones,
            numero_credito,
            registrado_por: me.uid,
            registrado_por_email: me.email ?? null,
            created_at: new Date(),
            updated_at: new Date(),
            activo: true,
        };
        const docRef = await db.collection('creditos').add(payload);
        await audit({
            coleccion: 'creditos',
            documentoId: docRef.id,
            operacion: 'CREATE',
            antes: null,
            despues: {
                ...payload,
                fecha_registro: fechaRegistro.toISOString(),
                vehiculo: {
                    ...vehiculo,
                    ...(fechaEntrega ? { fecha_entrega: fechaEntrega.toISOString() } : {}),
                },
                condiciones: {
                    ...condiciones,
                    ...(fechaInicioCobro ? { fecha_inicio_cobro: fechaInicioCobro.toISOString() } : {}),
                    ...(fechaFinCobro ? { fecha_fin_cobro: fechaFinCobro.toISOString() } : {}),
                },
            },
        });
        return {
            success: true,
            message: 'Crédito creado correctamente.',
            id: docRef.id,
            numero_credito,
        };
    }
);

export async function createCredito(input: unknown, actor: unknown): Promise<ActionResult> {
    return createCreditoImpl(input, actor);
}

const creditoPatchSchema = z.object({
    vehiculo: vehiculoSchema.partial().optional(),
    condiciones: condicionesSchema.partial().optional(),
    asignaciones: asignacionesSchema.partial().optional(),
});

const updateCreditoSchema = z.object({
    id: z.string(),
    patch: creditoPatchSchema,
});

const softDeleteCreditoSchema = z.object({
    id: z.string(),
    motivo: z.unknown(),
});

export async function updateCredito(id: string, patch: unknown, actor: unknown): Promise<ActionResult> {
    return runAction<z.infer<typeof updateCreditoSchema>, ActionResult>(
        {
            name: 'updateCredito',
            schema: updateCreditoSchema,
            invalidMessage: 'Datos de actualización inválidos.',
            permission: { coleccion: 'creditos', accion: 'update' },
            revalidate: ['/admin/creditos'],
            errorPrefix: 'Error al actualizar el crédito',
        },
        { id, patch },
        actor,
        async ({ db, actor: me, input, audit }): Promise<ActionResult> => {
            const docRef = db.collection('creditos').doc(input.id);
            const snap = await docRef.get();
            if (!snap.exists) {
                return { success: false, message: 'El crédito no existe.' };
            }
            const antes = snap.data() as Record<string, unknown>;
            if ((antes as { activo?: boolean }).activo === false) {
                return { success: false, message: 'El crédito está dado de baja.' };
            }

            // numero_credito y fecha_registro son inmutables: si vienen, se descartan y loguean.
            const rawPatch = (patch ?? {}) as Record<string, unknown>;
            if ('numero_credito' in rawPatch || 'fecha_registro' in rawPatch) {
                console.warn('[creditos] updateCredito: intento de modificar numero_credito/fecha_registro — descartado', { id });
            }

            const updates: Record<string, unknown> = {
                ...input.patch,
                updated_at: new Date(),
                actualizado_por: me.uid,
            };

            // Integridad aditiva: el patch puede traer solo un subconjunto de llaves.
            // Se fusiona con el documento actual para no borrar campos no expuestos
            // por la UI de edición (chasis, numeracion_motor, fechas de entrega/cobro).
            if (input.patch.vehiculo) {
                const { fecha_entrega: rawFechaEntrega, ...vehiculoPatch } = input.patch.vehiculo;
                const fechaEntrega = parseFechaISO(rawFechaEntrega);
                if (rawFechaEntrega && !fechaEntrega) {
                    return { success: false, message: 'La fecha de entrega del vehículo no es válida.' };
                }
                updates.vehiculo = {
                    ...((antes.vehiculo ?? {}) as Record<string, unknown>),
                    ...vehiculoPatch,
                    ...(fechaEntrega ? { fecha_entrega: fechaEntrega } : {}),
                };
            }
            if (input.patch.condiciones) {
                const {
                    fecha_inicio_cobro: rawInicio,
                    fecha_fin_cobro: rawFin,
                    ...condicionesPatch
                } = input.patch.condiciones;
                const inicio = parseFechaISO(rawInicio);
                if (rawInicio && !inicio) {
                    return { success: false, message: 'La fecha de inicio de cobro no es válida.' };
                }
                const fin = parseFechaISO(rawFin);
                if (rawFin && !fin) {
                    return { success: false, message: 'La fecha de fin de cobro no es válida.' };
                }
                const condicionesMerged: Record<string, unknown> = {
                    ...((antes.condiciones ?? {}) as Record<string, unknown>),
                    ...condicionesPatch,
                    ...(inicio ? { fecha_inicio_cobro: inicio } : {}),
                    ...(fin ? { fecha_fin_cobro: fin } : {}),
                };
                const inicioMerged = toDateValue(condicionesMerged.fecha_inicio_cobro);
                const finMerged = toDateValue(condicionesMerged.fecha_fin_cobro);
                if (inicioMerged && finMerged && finMerged < inicioMerged) {
                    return { success: false, message: 'La fecha fin de cobro no puede ser anterior a la fecha inicio de cobro.' };
                }
                updates.condiciones = condicionesMerged;
            }

            await docRef.update(updates);
            const despues = { ...antes, ...updates };
            await audit({
                coleccion: 'creditos',
                documentoId: input.id,
                operacion: 'UPDATE',
                antes,
                despues,
            });
            return {
                success: true,
                message: 'Crédito actualizado correctamente.',
                id: input.id,
            };
        }
    );
}

export async function softDeleteCredito(id: string, motivo: string, actor: unknown): Promise<ActionResult> {
    return runAction<z.infer<typeof softDeleteCreditoSchema>, ActionResult>(
        {
            name: 'softDeleteCredito',
            schema: softDeleteCreditoSchema,
            revalidate: ['/admin/creditos'],
            errorPrefix: 'Error al dar de baja el crédito',
        },
        { id, motivo },
        actor,
        async ({
            db,
            actor: me,
            input,
            requirePermiso,
            audit,
        }): Promise<ActionResult> => {
            if (!input.motivo || !String(input.motivo).trim()) {
                return { success: false, message: 'La baja exige un motivo.' };
            }

            await requirePermiso('creditos', 'update');

            const docRef = db.collection('creditos').doc(input.id);
            const snap = await docRef.get();
            if (!snap.exists) {
                return { success: false, message: 'El crédito no existe.' };
            }
            const antes = snap.data() as Record<string, unknown>;
            const updates = {
                activo: false,
                motivo_baja: String(input.motivo).trim(),
                fecha_baja: new Date(),
                baja_por: me.uid,
                updated_at: new Date(),
                actualizado_por: me.uid,
            };
            await docRef.update(updates);
            await audit({
                coleccion: 'creditos',
                documentoId: input.id,
                operacion: 'SOFT_DELETE',
                antes,
                despues: { ...antes, ...updates },
            });
            return {
                success: true,
                message: 'Crédito dado de baja correctamente.',
                id: input.id,
            };
        }
    );
}

// ==========================================
// 4. Alta/edición/baja de clientes_credito (NAMING LOCK)
// ==========================================

const clienteSchema = z.object({
    cedula: z.string().min(1).transform((s) => s.trim()),
    nombres: z.string().min(1).transform((s) => s.trim()),
    celular: z.string().min(1),
    direccion: z.string().min(1).transform((s) => s.trim()),
    fecha_registro: z.string().optional(),
    tipo_documento: z.enum(['CC', 'CE', 'NIT', 'PPT']).optional(),
    apellidos: z.string().optional(),
    email: z.string().email().optional().or(z.literal('').transform(() => undefined)),
    ciudad: z.string().optional(),
});

const createClienteCreditoImpl = withAuthAndAudit<
    z.infer<typeof clienteSchema>,
    ActionResult
>(
    {
        name: 'createClienteCredito',
        schema: clienteSchema,
        invalidMessage: 'Datos del cliente inválidos. Revisa los campos.',
        permission: { coleccion: 'clientes_credito', accion: 'create' },
        revalidate: ['/admin/creditos'],
        errorPrefix: 'Error al crear el cliente',
    },
    async ({ db, actor: me, input: data, audit }): Promise<ActionResult> => {
        // Normalización 12 dígitos (contrato UNE); tolera legacy 10 dígitos.
        const celular = normalizarCelular(data.celular);
        if (!celular) {
            return {
                success: false,
                message:
                    'El celular no es normalizable (se esperan 10 o 12 dígitos).',
            };
        }

        // Duplicado por cedula (clave canónica de documento)
        const dup = await db
            .collection('clientes_credito')
            .where('cedula', '==', data.cedula)
            .limit(1)
            .get();
        if (!dup.empty) {
            return {
                success: false,
                message: 'Ya existe un cliente con esa cédula.',
            };
        }

        const fechaRegistro = parseFechaISO(data.fecha_registro) ?? new Date();
        const payload: Record<string, unknown> = {
            cedula: data.cedula,
            nombres: data.nombres,
            celular,
            direccion: data.direccion,
            fecha_registro: fechaRegistro,
            registrado_por: me.uid,
            registrado_por_email: me.email ?? null,
            updated_at: new Date(),
            activo: true,
        };
        // Extensiones aditivas opcionales (solo si vienen)
        if (data.tipo_documento) payload.tipo_documento = data.tipo_documento;
        if (data.apellidos) payload.apellidos = data.apellidos.trim();
        if (data.email) payload.email = data.email;
        if (data.ciudad) payload.ciudad = data.ciudad.trim();

        const docRef = await db
            .collection('clientes_credito')
            .add(payload);
        await audit({
            coleccion: 'clientes_credito',
            documentoId: docRef.id,
            operacion: 'CREATE',
            antes: null,
            despues: {
                ...payload,
                fecha_registro: fechaRegistro.toISOString(),
            },
        });
        return {
            success: true,
            message: 'Cliente creado correctamente.',
            id: docRef.id,
        };
    }
);

export async function createClienteCredito(input: unknown, actor: unknown): Promise<ActionResult> {
    return createClienteCreditoImpl(input, actor);
}

const clientePatchSchema = z.object({
    cedula: z.string().min(1).transform((s) => s.trim()).optional(),
    nombres: z.string().min(1).transform((s) => s.trim()).optional(),
    celular: z.string().min(1).optional(),
    direccion: z.string().min(1).transform((s) => s.trim()).optional(),
    tipo_documento: z.enum(['CC', 'CE', 'NIT', 'PPT']).optional(),
    apellidos: z.string().optional(),
    email: z.string().email().optional(),
    ciudad: z.string().optional(),
});

const updateClienteCreditoSchema = z.object({
    id: z.string(),
    patch: clientePatchSchema,
});

const softDeleteClienteCreditoSchema = z.object({
    id: z.string(),
    motivo: z.unknown(),
});

export async function updateClienteCredito(id: string, patch: unknown, actor: unknown): Promise<ActionResult> {
    return runAction<z.infer<typeof updateClienteCreditoSchema>, ActionResult>(
        {
            name: 'updateClienteCredito',
            schema: updateClienteCreditoSchema,
            invalidMessage: 'Datos de actualización inválidos.',
            permission: { coleccion: 'clientes_credito', accion: 'update' },
            revalidate: ['/admin/creditos'],
            errorPrefix: 'Error al actualizar el cliente',
        },
        { id, patch },
        actor,
        async ({ db, actor: me, input, audit }): Promise<ActionResult> => {
            const docRef = db
                .collection('clientes_credito')
                .doc(input.id);
            const snap = await docRef.get();
            if (!snap.exists) {
                return { success: false, message: 'El cliente no existe.' };
            }
            const antes = snap.data() as Record<string, unknown>;

            // fecha_registro es inmutable: si viene en el patch, se descarta y loguea.
            const rawPatch = (patch ?? {}) as Record<string, unknown>;
            if ('fecha_registro' in rawPatch) {
                console.warn(
                    '[creditos] updateClienteCredito: intento de modificar fecha_registro — descartado',
                    { id: input.id }
                );
            }

            const data = input.patch;
            const updates: Record<string, unknown> = {
                updated_at: new Date(),
                actualizado_por: me.uid,
            };
            if (data.nombres !== undefined) updates.nombres = data.nombres;
            if (data.direccion !== undefined) updates.direccion = data.direccion;
            if (data.tipo_documento !== undefined) {
                updates.tipo_documento = data.tipo_documento;
            }
            if (data.apellidos !== undefined) {
                updates.apellidos = data.apellidos.trim();
            }
            if (data.email !== undefined) updates.email = data.email;
            if (data.ciudad !== undefined) {
                updates.ciudad = data.ciudad.trim();
            }
            if (data.celular !== undefined) {
                const celular = normalizarCelular(data.celular);
                if (!celular) {
                    return {
                        success: false,
                        message: 'El celular no es normalizable.',
                    };
                }
                updates.celular = celular;
            }
            if (data.cedula !== undefined) {
                // cedula editable solo si no colisiona con otro doc
                const dup = await db
                    .collection('clientes_credito')
                    .where('cedula', '==', data.cedula)
                    .get();
                const colision = dup.docs.some(
                    (d: any) => d.id !== input.id
                );
                if (colision) {
                    return {
                        success: false,
                        message: 'Otra ficha ya usa esa cédula.',
                    };
                }
                updates.cedula = data.cedula;
            }

            await docRef.update(updates);
            await audit({
                coleccion: 'clientes_credito',
                documentoId: input.id,
                operacion: 'UPDATE',
                antes,
                despues: { ...antes, ...updates },
            });
            return {
                success: true,
                message: 'Cliente actualizado correctamente.',
                id: input.id,
            };
        }
    );
}

export async function softDeleteClienteCredito(id: string, motivo: string, actor: unknown): Promise<ActionResult> {
    return runAction<
        z.infer<typeof softDeleteClienteCreditoSchema>,
        ActionResult
    >(
        {
            name: 'softDeleteClienteCredito',
            schema: softDeleteClienteCreditoSchema,
            revalidate: ['/admin/creditos'],
            errorPrefix: 'Error al dar de baja el cliente',
        },
        { id, motivo },
        actor,
        async ({
            db,
            actor: me,
            input,
            requirePermiso,
            audit,
        }): Promise<ActionResult> => {
            if (!input.motivo || !String(input.motivo).trim()) {
                return { success: false, message: 'La baja exige un motivo.' };
            }

            await requirePermiso('clientes_credito', 'update');

            const docRef = db
                .collection('clientes_credito')
                .doc(input.id);
            const snap = await docRef.get();
            if (!snap.exists) {
                return { success: false, message: 'El cliente no existe.' };
            }
            const antes = snap.data() as Record<string, unknown>;
            const updates = {
                activo: false,
                motivo_baja: String(input.motivo).trim(),
                fecha_baja: new Date(),
                baja_por: me.uid,
                updated_at: new Date(),
                actualizado_por: me.uid,
            };
            await docRef.update(updates);
            await audit({
                coleccion: 'clientes_credito',
                documentoId: input.id,
                operacion: 'SOFT_DELETE',
                antes,
                despues: { ...antes, ...updates },
            });
            return {
                success: true,
                message: 'Cliente dado de baja correctamente.',
                id: input.id,
            };
        }
    );
}
