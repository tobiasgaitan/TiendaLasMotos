'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/lib/firebase-admin';
import { requirePermiso } from '@/lib/auth/require-permiso';
import {
    requireActorInventario,
    validarActor,
} from '@/lib/actions/inventario-actor';
import {
    RENOMBRE_LIMITE_REFERENCIAS,
    renombrarCategoriaRepuestoSchema,
} from '@/lib/actions/categorias-repuestos-schemas';
import type { InventarioActionResult } from '@/types/inventario';

/**
 * WEB-INV-053 — Rename de categoría canónica con migración acotada.
 *
 * La clave documental (docId) es inmutable: solo cambia el campo `nombre` de
 * `categorias_repuestos` y el campo `categoria` de los documentos referenciados
 * en `inventario_repuestos`. Todo ocurre en una transacción: categoría,
 * inventario y los dos asientos del ledger (categorías + consolidado
 * `BATCH_RENAME:<clave>`) confirman o revierten juntos. Por encima de
 * RENOMBRE_LIMITE_REFERENCIAS la acción falla cerrada sin escribir.
 */
export async function renombrarCategoriaRepuesto(
    input: unknown,
    actor: unknown
): Promise<InventarioActionResult> {
    const a = validarActor(actor);
    if (!a) {
        return { success: false, message: 'No autorizado. Sesión inválida.' };
    }

    const parsed = renombrarCategoriaRepuestoSchema.safeParse(input);
    if (!parsed.success) {
        return {
            success: false,
            message: 'Datos de la categoría inválidos. Revisa los campos.',
        };
    }

    try {
        const me = await requireActorInventario(a.idToken);
        const permiso = await requirePermiso(
            me,
            'categorias_repuestos',
            'update'
        );
        if (permiso.rol !== 'admin' && permiso.rol !== 'superadmin') {
            return {
                success: false,
                message: 'Solo un administrador puede renombrar categorías.',
            };
        }

        const data = parsed.data;
        const adminDb = getDb();
        const categoriaRef = adminDb
            .collection('categorias_repuestos')
            .doc(data.clave);
        const ledgerRef = adminDb
            .collection('historial_auditoria_inventario')
            .doc();
        const ledgerInventarioRef = adminDb
            .collection('historial_auditoria_inventario')
            .doc();

        const resultado = await adminDb.runTransaction(async (tx: any) => {
            const snap = await tx.get(categoriaRef);
            if (!snap.exists) {
                throw new Error('La categoría no existe.');
            }

            const antes = (snap.data() ?? {}) as Record<string, unknown>;
            const nombreAntes =
                typeof antes.nombre === 'string'
                    ? antes.nombre.trim().toUpperCase()
                    : '';
            if (nombreAntes !== data.nombre) {
                throw new Error(
                    'La categoría no coincide con el documento seleccionado.'
                );
            }

            if (data.nuevoNombre === nombreAntes) {
                return { idempotente: true };
            }

            const mismoNombre = await tx.get(
                adminDb
                    .collection('categorias_repuestos')
                    .where('nombre', '==', data.nuevoNombre)
            );
            const duplicado = (mismoNombre?.docs ?? []).some(
                (doc: { id: string }) => doc.id !== data.clave
            );
            if (duplicado) {
                throw new Error('Ya existe una categoría con ese nombre.');
            }

            const conteo = await tx.get(
                adminDb
                    .collection('inventario_repuestos')
                    .where('categoria', '==', nombreAntes)
                    .count()
            );
            const referenciados = Number(conteo.data()?.count ?? 0);
            if (referenciados > RENOMBRE_LIMITE_REFERENCIAS) {
                throw new Error(
                    `Demasiados documentos referenciados (${referenciados.toLocaleString('es-ES')} > ${RENOMBRE_LIMITE_REFERENCIAS}). Requiere ticket propio de migración masiva.`
                );
            }

            const enlaces = await tx.get(
                adminDb
                    .collection('inventario_repuestos')
                    .where('categoria', '==', nombreAntes)
                    .limit(RENOMBRE_LIMITE_REFERENCIAS)
            );
            const docsInventario = (enlaces?.docs ?? []) as Array<{
                id: string;
                ref: unknown;
            }>;

            const ahora = new Date();
            const updates: Record<string, unknown> = {
                nombre: data.nuevoNombre,
                actualizado_por: me.email,
                actualizado_en: ahora,
            };
            const despues = { ...antes, ...updates };

            tx.update(categoriaRef, updates);
            for (const doc of docsInventario) {
                tx.update(doc.ref, { categoria: data.nuevoNombre });
            }

            tx.create(ledgerRef, {
                coleccion_afectada: 'categorias_repuestos',
                documento_id: data.clave,
                referencia: null,
                conteo_id: null,
                operacion: 'UPDATE',
                datos_anteriores: antes,
                datos_nuevos: despues,
                campos_modificados: Object.keys(updates),
                registrado_por: me.uid,
                registrado_por_email: me.email,
                creado_en: ahora,
                version: 1,
            });

            tx.create(ledgerInventarioRef, {
                coleccion_afectada: 'inventario_repuestos',
                documento_id: `BATCH_RENAME:${data.clave}`,
                referencia: null,
                conteo_id: null,
                operacion: 'UPDATE',
                datos_anteriores: {
                    categoria: nombreAntes,
                    documentos_afectados: docsInventario.length,
                    documento_ids: docsInventario.map((doc) => doc.id),
                },
                datos_nuevos: {
                    categoria: data.nuevoNombre,
                    documentos_afectados: docsInventario.length,
                },
                campos_modificados: ['categoria'],
                registrado_por: me.uid,
                registrado_por_email: me.email,
                creado_en: ahora,
                version: 1,
            });

            return { idempotente: false };
        });

        revalidatePath('/admin/inventario-categorias');
        revalidatePath('/admin/inventario-repuestos');

        return {
            success: true,
            id: data.clave,
            idempotente: resultado.idempotente,
        };
    } catch (error) {
        console.error(
            '[inventario-categorias] renombrarCategoriaRepuesto falló:',
            {
                clave: parsed.data.clave,
                error,
            }
        );
        const msg =
            error instanceof Error ? error.message : 'Excepción desconocida';
        return {
            success: false,
            message: `Error al renombrar la categoría: ${msg}`,
        };
    }
}
