import { describe, expect, it } from 'vitest';
import {
    ErrorInforme,
    MAX_DETALLE_INFORME,
    MAX_GRUPOS_INFORME,
    construirDetalle,
    construirInforme,
    type ConsultaInforme,
    type CreditoInforme,
} from '@/app/admin/creditos/informes/motor';
import type { CreditoCondiciones } from '@/types/creditos';

const RENTING: CreditoCondiciones = {
    porcentaje_comision: 0.1,
    valor_cuota: 10000,
    excluir_domingos: true,
    modalidad_credito: 'renting',
};

const CONSULTA: ConsultaInforme = {
    fecha_corte: '2026-01-05',
    dimensiones: ['periodo'],
    medidas: [
        'contratos',
        'recaudo',
        'comision',
        'neto_empresa',
        'exigible',
        'saldo_mora',
        'contratos_en_mora',
        'dias_cobrables',
    ],
};

function credito(
    id: string,
    overrides: Partial<CreditoInforme> = {}
): CreditoInforme {
    return {
        id,
        idCliente: `cli-${id}`,
        condiciones: { ...RENTING },
        vehiculo: { placa: id },
        asignaciones: { email_usuario: 'cobrador@x.co', email_inversor: 'inversor@x.co' },
        fechaInicioCobro: new Date('2026-01-02T10:00:00-05:00'),
        fechaEntrega: null,
        pagos: [],
        ...overrides,
    };
}

function pago(
    id: string,
    fecha: string,
    valor: number,
    comision: number,
    neto: number,
    activo = true
) {
    return {
        id,
        fecha_registro: new Date(fecha),
        valor_pagado_cliente: valor,
        valor_comision: comision,
        valor_neto_empresa: neto,
        activo,
    };
}

