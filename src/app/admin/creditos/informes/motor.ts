/**
 * Motor acotado de informes de créditos (WEB-CREDITOS-INFORMES-001).
 *
 * Modelo dimensiones × medidas con allowlists cerradas: NO es un pivot libre.
 * - Regla A: se LEEN `pagos_y_multas.valor_comision` / `valor_neto_empresa`
 *   materializados; el motor NO los recalcula.
 * - Regla B: se DERIVA invocando `calcularMoraRenting` de
 *   `@/lib/actions/creditos-calc` (intocable); el motor no reimplementa la mora.
 * - Eje temporal (D1): `fecha_inicio_cobro` normalizada a America/Bogota.
 *
 * Módulo puro: sin SDK, sin I/O, sin side effects.
 */

import { calcularMoraRenting, redondear2 } from '@/lib/actions/creditos-calc';
import type { CreditoCondiciones, CreditoVehiculo } from '@/types/creditos';
import {
    aFechaLocalCalendario,
    claveDiaCOT,
    finExclusivoDiaCOT,
    inicioDiaCOT,
    parseDiaCOT,
    periodoCOT,
} from './fechas';

// ==========================================
// 1. Allowlists cerradas
// ==========================================

export const DIMENSIONES_INFORME = [
    'periodo',
    'modalidad_credito',
    'estado_mora',
    'email_usuario',
    'email_inversor',
    'vehiculo_placa',
    'vehiculo_marca',
    'vehiculo_modelo',
    'vehiculo_anio',
    'vehiculo_color',
    'vehiculo_chasis',
    'vehiculo_numeracion_motor',
    'vehiculo_fecha_entrega',
] as const;
export type DimensionInforme = (typeof DIMENSIONES_INFORME)[number];

export const MEDIDAS_INFORME = [
    'contratos',
    'recaudo',
    'comision',
    'neto_empresa',
    'exigible',
    'saldo_mora',
    'contratos_en_mora',
    'dias_cobrables',
] as const;
export type MedidaInforme = (typeof MEDIDAS_INFORME)[number];

/** Medidas monetarias: se redondean a 2 decimales al agregar. */
export const MEDIDAS_MONETARIAS: readonly MedidaInforme[] = [
    'recaudo',
    'comision',
    'neto_empresa',
    'exigible',
    'saldo_mora',
];

export const DIMENSIONES_POR_DEFECTO: readonly DimensionInforme[] = ['periodo'];
export const MEDIDAS_POR_DEFECTO: readonly MedidaInforme[] = [
    'contratos',
    'recaudo',
    'comision',
    'saldo_mora',
];

export const MAX_GRUPOS_INFORME = 500;
export const MAX_DETALLE_INFORME = 500;

export const ETIQUETA_SIN_FECHA = 'SIN_FECHA';
export const ETIQUETA_SIN_DATO = 'SIN_DATO';

export type EstadoMoraInforme = 'activo' | 'en_mora' | 'no_aplica' | 'sin_fecha';

/** Error con mensaje apto para mostrarse al usuario. */
export class ErrorInforme extends Error {}

// ==========================================
// 2. Contrato del motor
// ==========================================

export interface PagoInforme {
    id: string;
    valor_pagado_cliente: number;
    valor_comision: number;
    valor_neto_empresa: number;
    fecha_registro: Date;
    activo?: boolean;
}

export interface CreditoInforme {
    id: string;
    idCliente: string;
    numeroCredito?: string;
    condiciones: CreditoCondiciones;
    vehiculo: CreditoVehiculo;
    asignaciones: {
        email_usuario?: string;
        email_inversor?: string;
    };
    /** Normalizado desde `condiciones.fecha_inicio_cobro` (D1). */
    fechaInicioCobro: Date | null;
    /** Normalizado desde `vehiculo.fecha_entrega` (D3). */
    fechaEntrega: Date | null;
    pagos: PagoInforme[];
}

export interface ConsultaInforme {
    fecha_inicio_desde?: string;
    fecha_inicio_hasta?: string;
    /** Día COT de corte (inclusivo). */
    fecha_corte: string;
    dimensiones: DimensionInforme[];
    medidas: MedidaInforme[];
}

export interface GrupoInforme {
    valores: Record<string, string>;
    medidas: Record<string, number>;
}

export interface MetaInforme {
    creditosLeidos: number;
    creditosConsiderados: number;
    creditosFueraDeRango: number;
    creditosSinFecha: number;
}

export interface ResultadoInforme {
    grupos: GrupoInforme[];
    totales: Record<string, number>;
    meta: MetaInforme;
}

