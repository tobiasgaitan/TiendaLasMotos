/**
 * Exportación XLSX estilizada del dashboard de créditos (052).
 *
 * SOLO servidor: este módulo importa `exceljs` y únicamente se carga desde una
 * Server Action mediante `await import('./xlsx')`. Nunca debe importarse desde
 * `page.tsx`.
 *
 * Recibe filas YA enmascaradas (sin PII cruda) y arma el arquetipo de Excel con
 * subtotales por sección y total general en celdas estilizadas (negrita, fondo,
 * bordes), formatos es-CO, anchos y panel congelado. Sin macros ni fórmulas.
 */

import type { DashboardXlsxInput } from './contrato';
import type { DimensionDashboard, MedidaDashboard } from './motor';

// 🛡️ BLINDAJE DE EMPAQUETADO (QWEN-TKT-052-HOTFIX-XLSX-002, precedente §9.E.3 /
// WEB-QUICK-025): el require dinámico es estructuralmente necesario bajo
// firebase-frameworks + Turbopack. Los imports ES6 estáticos de exceljs generan
// externals hasheados (exceljs más hash) inexistentes en el runtime de Cloud Run.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore - Dynamic require for ESM compatibility
const ExcelJS = eval("require('exceljs')") as typeof import('exceljs');
const Workbook = ExcelJS.Workbook;
type Workbook = import('exceljs').Workbook;
type Worksheet = import('exceljs').Worksheet;

const FORMATO_MONEDA = '"$"#,##0.00';
const FORMATO_ENTERO = '#,##0';

const RELLENO_ENCABEZADO = 'FFB45309'; // ámbar 700
const RELLENO_SUBTOTAL = 'FFFEF3C7'; // ámbar 100
const RELLENO_TOTAL = 'FFFDE68A'; // ámbar 200
const RELLENO_SECCION = 'FFF3F4F6'; // gris 100
const BORDE_FINO = { style: 'thin' as const, color: { argb: 'FFD1D5DB' } };

const ETIQUETAS_DIMENSION: Record<DimensionDashboard, string> = {
    periodo_cobro: 'Periodo cobro',
    periodo_transaccion: 'Periodo transacción',
    email_usuario: 'Cobrador',
    email_inversor: 'Inversor',
    modalidad_credito: 'Modalidad',
    estado_mora: 'Estado mora',
    vehiculo_placa: 'Placa',
    vehiculo_marca: 'Marca',
    vehiculo_modelo: 'Modelo',
    vehiculo_fecha_entrega: 'Entrega',
    tipo_transaccion: 'Tipo transacción',
    metodo_pago: 'Método de pago',
};

const ETIQUETAS_MEDIDA: Record<MedidaDashboard, string> = {
    contratos: 'Contratos',
    recaudo: 'Recaudo',
    comision: 'Comisión',
    neto_empresa: 'Neto empresa',
    exigible: 'Exigible',
    saldo_mora: 'Saldo mora',
    dias_cobrables: 'Días cobrables',
    giros_inversor: 'Giros inversor',
    remisiones: 'Remisiones',
    restante_semana: 'Restante semana',
};

const MEDIDAS_MONETARIAS = new Set<MedidaDashboard>([
    'recaudo',
    'comision',
    'neto_empresa',
    'exigible',
    'saldo_mora',
    'giros_inversor',
    'remisiones',
    'restante_semana',
]);

function borde(celda: { border: unknown }): void {
    celda.border = {
        top: BORDE_FINO,
        left: BORDE_FINO,
        bottom: BORDE_FINO,
        right: BORDE_FINO,
    };
}

function pintarFila(
    ws: Worksheet,
    numeroFila: number,
    columnas: number,
    opciones: {
        negrita?: boolean;
        relleno?: string;
        colorTexto?: string;
        tamano?: number;
    } = {}
): void {
    const fila = ws.getRow(numeroFila);
    for (let columna = 1; columna <= columnas; columna += 1) {
        const celda = fila.getCell(columna);
        if (opciones.negrita) celda.font = { ...(celda.font ?? {}), bold: true };
        if (opciones.tamano) celda.font = { ...(celda.font ?? {}), size: opciones.tamano };
        if (opciones.colorTexto) {
            celda.font = { ...(celda.font ?? {}), color: { argb: opciones.colorTexto } };
        }
        if (opciones.relleno) {
            celda.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: opciones.relleno },
            };
        }
        borde(celda);
    }
}

