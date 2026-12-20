import { describe, expect, it } from 'vitest';
import {
    BOM_CSV,
    DIRECCION_ENMASCARADA,
    construirCsv,
    construirCsvAgregado,
    construirCsvDetalle,
    enmascararDocumento,
    formatearFechaCO,
    formatearMonedaCO,
} from '@/app/admin/creditos/informes/csv';
import type { FilaDetalleInforme, GrupoInforme } from '@/app/admin/creditos/informes/motor';

describe('informes · CSV', () => {
    it('emite BOM, delimitador ; y fin de línea CRLF', () => {
        const csv = construirCsv([['a', 'b'], ['c', 1]]);
        expect(csv.startsWith(BOM_CSV)).toBe(true);
        expect(csv.slice(1)).toBe('a;b\r\nc;1\r\n');
    });

    it('escapa delimitador, comillas y saltos de línea', () => {
        const csv = construirCsv([['a;b', 'd"e', 'f\ng']]);
        expect(csv.slice(1)).toBe('"a;b";"d""e";"f\ng"\r\n');
    });

    it('neutraliza fórmulas sin romper números negativos', () => {
        const csv = construirCsv([['=SUM(A1)', '@cmd', '+1+1', '-1234,56', '\tfoo']]);
        expect(csv.slice(1)).toBe("'=SUM(A1);'@cmd;'+1+1;-1234,56;'\tfoo\r\n");
    });

    it('formatea moneda y fecha en es-CO (COT)', () => {
        expect(formatearMonedaCO(1234.5)).toBe('1.234,50');
        expect(formatearMonedaCO(-1234.5)).toBe('-1.234,50');
        expect(formatearFechaCO(new Date('2026-02-01T04:59:00Z'))).toBe('31/01/2026');
        expect(formatearFechaCO(new Date('2026-02-01T05:00:00Z'))).toBe('01/02/2026');
        expect(formatearFechaCO(null)).toBe('');
    });

    it('enmascara documentos conservando solo los últimos 4', () => {
        expect(enmascararDocumento('1020304050')).toBe('******4050');
        expect(enmascararDocumento('573001234567')).toBe('********4567');
        expect(enmascararDocumento('123')).toBe('***');
        expect(enmascararDocumento('')).toBe('');
        expect(enmascararDocumento(null)).toBe('');
    });

    it('arma el CSV agregado con totales', () => {
        const grupos: GrupoInforme[] = [
            { valores: { periodo: '2026-01' }, medidas: { contratos: 2, recaudo: 300 } },
            { valores: { periodo: '2026-02' }, medidas: { contratos: 1, recaudo: 100 } },
        ];
        const csv = construirCsvAgregado(
            ['periodo'],
            ['contratos', 'recaudo'],
            grupos,
            { contratos: 3, recaudo: 400 }
        );
        expect(csv.slice(1)).toBe(
            'periodo;contratos;recaudo\r\n2026-01;2;300,00\r\n2026-02;1;100,00\r\nTOTAL;3;400,00\r\n'
        );
    });

    it('el detalle nunca expone PII cruda', () => {
        const fila: FilaDetalleInforme = {
            creditoId: 'cred-1',
            idCliente: 'cli-1',
            numeroCredito: 'CRE-2026-0001',
            periodo: '2026-01',
            placa: 'ABC123',
            modalidad: 'renting',
            fechaInicioCobro: new Date('2026-01-02T10:00:00-05:00'),
            estadoMora: 'en_mora',
            diasCobrables: 2,
            exigible: 20000,
            recibido: 5000,
            saldoMora: 15000,
        };
        const clientes = new Map([
            [
                'cli-1',
                {
                    cedula: '1020304050',
                    celular: '573001234567',
                    direccion: 'Calle Secreta 123',
                },
            ],
        ]);
        const csv = construirCsvDetalle([fila], '2026-01-05', clientes);
        expect(csv.startsWith(BOM_CSV)).toBe(true);
        expect(csv).toContain('******4050');
        expect(csv).toContain('********4567');
        expect(csv).toContain(DIRECCION_ENMASCARADA);
        expect(csv).not.toContain('1020304050');
        expect(csv).not.toContain('573001234567');
        expect(csv).not.toContain('Calle Secreta');
        expect(csv).toContain('02/01/2026');
        expect(csv).toContain('05/01/2026');
        expect(csv).toContain('20.000,00');
    });
});