export interface FilaDetalleInforme {
    creditoId: string;
    idCliente: string;
    numeroCredito: string;
    periodo: string;
    placa: string;
    modalidad: string;
    fechaInicioCobro: Date | null;
    estadoMora: EstadoMoraInforme;
    diasCobrables: number;
    exigible: number;
    recibido: number;
    saldoMora: number;
}

// ==========================================
// 3. Validación de la consulta
// ==========================================

function esDimension(v: unknown): v is DimensionInforme {
    return typeof v === 'string' && (DIMENSIONES_INFORME as readonly string[]).includes(v);
}

function esMedida(v: unknown): v is MedidaInforme {
    return typeof v === 'string' && (MEDIDAS_INFORME as readonly string[]).includes(v);
}

export function validarConsultaInforme(consulta: ConsultaInforme): void {
    if (!consulta || typeof consulta !== 'object') {
        throw new ErrorInforme('Consulta del informe inválida.');
    }
    const { dimensiones, medidas } = consulta;
    if (!Array.isArray(dimensiones) || dimensiones.length < 1 || dimensiones.length > 2) {
        throw new ErrorInforme('El informe admite 1 o 2 dimensiones.');
    }
    if (new Set(dimensiones).size !== dimensiones.length || !dimensiones.every(esDimension)) {
        throw new ErrorInforme('Dimensión no permitida o repetida.');
    }
    if (!Array.isArray(medidas) || medidas.length < 1) {
        throw new ErrorInforme('Selecciona al menos una medida.');
    }
    if (new Set(medidas).size !== medidas.length || !medidas.every(esMedida)) {
        throw new ErrorInforme('Medida no permitida o repetida.');
    }
    validarDia(consulta.fecha_corte);
    if (consulta.fecha_inicio_desde !== undefined) validarDia(consulta.fecha_inicio_desde);
    if (consulta.fecha_inicio_hasta !== undefined) validarDia(consulta.fecha_inicio_hasta);
    if (
        consulta.fecha_inicio_desde &&
        consulta.fecha_inicio_hasta &&
        consulta.fecha_inicio_desde > consulta.fecha_inicio_hasta
    ) {
        throw new ErrorInforme('La fecha inicial no puede ser posterior a la fecha final.');
    }
}

function validarDia(dia: string): void {
    try {
        parseDiaCOT(dia);
    } catch (error) {
        throw new ErrorInforme(
            error instanceof Error ? error.message : 'Fecha inválida.'
        );
    }
}

// ==========================================
// 4. Cálculo por crédito
// ==========================================

interface MoraCalculada {
    estado: EstadoMoraInforme;
    diasCobrables: number;
    exigible: number;
    saldoMora: number;
}

function numeroFinito(valor: unknown, contexto: string): number {
    if (typeof valor !== 'number' || !Number.isFinite(valor)) {
        throw new ErrorInforme(`Valor numérico inválido en ${contexto}.`);
    }
    return valor;
}

function evaluarMora(
    condiciones: CreditoCondiciones,
    fechaInicioCobro: Date | null,
    totalRecibido: number,
    corte: Date
): MoraCalculada {
    if (!fechaInicioCobro) {
        return { estado: 'sin_fecha', diasCobrables: 0, exigible: 0, saldoMora: 0 };
    }
    if (condiciones.modalidad_credito !== 'renting' || condiciones.excluir_domingos !== true) {
        return { estado: 'no_aplica', diasCobrables: 0, exigible: 0, saldoMora: 0 };
    }
    // D1: la mora se deriva desde fecha_inicio_cobro hasta el corte, invocando
    // la Regla B canónica. No se reimplementa ni se toca creditos-calc.ts.
    const resultado = calcularMoraRenting(
        condiciones,
        aFechaLocalCalendario(fechaInicioCobro),
        totalRecibido,
        aFechaLocalCalendario(corte)
    );
    return {
        estado: resultado.estado,
        diasCobrables: resultado.dias_cobrables,
        exigible: resultado.valor_exigible,
        saldoMora: resultado.saldo_mora,
    };
}

function textoDimension(valor: unknown): string {
    if (typeof valor === 'string') {
        const limpio = valor.trim();
        return limpio ? limpio : ETIQUETA_SIN_DATO;
    }
    if (typeof valor === 'number' && Number.isFinite(valor)) return String(valor);
    return ETIQUETA_SIN_DATO;
}

function emailDimension(valor: unknown): string {
    const texto = textoDimension(valor);
    return texto === ETIQUETA_SIN_DATO ? texto : texto.toLowerCase();
}

function placaDimension(valor: unknown): string {
    const texto = textoDimension(valor);
    return texto === ETIQUETA_SIN_DATO ? texto : texto.toUpperCase();
}

