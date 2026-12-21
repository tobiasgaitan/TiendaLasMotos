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
import type {
    CreditoCondiciones,
    CreditoVehiculo,
    ModalidadCredito,
    TipoTransaccion,
} from '@/types/creditos';
import {
    aFechaLocalCalendario,
    claveDiaCOT,
    finExclusivoDiaCOT,
    inicioDiaCOT,
    parseDiaCOT,
    periodoCOT,
    semanaCOT,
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
    id_credito?: string;
    tipo_transaccion?: string;
    metodo_pago?: string;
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

// ==========================================
// 6. Dashboard self-service (052)
// ==========================================

/**
 * Catálogo ratificado (D7): 12 dimensiones, 10 medidas y 6 filtros.
 * El dashboard CONSUME el motor 001 (`prepararFilas` = misma mora, mismo corte,
 * mismo rango) y añade hechos de pagos, giros y remisiones. No reimplementa
 * Regla A ni Regla B.
 */

export const DIMENSIONES_DASHBOARD = [
    'periodo_cobro',
    'periodo_transaccion',
    'email_usuario',
    'email_inversor',
    'modalidad_credito',
    'estado_mora',
    'vehiculo_placa',
    'vehiculo_marca',
    'vehiculo_modelo',
    'vehiculo_fecha_entrega',
    'tipo_transaccion',
    'metodo_pago',
] as const;
export type DimensionDashboard = (typeof DIMENSIONES_DASHBOARD)[number];

export const MEDIDAS_DASHBOARD = [
    'contratos',
    'recaudo',
    'comision',
    'neto_empresa',
    'exigible',
    'saldo_mora',
    'dias_cobrables',
    'giros_inversor',
    'remisiones',
    'restante_semana',
] as const;
export type MedidaDashboard = (typeof MEDIDAS_DASHBOARD)[number];

/** Medidas monetarias del dashboard (redondeo a 2 decimales). */
export const MEDIDAS_MONETARIAS_DASHBOARD: readonly MedidaDashboard[] = [
    'recaudo',
    'comision',
    'neto_empresa',
    'exigible',
    'saldo_mora',
    'giros_inversor',
    'remisiones',
    'restante_semana',
];

/** Medidas de grano contrato: incompatibles con dimensiones de transacción (C3). */
export const MEDIDAS_GRANO_CONTRATO: readonly MedidaDashboard[] = [
    'contratos',
    'exigible',
    'saldo_mora',
    'dias_cobrables',
    'restante_semana',
];

export const MEDIDAS_GRANO_TRANSACCION: readonly MedidaDashboard[] = [
    'recaudo',
    'comision',
    'neto_empresa',
];

export const DIMENSIONES_CON_TRANSACCION: readonly DimensionDashboard[] = [
    'tipo_transaccion',
    'metodo_pago',
];

export const MAX_DIMENSIONES_DASHBOARD = 3;
export const MAX_DIAS_RANGO = 92;

export const DIMENSIONES_DASHBOARD_POR_DEFECTO: readonly DimensionDashboard[] = [
    'periodo_cobro',
];
export const MEDIDAS_DASHBOARD_POR_DEFECTO: readonly MedidaDashboard[] = [
    'contratos',
    'recaudo',
    'comision',
    'saldo_mora',
];

export interface GiroInforme {
    id: string;
    id_credito?: string;
    email_inversor?: string;
    metodo_pago?: string;
    monto: number;
    fecha_registro: Date;
    activo?: boolean;
}

export interface RemisionInforme {
    id: string;
    email_cobrador?: string;
    monto: number;
    fecha_registro: Date;
    estado?: string;
    activo?: boolean;
}

export interface EntradaDashboard {
    creditos: CreditoInforme[];
    giros?: GiroInforme[];
    remisiones?: RemisionInforme[];
}

export interface ConsultaDashboard {
    /** Rango obligatorio del hecho transaccional (D5). */
    fecha_registro_desde: string;
    fecha_registro_hasta: string;
    /** Corte de mora = fin del día `fecha_registro_hasta` (D5). */
    fecha_inicio_desde?: string;
    fecha_inicio_hasta?: string;
    modalidad?: ModalidadCredito;
    tipo_transaccion?: TipoTransaccion;
    email_usuario?: string;
    email_inversor?: string;
    dimensiones: DimensionDashboard[];
    medidas: MedidaDashboard[];
}

export interface GrupoDashboard {
    valores: Record<string, string>;
    medidas: Record<string, number>;
}

export interface MetaDashboard extends MetaInforme {
    pagosEnRango: number;
    girosLeidos: number;
    remisionesLeidas: number;
}

export interface FilaDetalleDashboard {
    creditoId: string;
    idCliente: string;
    numeroCredito: string;
    placa: string;
    modalidad: string;
    valorCuota: number;
    fechaEntrega: Date | null;
    ultimaTransaccion: Date | null;
    saldo: number;
}

export interface SeccionDetalleDashboard {
    valores: Record<string, string>;
    filas: FilaDetalleDashboard[];
    subtotales: { valor_cuota: number; saldo: number; filas: number };
}

export interface ResultadoDashboard {
    grupos: GrupoDashboard[];
    totales: Record<string, number>;
    meta: MetaDashboard;
    detalle: SeccionDetalleDashboard[];
    totalGeneralDetalle: { valor_cuota: number; saldo: number; filas: number };
}

function esDimensionDashboard(v: unknown): v is DimensionDashboard {
    return typeof v === 'string' && (DIMENSIONES_DASHBOARD as readonly string[]).includes(v);
}

function esMedidaDashboard(v: unknown): v is MedidaDashboard {
    return typeof v === 'string' && (MEDIDAS_DASHBOARD as readonly string[]).includes(v);
}

/** Días calendario inclusivos entre dos días COT. */
export function diasInclusivosCOT(desde: string, hasta: string): number {
    const a = parseDiaCOT(desde);
    const b = parseDiaCOT(hasta);
    const ms = Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day);
    return Math.round(ms / 86_400_000) + 1;
}

