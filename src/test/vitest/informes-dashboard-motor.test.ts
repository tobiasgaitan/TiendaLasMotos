import { describe, expect, it } from 'vitest';
import {
    ErrorInforme,
    MAX_DIAS_RANGO,
    construirDashboard,
    diasInclusivosCOT,
    validarConsultaDashboard,
    type ConsultaDashboard,
    type CreditoInforme,
} from '@/app/admin/creditos/informes/motor';
import type { CreditoCondiciones } from '@/types/creditos';

const RENTING: CreditoCondiciones = {
    porcentaje_comision: 0.1,
    valor_cuota: 1000,
    excluir_domingos: true,
    modalidad_credito: 'renting',
};

const CONSULTA: ConsultaDashboard = {
    fecha_registro_desde: '2026-01-01',
    fecha_registro_hasta: '2026-01-31',
    dimensiones: ['periodo_cobro'],
    medidas: ['contratos', 'recaudo', 'comision', 'neto_empresa', 'exigible', 'saldo_mora', 'dias_cobrables'],
};

function credito(id: string, overrides: Partial<CreditoInforme> = {}): CreditoInforme {
    return {
        id,
        idCliente: `cli-${id}`,
        numeroCredito: `CRE-2026-${id}`,
        condiciones: { ...RENTING },
        vehiculo: { placa: id, marca: 'Marca', modelo: 'Modelo' },
        asignaciones: { email_usuario: 'cobrador@x.co', email_inversor: 'inversor@x.co' },
        fechaInicioCobro: new Date('2026-01-02T10:00:00-05:00'),
        fechaEntrega: new Date('2025-12-20T10:00:00-05:00'),
        pagos: [],
        ...overrides,
    };
}

function pago(
    id: string,
    fecha: string,
    valor: number,
    extra: Partial<CreditoInforme['pagos'][number]> = {}
) {
    return {
        id,
        fecha_registro: new Date(fecha),
        valor_pagado_cliente: valor,
        valor_comision: extra.valor_comision ?? 0,
        valor_neto_empresa: extra.valor_neto_empresa ?? valor,
        activo: true,
        ...extra,
    };
}

describe('informes · dashboard · catálogo y validación', () => {
    it('rango obligatorio, coherente y máximo 92 días inclusivos', () => {
        expect(diasInclusivosCOT('2026-01-01', '2026-01-01')).toBe(1);
        expect(diasInclusivosCOT('2026-01-01', '2026-04-02')).toBe(MAX_DIAS_RANGO);
        expect(() =>
            validarConsultaDashboard({
                ...CONSULTA,
                fecha_registro_hasta: '2026-04-03',
            })
        ).toThrow(ErrorInforme);
        expect(() =>
            validarConsultaDashboard({
                ...CONSULTA,
                fecha_registro_desde: '2026-02-01',
                fecha_registro_hasta: '2026-01-01',
            })
        ).toThrow(/posterior/);
        expect(() =>
            validarConsultaDashboard({ ...CONSULTA, fecha_registro_desde: '2026-13-01' })
        ).toThrow();
    });

    it('rechaza dimensiones/medidas fuera de la allowlist y repetidas', () => {
        expect(() =>
            validarConsultaDashboard({
                ...CONSULTA,
                dimensiones: ['periodo_cobro', 'periodo_cobro'],
            })
        ).toThrow(/repetida/);
        expect(() =>
            validarConsultaDashboard({
                ...CONSULTA,
                dimensiones: ['campo_arbitrario' as never],
            })
        ).toThrow(/no permitida/);
        expect(() =>
            validarConsultaDashboard({ ...CONSULTA, medidas: ['otra' as never] })
        ).toThrow(/no permitida/);
    });

    it('C3: tipo_transaccion/metodo_pago bloquean medidas de grano contrato', () => {
        expect(() =>
            validarConsultaDashboard({
                ...CONSULTA,
                dimensiones: ['periodo_transaccion', 'tipo_transaccion'],
                medidas: ['recaudo', 'contratos'],
            })
        ).toThrow(/solo admiten medidas de transacción/);
        expect(() =>
            validarConsultaDashboard({
                ...CONSULTA,
                dimensiones: ['metodo_pago'],
                medidas: ['recaudo', 'giros_inversor'],
            })
        ).not.toThrow();
    });

    it('admite hasta 3 dimensiones para el cruce del dashboard', () => {
        expect(() =>
            validarConsultaDashboard({
                ...CONSULTA,
                dimensiones: ['periodo_cobro', 'email_usuario', 'vehiculo_placa'],
            })
        ).not.toThrow();
        expect(() =>
            validarConsultaDashboard({
                ...CONSULTA,
                dimensiones: ['periodo_cobro', 'email_usuario', 'vehiculo_placa', 'email_inversor'],
            })
        ).toThrow(/entre 1 y 3/);
    });
});