function valorDimension(
    dimension: DimensionInforme,
    credito: CreditoInforme,
    estadoMora: EstadoMoraInforme
): string {
    switch (dimension) {
        case 'periodo':
            return credito.fechaInicioCobro
                ? periodoCOT(credito.fechaInicioCobro)
                : ETIQUETA_SIN_FECHA;
        case 'modalidad_credito':
            return textoDimension(credito.condiciones.modalidad_credito);
        case 'estado_mora':
            return estadoMora;
        case 'email_usuario':
            return emailDimension(credito.asignaciones.email_usuario);
        case 'email_inversor':
            return emailDimension(credito.asignaciones.email_inversor);
        case 'vehiculo_placa':
            return placaDimension(credito.vehiculo.placa);
        case 'vehiculo_marca':
            return textoDimension(credito.vehiculo.marca);
        case 'vehiculo_modelo':
            return textoDimension(credito.vehiculo.modelo);
        case 'vehiculo_anio':
            return textoDimension(credito.vehiculo.anio);
        case 'vehiculo_color':
            return textoDimension(credito.vehiculo.color);
        case 'vehiculo_chasis':
            return textoDimension(credito.vehiculo.chasis);
        case 'vehiculo_numeracion_motor':
            return textoDimension(credito.vehiculo.numeracion_motor);
        case 'vehiculo_fecha_entrega':
            return credito.fechaEntrega
                ? claveDiaCOT(credito.fechaEntrega)
                : ETIQUETA_SIN_FECHA;
    }
}

interface FilaCredito {
    valores: Record<string, string>;
    medidas: Record<MedidaInforme, number>;
}

function medidasVacias(): Record<MedidaInforme, number> {
    return {
        contratos: 0,
        recaudo: 0,
        comision: 0,
        neto_empresa: 0,
        exigible: 0,
        saldo_mora: 0,
        contratos_en_mora: 0,
        dias_cobrables: 0,
    };
}

interface FilasPreparadas {
    filas: FilaCredito[];
    detalle: FilaDetalleInforme[];
    meta: MetaInforme;
}

/**
 * Filtro por rango de fecha_inicio_cobro, corte de pagos y cálculo común para
 * el informe agregado y el detalle exportable (una sola fuente de verdad).
 */
function prepararFilas(creditos: CreditoInforme[], consulta: ConsultaInforme): FilasPreparadas {
    validarConsultaInforme(consulta);
    const corteFinExclusivo = finExclusivoDiaCOT(consulta.fecha_corte);
    const corteDia = inicioDiaCOT(consulta.fecha_corte);
    const desde = consulta.fecha_inicio_desde
        ? inicioDiaCOT(consulta.fecha_inicio_desde)
        : null;
    const hastaExclusivo = consulta.fecha_inicio_hasta
        ? finExclusivoDiaCOT(consulta.fecha_inicio_hasta)
        : null;

    const filas: FilaCredito[] = [];
    const detalle: FilaDetalleInforme[] = [];
    let fueraDeRango = 0;
    let sinFecha = 0;

    for (const credito of creditos) {
        const inicio = credito.fechaInicioCobro;
        if (desde || hastaExclusivo) {
            if (!inicio) {
                fueraDeRango += 1;
                continue;
            }
            const t = inicio.getTime();
            if ((desde && t < desde.getTime()) || (hastaExclusivo && t >= hastaExclusivo.getTime())) {
                fueraDeRango += 1;
                continue;
            }
        }
        if (!inicio) sinFecha += 1;

        let recibido = 0;
        let comision = 0;
        let neto = 0;
        for (const pago of credito.pagos) {
            if (pago.activo === false) continue;
            if (!(pago.fecha_registro instanceof Date) || Number.isNaN(pago.fecha_registro.getTime())) {
                throw new ErrorInforme(`Pago con fecha inválida en el crédito ${credito.id}.`);
            }
            if (pago.fecha_registro.getTime() >= corteFinExclusivo.getTime()) continue;
            const contexto = `el pago ${pago.id}`;
            recibido += numeroFinito(pago.valor_pagado_cliente, contexto);
            comision += numeroFinito(pago.valor_comision, contexto);
            neto += numeroFinito(pago.valor_neto_empresa, contexto);
        }

        const mora = evaluarMora(credito.condiciones, inicio, recibido, corteDia);

        const medidas = medidasVacias();
        medidas.contratos = 1;
        medidas.recaudo = recibido;
        medidas.comision = comision;
        medidas.neto_empresa = neto;
        medidas.exigible = mora.exigible;
        medidas.saldo_mora = mora.saldoMora;
        medidas.contratos_en_mora = mora.estado === 'en_mora' ? 1 : 0;
        medidas.dias_cobrables = mora.diasCobrables;

        const valores: Record<string, string> = {};
        for (const dimension of consulta.dimensiones) {
            valores[dimension] = valorDimension(dimension, credito, mora.estado);
        }

        filas.push({ valores, medidas });
        detalle.push({
            creditoId: credito.id,
            idCliente: credito.idCliente,
            numeroCredito: credito.numeroCredito ?? '',
            periodo: valores.periodo ?? (inicio ? periodoCOT(inicio) : ETIQUETA_SIN_FECHA),
            placa: credito.vehiculo.placa ?? '',
            modalidad: String(credito.condiciones.modalidad_credito ?? ''),
            fechaInicioCobro: inicio,
            estadoMora: mora.estado,
            diasCobrables: mora.diasCobrables,
            exigible: mora.exigible,
            recibido: redondear2(recibido),
            saldoMora: mora.saldoMora,
        });
    }

    return {
        filas,
        detalle,
        meta: {
            creditosLeidos: creditos.length,
            creditosConsiderados: filas.length,
            creditosFueraDeRango: fueraDeRango,
            creditosSinFecha: sinFecha,
        },
    };
}

