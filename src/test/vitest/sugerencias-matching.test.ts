import { describe, expect, it } from 'vitest';
import {
    SUGERENCIA_MAX_REFERENCIAS,
    ordenarCandidatosParaMatching,
    seleccionarSugerencias,
    type CandidatoMatchingEntrada,
    type SugerenciaSeleccionada,
} from '@/lib/inventario/sugerencias-matching';
import type { CandidatoFuente } from '@/lib/inventario/matching';
import type {
    MatchingVisualPar,
    RepuestoCandidato,
} from '@/types/inventario';

function candidato(
    referencia: string,
    documentoId: string = referencia
): RepuestoCandidato {
    return {
        documento_id: documentoId,
        referencia,
        referencias_alternativas: [],
        descripcion: `Repuesto ${referencia}`,
        fabricante: 'BOSCH',
        categoria: 'REPUESTOS',
        aplica_a: [],
        stock: 1,
        score: 0,
        coincidencias: [],
    };
}

function par(
    referencia: string,
    overrides: Partial<MatchingVisualPar> = {}
): MatchingVisualPar {
    return {
        documento_id: referencia,
        referencia,
        estado: 'coincide',
        coincide: true,
        confianza: 0.8,
        justificacion: '',
        latencia_ms: 100,
        ...overrides,
    };
}

function sugerencia(
    referencia: string,
    confianza: number,
    overrides: Partial<MatchingVisualPar> = {}
): SugerenciaSeleccionada {
    return {
        par: par(referencia, { confianza, ...overrides }),
        candidato: candidato(referencia),
    };
}

describe('seleccionarSugerencias', () => {
    it('solo devuelve pares con coincide=true', () => {
        const resultado = seleccionarSugerencias([
            sugerencia('A', 0.9),
            sugerencia('B', 0.95, {
                estado: 'no_coincide',
                coincide: false,
            }),
            sugerencia('C', 0.8, { estado: 'timeout', coincide: false }),
            sugerencia('D', 0.7, { estado: 'error', coincide: false }),
            sugerencia('E', 0.6, { estado: 'sin_referencia', coincide: false }),
        ]);
        expect(resultado.map((item) => item.par.referencia)).toEqual(['A']);
    });

    it('ordena por confianza descendente', () => {
        const resultado = seleccionarSugerencias([
            sugerencia('A', 0.6),
            sugerencia('B', 0.9),
            sugerencia('C', 0.75),
        ]);
        expect(resultado.map((item) => item.par.referencia)).toEqual([
            'B',
            'C',
            'A',
        ]);
    });

    it('desempata por referencia', () => {
        const resultado = seleccionarSugerencias([
            sugerencia('Z', 0.8),
            sugerencia('A', 0.8),
            sugerencia('M', 0.8),
        ]);
        expect(resultado.map((item) => item.par.referencia)).toEqual([
            'A',
            'M',
            'Z',
        ]);
    });

    it('deduplica por documento_id conservando la mayor confianza', () => {
        const resultado = seleccionarSugerencias([
            sugerencia('A', 0.7, { documento_id: 'doc-1' }),
            sugerencia('A', 0.95, { documento_id: 'doc-1' }),
            sugerencia('B', 0.8, { documento_id: 'doc-2' }),
        ]);
        expect(resultado).toHaveLength(2);
        expect(resultado[0].par.confianza).toBe(0.95);
        expect(resultado[1].par.referencia).toBe('B');
    });

    it('devuelve como máximo 3 sin rellenar', () => {
        const resultado = seleccionarSugerencias([
            sugerencia('A', 0.9),
            sugerencia('B', 0.8),
            sugerencia('C', 0.7),
            sugerencia('D', 0.6),
        ]);
        expect(resultado).toHaveLength(SUGERENCIA_MAX_REFERENCIAS);
        expect(resultado.map((item) => item.par.referencia)).toEqual([
            'A',
            'B',
            'C',
        ]);
    });

    it('no rellena cuando hay menos de 3 coincidencias', () => {
        const resultado = seleccionarSugerencias([
            sugerencia('A', 0.9),
            sugerencia('B', 0.2),
        ]);
        expect(resultado).toHaveLength(2);
    });

    it('excluye confianza cero o no finita', () => {
        const resultado = seleccionarSugerencias([
            sugerencia('A', 0),
            sugerencia('B', Number.NaN),
            sugerencia('C', 0.5),
        ]);
        expect(resultado.map((item) => item.par.referencia)).toEqual(['C']);
    });

    it('incluye confianza baja sin filtrarla por 0.60', () => {
        const resultado = seleccionarSugerencias([sugerencia('A', 0.45)]);
        expect(resultado).toHaveLength(1);
        expect(resultado[0].par.confianza).toBe(0.45);
    });

    it('devuelve vacío para entrada vacía', () => {
        expect(seleccionarSugerencias([])).toEqual([]);
    });

    it('devuelve vacío si el máximo solicitado es cero', () => {
        expect(
            seleccionarSugerencias([sugerencia('A', 0.9)], 0)
        ).toEqual([]);
    });

    it('nunca supera el máximo absoluto aunque se pida más', () => {
        const resultado = seleccionarSugerencias(
            [
                sugerencia('A', 0.9),
                sugerencia('B', 0.8),
                sugerencia('C', 0.7),
                sugerencia('D', 0.6),
            ],
            10
        );
        expect(resultado).toHaveLength(SUGERENCIA_MAX_REFERENCIAS);
    });
});