function escribirCabeceraDocumento(
    ws: Worksheet,
    columnas: number,
    titulo: string,
    lineas: string[]
): number {
    ws.mergeCells(1, 1, 1, columnas);
    const celdaTitulo = ws.getCell(1, 1);
    celdaTitulo.value = titulo;
    celdaTitulo.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
    celdaTitulo.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: RELLENO_ENCABEZADO },
    };
    celdaTitulo.alignment = { vertical: 'middle', horizontal: 'left' };
    ws.getRow(1).height = 24;

    let fila = 2;
    for (const linea of lineas) {
        ws.mergeCells(fila, 1, fila, columnas);
        const celda = ws.getCell(fila, 1);
        celda.value = linea;
        celda.font = { size: 9, color: { argb: 'FF4B5563' } };
        fila += 1;
    }
    return fila + 1; // deja una fila en blanco
}

function escribirEncabezadoTabla(
    ws: Worksheet,
    fila: number,
    etiquetas: string[],
    numericasDesde: number
): void {
    etiquetas.forEach((etiqueta, indice) => {
        const celda = ws.getCell(fila, indice + 1);
        celda.value = etiqueta;
        celda.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        celda.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF374151' },
        };
        celda.alignment = {
            horizontal: indice + 1 >= numericasDesde ? 'right' : 'left',
            vertical: 'middle',
        };
        borde(celda);
    });
    ws.getRow(fila).height = 18;
}

function escribirFilaResumen(
    ws: Worksheet,
    fila: number,
    input: DashboardXlsxInput,
    valores: Record<string, string>,
    medidas: Record<string, number>,
    estilo: 'grupo' | 'total'
): void {
    let columna = 1;
    for (const dimension of input.dimensiones) {
        const celda = ws.getCell(fila, columna);
        celda.value = dimension === input.dimensiones[0] && estilo === 'total'
            ? 'TOTAL'
            : valores[dimension];
        columna += 1;
    }
    for (const medida of input.medidas) {
        const celda = ws.getCell(fila, columna);
        celda.value = medidas[medida] ?? 0;
        celda.numFmt = MEDIDAS_MONETARIAS.has(medida) ? FORMATO_MONEDA : FORMATO_ENTERO;
        celda.alignment = { horizontal: 'right' };
        columna += 1;
    }
    pintarFila(ws, fila, columna - 1, {
        negrita: estilo === 'total',
        relleno: estilo === 'total' ? RELLENO_TOTAL : undefined,
    });
}

function hojaResumen(wb: Workbook, input: DashboardXlsxInput): void {
    const columnas = input.dimensiones.length + input.medidas.length;
    const ws = wb.addWorksheet('Resumen', {
        views: [{ state: 'frozen', ySplit: 0 }],
    });
    const inicioTabla = escribirCabeceraDocumento(ws, columnas, 'Informe de Créditos', [
        `Rango de pagos: ${input.rango.desde} → ${input.rango.hasta} (America/Bogota)`,
        ...input.filtros,
        `Generado: ${input.generadoEn}`,
        'Valores monetarios en COP. Comisión y neto provienen del registro contable (Regla A), no se recalculan.',
    ]);
    escribirEncabezadoTabla(
        ws,
        inicioTabla,
        [
            ...input.dimensiones.map((d) => ETIQUETAS_DIMENSION[d]),
            ...input.medidas.map((m) => ETIQUETAS_MEDIDA[m]),
        ],
        input.dimensiones.length + 1
    );
    let fila = inicioTabla + 1;
    for (const grupo of input.grupos) {
        escribirFilaResumen(ws, fila, input, grupo.valores, grupo.medidas, 'grupo');
        fila += 1;
    }
    escribirFilaResumen(ws, fila, input, {}, input.totales, 'total');
    ws.views = [{ state: 'frozen', ySplit: inicioTabla }];
    for (let columna = 1; columna <= columnas; columna += 1) {
        ws.getColumn(columna).width = columna <= input.dimensiones.length ? 24 : 16;
    }
}