export function validarConsultaDashboard(consulta: ConsultaDashboard): void {
    if (!consulta || typeof consulta !== 'object') {
        throw new ErrorInforme('Consulta del dashboard inválida.');
    }
    const { dimensiones, medidas } = consulta;
    if (
        !Array.isArray(dimensiones) ||
        dimensiones.length < 1 ||
        dimensiones.length > MAX_DIMENSIONES_DASHBOARD
    ) {
        throw new ErrorInforme(
            `El dashboard admite entre 1 y ${MAX_DIMENSIONES_DASHBOARD} dimensiones.`
        );
    }
    if (
        new Set(dimensiones).size !== dimensiones.length ||
        !dimensiones.every(esDimensionDashboard)
    ) {
        throw new ErrorInforme('Dimensión no permitida o repetida.');
    }
    if (!Array.isArray(medidas) || medidas.length < 1) {
        throw new ErrorInforme('Selecciona al menos una medida.');
    }
    if (new Set(medidas).size !== medidas.length || !medidas.every(esMedidaDashboard)) {
        throw new ErrorInforme('Medida no permitida o repetida.');
    }

    validarDia(consulta.fecha_registro_desde);
    validarDia(consulta.fecha_registro_hasta);
    if (consulta.fecha_registro_desde > consulta.fecha_registro_hasta) {
        throw new ErrorInforme('La fecha inicial no puede ser posterior a la fecha final.');
    }
    const dias = diasInclusivosCOT(consulta.fecha_registro_desde, consulta.fecha_registro_hasta);
    if (dias > MAX_DIAS_RANGO) {
        throw new ErrorInforme(
            `El rango de fechas no puede superar ${MAX_DIAS_RANGO} días (recibidos ${dias}).`
        );
    }
    if (consulta.fecha_inicio_desde !== undefined) validarDia(consulta.fecha_inicio_desde);
    if (consulta.fecha_inicio_hasta !== undefined) validarDia(consulta.fecha_inicio_hasta);
    if (
        consulta.fecha_inicio_desde &&
        consulta.fecha_inicio_hasta &&
        consulta.fecha_inicio_desde > consulta.fecha_inicio_hasta
    ) {
        throw new ErrorInforme(
            'El rango de inicio de cobro no es coherente (desde > hasta).'
        );
    }
    if (
        consulta.modalidad &&
        !['renting', 'credito', 'contado'].includes(consulta.modalidad)
    ) {
        throw new ErrorInforme('Modalidad no permitida.');
    }
    if (
        consulta.tipo_transaccion &&
        !['pago_cuota', 'multa', 'nota_credito'].includes(consulta.tipo_transaccion)
    ) {
        throw new ErrorInforme('Tipo de transacción no permitido.');
    }

    // C3: una dimensión de transacción bloquea las medidas de grano contrato.
    if (dimensiones.some((d) => DIMENSIONES_CON_TRANSACCION.includes(d))) {
        const bloqueadas = medidas.filter((m) => MEDIDAS_GRANO_CONTRATO.includes(m));
        if (bloqueadas.length > 0) {
            throw new ErrorInforme(
                `Las dimensiones tipo_transaccion/metodo_pago solo admiten medidas de transacción. ` +
                    `Quita: ${bloqueadas.join(', ')}.`
            );
        }
    }
}

