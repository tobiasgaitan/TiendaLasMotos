import { describe, expect, it } from 'vitest';
import {
    aFechaLocalCalendario,
    claveDiaCOT,
    finExclusivoDiaCOT,
    finInclusivoDiaCOT,
    hoyCOT,
    inicioDiaCOT,
    parseDiaCOT,
    periodoCOT,
    partesFechaCOT,
} from '@/app/admin/creditos/informes/fechas';

describe('informes · fechas COT', () => {
    it('frontera 23:59:59.999 COT vs 00:00:00.000 COT (cambio de mes)', () => {
        const ultimoInstante = new Date('2026-02-01T04:59:59.999Z'); // 31/01 23:59:59.999 COT
        const primerInstante = new Date('2026-02-01T05:00:00.000Z'); // 01/02 00:00 COT
        expect(claveDiaCOT(ultimoInstante)).toBe('2026-01-31');
        expect(claveDiaCOT(primerInstante)).toBe('2026-02-01');
        expect(periodoCOT(ultimoInstante)).toBe('2026-01');
        expect(periodoCOT(primerInstante)).toBe('2026-02');
    });

    it('frontera 23:59/00:00 dentro del mismo día', () => {
        const antes = new Date('2026-12-20T23:59:59-05:00');
        const despues = new Date('2026-12-21T00:00:00-05:00');
        expect(claveDiaCOT(antes)).toBe('2026-12-20');
        expect(claveDiaCOT(despues)).toBe('2026-12-21');
    });

    it('partes del reloj de pared COT', () => {
        const p = partesFechaCOT(new Date('2026-06-15T15:30:45Z')); // 10:30:45 COT
        expect(p).toEqual({
            year: 2026,
            month: 6,
            day: 15,
            hour: 10,
            minute: 30,
            second: 45,
        });
    });

    it('inicio y fin exclusivo del día COT', () => {
        expect(inicioDiaCOT('2026-01-01').toISOString()).toBe('2026-01-01T05:00:00.000Z');
        expect(finExclusivoDiaCOT('2026-12-31').toISOString()).toBe('2027-01-01T05:00:00.000Z');
        expect(finInclusivoDiaCOT('2026-01-01').toISOString()).toBe('2026-01-02T04:59:59.999Z');
    });

    it('aFechaLocalCalendario conserva el día COT como componentes locales', () => {
        // 01/02 03:00 UTC = 31/01 22:00 COT
        const local = aFechaLocalCalendario(new Date('2026-02-01T03:00:00Z'));
        expect(local.getFullYear()).toBe(2026);
        expect(local.getMonth()).toBe(0);
        expect(local.getDate()).toBe(31);
        expect(local.getHours()).toBe(12);
    });

    it('hoyCOT usa el día COT del instante', () => {
        expect(hoyCOT(new Date('2026-02-01T04:59:00Z'))).toBe('2026-01-31');
        expect(hoyCOT(new Date('2026-02-01T05:00:00Z'))).toBe('2026-02-01');
    });

    it('rechaza días inválidos', () => {
        expect(() => parseDiaCOT('2026-02-30')).toThrow();
        expect(() => parseDiaCOT('2026-2-1')).toThrow();
        expect(() => parseDiaCOT('')).toThrow();
        expect(() => parseDiaCOT(undefined)).toThrow();
    });
});
