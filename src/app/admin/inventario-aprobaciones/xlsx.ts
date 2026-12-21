/**
 * QWEN-WEB-20261222-001 — P1: generación XLSX de conteos aprobados.
 *
 * SOLO servidor: importa `exceljs` y únicamente se carga desde la Server Action
 * `actions/exportarAprobadosXlsx.ts` mediante `await import('../xlsx')`.
 * Nunca debe importarse desde componentes cliente.
 */

import {
    COLUMNAS_D1_APROBADOS,
    aCeldasD1,
    type FilaAprobadoXlsx,
} from '@/lib/inventario/export-aprobados-xlsx';

// 🛡️ Mismo blindaje de empaquetado que informes/xlsx.ts (firebase-frameworks +
// Turbopack): require dinámico evita externals hasheados inexistentes en runtime.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore - Dynamic require for ESM compatibility
const ExcelJS = eval("require('exceljs')") as typeof import('exceljs');

const ANCHOS_D1: number[] = [
    38, 22, 14, 22, 28, 30, 18, 18, 34, 16, 20, 20, 30, 44, 24, 28, 22,
];

export async function construirXlsxAprobados(
    filas: FilaAprobadoXlsx[]
): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Tienda Las Motos';
    workbook.created = new Date();

    const hoja = workbook.addWorksheet('Aprobados');
    hoja.views = [{ state: 'frozen', ySplit: 1 }];

    const encabezado = hoja.addRow([...COLUMNAS_D1_APROBADOS]);
    encabezado.height = 20;
    for (let columna = 1; columna <= COLUMNAS_D1_APROBADOS.length; columna += 1) {
        const celda = encabezado.getCell(columna);
        celda.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        celda.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF991B1B' },
        };
        celda.alignment = { vertical: 'middle', horizontal: 'left' };
        hoja.getColumn(columna).width = ANCHOS_D1[columna - 1];
    }

    for (const fila of filas) {
        const agregada = hoja.addRow(aCeldasD1(fila));
        for (let columna = 1; columna <= COLUMNAS_D1_APROBADOS.length; columna += 1) {
            const celda = agregada.getCell(columna);
            celda.alignment = {
                vertical: 'top',
                wrapText: columna === 9 || columna === 13,
            };
        }
    }

    const salida = await workbook.xlsx.writeBuffer();
    return Buffer.from(salida as ArrayBuffer);
}