interface ContextoHecho {
    periodoCobro?: string | null;
    periodoTransaccion?: string | null;
    emailUsuario?: string;
    emailInversor?: string;
    modalidad?: string;
    estadoMora?: string;
    placa?: string;
    marca?: string;
    modelo?: string;
    fechaEntrega?: Date | null;
    tipoTransaccion?: string;
    metodoPago?: string;
}

function canonEmail(valor: unknown): string {
    return typeof valor === 'string' ? valor.toLowerCase().trim() : '';
}

function valorDimensionDashboard(
    dimension: DimensionDashboard,
    ctx: ContextoHecho
): string {
    switch (dimension) {
        case 'periodo_cobro':
            return ctx.periodoCobro ? ctx.periodoCobro : ETIQUETA_SIN_FECHA;
        case 'periodo_transaccion':
            return ctx.periodoTransaccion ? ctx.periodoTransaccion : ETIQUETA_SIN_FECHA;
        case 'email_usuario':
            return emailDimension(ctx.emailUsuario);
        case 'email_inversor':
            return emailDimension(ctx.emailInversor);
        case 'modalidad_credito':
            return textoDimension(ctx.modalidad);
        case 'estado_mora':
            return textoDimension(ctx.estadoMora);
        case 'vehiculo_placa':
            return placaDimension(ctx.placa);
        case 'vehiculo_marca':
            return textoDimension(ctx.marca);
        case 'vehiculo_modelo':
            return textoDimension(ctx.modelo);
        case 'vehiculo_fecha_entrega':
            return ctx.fechaEntrega ? claveDiaCOT(ctx.fechaEntrega) : ETIQUETA_SIN_FECHA;
        case 'tipo_transaccion':
            return textoDimension(ctx.tipoTransaccion);
        case 'metodo_pago':
            return textoDimension(ctx.metodoPago);
    }
}

function pasaFiltrosDashboard(ctx: ContextoHecho, consulta: ConsultaDashboard): boolean {
    if (consulta.modalidad && ctx.modalidad !== consulta.modalidad) return false;
    if (consulta.tipo_transaccion && ctx.tipoTransaccion !== consulta.tipo_transaccion) {
        return false;
    }
    if (
        consulta.email_usuario &&
        canonEmail(ctx.emailUsuario) !== canonEmail(consulta.email_usuario)
    ) {
        return false;
    }
    if (
        consulta.email_inversor &&
        canonEmail(ctx.emailInversor) !== canonEmail(consulta.email_inversor)
    ) {
        return false;
    }
    return true;
}

function medidasDashboardVacias(): Record<MedidaDashboard, number> {
    return {
        contratos: 0,
        recaudo: 0,
        comision: 0,
        neto_empresa: 0,
        exigible: 0,
        saldo_mora: 0,
        dias_cobrables: 0,
        giros_inversor: 0,
        remisiones: 0,
        restante_semana: 0,
    };
}

interface AcumuladorDashboard {
    grupos: Map<string, GrupoDashboard>;
    totales: Record<MedidaDashboard, number>;
}

