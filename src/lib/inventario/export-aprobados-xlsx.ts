/**
 * Helpers puros del export XLSX de conteos aprobados en formato World Office
 * (21 columnas). Fechas en America/Bogota y `null` como celda vacía.
 * Sin SDK: testeable en Node.
 */

export const EMPRESA_WO = 'GAIRA MOTOS S.A.S';
export const TIPO_DOCUMENTO_WO = 'AI';
export const DOCUMENTO_NUMERO_WO = '1';
export const ELABORADO_WO = '900581684';
export const DESTINO_WO = '1082883146';
export const BODEGA_FALLBACK_WO = 'GAIRA';
export const UNIDAD_FALLBACK_WO = 'Und.';

export const COLUMNAS_WO_APROBADOS = [
    'Empresa',
    'Tipo Documento',
    'Documento Número',
    'Fecha',
    'Elaborado',
    'Destino',
    'Nota',
    'Verificado',
    'Anulado',
    'Producto',
    'Bodega',
    'UnidadDeMedida',
    'Cantidad fisico',
    'Cantidad sistema',
    'IVA',
    'Valor Unitario',
    'Descuento',
    'Vencimiento',
    'Lote',
    'Talla',
    'Color',
] as const;

export type ColumnaWoAprobados = (typeof COLUMNAS_WO_APROBADOS)[number];

export type CeldaXlsx = string | number | null;

export interface FilaWoXlsx {
    empresa: string;
    tipoDocumento: string;
    documentoNumero: string;
    fecha: string;
    elaborado: string;
    destino: string;
    nota: string;
    verificado: number;
    anulado: number;
    producto: string;
    bodega: string;
    unidadMedida: string;
    cantidadFisico: number | null;
    cantidadSistema: number;
    iva: number;
    valorUnitario: number;
    descuento: number;
    vencimiento: string;
    lote: string;
    talla: string;
    color: string;
}

export interface ResolucionRepuestoWo {
    bodega: string;
    unidadMedida: string;
    nota: string;
    vencimiento: string;
}

export interface ExportarAprobadosXlsxResult {
    success: boolean;
    message?: string;
    nombreArchivo?: string;
    contenidoBase64?: string;
    total?: number;
}

// Nombres de mes específicos del formato World Office (no hay utilidad compartida).
const MESES_ES = [
    'ENERO',
    'FEBRERO',
    'MARZO',
    'ABRIL',
    'MAYO',
    'JUNIO',
    'JULIO',
    'AGOSTO',
    'SEPTIEMBRE',
    'OCTUBRE',
    'NOVIEMBRE',
    'DICIEMBRE',
] as const;

const PATRON_FECHA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

function texto(value: unknown): string {
    return typeof value === 'string' ? value : '';
}

function numeroONull(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function aFecha(value: unknown): Date | null {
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

/** Formato WO: `YYYY-MM-DD HH:mm:ss` en America/Bogota; inválido → ''. */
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

/** Nota World Office: `AJUSTE MES DE [MES]` según el mes en Bogotá. */
export function notaMesActual(fechaEjecucion: Date): string {
    const p = partesFecha(fechaEjecucion, 'America/Bogota');
    const mes = MESES_ES[Number(p.month) - 1] ?? '';
    return `AJUSTE MES DE ${mes}`;
}

/** Vencimiento World Office: último día del mes en Bogotá, `dd/mm/yyyy`. */
export function vencimientoMesActual(fechaEjecucion: Date): string {
    const p = partesFecha(fechaEjecucion, 'America/Bogota');
    const anio = Number(p.year);
    const mes = Number(p.month);
    const ultimoDia = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
    return `${String(ultimoDia).padStart(2, '0')}/${p.month}/${p.year}`;
}

/** Normaliza `unidad_medida` de Firestore al vocabulario de World Office. */
export function normalizarUnidadMedidaWo(valor: unknown): string {
    const normalizado = texto(valor).trim().toLowerCase();
    if (normalizado === 'unidad') return 'Und.';
    if (normalizado === 'litro') return 'Lt';
    return UNIDAD_FALLBACK_WO;
}

export function normalizarConteoWo(
    id: string,
    data: Record<string, unknown>,
    resolucion: ResolucionRepuestoWo
): FilaWoXlsx {
    void id;
    const cantidad = numeroONull(data.cantidad_contada);
    return {
        empresa: EMPRESA_WO,
        tipoDocumento: TIPO_DOCUMENTO_WO,
        documentoNumero: DOCUMENTO_NUMERO_WO,
        fecha: formatearFechaBogota(data.creado_en),
        elaborado: ELABORADO_WO,
        destino: DESTINO_WO,
        nota: resolucion.nota,
        verificado: 0,
        anulado: 0,
        producto: texto(data.referencia_confirmada),
        bodega: resolucion.bodega,
        unidadMedida: resolucion.unidadMedida,
        cantidadFisico: cantidad,
        cantidadSistema: 0,
        iva: 0,
        valorUnitario: 0,
        descuento: 0,
        vencimiento: resolucion.vencimiento,
        lote: '',
        talla: '',
        color: '',
    };
}

/** Orden literal World Office (21 celdas). `null` se traduce a celda vacía. */
export function aCeldasWo(fila: FilaWoXlsx): CeldaXlsx[] {
    const textoONull = (valor: string): string | null =>
        valor === '' ? null : valor;
    return [
        textoONull(fila.empresa),
        textoONull(fila.tipoDocumento),
        textoONull(fila.documentoNumero),
        textoONull(fila.fecha),
        textoONull(fila.elaborado),
        textoONull(fila.destino),
        textoONull(fila.nota),
        fila.verificado,
        fila.anulado,
        textoONull(fila.producto),
        textoONull(fila.bodega),
        textoONull(fila.unidadMedida),
        fila.cantidadFisico,
        fila.cantidadSistema,
        fila.iva,
        fila.valorUnitario,
        fila.descuento,
        textoONull(fila.vencimiento),
        textoONull(fila.lote),
        textoONull(fila.talla),
        textoONull(fila.color),
    ];
}

/** Acepta `''` (sin filtro) o una fecha calendario `YYYY-MM-DD`. */
export function esFechaInicialValida(valor: unknown): boolean {
    if (valor === '') return true;
    if (typeof valor !== 'string') return false;
    const coincidencia = PATRON_FECHA_ISO.exec(valor);
    if (!coincidencia) return false;
    const anio = Number(coincidencia[1]);
    const mes = Number(coincidencia[2]);
    const dia = Number(coincidencia[3]);
    const fecha = new Date(Date.UTC(anio, mes - 1, dia));
    return (
        fecha.getUTCFullYear() === anio &&
        fecha.getUTCMonth() === mes - 1 &&
        fecha.getUTCDate() === dia
    );
}
