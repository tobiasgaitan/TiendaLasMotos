/**
 * Serialización CSV del informe (G2).
 *
 * - UTF-8 con BOM (`\uFEFF`) para apertura directa en Excel.
 * - Delimitador `;` (Excel es-CO) y formato de moneda/fecha es-CO.
 * - Neutralización de fórmulas en celdas de texto (CSV injection).
 * - PII enmascarada en el detalle: cédula/celular conservan solo los últimos
 *   4 caracteres; la dirección nunca sale del servidor.
 *
 * Módulo puro: sin SDK, sin I/O.
 */

import type { FilaDetalleInforme } from './motor';
import { MEDIDAS_MONETARIAS } from './motor';
import type { SeccionDetalleSalida, TotalesDetalle } from './contrato';
import { partesFechaCOT } from './fechas';

export const DELIMITADOR_CSV = ';';
export const BOM_CSV = '\uFEFF';

export type CeldaCsv = string | number | null | undefined;

export interface OpcionesCsv {
    delimitador?: string;
    conBom?: boolean;
}

function neutralizarFormula(texto: string): string {
    if (!texto) return texto;
    const primero = texto[0];
    if (primero === '=' || primero === '@' || primero === '\t' || primero === '\r') {
        return `'${texto}`;
    }
    // Un signo seguido de un número (p. ej. saldo negativo) no es fórmula.
    if ((primero === '+' || primero === '-') && !/^[+-]\d[\d.,\s]*$/.test(texto)) {
        return `'${texto}`;
    }
    return texto;
}

function escaparCelda(celda: CeldaCsv, delimitador: string): string {
    if (celda === null || celda === undefined) return '';
    if (typeof celda === 'number') {
        if (!Number.isFinite(celda)) return '';
        return String(celda);
    }
    const texto = neutralizarFormula(String(celda));
    const requiereComillas =
        texto.includes(delimitador) ||
        texto.includes('"') ||
        texto.includes('\n') ||
        texto.includes('\r');
    if (!requiereComillas) return texto;
    return `"${texto.replace(/"/g, '""')}"`;
}

/** Construye un CSV completo (filas de celdas). */
export function construirCsv(filas: CeldaCsv[][], opciones: OpcionesCsv = {}): string {
    const delimitador = opciones.delimitador ?? DELIMITADOR_CSV;
    const cuerpo = filas
        .map((fila) => fila.map((celda) => escaparCelda(celda, delimitador)).join(delimitador))
        .join('\r\n');
    const bom = opciones.conBom === false ? '' : BOM_CSV;
    return `${bom}${cuerpo}\r\n`;
}

// ==========================================
// Formato es-CO
// ==========================================

const FORMATO_MONEDA_CO = new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

export function formatearMonedaCO(valor: number): string {
    if (!Number.isFinite(valor)) return '';
    return FORMATO_MONEDA_CO.format(valor);
}

function dosDigitos(n: number): string {
    return String(n).padStart(2, '0');
}

/** Fecha `dd/mm/aaaa` en calendario COT (o '' si no hay fecha). */
export function formatearFechaCO(fecha: Date | null | undefined): string {
    if (!(fecha instanceof Date) || Number.isNaN(fecha.getTime())) return '';
    const p = partesFechaCOT(fecha);
    return `${dosDigitos(p.day)}/${dosDigitos(p.month)}/${p.year}`;
}

/** Día `YYYY-MM-DD` a `dd/mm/aaaa` (es-CO). */
export function formatearDiaCO(dia: string): string {
    const partes = dia.split('-');
    if (partes.length !== 3) return dia;
    const [year, month, day] = partes;
    return `${day}/${month}/${year}`;
}

// ==========================================
// PII
// ==========================================

/**
 * Enmascara conservando solo los últimos 4 caracteres.
 * Valores de 4 caracteres o menos se enmascaran completos.
 */
export function enmascararDocumento(valor: unknown): string {
    const texto = typeof valor === 'string' ? valor.trim() : '';
    if (!texto) return '';
    if (texto.length <= 4) return '*'.repeat(texto.length);
    return `${'*'.repeat(texto.length - 4)}${texto.slice(-4)}`;
}

export const DIRECCION_ENMASCARADA = '[ENMASCARADA]';

export interface ClientePiiInforme {
    cedula?: string;
    celular?: string;
    direccion?: string;
}

/** Identificador de cliente para tabla/XLSX/CSV: nunca expone el documento crudo. */
export function enmascararCliente(cliente?: ClientePiiInforme): string {
    if (cliente?.cedula) return `CC ${enmascararDocumento(cliente.cedula)}`;
    if (cliente?.celular) return `TEL ${enmascararDocumento(cliente.celular)}`;
    return '';
}

// ==========================================
// CSV agregado (dimensiones × medidas)
// ==========================================

