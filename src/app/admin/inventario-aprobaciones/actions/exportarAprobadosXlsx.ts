'use server';

/**
 * QWEN-WEB-20261222-001 — P1: export XLSX de conteos aprobados.
 *
 * Faraday Cage: validarActor → verifyIdToken (requireActorInventario) →
 * requirePermiso(conteos_pendientes_repuestos, read) → rol admin/superadmin.
 * Query propia sin limit sobre estado `aprobado`. Solo lectura.
 */

import { getDb } from '@/lib/firebase-admin';
import { requirePermiso } from '@/lib/auth/require-permiso';
import {
    requireActorInventario,
    validarActor,
} from '@/lib/actions/inventario-actor';
import {
    estampaArchivoBogota,
    normalizarConteoAprobado,
    type ExportarAprobadosXlsxResult,
} from '@/lib/inventario/export-aprobados-xlsx';

function texto(value: unknown): string {
    return typeof value === 'string' ? value : '';
}

export async function exportarAprobadosXlsx(
    input: unknown,
    actor: unknown
): Promise<ExportarAprobadosXlsxResult> {
    if (
        input !== null &&
        input !== undefined &&
        (typeof input !== 'object' || Array.isArray(input))
    ) {
        return {
            success: false,
            message: 'Parámetros de exportación inválidos.',
        };
    }

    const a = validarActor(actor);
    if (!a) {
        return { success: false, message: 'No autorizado. Sesión inválida.' };
    }

    try {
        const me = await requireActorInventario(a.idToken);
        const permiso = await requirePermiso(
            me,
            'conteos_pendientes_repuestos',
            'read'
        );
        if (permiso.rol !== 'admin' && permiso.rol !== 'superadmin') {
            return {
                success: false,
                message: 'Solo un administrador puede exportar los aprobados.',
            };
        }

        const adminDb = getDb();
        const snap = await adminDb
            .collection('conteos_pendientes_repuestos')
            .where('estado', '==', 'aprobado')
            .orderBy('creado_en', 'desc')
            .get();

        const nombresSedes = new Map<string, string>();
        let sedesCargadas = true;

        try {
            const sedesSnap = await adminDb
                .collection('configuracion/general/sedes')
                .get();
            for (const sedeDoc of sedesSnap.docs) {
                const sedeData = sedeDoc.data() as Record<string, unknown>;
                const nombre = texto(sedeData.name).trim();
                if (nombre) {
                    nombresSedes.set(sedeDoc.id, nombre);
                }
            }
        } catch (errorSedes) {
            sedesCargadas = false;
            console.warn(
                '[inventario] No se pudieron cargar las sedes para export XLSX; se usará fallback:',
                errorSedes
            );
        }

        const filas = snap.docs.map(
            (doc: { id: string; data: () => unknown }) =>
                normalizarConteoAprobado(
                    doc.id,
                    doc.data() as Record<string, unknown>,
                    nombresSedes,
                    sedesCargadas
                )
        );

        // exceljs se carga dinámicamente solo en servidor; nunca llega al cliente.
        const { construirXlsxAprobados } = await import('../xlsx');
        const contenido = await construirXlsxAprobados(filas);

        return {
            success: true,
            nombreArchivo: `conteos-aprobados-${estampaArchivoBogota(new Date())}.xlsx`,
            contenidoBase64: contenido.toString('base64'),
            total: filas.length,
        };
    } catch (error) {
        console.error('[inventario] exportarAprobadosXlsx falló:', error);
        const msg =
            error instanceof Error ? error.message : 'Excepción desconocida';
        return {
            success: false,
            message: `Error al exportar los aprobados: ${msg}`,
        };
    }
}