// ==========================================
// 5. Agregación
// ==========================================

function compararValores(a: string, b: string): number {
    const especialA = a === ETIQUETA_SIN_FECHA || a === ETIQUETA_SIN_DATO;
    const especialB = b === ETIQUETA_SIN_FECHA || b === ETIQUETA_SIN_DATO;
    if (especialA !== especialB) return especialA ? 1 : -1;
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
}

function redondearMedidas(medidas: Record<string, number>, seleccion: MedidaInforme[]): void {
    for (const medida of seleccion) {
        if (MEDIDAS_MONETARIAS.includes(medida)) {
            medidas[medida] = redondear2(medidas[medida]);
        }
    }
}

export function construirInforme(
    creditos: CreditoInforme[],
    consulta: ConsultaInforme
): ResultadoInforme {
    const preparado = prepararFilas(creditos, consulta);
    const mapa = new Map<string, GrupoInforme>();

    for (const fila of preparado.filas) {
        const clave = consulta.dimensiones.map((d) => fila.valores[d]).join('\u0001');
        let grupo = mapa.get(clave);
        if (!grupo) {
            const valores: Record<string, string> = {};
            for (const d of consulta.dimensiones) valores[d] = fila.valores[d];
            grupo = { valores, medidas: medidasVacias() };
            mapa.set(clave, grupo);
        }
        for (const medida of consulta.medidas) {
            grupo.medidas[medida] += fila.medidas[medida];
        }
        if (mapa.size > MAX_GRUPOS_INFORME) {
            throw new ErrorInforme(
                `El informe supera ${MAX_GRUPOS_INFORME} grupos. Acota el rango de fechas o el cruce.`
            );
        }
    }

    const totales = medidasVacias();
    for (const fila of preparado.filas) {
        for (const medida of consulta.medidas) {
            totales[medida] += fila.medidas[medida];
        }
    }

    const grupos = [...mapa.values()]
        .map((grupo) => {
            const medidas: Record<string, number> = {};
            for (const medida of consulta.medidas) medidas[medida] = grupo.medidas[medida];
            redondearMedidas(medidas, consulta.medidas);
            return { valores: grupo.valores, medidas };
        })
        .sort((a, b) => {
            for (const dimension of consulta.dimensiones) {
                const orden = compararValores(a.valores[dimension], b.valores[dimension]);
                if (orden !== 0) return orden;
            }
            return 0;
        });

    redondearMedidas(totales, consulta.medidas);

    const totalesSolicitados: Record<string, number> = {};
    for (const medida of consulta.medidas) totalesSolicitados[medida] = totales[medida];

    return { grupos, totales: totalesSolicitados, meta: preparado.meta };
}

/** Detalle por crédito (CSV), misma fuente de cálculo que el agregado. */
export function construirDetalle(
    creditos: CreditoInforme[],
    consulta: ConsultaInforme
): FilaDetalleInforme[] {
    const preparado = prepararFilas(creditos, consulta);
    if (preparado.detalle.length > MAX_DETALLE_INFORME) {
        throw new ErrorInforme(
            `El detalle supera ${MAX_DETALLE_INFORME} créditos. Acota el rango de fechas.`
        );
    }
    return preparado.detalle.sort((a, b) => {
        const p = compararValores(a.periodo, b.periodo);
        if (p !== 0) return p;
        const placa = compararValores(a.placa, b.placa);
        if (placa !== 0) return placa;
        return a.creditoId < b.creditoId ? -1 : a.creditoId > b.creditoId ? 1 : 0;
    });
}
