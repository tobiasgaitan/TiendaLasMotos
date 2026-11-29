import { describe, expect, it } from 'vitest';
import definicion from '@/lib/inventario/categoria-vision.json';
import {
    normalizarEtiquetaVision,
    resolverCategoriaDesdeEtiquetas,
} from '@/lib/inventario/categoria-vision';
import { NOMBRES_CANONICOS_V1 } from '@/lib/inventario/categorias-canonicas';

const CANONICAS = new Set<string>(NOMBRES_CANONICOS_V1);

describe('categoria-vision — definición versionada', () => {
    it('declara la versión y el umbral aprobados', () => {
        expect(definicion.version).toBe(1);
        expect(definicion.umbral_confianza).toBe(0.6);
        expect(definicion.denominador_confianza).toBe(3);
        expect(definicion.penalizacion_ambiguedad).toBe(0.5);
    });

    it('solo usa categorías canónicas', () => {
        const categorias = new Set<string>();
        for (const reglas of Object.values(definicion.etiquetas)) {
            for (const regla of reglas) {
                categorias.add(regla.categoria);
            }
        }
        for (const categoria of categorias) {
            expect(CANONICAS.has(categoria)).toBe(true);
        }
    });

    it('no permite que LOS ORIGINALES o GENERICOS sean categoría primaria', () => {
        const primarias = Object.keys(definicion.familias);
        expect(primarias).not.toContain('LOS ORIGINALES');
        expect(primarias).not.toContain('GENERICOS');
        for (const reglas of Object.values(definicion.etiquetas)) {
            for (const regla of reglas) {
                expect(regla.categoria).not.toBe('LOS ORIGINALES');
                expect(regla.categoria).not.toBe('GENERICOS');
            }
        }
    });

    it('cada categoría primaria tiene al menos una regla', () => {
        const conReglas = new Set<string>();
        for (const reglas of Object.values(definicion.etiquetas)) {
            for (const regla of reglas) {
                conReglas.add(regla.categoria);
            }
        }
        for (const categoria of Object.keys(definicion.familias)) {
            expect(conReglas.has(categoria)).toBe(true);
        }
    });

    it('no tiene claves duplicadas después de normalizar', () => {
        const claves = Object.keys(definicion.etiquetas).map(
            normalizarEtiquetaVision
        );
        expect(new Set(claves).size).toBe(claves.length);
    });

    it('la familia de REPUESTOS incluye LOS ORIGINALES y GENERICOS', () => {
        expect(definicion.familias.REPUESTOS).toEqual([
            'REPUESTOS',
            'LOS ORIGINALES',
            'GENERICOS',
        ]);
    });
});