export interface GrupoCsv {
    valores: Record<string, string>;
    medidas: Record<string, number>;
}

export function construirCsvAgregado(
    dimensiones: readonly string[],
    medidas: readonly string[],
    grupos: readonly GrupoCsv[],
    totales: Record<string, number>,
    medidasMonetarias: readonly string[] = MEDIDAS_MONETARIAS
): string {
    const esMonetaria = (medida: string) => medidasMonetarias.some((m) => m === medida);
    const encabezado: CeldaCsv[] = [...dimensiones, ...medidas];
    const filas: CeldaCsv[][] = [encabezado];

    for (const grupo of grupos) {
        const fila: CeldaCsv[] = [];
        for (const dimension of dimensiones) fila.push(grupo.valores[dimension]);
        for (const medida of medidas) {
            fila.push(
                esMonetaria(medida)
                    ? formatearMonedaCO(grupo.medidas[medida])
                    : grupo.medidas[medida]
            );
        }
        filas.push(fila);
    }

    const filaTotales: CeldaCsv[] = dimensiones.map((_, indice) =>
        indice === 0 ? 'TOTAL' : ''
    );
    for (const medida of medidas) {
        filaTotales.push(
            esMonetaria(medida) ? formatearMonedaCO(totales[medida]) : totales[medida]
        );
    }
    filas.push(filaTotales);

    return construirCsv(filas);
}

// ==========================================
// CSV detalle (con PII enmascarada)
// ==========================================

export const ENCABEZADO_DETALLE: readonly string[] = [
    'periodo',
    'placa',
    'numero_contrato',
    'modalidad',
    'fecha_inicio_cobro',
    'fecha_corte',
    'estado_mora',
    'dias_cobrables',
    'exigible',
    'recibido',
    'saldo_mora',
    'cedula',
    'celular',
    'direccion',
];

export function construirCsvDetalle(
    filasDetalle: readonly FilaDetalleInforme[],
    fechaCorte: string,
    clientes: ReadonlyMap<string, ClientePiiInforme>
): string {
    const filas: CeldaCsv[][] = [[...ENCABEZADO_DETALLE]];
    for (const fila of filasDetalle) {
        const cliente = clientes.get(fila.idCliente);
        filas.push([
            fila.periodo,
            fila.placa,
            fila.numeroCredito,
            fila.modalidad,
            formatearFechaCO(fila.fechaInicioCobro),
            formatearDiaCO(fechaCorte),
            fila.estadoMora,
            fila.diasCobrables,
            formatearMonedaCO(fila.exigible),
            formatearMonedaCO(fila.recibido),
            formatearMonedaCO(fila.saldoMora),
            enmascararDocumento(cliente?.cedula),
            enmascararDocumento(cliente?.celular),
            cliente?.direccion ? DIRECCION_ENMASCARADA : '',
        ]);
    }
    return construirCsv(filas);
}

// ==========================================
// CSV detalle agrupado del dashboard (subtotales + total)
// ==========================================

export const ENCABEZADO_DETALLE_DASHBOARD: readonly string[] = [
    'tipo_fila',
    'grupo',
    'numero_credito',
    'placa',
    'cliente_enmascarado',
    'modalidad',
    'valor_cuota',
    'fecha_entrega',
    'ultima_transaccion',
    'saldo',
];

/**
 * Detalle agrupado: una fila por crédito, más `SUBTOTAL` por sección y
 * `TOTAL GENERAL`. Recibe filas ya enmascaradas en el servidor.
 */
export function construirCsvDetalleDashboard(
    secciones: readonly SeccionDetalleSalida[],
    totalGeneral: TotalesDetalle
): string {
    const filas: CeldaCsv[][] = [[...ENCABEZADO_DETALLE_DASHBOARD]];
    for (const seccion of secciones) {
        const grupo = Object.values(seccion.valores).join(' · ');
        for (const fila of seccion.filas) {
            filas.push([
                'detalle',
                grupo,
                fila.numeroCredito,
                fila.placa,
                fila.clienteEnmascarado,
                fila.modalidad,
                formatearMonedaCO(fila.valorCuota),
                fila.fechaEntrega,
                fila.ultimaTransaccion,
                formatearMonedaCO(fila.saldo),
            ]);
        }
        filas.push([
            'subtotal',
            grupo,
            '',
            '',
            '',
            '',
            formatearMonedaCO(seccion.subtotales.valor_cuota),
            '',
            '',
            formatearMonedaCO(seccion.subtotales.saldo),
        ]);
    }
    filas.push([
        'total',
        'TOTAL GENERAL',
        '',
        '',
        '',
        '',
        formatearMonedaCO(totalGeneral.valor_cuota),
        '',
        '',
        formatearMonedaCO(totalGeneral.saldo),
    ]);
    return construirCsv(filas);
}