function agregarHecho(
    acumulador: AcumuladorDashboard,
    consulta: ConsultaDashboard,
    ctx: ContextoHecho,
    medidasHecho: Partial<Record<MedidaDashboard, number>>
): void {
    if (!pasaFiltrosDashboard(ctx, consulta)) return;
    const aplicables: Array<[MedidaDashboard, number]> = [];
    for (const [medida, valor] of Object.entries(medidasHecho)) {
        const m = medida as MedidaDashboard;
        if (!consulta.medidas.includes(m)) continue;
        const v = valor ?? 0;
        if (!Number.isFinite(v)) {
            throw new ErrorInforme(`Valor numérico inválido en la medida ${m}.`);
        }
        aplicables.push([m, v]);
    }
    // Un hecho que no aporta ninguna medida seleccionada no crea grupo.
    if (aplicables.length === 0) return;
    const clave = consulta.dimensiones
        .map((dimension) => valorDimensionDashboard(dimension, ctx))
        .join('\u0001');
    let grupo = acumulador.grupos.get(clave);
    if (!grupo) {
        const valores: Record<string, string> = {};
        for (const dimension of consulta.dimensiones) {
            valores[dimension] = valorDimensionDashboard(dimension, ctx);
        }
        grupo = { valores, medidas: medidasDashboardVacias() };
        acumulador.grupos.set(clave, grupo);
        if (acumulador.grupos.size > MAX_GRUPOS_INFORME) {
            throw new ErrorInforme(
                `El dashboard supera ${MAX_GRUPOS_INFORME} grupos. Acota el rango de fechas o el cruce.`
            );
        }
    }
    for (const [m, v] of aplicables) {
        grupo.medidas[m] += v;
        acumulador.totales[m] += v;
    }
}

function fechaHecho(valor: Date, contexto: string): Date {
    if (!(valor instanceof Date) || Number.isNaN(valor.getTime())) {
        throw new ErrorInforme(`Fecha inválida en ${contexto}.`);
    }
    return valor;
}

function restanteSemana(
    credito: CreditoInforme,
    corteFin: Date,
    semana: { inicio: Date; finExclusivo: Date }
): number {
    if (
        credito.condiciones.modalidad_credito !== 'renting' ||
        credito.condiciones.excluir_domingos !== true
    ) {
        return 0;
    }
    const hasta = Math.min(semana.finExclusivo.getTime(), corteFin.getTime());
    let recibido = 0;
    for (const pago of credito.pagos) {
        if (pago.activo === false) continue;
        const t = pago.fecha_registro.getTime();
        if (t >= semana.inicio.getTime() && t < hasta) recibido += pago.valor_pagado_cliente;
    }
    const cuota = credito.condiciones.valor_cuota;
    if (!Number.isFinite(cuota)) return 0;
    return Math.max(0, redondear2(cuota - recibido));
}

function redondearMedidasDashboard(
    medidas: Record<string, number>,
    seleccion: readonly MedidaDashboard[]
): void {
    for (const medida of seleccion) {
        if (MEDIDAS_MONETARIAS_DASHBOARD.includes(medida)) {
            medidas[medida] = redondear2(medidas[medida]);
        }
    }
}

/**
 * Dashboard: agregación multi-grano.
 * - Hecho contrato: cohorte filtrada por `prepararFilas` (rango fecha_inicio_cobro,
 *   corte de pagos y Regla B idénticos a 001). Aporta contratos/exigible/saldo_mora/
 *   dias_cobrables/restante_semana.
 * - Hecho pago: pagos activos del crédito dentro del rango obligatorio de
 *   fecha_registro y anteriores al corte. Aporta recaudo/comisión/neto_empresa.
 * - Hecho giro: pagos_inversores dentro del rango. Aporta giros_inversor.
 * - Hecho remisión: remisiones_dinero no anuladas dentro del rango. Aporta remisiones.
 * Cada hecho llena las dimensiones que soporta; las ausentes caen en SIN_DATO.
 */
