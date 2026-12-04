import { describe, expect, it } from 'vitest';
import {
    CONFIANZA_MINIMA_CODIGO,
    MAX_ALTERNATIVAS,
    agregarCodigoEscaneado,
    esConfianzaSuficiente,
    interpretarCodigoIA,
    normalizarCodigoEscaneado,
    validarCodigoEscaneado,
} from '@/lib/inventario/codigos-escaneados';

const CODIGOS_FISICOS = [
    'N5040900',
    '11029238',
    'PGZ31210A7A00',
    '47033776',
];

describe('normalizarCodigoEscaneado', () => {
    it('recorta y convierte a mayúsculas', () => {
        expect(normalizarCodigoEscaneado('  n5040900  ')).toBe('N5040900');
        expect(normalizarCodigoEscaneado('pgz31210a7a00')).toBe(
            'PGZ31210A7A00'
        );
    });

    it('tolera valores no string', () => {
        expect(normalizarCodigoEscaneado(null)).toBe('');
        expect(normalizarCodigoEscaneado(undefined)).toBe('');
        expect(normalizarCodigoEscaneado(123)).toBe('');
    });
});

describe('validarCodigoEscaneado', () => {
    it('acepta los cuatro códigos físicos del ticket', () => {
        for (const codigo of CODIGOS_FISICOS) {
            const resultado = validarCodigoEscaneado(codigo);
            expect(resultado.ok).toBe(true);
            expect(resultado.codigo).toBe(codigo);
            expect(resultado.mensaje).toBeNull();
        }
    });

    it('normaliza antes de validar', () => {
        const resultado = validarCodigoEscaneado('  n5040900  ');
        expect(resultado.ok).toBe(true);
        expect(resultado.codigo).toBe('N5040900');
    });

    it('rechaza espacios internos, caracteres inválidos y vacío', () => {
        for (const invalido of [
            '',
            '   ',
            'N 5040900',
            'N504/0900',
            'Ñ5040900',
            'N5040900#',
            'A'.repeat(65),
        ]) {
            expect(validarCodigoEscaneado(invalido).ok).toBe(false);
        }
    });
});

describe('agregarCodigoEscaneado', () => {
    it('agrega un código válido sin mutar el arreglo original', () => {
        const actuales = ['11029238'];
        const resultado = agregarCodigoEscaneado(actuales, ' n5040900 ');

        expect(resultado.estado).toBe('agregado');
        expect(resultado.codigo).toBe('N5040900');
        expect(resultado.alternativas).toEqual(['11029238', 'N5040900']);
        expect(actuales).toEqual(['11029238']);
    });

    it('rechaza duplicados exactos y case-insensitive', () => {
        const actuales = ['N5040900'];
        for (const candidato of ['N5040900', 'n5040900', ' N5040900 ']) {
            const resultado = agregarCodigoEscaneado(actuales, candidato);
            expect(resultado.estado).toBe('duplicado');
            expect(resultado.alternativas).toEqual(actuales);
        }
    });

    it('rechaza la referencia maestra sin importar el casing', () => {
        for (const maestra of ['N5040900', 'n5040900']) {
            const resultado = agregarCodigoEscaneado([], 'N5040900', maestra);
            expect(resultado.estado).toBe('maestra');
            expect(resultado.alternativas).toEqual([]);
        }
    });

    it('rechaza códigos inválidos sin modificar la lista', () => {
        const resultado = agregarCodigoEscaneado(
            ['11029238'],
            'N 5040900'
        );
        expect(resultado.estado).toBe('invalido');
        expect(resultado.alternativas).toEqual(['11029238']);
    });

    it('respeta el límite de 50 alternativas', () => {
        const actuales = Array.from(
            { length: MAX_ALTERNATIVAS },
            (_, indice) => `REF-${indice}`
        );
        const resultado = agregarCodigoEscaneado(actuales, 'N5040900');

        expect(resultado.estado).toBe('limite');
        expect(resultado.alternativas).toHaveLength(MAX_ALTERNATIVAS);
    });
});

describe('interpretarCodigoIA', () => {
    it('acepta un token exacto con confianza 0.99', () => {
        const resultado = interpretarCodigoIA('N5040900');
        expect(resultado).toEqual({
            tipo: 'codigo',
            codigo: 'N5040900',
            confianza: 0.99,
        });
    });

    it('normaliza un token exacto en minúsculas', () => {
        const resultado = interpretarCodigoIA('n5040900');
        expect(resultado).toEqual({
            tipo: 'codigo',
            codigo: 'N5040900',
            confianza: 0.99,
        });
    });

    it('acepta un bloque Markdown con confianza 0.90', () => {
        const resultado = interpretarCodigoIA('```\n11029238\n```');
        expect(resultado).toEqual({
            tipo: 'codigo',
            codigo: '11029238',
            confianza: 0.9,
        });
    });

    it('acepta un token entre comillas con confianza 0.80', () => {
        const resultado = interpretarCodigoIA('"PGZ31210A7A00"');
        expect(resultado).toEqual({
            tipo: 'codigo',
            codigo: 'PGZ31210A7A00',
            confianza: 0.8,
        });
    });

    it('rechaza SIN_CODIGO exacto y con puntuación', () => {
        expect(interpretarCodigoIA('SIN_CODIGO')).toEqual({
            tipo: 'sin_codigo',
            confianza: 0,
        });
        expect(interpretarCodigoIA('sin_codigo.')).toEqual({
            tipo: 'sin_codigo',
            confianza: 0,
        });
        expect(interpretarCodigoIA('```\nSIN_CODIGO\n```')).toEqual({
            tipo: 'sin_codigo',
            confianza: 0,
        });
    });

    it('rechaza prosa aunque contenga un único candidato', () => {
        const resultado = interpretarCodigoIA('El código es N5040900');
        expect(resultado.tipo).toBe('baja_confianza');
        if (resultado.tipo === 'baja_confianza') {
            expect(resultado.confianza).toBeLessThan(
                CONFIANZA_MINIMA_CODIGO
            );
        }
    });

    it('rechaza múltiples candidatos', () => {
        const resultado = interpretarCodigoIA(
            'N5040900 o 11029238'
        );
        expect(resultado.tipo).toBe('baja_confianza');
        if (resultado.tipo === 'baja_confianza') {
            expect(resultado.candidatos.length).toBeGreaterThan(1);
            expect(resultado.confianza).toBeLessThan(
                CONFIANZA_MINIMA_CODIGO
            );
        }
    });

    it('rechaza respuesta vacía o sin token válido', () => {
        expect(interpretarCodigoIA('')).toEqual({
            tipo: 'sin_codigo',
            confianza: 0,
        });
        const resultado = interpretarCodigoIA('No veo nada');
        expect(resultado.tipo).toBe('baja_confianza');
        if (resultado.tipo === 'baja_confianza') {
            expect(resultado.confianza).toBeLessThan(
                CONFIANZA_MINIMA_CODIGO
            );
        }
    });

    it('aplica el umbral 0.65 de forma inclusiva', () => {
        expect(esConfianzaSuficiente(0.65)).toBe(true);
        expect(esConfianzaSuficiente(0.649)).toBe(false);
        expect(esConfianzaSuficiente(Number.NaN)).toBe(false);
        expect(esConfianzaSuficiente(null)).toBe(false);
    });
});
