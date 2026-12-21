import { describe, expect, it } from 'vitest';
import { Workbook } from 'exceljs';
import {
    BOM_CSV,
    construirCsvAgregado,
    construirCsvDetalleDashboard,
} from '@/app/admin/creditos/informes/csv';
import { MEDIDAS_MONETARIAS_DASHBOARD } from '@/app/admin/creditos/informes/motor';
import { construirXlsxDashboard } from '@/app/admin/creditos/informes/xlsx';
import type {
    DashboardXlsxInput,
    SeccionDetalleSalida,
} from '@/app/admin/creditos/informes/contrato';

const SECCIONES: SeccionDetalleSalida[] = [
    {
        valores: { periodo_cobro: '2026-01' },
        filas: [
            {
                creditoId: 'c1',
                numeroCredito: 'CRE-2026-0001',
                placa: 'ABC12D',
                clienteEnmascarado: 'CC ******4050',
                modalidad: 'renting',
                valorCuota: 1000,
                fechaEntrega: '20/12/2025',
                ultimaTransaccion: '05/01/2026',
                saldo: 500,
            },
        ],
        subtotales: { valor_cuota: 1000, saldo: 500, filas: 1 },
    },
];
const TOTAL_DETALLE = { valor_cuota: 1000, saldo: 500, filas: 1 };

const ENTRADA_XLSX: DashboardXlsxInput = {
    rango: { desde: '2026-01-01', hasta: '2026-01-31' },
    filtros: ['Modalidad: renting'],
    dimensiones: ['periodo_cobro'],
    medidas: ['contratos', 'recaudo'],
    grupos: [
        { valores: { periodo_cobro: '2026-01' }, medidas: { contratos: 2, recaudo: 1500 } },
    ],
    totales: { contratos: 2, recaudo: 1500 },
    detalle: SECCIONES,
    totalGeneralDetalle: TOTAL_DETALLE,
    generadoEn: '20/12/2026, 10:00',
};

describe('informes · exportaciones del dashboard', () => {
    it('CSV de detalle agrupado: BOM, ;, subtotal y total general', () => {
        const csv = construirCsvDetalleDashboard(SECCIONES, TOTAL_DETALLE);
        expect(csv.startsWith(BOM_CSV)).toBe(true);
        expect(csv).toContain(
            'tipo_fila;grupo;numero_credito;placa;cliente_enmascarado;modalidad;valor_cuota;fecha_entrega;ultima_transaccion;saldo'
        );
        expect(csv).toContain(
            'detalle;2026-01;CRE-2026-0001;ABC12D;CC ******4050;renting;1.000,00;20/12/2025;05/01/2026;500,00'
        );
        expect(csv).toContain('subtotal;2026-01;;;;;1.000,00;;;500,00');
        expect(csv).toContain('total;TOTAL GENERAL;;;;;1.000,00;;;500,00');
    });

    it('CSV resumen del dashboard: moneda es-CO y fila TOTAL', () => {
        const csv = construirCsvAgregado(
            ['periodo_cobro'],
            ['contratos', 'recaudo'],
            [
                {
                    valores: { periodo_cobro: '2026-01' },
                    medidas: { contratos: 2, recaudo: 1500 },
                },
            ],
            { contratos: 2, recaudo: 1500 },
            MEDIDAS_MONETARIAS_DASHBOARD
        );
        expect(csv).toContain('periodo_cobro;contratos;recaudo');
        expect(csv).toContain('2026-01;2;1.500,00');
        expect(csv).toContain('TOTAL;2;1.500,00');
    });

    it('XLSX: abre, tiene hojas Resumen/Detalle y estilos en subtotal y total', async () => {
        const buffer = await construirXlsxDashboard(ENTRADA_XLSX);
        expect(buffer.subarray(0, 2).toString()).toBe('PK');

        const wb = new Workbook();
        await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);
        expect(wb.worksheets.map((w) => w.name)).toEqual(['Resumen', 'Detalle']);

        const resumen = wb.getWorksheet('Resumen');
        if (!resumen) throw new Error('sin hoja Resumen');
        expect(resumen.getCell(1, 1).value).toBe('Informe de Créditos');
        // inicioTabla = 7: encabezado 7, grupo 8, total 9.
        expect(resumen.getCell(7, 1).value).toBe('Periodo cobro');
        expect(resumen.getCell(8, 1).value).toBe('2026-01');
        expect(resumen.getCell(8, 2).value).toBe(2);
        expect(resumen.getCell(8, 3).numFmt).toBe('"$"#,##0.00');
        expect(resumen.getCell(9, 1).value).toBe('TOTAL');
        expect(resumen.getCell(9, 1).font?.bold).toBe(true);
        expect(resumen.getCell(9, 1).fill).toMatchObject({
            type: 'pattern',
            fgColor: { argb: 'FFFDE68A' },
        });
        expect(resumen.getCell(9, 3).value).toBe(1500);
    });

    it('XLSX: detalle con PII enmascarada, subtotal y total estilizados', async () => {
        const buffer = await construirXlsxDashboard(ENTRADA_XLSX);
        const wb = new Workbook();
        await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);
        const detalle = wb.getWorksheet('Detalle');
        if (!detalle) throw new Error('sin hoja Detalle');

        const valores: unknown[] = [];
        detalle.eachRow((row) => row.eachCell((cell) => valores.push(cell.value)));
        const plano = valores.map((v) => String(v ?? '')).join('|');
        expect(plano).toContain('CC ******4050');
        expect(plano).not.toContain('1234567890');

        // inicioTabla = 8: encabezado 8, sección 9, contrato 10, subtotal 11, total 12.
        expect(detalle.getCell(11, 1).value).toBe('Subtotal (1 contratos)');
        expect(detalle.getCell(11, 1).font?.bold).toBe(true);
        expect(detalle.getCell(11, 5).value).toBe(1000);
        expect(detalle.getCell(11, 5).numFmt).toBe('"$"#,##0.00');
        expect(detalle.getCell(12, 1).value).toBe('TOTAL GENERAL (1 contratos)');
        expect(detalle.getCell(12, 8).value).toBe(500);
        expect(detalle.views[0]?.state).toBe('frozen');
    });
});