function hojaDetalle(wb: Workbook, input: DashboardXlsxInput): void {
    const columnas = 8;
    const ws = wb.addWorksheet('Detalle', { views: [{ state: 'frozen', ySplit: 0 }] });
    const inicioTabla = escribirCabeceraDocumento(ws, columnas, 'Detalle de contratos', [
        `Rango de pagos: ${input.rango.desde} → ${input.rango.hasta} (America/Bogota)`,
        `Agrupado por: ${input.dimensiones.map((d) => ETIQUETAS_DIMENSION[d]).join(' · ')}`,
        ...input.filtros,
        `Generado: ${input.generadoEn}`,
        'PII enmascarada: cédula/celular conservan solo los últimos 4 caracteres. La dirección nunca sale del servidor.',
    ]);
    escribirEncabezadoTabla(
        ws,
        inicioTabla,
        [
            'Contrato',
            'Placa',
            'Cliente',
            'Modalidad',
            'Valor cuota',
            'Fecha entrega',
            'Última transacción',
            'Saldo',
        ],
        5
    );

    let fila = inicioTabla + 1;
    for (const seccion of input.detalle) {
        ws.mergeCells(fila, 1, fila, columnas);
        const etiqueta = Object.entries(seccion.valores)
            .map(([dimension, valor]) => `${ETIQUETAS_DIMENSION[dimension as DimensionDashboard]}: ${valor}`)
            .join(' · ');
        const celdaSeccion = ws.getCell(fila, 1);
        celdaSeccion.value = etiqueta || 'Sin agrupación';
        celdaSeccion.font = { bold: true, color: { argb: 'FF374151' } };
        celdaSeccion.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: RELLENO_SECCION },
        };
        pintarFila(ws, fila, columnas, { relleno: RELLENO_SECCION, negrita: true });
        fila += 1;

        for (const contrato of seccion.filas) {
            const valores: Array<string | number> = [
                contrato.numeroCredito,
                contrato.placa,
                contrato.clienteEnmascarado,
                contrato.modalidad,
                contrato.valorCuota,
                contrato.fechaEntrega,
                contrato.ultimaTransaccion,
                contrato.saldo,
            ];
            valores.forEach((valor, indice) => {
                const celda = ws.getCell(fila, indice + 1);
                celda.value = valor;
                if (indice === 4 || indice === 7) {
                    celda.numFmt = FORMATO_MONEDA;
                    celda.alignment = { horizontal: 'right' };
                }
                borde(celda);
            });
            fila += 1;
        }

        const subtotal = ws.getRow(fila);
        subtotal.getCell(1).value = `Subtotal (${seccion.subtotales.filas} contratos)`;
        subtotal.getCell(5).value = seccion.subtotales.valor_cuota;
        subtotal.getCell(8).value = seccion.subtotales.saldo;
        subtotal.getCell(5).numFmt = FORMATO_MONEDA;
        subtotal.getCell(8).numFmt = FORMATO_MONEDA;
        pintarFila(ws, fila, columnas, { negrita: true, relleno: RELLENO_SUBTOTAL });
        fila += 1;
    }

    const total = ws.getRow(fila);
    total.getCell(1).value = `TOTAL GENERAL (${input.totalGeneralDetalle.filas} contratos)`;
    total.getCell(5).value = input.totalGeneralDetalle.valor_cuota;
    total.getCell(8).value = input.totalGeneralDetalle.saldo;
    total.getCell(5).numFmt = FORMATO_MONEDA;
    total.getCell(8).numFmt = FORMATO_MONEDA;
    pintarFila(ws, fila, columnas, { negrita: true, relleno: RELLENO_TOTAL });

    ws.views = [{ state: 'frozen', ySplit: inicioTabla }];
    const anchos = [18, 12, 22, 12, 14, 12, 16, 14];
    anchos.forEach((ancho, indice) => {
        ws.getColumn(indice + 1).width = ancho;
    });
}

/** Construye el libro XLSX (Resumen + Detalle) y devuelve el binario. */
export async function construirXlsxDashboard(input: DashboardXlsxInput): Promise<Buffer> {
    const wb = new Workbook();
    wb.creator = 'TiendaLasMotos · Informe de créditos';
    wb.created = new Date();
    hojaResumen(wb, input);
    hojaDetalle(wb, input);
    const buffer = await wb.xlsx.writeBuffer();
    return Buffer.from(buffer);
}