describe('informes · motor', () => {
    it('deriva mora con Regla B excluyendo domingo (vie→lun = 2 días)', () => {
        const a = credito('A', {
            pagos: [pago('p1', '2026-01-03T10:00:00-05:00', 5000, 500, 4500)],
        });
        const r = construirInforme([a], CONSULTA);
        expect(r.meta.creditosConsiderados).toBe(1);
        expect(r.grupos).toHaveLength(1);
        const g = r.grupos[0];
        expect(g.valores.periodo).toBe('2026-01');
        expect(g.medidas.contratos).toBe(1);
        expect(g.medidas.recaudo).toBe(5000);
        expect(g.medidas.comision).toBe(500);
        expect(g.medidas.neto_empresa).toBe(4500);
        expect(g.medidas.dias_cobrables).toBe(2);
        expect(g.medidas.exigible).toBe(20000);
        expect(g.medidas.saldo_mora).toBe(15000);
        expect(g.medidas.contratos_en_mora).toBe(1);
        expect(r.totales).toEqual(g.medidas);
    });

    it('corte incluye 23:59:59 COT y excluye 00:00 COT del día siguiente', () => {
        const b = credito('B', {
            pagos: [
                pago('b1', '2026-01-05T23:59:59-05:00', 2000, 0, 2000),
                pago('b2', '2026-01-06T00:00:00-05:00', 4000, 0, 4000),
                pago('b3', '2026-01-04T12:00:00-05:00', 8000, 0, 8000, false),
            ],
        });
        const corte5 = construirInforme([b], CONSULTA);
        expect(corte5.totales.recaudo).toBe(2000);
        const corte6 = construirInforme([b], { ...CONSULTA, fecha_corte: '2026-01-06' });
        expect(corte6.totales.recaudo).toBe(6000);
    });

    it('sin fecha_inicio_cobro cae en SIN_FECHA sin inventar mora', () => {
        const c = credito('C', { fechaInicioCobro: null });
        const r = construirInforme([c], CONSULTA);
        expect(r.grupos[0].valores.periodo).toBe('SIN_FECHA');
        expect(r.grupos[0].medidas.exigible).toBe(0);
        expect(r.grupos[0].medidas.dias_cobrables).toBe(0);
        expect(r.meta.creditosSinFecha).toBe(1);
    });

    it('modalidad no renting o sin excluir domingos ⇒ no_aplica', () => {
        const d = credito('D', { condiciones: { ...RENTING, modalidad_credito: 'credito' } });
        const r = construirInforme([d], { ...CONSULTA, dimensiones: ['estado_mora'] });
        expect(r.grupos[0].valores.estado_mora).toBe('no_aplica');
        expect(r.grupos[0].medidas.saldo_mora).toBe(0);
    });

    it('filtra por rango de fecha_inicio_cobro con bordes COT', () => {
        const ene31 = credito('E1', { fechaInicioCobro: new Date('2026-01-31T23:59:59-05:00') });
        const feb1 = credito('E2', { fechaInicioCobro: new Date('2026-02-01T00:00:00-05:00') });
        const r = construirInforme([ene31, feb1], {
            ...CONSULTA,
            fecha_inicio_desde: '2026-02-01',
            fecha_inicio_hasta: '2026-02-28',
        });
        expect(r.meta.creditosConsiderados).toBe(1);
        expect(r.meta.creditosFueraDeRango).toBe(1);
        expect(r.grupos[0].valores.periodo).toBe('2026-02');
    });

    it('agrupa por dos dimensiones (cruce acotado)', () => {
        const r1 = credito('F1', { condiciones: { ...RENTING, modalidad_credito: 'renting' } });
        const r2 = credito('F2', { condiciones: { ...RENTING, modalidad_credito: 'credito' } });
        const r = construirInforme([r1, r2], {
            ...CONSULTA,
            dimensiones: ['periodo', 'modalidad_credito'],
        });
        expect(r.grupos).toHaveLength(2);
        expect(r.grupos.map((g) => `${g.valores.periodo}|${g.valores.modalidad_credito}`)).toEqual([
            '2026-01|credito',
            '2026-01|renting',
        ]);
        expect(r.totales.contratos).toBe(2);
    });

    it('canoniza emails y usa SIN_DATO cuando falta', () => {
        const g1 = credito('G1', { asignaciones: { email_usuario: 'Cobrador@X.CO' } });
        const g2 = credito('G2', { asignaciones: {} });
        const r = construirInforme([g1, g2], { ...CONSULTA, dimensiones: ['email_usuario'] });
        expect(r.grupos.map((g) => g.valores.email_usuario)).toEqual(['cobrador@x.co', 'SIN_DATO']);
    });

    it('rechaza consultas inválidas', () => {
        expect(() => construirInforme([], { ...CONSULTA, dimensiones: [] })).toThrow(ErrorInforme);
        expect(() =>
            construirInforme([], { ...CONSULTA, dimensiones: ['periodo', 'periodo'] })
        ).toThrow(ErrorInforme);
        expect(() => construirInforme([], { ...CONSULTA, fecha_corte: '2026-02-30' })).toThrow(
            ErrorInforme
        );
        expect(() =>
            construirInforme([], {
                ...CONSULTA,
                medidas: ['no_existe' as never],
            })
        ).toThrow(ErrorInforme);
    });

    it(`acota el agregado a ${MAX_GRUPOS_INFORME} grupos`, () => {
        const muchos = Array.from({ length: MAX_GRUPOS_INFORME + 1 }, (_, i) =>
            credito(`H${i}`, { vehiculo: { placa: `PL${String(i).padStart(4, '0')}` } })
        );
        expect(() =>
            construirInforme(muchos, { ...CONSULTA, dimensiones: ['vehiculo_placa'] })
        ).toThrow(/500 grupos/);
    });

    it(`acota el detalle a ${MAX_DETALLE_INFORME} créditos`, () => {
        const muchos = Array.from({ length: MAX_DETALLE_INFORME + 1 }, (_, i) =>
            credito(`K${i}`)
        );
        expect(() => construirDetalle(muchos, CONSULTA)).toThrow(/500 créditos/);
    });

    it('el detalle comparte el cálculo del agregado', () => {
        const a = credito('L', {
            pagos: [pago('lp1', '2026-01-03T10:00:00-05:00', 5000, 500, 4500)],
        });
        const detalle = construirDetalle([a], CONSULTA);
        expect(detalle).toHaveLength(1);
        expect(detalle[0]).toMatchObject({
            creditoId: 'L',
            periodo: '2026-01',
            estadoMora: 'en_mora',
            diasCobrables: 2,
            exigible: 20000,
            recibido: 5000,
            saldoMora: 15000,
        });
    });
});
