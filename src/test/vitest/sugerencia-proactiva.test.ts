import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * WEB-INV-052 — Pruebas de integración por fuente.
 *
 * No montan React ni Firestore: verifican el cableado entre el formulario, el
 * bloque de sugerencias, la Server Action y el helper de URLs. Complementan los
 * tests de render y de comportamiento de la acción.
 */

const FORM_SOURCE = readFileSync(
    'src/app/admin/inventario-asesor/ConteoAsesorForm.tsx',
    'utf8'
);
const SUGERENCIAS_SOURCE = readFileSync(
    'src/components/inventario/SugerenciasVision.tsx',
    'utf8'
);
const ACCION_SOURCE = readFileSync(
    'src/app/admin/inventario-asesor/actions/sugerirReferenciasPorFoto.ts',
    'utf8'
);
const STORAGE_SOURCE = readFileSync(
    'src/lib/actions/inventario-storage.ts',
    'utf8'
);

function bloque(fuente: string, inicio: string, fin: string): string {
    const desde = fuente.indexOf(inicio);
    if (desde < 0) return '';
    const hasta = fuente.indexOf(fin, desde + inicio.length);
    if (hasta < 0) return '';
    return fuente.slice(desde, hasta);
}

describe('ConteoAsesorForm — cableado de la sugerencia proactiva', () => {
    it('llama a sugerirReferenciasPorFoto después de Vision, sin esperarla', () => {
        expect(FORM_SOURCE).toContain(
            'sugerirReferenciasPorFoto'
        );
        expect(FORM_SOURCE).toContain('void ejecutarSugerenciaProactiva(');
        expect(FORM_SOURCE).toContain('resultado.etiquetas.slice(0, 10)');
        expect(FORM_SOURCE).toContain('TIMEOUT_SUGERENCIA_MS');
        expect(FORM_SOURCE).toContain('5_000');
    });

    it('no llama a la acción sin conexión', () => {
        const funcion = bloque(
            FORM_SOURCE,
            'async function ejecutarSugerenciaProactiva(',
            'async function analizarFoto('
        );
        expect(funcion).not.toBe('');
        expect(funcion).toContain('if (!online)');
        expect(funcion).toContain('setErrorSugerencia(');
    });

    it('ignora resultados tardíos con analisisSeqRef', () => {
        const funcion = bloque(
            FORM_SOURCE,
            'async function ejecutarSugerenciaProactiva(',
            'async function analizarFoto('
        );
        expect(funcion).toContain('analisisSeqRef.current !== secuencia');
        expect(funcion).toContain('analisisSeqRef.current === secuencia');
    });

    it('resetea la sugerencia al cambiar o quitar la foto', () => {
        for (const [inicio, fin] of [
            [
                'function handleFotoChange(',
                'function handleQuitarFoto(',
            ],
            ['function handleQuitarFoto(', 'function '],
        ] as const) {
            const funcion = bloque(FORM_SOURCE, inicio, fin);
            expect(funcion).not.toBe('');
            expect(funcion).toContain('setSugerenciaReferencia(null)');
            expect(funcion).toContain('setAnalizandoSugerencia(false)');
            expect(funcion).toContain('setErrorSugerencia(null)');
        }
    });

    it('no setea referenciaConfirmada dentro de ejecutarSugerenciaProactiva', () => {
        const funcion = bloque(
            FORM_SOURCE,
            'async function ejecutarSugerenciaProactiva(',
            'async function analizarFoto('
        );
        expect(funcion).not.toBe('');
        expect(funcion).not.toContain('setReferenciaConfirmada');
        expect(funcion).not.toContain('setInventarioDocumentoId');
        expect(funcion).not.toContain('setDescripcion');
        expect(funcion).not.toContain('setFabricante');
        expect(funcion).not.toContain('setCategoria');
        expect(funcion).not.toContain('setAplicaA');
    });

    it('usa el mismo handler humano en el selector y en las tarjetas', () => {
        expect(FORM_SOURCE).toContain(
            'onSeleccion={aplicarCandidatoSeleccionado}'
        );
        expect(FORM_SOURCE).toContain(
            'onSeleccionarSugerencia={aplicarCandidatoSeleccionado}'
        );
        const handler = bloque(
            FORM_SOURCE,
            'function aplicarCandidatoSeleccionado(',
            'async function ejecutarSugerenciaProactiva('
        );
        expect(handler).toContain('setReferenciaConfirmada(');
        expect(handler).toContain('setInventarioDocumentoId(');
        expect(handler).toContain('setDescripcion(');
        expect(handler).toContain('setFabricante(');
        expect(handler).toContain('setCategoria(');
        expect(handler).toContain('setAplicaA(');
    });

    it('el formulario no contiene imagenes_referencia', () => {
        expect(FORM_SOURCE).not.toContain('imagenes_referencia');
    });
});

