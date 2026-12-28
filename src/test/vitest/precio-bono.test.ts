import { describe, expect, it } from 'vitest';
import { calcularPrecioConBono, hoyLocalISO } from '@/lib/precio-bono';

describe('calcularPrecioConBono', () => {
    it('resta el bono cuando vence hoy (inclusive)', () => {
        expect(
            calcularPrecioConBono(10000000, 500000, '2026-12-26', '2026-12-26')
        ).toBe(9500000);
    });

    it('resta el bono cuando la fecha de vencimiento es futura', () => {
        expect(
            calcularPrecioConBono(10000000, 500000, '2027-01-15', '2026-12-26')
        ).toBe(9500000);
    });

    it('devuelve price cuando bonusAmount es 0', () => {
        expect(
            calcularPrecioConBono(10000000, 0, '2026-12-26', '2026-12-26')
        ).toBe(10000000);
    });

    it('devuelve price cuando el bono expiró (bonusEndDate < hoy)', () => {
        expect(
            calcularPrecioConBono(10000000, 500000, '2026-12-25', '2026-12-26')
        ).toBe(10000000);
    });

    it('devuelve price cuando bonusAmount > 0 pero bonusEndDate está vacío', () => {
        expect(
            calcularPrecioConBono(10000000, 500000, '', '2026-12-26')
        ).toBe(10000000);
    });
});

describe('hoyLocalISO', () => {
    it('devuelve la fecha en formato YYYY-MM-DD', () => {
        expect(hoyLocalISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
});
