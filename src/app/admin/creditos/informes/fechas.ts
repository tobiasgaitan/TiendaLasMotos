/**
 * Normalización temporal del informe cobro-mora-periodo (D1).
 *
 * Eje temporal: `condiciones.fecha_inicio_cobro` (Timestamp).
 * Zona: America/Bogota (UTC-5 fijo, sin horario de verano).
 *
 * - Para leer el reloj de pared COT de un instante: restar 5 h y leer UTC.
 * - Para construir un instante desde un día COT: 00:00 COT = 05:00 UTC.
 * - Para alimentar `calcularDiasCobrables` (que usa componentes locales): se
 *   construye un Date local al mediodía con los componentes COT. Así el conteo
 *   de días es independiente de la zona horaria del servidor.
 *
 * Módulo puro: sin SDK, sin side effects.
 */

export const ZONA_HORARIA_INFORME = 'America/Bogota';

const DESFASE_BOGOTA_MS = 5 * 60 * 60 * 1000;

export interface PartesFechaCOT {
    year: number;
    /** 1–12 */
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
}

function dosDigitos(n: number): string {
    return String(n).padStart(2, '0');
}

function fechaValida(fecha: unknown): fecha is Date {
    return fecha instanceof Date && !Number.isNaN(fecha.getTime());
}

/** Componentes del reloj de pared de Bogotá para un instante dado. */
export function partesFechaCOT(fecha: Date): PartesFechaCOT {
    if (!fechaValida(fecha)) {
        throw new Error('Fecha inválida para normalización COT.');
    }
    const cot = new Date(fecha.getTime() - DESFASE_BOGOTA_MS);
    return {
        year: cot.getUTCFullYear(),
        month: cot.getUTCMonth() + 1,
        day: cot.getUTCDate(),
        hour: cot.getUTCHours(),
        minute: cot.getUTCMinutes(),
        second: cot.getUTCSeconds(),
    };
}

/** Día calendario COT como `YYYY-MM-DD`. */
export function claveDiaCOT(fecha: Date): string {
    const p = partesFechaCOT(fecha);
    return `${p.year}-${dosDigitos(p.month)}-${dosDigitos(p.day)}`;
}

/** Periodo COT como `YYYY-MM`. */
export function periodoCOT(fecha: Date): string {
    const p = partesFechaCOT(fecha);
    return `${p.year}-${dosDigitos(p.month)}`;
}

export interface DiaCOT {
    year: number;
    month: number;
    day: number;
}

/** Valida y descompone un día `YYYY-MM-DD` (calendario real, sin horas). */
export function parseDiaCOT(dia: unknown): DiaCOT {
    if (typeof dia !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) {
        throw new Error(`Fecha inválida (use YYYY-MM-DD): ${String(dia)}`);
    }
    const [year, month, day] = dia.split('-').map(Number);
    const prueba = new Date(Date.UTC(year, month - 1, day));
    if (
        prueba.getUTCFullYear() !== year ||
        prueba.getUTCMonth() !== month - 1 ||
        prueba.getUTCDate() !== day
    ) {
        throw new Error(`Fecha inexistente en el calendario: ${dia}`);
    }
    return { year, month, day };
}

export function esDiaCOTValido(dia: unknown): boolean {
    try {
        parseDiaCOT(dia);
        return true;
    } catch {
        return false;
    }
}

/** Instante 00:00:00.000 COT del día indicado. */
export function inicioDiaCOT(dia: string): Date {
    const p = parseDiaCOT(dia);
    return new Date(Date.UTC(p.year, p.month - 1, p.day, 5, 0, 0, 0));
}

/** Instante 00:00:00.000 COT del día siguiente (borde exclusivo). */
export function finExclusivoDiaCOT(dia: string): Date {
    const p = parseDiaCOT(dia);
    return new Date(Date.UTC(p.year, p.month - 1, p.day + 1, 5, 0, 0, 0));
}

/** Último milisegundo COT del día (borde inclusivo). */
export function finInclusivoDiaCOT(dia: string): Date {
    return new Date(finExclusivoDiaCOT(dia).getTime() - 1);
}

/** Día COT actual (`YYYY-MM-DD`) para un instante dado. */
export function hoyCOT(ahora: Date = new Date()): string {
    return claveDiaCOT(ahora);
}

/**
 * Date local al mediodía con los componentes calendario COT del instante.
 * Se usa SOLO como entrada de `calcularDiasCobrables`, que compara
 * componentes locales (getFullYear/getMonth/getDate/getDay).
 */
export function aFechaLocalCalendario(fecha: Date): Date {
    const p = partesFechaCOT(fecha);
    return new Date(p.year, p.month - 1, p.day, 12, 0, 0, 0);
}

/**
 * Semana calendario COT (lunes 00:00 COT → lunes siguiente 00:00 COT)
 * que contiene el día indicado. Para la medida `restante_semana`.
 */
export function semanaCOT(dia: string): { inicio: Date; finExclusivo: Date } {
    const p = parseDiaCOT(dia);
    const calendario = Date.UTC(p.year, p.month - 1, p.day);
    const diaSemana = new Date(calendario).getUTCDay(); // 0 = domingo
    const desdeLunes = (diaSemana + 6) % 7;
    const lunes = new Date(calendario - desdeLunes * 86_400_000);
    const diaLunes = `${lunes.getUTCFullYear()}-${dosDigitos(lunes.getUTCMonth() + 1)}-${dosDigitos(
        lunes.getUTCDate()
    )}`;
    const inicio = inicioDiaCOT(diaLunes);
    return { inicio, finExclusivo: new Date(inicio.getTime() + 7 * 86_400_000) };
}

/**
 * Mes corriente COT acotado a hoy: primer día del mes → hoy (inclusive).
 * Evita que el corte por defecto proyecte mora a días futuros.
 */
export function mesCorrienteCOT(ahora: Date = new Date()): { desde: string; hasta: string } {
    const p = partesFechaCOT(ahora);
    return {
        desde: `${p.year}-${dosDigitos(p.month)}-01`,
        hasta: `${p.year}-${dosDigitos(p.month)}-${dosDigitos(p.day)}`,
    };
}