describe('ordenarCandidatosParaMatching', () => {
    function entrada(
        referencia: string,
        descripcion: string = `Repuesto ${referencia}`,
        documentoId: string = referencia
    ): CandidatoMatchingEntrada {
        const fuente: CandidatoFuente = {
            documento_id: documentoId,
            referencia,
            referencias_alternativas: [],
            descripcion,
            fabricante: 'BOSCH',
            categoria: 'REPUESTOS',
            aplica_a: [],
            stock: 1,
        };
        return {
            fuente,
            candidato: {
                ...candidato(referencia, documentoId),
                descripcion,
            },
            urlB: `https://example.com/${referencia}.jpg`,
            referenciaStoragePath: `inventario_repuestos/ref-${referencia}.jpg`,
        };
    }

    it('rankea por término antes de cortar a 10', () => {
        const entradas = [
            entrada('REF-001', 'Repuesto genérico'),
            entrada('REF-002', 'Llanta delantera de motocicleta'),
            ...Array.from({ length: 10 }, (_, indice) =>
                entrada(`REF-${String(indice + 3).padStart(3, '0')}`)
            ),
        ];

        const resultado = ordenarCandidatosParaMatching(
            entradas,
            ['llanta']
        );

        expect(resultado).toHaveLength(10);
        expect(resultado[0].fuente.referencia).toBe('REF-002');
        expect(resultado[0].candidato.score).toBeGreaterThan(0);
    });

    it('completa hasta 10 por referencia cuando no hay coincidencias', () => {
        const entradas = Array.from({ length: 12 }, (_, indice) =>
            entrada(`REF-${String(indice + 1).padStart(3, '0')}`)
        );

        const resultado = ordenarCandidatosParaMatching(
            entradas,
            []
        );

        expect(resultado).toHaveLength(10);
        expect(resultado.map((item) => item.fuente.referencia)).toEqual([
            'REF-001',
            'REF-002',
            'REF-003',
            'REF-004',
            'REF-005',
            'REF-006',
            'REF-007',
            'REF-008',
            'REF-009',
            'REF-010',
        ]);
    });

    it('deduplica por documento_id', () => {
        const resultado = ordenarCandidatosParaMatching(
            [
                entrada('REF-001', 'Repuesto 1', 'doc-1'),
                entrada('REF-002', 'Repuesto 2', 'doc-1'),
                entrada('REF-003', 'Repuesto 3', 'doc-3'),
            ],
            []
        );

        expect(resultado).toHaveLength(2);
        expect(
            new Set(resultado.map((item) => item.fuente.documento_id)).size
        ).toBe(2);
    });

    it('devuelve vacío si el máximo es cero', () => {
        expect(
            ordenarCandidatosParaMatching(
                [entrada('REF-001')],
                ['llanta'],
                0
            )
        ).toEqual([]);
    });
});