describe('informes · dashboard · hechos', () => {
    it('separa el rango visible del recaudo de la mora acumulada histórica', () => {
        const c = credito('A', {
            pagos: [
                pago('dic', '2025-12-30T10:00:00-05:00', 500),
                pago('enero', '2026-01-03T10:00:00-05:00', 800),
                pago('fuera', '2026-02-01T00:00:00-05:00', 999),
            ],
        });
        const r = construirDashboard({ creditos: [c] }, CONSULTA);
        // Recaudo del rango: solo enero (dic queda antes del rango; feb después del corte).
        expect(r.totales.recaudo).toBe(800);
        // Mora: exigible - (500 + 800) porque la Regla B acumula todo el histórico < corte.
        const dias = r.totales.dias_cobrables;
        expect(r.totales.exigible).toBe(dias * 1000);
        expect(r.totales.saldo_mora).toBe(dias * 1000 - 1300);
    });

    it('agrupa por periodo_transaccion con el mes real del pago', () => {
        const c = credito('B', {
            pagos: [
                pago('p1', '2026-01-10T10:00:00-05:00', 100, { valor_comision: 10, valor_neto_empresa: 90 }),
                pago('p2', '2026-02-10T10:00:00-05:00', 200, { valor_comision: 20, valor_neto_empresa: 180 }),
            ],
        });
        const r = construirDashboard(
            { creditos: [c] },
            {
                ...CONSULTA,
                fecha_registro_hasta: '2026-02-28',
                dimensiones: ['periodo_transaccion'],
                medidas: ['recaudo', 'comision', 'neto_empresa'],
            }
        );
        expect(r.grupos).toEqual([
            { valores: { periodo_transaccion: '2026-01' }, medidas: { recaudo: 100, comision: 10, neto_empresa: 90 } },
            { valores: { periodo_transaccion: '2026-02' }, medidas: { recaudo: 200, comision: 20, neto_empresa: 180 } },
        ]);
        expect(r.totales).toEqual({ recaudo: 300, comision: 30, neto_empresa: 270 });
    });

    it('dimensiona tipo_transaccion y metodo_pago sin mezclar medidas de contrato', () => {
        const c = credito('C', {
            pagos: [
                pago('p1', '2026-01-10T10:00:00-05:00', 100, {
                    tipo_transaccion: 'multa',
                    metodo_pago: 'efectivo',
                }),
                pago('p2', '2026-01-11T10:00:00-05:00', 300, {
                    tipo_transaccion: 'pago_cuota',
                    metodo_pago: 'transferencia',
                }),
            ],
        });
        const r = construirDashboard(
            { creditos: [c] },
            {
                ...CONSULTA,
                dimensiones: ['tipo_transaccion'],
                medidas: ['recaudo'],
                tipo_transaccion: 'pago_cuota',
            }
        );
        expect(r.grupos).toEqual([
            { valores: { tipo_transaccion: 'pago_cuota' }, medidas: { recaudo: 300 } },
        ]);
        // El detalle es de grano contrato: se omite con dimensiones de transacción.
        expect(r.detalle).toEqual([]);
        expect(r.totalGeneralDetalle).toEqual({ valor_cuota: 0, saldo: 0, filas: 0 });
    });

    it('agrega giros de inversores y remisiones no anuladas', () => {
        const c = credito('D');
        const r = construirDashboard(
            {
                creditos: [c],
                giros: [
                    {
                        id: 'g1',
                        id_credito: 'D',
                        email_inversor: 'inv@x.co',
                        monto: 700,
                        fecha_registro: new Date('2026-01-10T12:00:00-05:00'),
                    },
                ],
                remisiones: [
                    {
                        id: 'r1',
                        email_cobrador: 'cob@x.co',
                        monto: 1000,
                        fecha_registro: new Date('2026-01-15T12:00:00-05:00'),
                        estado: 'recibido',
                    },
                    {
                        id: 'r2',
                        email_cobrador: 'cob@x.co',
                        monto: 5000,
                        fecha_registro: new Date('2026-01-16T12:00:00-05:00'),
                        estado: 'anulado',
                    },
                ],
            },
            {
                ...CONSULTA,
                dimensiones: ['email_usuario'],
                medidas: ['giros_inversor', 'remisiones'],
            }
        );
        expect(r.totales.giros_inversor).toBe(700);
        expect(r.totales.remisiones).toBe(1000);
    });

    it('restante_semana = cuota − pagos de la semana COT del corte (solo renting)', () => {
        const c = credito('E', {
            condiciones: { ...RENTING, valor_cuota: 10000 },
            pagos: [pago('sem', '2026-01-05T10:00:00-05:00', 4000)],
        });
        const r = construirDashboard(
            { creditos: [c] },
            {
                ...CONSULTA,
                fecha_registro_desde: '2026-01-05',
                fecha_registro_hasta: '2026-01-05',
                medidas: ['restante_semana'],
            }
        );
        expect(r.totales.restante_semana).toBe(6000);

        const noRenting = credito('F', {
            condiciones: { ...RENTING, modalidad_credito: 'credito' },
            pagos: [pago('sem2', '2026-01-05T10:00:00-05:00', 4000)],
        });
        const r2 = construirDashboard(
            { creditos: [noRenting] },
            {
                ...CONSULTA,
                fecha_registro_desde: '2026-01-05',
                fecha_registro_hasta: '2026-01-05',
                medidas: ['restante_semana'],
            }
        );
        expect(r2.totales.restante_semana).toBe(0);
    });

    it('detalle agrupado con subtotales por sección y total general', () => {
        const a = credito('G1', {
            condiciones: { ...RENTING, valor_cuota: 1000 },
            fechaInicioCobro: new Date('2026-01-02T10:00:00-05:00'),
        });
        const b = credito('G2', {
            condiciones: { ...RENTING, valor_cuota: 2000 },
            fechaInicioCobro: new Date('2026-01-03T10:00:00-05:00'),
        });
        const c = credito('H1', {
            condiciones: { ...RENTING, valor_cuota: 3000 },
            fechaInicioCobro: new Date('2026-02-02T10:00:00-05:00'),
        });
        const r = construirDashboard({ creditos: [a, b, c] }, CONSULTA);
        expect(r.detalle.map((s) => s.valores.periodo_cobro)).toEqual(['2026-01', '2026-02']);
        const enero = r.detalle[0];
        expect(enero.filas.map((f) => f.creditoId)).toEqual(['G1', 'G2']);
        expect(enero.subtotales.filas).toBe(2);
        expect(enero.subtotales.valor_cuota).toBe(3000);
        expect(r.totalGeneralDetalle.filas).toBe(3);
        expect(r.totalGeneralDetalle.valor_cuota).toBe(6000);
    });

    it('el detalle no expone PII cruda (solo id de cliente)', () => {
        const r = construirDashboard({ creditos: [credito('P1')] }, CONSULTA);
        const fila = r.detalle[0].filas[0] as unknown as Record<string, unknown>;
        expect(Object.keys(fila).sort()).toEqual(
            ['creditoId', 'fechaEntrega', 'idCliente', 'modalidad', 'numeroCredito', 'placa', 'saldo', 'ultimaTransaccion', 'valorCuota'].sort()
        );
        expect(JSON.stringify(fila)).not.toContain('cedula');
        expect(JSON.stringify(fila)).not.toContain('celular');
        expect(JSON.stringify(fila)).not.toContain('direccion');
    });

    it('omite el detalle con dimensiones de transacción', () => {
        const r = construirDashboard(
            { creditos: [credito('X')] },
            {
                ...CONSULTA,
                dimensiones: ['tipo_transaccion'],
                medidas: ['recaudo'],
            }
        );
        expect(r.detalle).toEqual([]);
    });
});