describe('categoria-vision — resolución', () => {
    it('resuelve repuestos por etiqueta específica', () => {
        const resultado = resolverCategoriaDesdeEtiquetas(['Tire']);
        expect(resultado.categoria).toBe('REPUESTOS');
        expect(resultado.confianza).toBe(1);
        expect(resultado.categorias_consulta).toEqual([
            'REPUESTOS',
            'LOS ORIGINALES',
            'GENERICOS',
        ]);
        expect(resultado.terminos).toContain('llanta');
    });

    it('resuelve lubricantes por etiqueta específica', () => {
        const resultado = resolverCategoriaDesdeEtiquetas(['Motor Oil']);
        expect(resultado.categoria).toBe('LUBRICANTES');
        expect(resultado.confianza).toBe(1);
        expect(resultado.categorias_consulta).toEqual(['LUBRICANTES']);
        expect(resultado.terminos).toContain('aceite motor');
    });

    it('resuelve accesorios por etiqueta específica', () => {
        const resultado = resolverCategoriaDesdeEtiquetas(['Helmet']);
        expect(resultado.categoria).toBe('ACCESORIOS');
        expect(resultado.confianza).toBe(1);
        expect(resultado.categorias_consulta).toEqual(['ACCESORIOS']);
        expect(resultado.terminos).toContain('casco');
    });

    it('resuelve línea de cuidado por etiqueta específica', () => {
        const resultado = resolverCategoriaDesdeEtiquetas(['Cleaner']);
        expect(resultado.categoria).toBe('LINEA DE CUIDADO');
        expect(resultado.confianza).toBe(1);
        expect(resultado.categorias_consulta).toEqual([
            'LINEA DE CUIDADO',
        ]);
        expect(resultado.terminos).toContain('limpiador');
    });

    it('no supera el umbral con etiquetas genéricas', () => {
        const resultado = resolverCategoriaDesdeEtiquetas([
            'Motorcycle',
            'Vehicle',
            'Auto part',
        ]);
        expect(resultado.categoria).toBe('REPUESTOS');
        expect(resultado.confianza).toBeLessThan(0.6);
    });

    it('una etiqueta específica gana a una genérica', () => {
        const resultado = resolverCategoriaDesdeEtiquetas([
            'Motorcycle',
            'Helmet',
        ]);
        expect(resultado.categoria).toBe('ACCESORIOS');
        expect(resultado.confianza).toBe(1);
    });

    it('etiquetas desconocidas no resuelven categoría', () => {
        const resultado = resolverCategoriaDesdeEtiquetas([
            'Foo',
            'Bar',
        ]);
        expect(resultado.categoria).toBeNull();
        expect(resultado.confianza).toBe(0);
        expect(resultado.categorias_consulta).toEqual([]);
        expect(resultado.terminos).toEqual([]);
    });

    it('normaliza mayúsculas, acentos y espacios', () => {
        const resultado = resolverCategoriaDesdeEtiquetas([
            '  MOTOR   OIL  ',
        ]);
        expect(resultado.categoria).toBe('LUBRICANTES');
        expect(resultado.confianza).toBe(1);
    });

    it('prioriza la etiqueta multi-palabra exacta', () => {
        const resultado = resolverCategoriaDesdeEtiquetas(['Oil Filter']);
        expect(resultado.categoria).toBe('REPUESTOS');
        expect(resultado.confianza).toBe(1);
    });

    it('deduplica etiquetas repetidas', () => {
        const unica = resolverCategoriaDesdeEtiquetas(['Tire']);
        const repetida = resolverCategoriaDesdeEtiquetas([
            'Tire',
            'tire',
            'TIRE',
        ]);
        expect(repetida.categoria).toBe(unica.categoria);
        expect(repetida.confianza).toBe(unica.confianza);
        expect(repetida.evidencia).toEqual(unica.evidencia);
    });

    it('aplica penalización cuando dos categorías empatan', () => {
        const resultado = resolverCategoriaDesdeEtiquetas([
            'Tire',
            'Helmet',
        ]);
        expect(resultado.categoria).toBe('REPUESTOS');
        expect(resultado.confianza).toBe(0.5);
    });

    it('es determinista sin importar el orden del empate', () => {
        const a = resolverCategoriaDesdeEtiquetas(['Tire', 'Helmet']);
        const b = resolverCategoriaDesdeEtiquetas(['Helmet', 'Tire']);
        expect(b.categoria).toBe(a.categoria);
        expect(b.confianza).toBe(a.confianza);
    });

    it('una etiqueta de peso 2 supera el umbral y una de peso 1 no', () => {
        const cadena = resolverCategoriaDesdeEtiquetas(['Spoke']);
        expect(cadena.categoria).toBe('REPUESTOS');
        expect(cadena.confianza).toBeGreaterThanOrEqual(0.6);

        const fluido = resolverCategoriaDesdeEtiquetas(['Fluid']);
        expect(fluido.categoria).toBe('LUBRICANTES');
        expect(fluido.confianza).toBeLessThan(0.6);
    });

    it('limita términos a 10 y evidencia a 5', () => {
        const resultado = resolverCategoriaDesdeEtiquetas([
            'Tire',
            'Brake',
            'Wheel',
            'Sprocket',
            'Chain',
            'Filter',
            'Spark Plug',
        ]);
        expect(resultado.categoria).toBe('REPUESTOS');
        expect(resultado.terminos.length).toBeLessThanOrEqual(10);
        expect(resultado.evidencia.length).toBeLessThanOrEqual(5);
    });

    it('devuelve la versión del mapeo', () => {
        const resultado = resolverCategoriaDesdeEtiquetas(['Tire']);
        expect(resultado.version).toBe(definicion.version);
    });
});