export function construirDashboard(
    entrada: EntradaDashboard,
    consulta: ConsultaDashboard
): ResultadoDashboard {
    validarConsultaDashboard(consulta);

    const consultaBase: ConsultaInforme = {
        fecha_corte: consulta.fecha_registro_hasta,
        ...(consulta.fecha_inicio_desde ? { fecha_inicio_desde: consulta.fecha_inicio_desde } : {}),
        ...(consulta.fecha_inicio_hasta ? { fecha_inicio_hasta: consulta.fecha_inicio_hasta } : {}),
        dimensiones: ['periodo'],
        medidas: ['contratos'],
    };
    const preparado = prepararFilas(entrada.creditos, consultaBase);
    if (preparado.detalle.length > MAX_DETALLE_INFORME) {
        throw new ErrorInforme(
            `El detalle supera ${MAX_DETALLE_INFORME} créditos. Acota el rango de fechas o de inicio de cobro.`
        );
    }

    // C3: el detalle es de grano contrato; con dimensiones de transacción se omite.
    const detalleDisponible = !consulta.dimensiones.some((d) =>
        DIMENSIONES_CON_TRANSACCION.includes(d)
    );

    const creditoPorId = new Map(entrada.creditos.map((c) => [c.id, c]));
    const moraPorCredito = new Map(
        preparado.detalle.map((d) => [d.creditoId, d.estadoMora])
    );
    const inicioRango = inicioDiaCOT(consulta.fecha_registro_desde);
    const finRango = finExclusivoDiaCOT(consulta.fecha_registro_hasta);
    const semana = semanaCOT(consulta.fecha_registro_hasta);

    const acumulador: AcumuladorDashboard = {
        grupos: new Map(),
        totales: medidasDashboardVacias(),
    };

    let pagosEnRango = 0;
    const seccionesMap = new Map<
        string,
        {
            valores: Record<string, string>;
            filas: FilaDetalleDashboard[];
            valorCuota: number;
            saldo: number;
        }
    >();

    for (const fila of preparado.detalle) {
        const credito = creditoPorId.get(fila.creditoId);
        if (!credito) continue;
        const ctxBase: ContextoHecho = {
            periodoCobro: fila.periodo,
            periodoTransaccion: fila.periodo,
            emailUsuario: credito.asignaciones.email_usuario,
            emailInversor: credito.asignaciones.email_inversor,
            modalidad: fila.modalidad,
            estadoMora: fila.estadoMora,
            placa: credito.vehiculo.placa,
            marca: credito.vehiculo.marca,
            modelo: credito.vehiculo.modelo,
            fechaEntrega: credito.fechaEntrega,
        };

        agregarHecho(acumulador, consulta, ctxBase, {
            contratos: 1,
            exigible: fila.exigible,
            saldo_mora: fila.saldoMora,
            dias_cobrables: fila.diasCobrables,
            restante_semana: restanteSemana(credito, finRango, semana),
        });

        for (const pago of credito.pagos) {
            if (pago.activo === false) continue;
            const fecha = fechaHecho(pago.fecha_registro, `el pago ${pago.id}`);
            if (fecha.getTime() >= finRango.getTime()) continue;
            if (fecha.getTime() < inicioRango.getTime()) continue;
            pagosEnRango += 1;
            agregarHecho(
                acumulador,
                consulta,
                {
                    ...ctxBase,
                    periodoTransaccion: periodoCOT(fecha),
                    tipoTransaccion: pago.tipo_transaccion,
                    metodoPago: pago.metodo_pago,
                },
                {
                    recaudo: pago.valor_pagado_cliente,
                    comision: pago.valor_comision,
                    neto_empresa: pago.valor_neto_empresa,
                }
            );
        }

        // última transacción anterior al corte (aunque quede fuera del rango visible)
        let ultimaHastaCorte: Date | null = null;
        for (const pago of credito.pagos) {
            if (pago.activo === false) continue;
            const fecha = pago.fecha_registro;
            if (!(fecha instanceof Date) || Number.isNaN(fecha.getTime())) continue;
            if (fecha.getTime() >= finRango.getTime()) continue;
            if (!ultimaHastaCorte || fecha > ultimaHastaCorte) ultimaHastaCorte = fecha;
        }

        const filaDetalle: FilaDetalleDashboard = {
            creditoId: fila.creditoId,
            idCliente: fila.idCliente,
            numeroCredito: fila.numeroCredito,
            placa: fila.placa,
            modalidad: fila.modalidad,
            valorCuota: credito.condiciones.valor_cuota,
            fechaEntrega: credito.fechaEntrega,
            ultimaTransaccion: ultimaHastaCorte,
            saldo: redondear2(fila.saldoMora),
        };
        if (!detalleDisponible) continue;
        const claveSeccion = consulta.dimensiones
            .map((dimension) => valorDimensionDashboard(dimension, ctxBase))
            .join('\u0001');
        let seccion = seccionesMap.get(claveSeccion);
        if (!seccion) {
            const valores: Record<string, string> = {};
            for (const dimension of consulta.dimensiones) {
                valores[dimension] = valorDimensionDashboard(dimension, ctxBase);
            }
            seccion = { valores, filas: [], valorCuota: 0, saldo: 0 };
            seccionesMap.set(claveSeccion, seccion);
        }
        seccion.filas.push(filaDetalle);
        seccion.valorCuota += filaDetalle.valorCuota;
        seccion.saldo += filaDetalle.saldo;
    }

    for (const giro of entrada.giros ?? []) {
        if (giro.activo === false) continue;
        const fecha = fechaHecho(giro.fecha_registro, `el giro ${giro.id}`);
        if (fecha.getTime() < inicioRango.getTime() || fecha.getTime() >= finRango.getTime()) {
            continue;
        }
        const credito = giro.id_credito ? creditoPorId.get(giro.id_credito) : undefined;
        agregarHecho(
            acumulador,
            consulta,
            {
                periodoCobro: credito?.fechaInicioCobro
                    ? periodoCOT(credito.fechaInicioCobro)
                    : null,
                periodoTransaccion: periodoCOT(fecha),
                emailUsuario: credito?.asignaciones.email_usuario,
                emailInversor: giro.email_inversor ?? credito?.asignaciones.email_inversor,
                modalidad: credito?.condiciones.modalidad_credito,
                estadoMora: credito ? moraPorCredito.get(credito.id) : undefined,
                placa: credito?.vehiculo.placa,
                marca: credito?.vehiculo.marca,
                modelo: credito?.vehiculo.modelo,
                fechaEntrega: credito?.fechaEntrega,
                metodoPago: giro.metodo_pago,
            },
            { giros_inversor: giro.monto }
        );
    }

    for (const remision of entrada.remisiones ?? []) {
        if (remision.activo === false) continue;
        if (remision.estado === 'anulado') continue;
        const fecha = fechaHecho(remision.fecha_registro, `la remisión ${remision.id}`);
        if (fecha.getTime() < inicioRango.getTime() || fecha.getTime() >= finRango.getTime()) {
            continue;
        }
        agregarHecho(
            acumulador,
            consulta,
            {
                periodoTransaccion: periodoCOT(fecha),
                emailUsuario: remision.email_cobrador,
            },
            { remisiones: remision.monto }
        );
    }

    const grupos = [...acumulador.grupos.values()]
        .map((grupo) => {
            const medidas: Record<string, number> = {};
            for (const medida of consulta.medidas) medidas[medida] = grupo.medidas[medida];
            redondearMedidasDashboard(medidas, consulta.medidas);
            return { valores: grupo.valores, medidas };
        })
        .sort((a, b) => {
            for (const dimension of consulta.dimensiones) {
                const orden = compararValores(
                    a.valores[dimension] ?? '',
                    b.valores[dimension] ?? ''
                );
                if (orden !== 0) return orden;
            }
            return 0;
        });

    const totales: Record<string, number> = {};
    for (const medida of consulta.medidas) totales[medida] = acumulador.totales[medida];
    redondearMedidasDashboard(totales, consulta.medidas);

    // Detalle agrupado con subtotales por sección y total general.
    const secciones: SeccionDetalleDashboard[] = [...seccionesMap.values()]
        .sort((a, b) => {
            for (const dimension of consulta.dimensiones) {
                const orden = compararValores(
                    a.valores[dimension] ?? '',
                    b.valores[dimension] ?? ''
                );
                if (orden !== 0) return orden;
            }
            return 0;
        })
        .map((seccion) => ({
            valores: seccion.valores,
            filas: seccion.filas.sort((a, b) => {
                const placa = compararValores(a.placa, b.placa);
                if (placa !== 0) return placa;
                const numero = compararValores(a.numeroCredito, b.numeroCredito);
                if (numero !== 0) return numero;
                return a.creditoId < b.creditoId ? -1 : a.creditoId > b.creditoId ? 1 : 0;
            }),
            subtotales: {
                valor_cuota: redondear2(seccion.valorCuota),
                saldo: redondear2(seccion.saldo),
                filas: seccion.filas.length,
            },
        }));

    const totalGeneralDetalle = secciones.reduce(
        (total, seccion) => ({
            valor_cuota: total.valor_cuota + seccion.subtotales.valor_cuota,
            saldo: total.saldo + seccion.subtotales.saldo,
            filas: total.filas + seccion.subtotales.filas,
        }),
        { valor_cuota: 0, saldo: 0, filas: 0 }
    );
    totalGeneralDetalle.valor_cuota = redondear2(totalGeneralDetalle.valor_cuota);
    totalGeneralDetalle.saldo = redondear2(totalGeneralDetalle.saldo);

    return {
        grupos,
        totales,
        meta: {
            ...preparado.meta,
            pagosEnRango,
            girosLeidos: entrada.giros?.length ?? 0,
            remisionesLeidas: entrada.remisiones?.length ?? 0,
        },
        detalle: secciones,
        totalGeneralDetalle,
    };
}
