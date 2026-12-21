/**
 * QWEN-WEB-20261222-001 — P1: helpers puros del export XLSX de aprobados.
 *
 * D1 congelado: 17 columnas literales, fechas `YYYY-MM-DD HH:mm:ss` en
 * America/Bogota y `null` como celda vacía. Sin SDK: testeable en Node.
 */

export const COLUMNAS_D1_APROBADOS = [
    'ID conteo',
    'Fecha creación',
    'Estado',
    'Sede',
    'Asesor email',
    'Asesor UID',
    'Referencia sugerida',
    'Referencia confirmada',
    'Descripción',
    'Cantidad contada',
    'Precio etiqueta física',
    'Ubicación',
    'Anotaciones',
    'Foto URL',
    'Documento inventario',
    'Revisado por',
    'Fecha revisión',
] as const;

export type ColumnaD1Aprobados = (typeof COLUMNAS_D1_APROBADOS)[number];

export type CeldaXlsx = string | number | null;

export interface FilaAprobadoXlsx {
    idConteo: string;
    fechaCreacion: string;
    estado: string;
    sede: string;
    asesorEmail: string;
    asesorUid: string;
    referenciaSugerida: string;
    referenciaConfirmada: string;
    descripcion: string;
    cantidadContada: number | null;
    precioEtiquetaFisica: number | null;
    ubicacion: string;
    anotaciones: string;
    fotoUrl: string;
    documentoInventario: string;
    revisadoPor: string;
    fechaRevision: string;
}

export interface ExportarAprobadosXlsxResult {
    success: boolean;
    message?: string;
    nombreArchivo?: string;
    contenidoBase64?: string;
    total?: number;
}

function texto(value: unknown): string {
    return typeof value === 'string' ? value : '';
}

function numeroONull(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function aFecha(value: unknown): Date | null {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value;
    }
    if (typeof value === 'object') {
        const candidato = value as { toDate?: unknown };
        if (typeof candidato.toDate === 'function') {
            try {
                const fecha = (candidato.toDate as () => Date).call(candidato);
                return Number.isNaN(fecha.getTime()) ? null : fecha;
            } catch (error) {
                console.error('[inventario] aFecha XLSX falló:', error);
                return null;
            }
        }
    }
    if (typeof value === 'string' || typeof value === 'number') {
        const fecha = new Date(value);
        return Number.isNaN(fecha.getTime()) ? null : fecha;
    }
    return null;
}

function partesFecha(
    fecha: Date,
    timeZone: string
): Record<string, string> {
    const formateador = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
    });
    const partes: Record<string, string> = {};
    for (const parte of formateador.formatToParts(fecha)) {
        if (parte.type !== 'literal') {
            partes[parte.type] = parte.value;
        }
    }
    return partes;
}

/** Formato D1: `YYYY-MM-DD HH:mm:ss` en America/Bogota; inválido → ''. */
export function formatearFechaBogota(value: unknown): string {
    const fecha = aFecha(value);
    if (!fecha) return '';
    const p = partesFecha(fecha, 'America/Bogota');
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

/** Estampa para nombre de archivo: `YYYYMMDD-HHmmss` en America/Bogota. */
export function estampaArchivoBogota(fecha: Date): string {
    const p = partesFecha(fecha, 'America/Bogota');
    return `${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}`;
}

/**
 * Resuelve el nombre de sede con fallbacks forenses:
 * sin sede_id → `Sin sede`; no encontrada → `Sede no disponible` + warn.
 */
export function resolverNombreSede(
    sedeId: string,
    nombres: Map<string, string>,
    sedesCargadas: boolean,
    contexto: { id: string; inventarioDocumentoId: string }
): string {
    if (!sedeId) return 'Sin sede';

    const nombre = nombres.get(sedeId);
    if (nombre) return nombre;

    if (sedesCargadas) {
        console.warn('[inventario] Sede no resuelta en export aprobados:', {
            sedeId,
            id: contexto.id,
            inventarioDocumentoId: contexto.inventarioDocumentoId,
        });
    }
    return 'Sede no disponible';
}

/** Normaliza un documento de conteo a fila D1. */
export function normalizarConteoAprobado(
    id: string,
    data: Record<string, unknown>,
    nombresSedes: Map<string, string>,
    sedesCargadas: boolean
): FilaAprobadoXlsx {
    const inventarioDocumentoId = texto(data.inventario_documento_id);
    const sedeId = texto(data.sede_id);
    return {
        idConteo: id,
        fechaCreacion: formatearFechaBogota(data.creado_en),
        estado: texto(data.estado),
        sede: resolverNombreSede(sedeId, nombresSedes, sedesCargadas, {
            id,
            inventarioDocumentoId,
        }),
        asesorEmail: texto(data.asesor_email),
        asesorUid: texto(data.asesor_uid),
        referenciaSugerida: texto(data.referencia_sugerida),
        referenciaConfirmada: texto(data.referencia_confirmada),
        descripcion: texto(data.descripcion),
        cantidadContada: numeroONull(data.cantidad_contada),
        precioEtiquetaFisica: numeroONull(data.precio_etiqueta_fisica),
        ubicacion: texto(data.ubicacion),
        anotaciones: texto(data.anotaciones),
        fotoUrl: texto(data.foto_url),
        documentoInventario: inventarioDocumentoId,
        revisadoPor: texto(data.revisado_por),
        fechaRevision: formatearFechaBogota(data.revisado_en),
    };
}

/** Orden literal D1 (17 celdas). `null` se traduce a celda vacía. */
export function aCeldasD1(fila: FilaAprobadoXlsx): CeldaXlsx[] {
    return [
        fila.idConteo === '' ? null : fila.idConteo,
        fila.fechaCreacion === '' ? null : fila.fechaCreacion,
        fila.estado === '' ? null : fila.estado,
        fila.sede === '' ? null : fila.sede,
        fila.asesorEmail === '' ? null : fila.asesorEmail,
        fila.asesorUid === '' ? null : fila.asesorUid,
        fila.referenciaSugerida === '' ? null : fila.referenciaSugerida,
        fila.referenciaConfirmada === '' ? null : fila.referenciaConfirmada,
        fila.descripcion === '' ? null : fila.descripcion,
        fila.cantidadContada,
        fila.precioEtiquetaFisica,
        fila.ubicacion === '' ? null : fila.ubicacion,
        fila.anotaciones === '' ? null : fila.anotaciones,
        fila.fotoUrl === '' ? null : fila.fotoUrl,
        fila.documentoInventario === '' ? null : fila.documentoInventario,
        fila.revisadoPor === '' ? null : fila.revisadoPor,
        fila.fechaRevision === '' ? null : fila.fechaRevision,
    ];
}