describe('SugerenciasVision — bloque proactivo', () => {
    it('muestra categoría, familia, tarjetas y pie no vinculante', () => {
        const normalizado = SUGERENCIAS_SOURCE.replace(/\s+/g, ' ');
        expect(SUGERENCIAS_SOURCE).toContain(
            'Referencias sugeridas por foto'
        );
        expect(SUGERENCIAS_SOURCE).toContain('Categoría detectada:');
        expect(SUGERENCIAS_SOURCE).toContain('También se buscó en');
        expect(SUGERENCIAS_SOURCE).toContain('Categoría:');
        expect(SUGERENCIAS_SOURCE).toContain('Confianza baja:');
        expect(normalizado).toContain(
            'Sugerencia no vinculante. La selección de la referencia sigue siendo tuya.'
        );
    });

    it('usa un botón explícito y estado seleccionado accesible', () => {
        expect(SUGERENCIAS_SOURCE).toContain('onSeleccionarSugerencia');
        expect(SUGERENCIAS_SOURCE).toContain('aria-pressed=');
        expect(SUGERENCIAS_SOURCE).toContain("'Seleccionada'");
        expect(SUGERENCIAS_SOURCE).toContain("'Seleccionar'");
    });
});

describe('sugerirReferenciasPorFoto — contrato de fuente', () => {
    it('declara use server y ejecuta el Faraday Cage completo', () => {
        expect(ACCION_SOURCE.startsWith("'use server';")).toBe(true);
        expect(ACCION_SOURCE).toContain('validarActor(actor)');
        expect(ACCION_SOURCE).toContain('requireActorInventario');
        expect(ACCION_SOURCE).toContain("'fotos_inventario'");
        expect(ACCION_SOURCE).toContain("'inventario_repuestos'");
        expect(ACCION_SOURCE).toContain("permisoFotos.rol !== 'asesor'");
        expect(ACCION_SOURCE).toContain('sugerirSchema.safeParse(input)');
        expect(ACCION_SOURCE).toContain('validarUrlImagenInventario');
    });

    it('resuelve categoría server-side y llama al matching visual', () => {
        expect(ACCION_SOURCE).toContain(
            'resolverCategoriaDesdeEtiquetas'
        );
        expect(ACCION_SOURCE).toContain('analizarMatchingVisual');
        expect(ACCION_SOURCE).toContain('seleccionarSugerencias');
        expect(FORM_SOURCE).toContain('foto_url: fotoUrl');
        expect(FORM_SOURCE).toContain('etiquetas: etiquetasFoto.slice(0, 10)');
        expect(FORM_SOURCE).not.toContain('categoria: categoria');
    });

    it('audita en batch con origen proactivo y sin escrituras transaccionales', () => {
        expect(ACCION_SOURCE).toContain("'auditoria_matching_visual'");
        expect(ACCION_SOURCE).toContain("origen: 'proactivo'");
        expect(ACCION_SOURCE).toContain('batch.commit()');
        expect(ACCION_SOURCE).not.toContain('runTransaction');
        expect(ACCION_SOURCE).not.toContain("'conteos_inventario'");
        expect(ACCION_SOURCE).not.toContain('setReferenciaConfirmada');
    });
});

describe('validarUrlImagenInventario — contrato de fuente', () => {
    it('exige HTTPS, host exacto, prefijo y ausencia de segmentos relativos', () => {
        expect(STORAGE_SOURCE).toContain("url.protocol !== 'https:'");
        expect(STORAGE_SOURCE).toContain('FIREBASE_STORAGE_HOST');
        expect(STORAGE_SOURCE).toContain("'inventario_repuestos/'");
        expect(STORAGE_SOURCE).toContain('esStoragePathDeAsesor');
        expect(STORAGE_SOURCE).toContain("segmento === '..'");
        expect(STORAGE_SOURCE).toContain("segmento === '.'");
    });
});
