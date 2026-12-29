'use server';

/**
 * Export XLSX de conteos aprobados en formato World Office (21 columnas para
 * importar ajustes de inventario).
 *
 * Faraday Cage: validarActor → verifyIdToken (requireActorInventario) →
 * requirePermiso(conteos_pendientes_repuestos, read) → rol admin/superadmin.
 * Query sin limit sobre estado `aprobado`. Solo lectura.
 */

import { getDb, getFieldPath } from '@/lib/firebase-admin';
import { requirePermiso } from '@/lib/auth/require-permiso';
import {
    requireActorInventario,
    validarActor,
} from '@/lib/actions/inventario-actor';
import {
    BODEGA_FALLBACK_WO,
    UNIDAD_FALLBACK_WO,
    aFecha,
    esFechaInicialValida,
    estampaArchivoBogota,
    normalizarConteoWo,
    normalizarUnidadMedidaWo,
    notaMesActual,
    vencimientoMesActual,
    type ExportarAprobadosXlsxResult,
    type ResolucionRepuestoWo,
} from '@/lib/inventario/export-aprobados-xlsx';

// Firestore limita las cláusulas `in` a 10 elementos; no subir sin revisar la cuota vigente.
const CHUNK_IN = 10;

function texto(value: unknown): string {
    return typeof value === 'string' ? value : '';
}

function enLotes<T>(valores: T[], tamano: number): T[][] {
    const lotes: T[][] = [];
    for (let i = 0; i < valores.length; i += tamano) {
        lotes.push(valores.slice(i, i + tamano));
    }
    return lotes;
}

function leerFechaInicial(
    input: unknown
): { ok: true; valor: string } | { ok: false } {
    if (input === null || input === undefined) return { ok: true, valor: '' };
    if (typeof input !== 'object' || Array.isArray(input)) return { ok: false };
    const raw = (input as { fecha_inicial?: unknown }).fecha_inicial;
    if (raw === undefined || raw === null) return { ok: true, valor: '' };
    if (typeof raw !== 'string' || !esFechaInicialValida(raw)) {
        return { ok: false };
    }
    return { ok: true, valor: raw };
}

interface DocumentoConteo {
    id: string;
    data: Record<string, unknown>;
}

async function cargarMapasRepuestos(
    adminDb: ReturnType<typeof getDb>,
    ids: string[],
    referencias: string[]
): Promise<{
    porId: Map<string, Record<string, unknown>>;
    porReferencia: Map<string, Array<Record<string, unknown>>>;
}> {
    const porId = new Map<string, Record<string, unknown>>();
    const porReferencia = new Map<string, Array<Record<string, unknown>>>();

    if (ids.length > 0) {
        const fieldPath = getFieldPath();
        for (const lote of enLotes(ids, CHUNK_IN)) {
            const snap = await adminDb
                .collection('inventario_repuestos')
                .where(fieldPath.documentId(), 'in', lote)
                .get();
            for (const doc of snap.docs) {
                porId.set(doc.id, doc.data() as Record<string, unknown>);
            }
        }
    }

    if (referencias.length > 0) {
        for (const lote of enLotes(referencias, CHUNK_IN)) {
            const snap = await adminDb
                .collection('inventario_repuestos')
                .where('referencia', 'in', lote)
                .get();
            for (const doc of snap.docs) {
                const data = doc.data() as Record<string, unknown>;
                const referencia = texto(data.referencia).trim();
                if (!referencia) continue;
                const lista = porReferencia.get(referencia) ?? [];
                lista.push(data);
                porReferencia.set(referencia, lista);
            }
        }
    }

    return { porId, porReferencia };
}

function resolverResolucionRepuesto(
    id: string,
    data: Record<string, unknown>,
    porId: Map<string, Record<string, unknown>>,
    porReferencia: Map<string, Array<Record<string, unknown>>>,
    nota: string,
    vencimiento: string
): ResolucionRepuestoWo {
    const inventarioDocumentoId = texto(data.inventario_documento_id).trim();
    const referenciaConfirmada = texto(data.referencia_confirmada).trim();
    let repuesto: Record<string, unknown> | undefined;

    if (inventarioDocumentoId) {
        repuesto = porId.get(inventarioDocumentoId);
        if (!repuesto) {
            console.warn(
                '[inventario] Repuesto no encontrado por inventario_documento_id en export WO; se usará fallback:',
                {
                    id,
                    inventario_documento_id: inventarioDocumentoId,
                    referencia_confirmada: referenciaConfirmada,
                }
            );
        }
    } else {
        const coincidencias = porReferencia.get(referenciaConfirmada) ?? [];
        if (coincidencias.length === 1) {
            repuesto = coincidencias[0];
        } else if (coincidencias.length === 0) {
            console.warn(
                '[inventario] Repuesto legacy no encontrado por referencia_confirmada en export WO; se usará fallback:',
                {
                    id,
                    inventario_documento_id: '',
                    referencia_confirmada: referenciaConfirmada,
                }
            );
        } else {
            console.warn(
                '[inventario] Referencia legacy ambigua en export WO; se usará fallback:',
                {
                    id,
                    inventario_documento_id: '',
                    referencia_confirmada: referenciaConfirmada,
                    coincidencias: coincidencias.length,
                }
            );
        }
    }

    const bodegaRaw = texto(repuesto?.bodega).trim();
    let bodega = bodegaRaw;
    if (!bodega) {
        bodega = BODEGA_FALLBACK_WO;
        console.warn(
            '[inventario] Bodega no resuelta en export WO; se usará fallback:',
            {
                id,
                inventario_documento_id: inventarioDocumentoId,
                referencia_confirmada: referenciaConfirmada,
                campo: 'bodega',
                fallback: BODEGA_FALLBACK_WO,
            }
        );
    }

    const unidadRaw = texto(repuesto?.unidad_medida).trim();
    const unidadClave = unidadRaw.toLowerCase();
    let unidadMedida = UNIDAD_FALLBACK_WO;
    if (unidadClave === 'unidad' || unidadClave === 'litro') {
        unidadMedida = normalizarUnidadMedidaWo(unidadClave);
    } else {
        console.warn(
            '[inventario] Unidad de medida no resuelta en export WO; se usará fallback:',
            {
                id,
                inventario_documento_id: inventarioDocumentoId,
                referencia_confirmada: referenciaConfirmada,
                campo: 'unidad_medida',
                valor: unidadRaw,
                fallback: UNIDAD_FALLBACK_WO,
            }
        );
    }

    return { bodega, unidadMedida, nota, vencimiento };
}

export async function exportarAprobadosXlsx(
    input: unknown,
    actor: unknown
): Promise<ExportarAprobadosXlsxResult> {
    const fechaInput = leerFechaInicial(input);
    if (!fechaInput.ok) {
        const esFechaInvalida =
            input !== null &&
            input !== undefined &&
            typeof input === 'object' &&
            !Array.isArray(input);
        return {
            success: false,
            message: esFechaInvalida
                ? 'Fecha inicial inválida. Usa formato AAAA-MM-DD.'
                : 'Parámetros de exportación inválidos.',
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

        const fechaInicialMs = fechaInput.valor
            ? new Date(`${fechaInput.valor}T00:00:00.000Z`).getTime()
            : null;

        const documentos: DocumentoConteo[] = snap.docs
            .filter((doc: { id: string; data: () => unknown }) => {
                if (fechaInicialMs === null) return true;
                const data = doc.data() as Record<string, unknown>;
                const revisado = aFecha(data.revisado_en);
                return (
                    revisado !== null && revisado.getTime() >= fechaInicialMs
                );
            })
            .map((doc: { id: string; data: () => unknown }) => ({
                id: doc.id,
                data: doc.data() as Record<string, unknown>,
            }));

        const idsInventario = new Set<string>();
        const referenciasLegacy = new Set<string>();
        for (const { data } of documentos) {
            const inventarioDocumentoId = texto(
                data.inventario_documento_id
            ).trim();
            if (inventarioDocumentoId) {
                idsInventario.add(inventarioDocumentoId);
                continue;
            }
            const referencia = texto(data.referencia_confirmada).trim();
            if (referencia) referenciasLegacy.add(referencia);
        }

        const { porId, porReferencia } = await cargarMapasRepuestos(
            adminDb,
            Array.from(idsInventario),
            Array.from(referenciasLegacy)
        );

        const ahora = new Date();
        const nota = notaMesActual(ahora);
        const vencimiento = vencimientoMesActual(ahora);

        const filas = documentos.map(({ id, data }) =>
            normalizarConteoWo(
                id,
                data,
                resolverResolucionRepuesto(
                    id,
                    data,
                    porId,
                    porReferencia,
                    nota,
                    vencimiento
                )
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
