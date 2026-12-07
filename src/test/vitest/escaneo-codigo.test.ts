import { describe, expect, it } from 'vitest';
import {
    CODIGO_TVS_REGEX,
    CONFIANZA_MINIMA_CODIGO,
    MAX_ALTERNATIVAS,
    MENSAJE_QR_URL_UN_SOLO_USO,
    agregarCodigoEscaneado,
    esConfianzaSuficiente,
    esUrlDeVerificacion,
    extraerCodigoDeUrl,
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

describe('WEB-INV-ESCANEADOR-003 URLs y código impreso', () => {
    const QR_TVS_REAL =
        'https://www.advantagetvs.com/Client/SP/frmValidtPart.aspx?iRcode=240330727975';

    it('detecta URLs http/https sin exigir un host específico', () => {
        expect(esUrlDeVerificacion(QR_TVS_REAL)).toBe(true);
        expect(esUrlDeVerificacion(QR_TVS_REAL.replace('https', 'http'))).toBe(
            true
        );
        expect(esUrlDeVerificacion('  HTTPS://EXAMPLE.COM/a?x=1  ')).toBe(
            true
        );
        expect(esUrlDeVerificacion('HTTP://EXAMPLE.COM/a')).toBe(true);
        expect(esUrlDeVerificacion('www.example.com')).toBe(false);
        expect(esUrlDeVerificacion('ftp://example.com/a')).toBe(false);
        expect(esUrlDeVerificacion('N9030250')).toBe(false);
        expect(esUrlDeVerificacion('El enlace es https://example.com')).toBe(
            false
        );
    });

    it('rechaza QR TVS http/https con hint accionable y no código inyectado', () => {
        for (const url of [
            QR_TVS_REAL,
            QR_TVS_REAL.replace('https://', 'http://'),
        ]) {
            const resultado = validarCodigoEscaneado(url);
            expect(resultado.ok).toBe(false);
            expect(resultado.codigo).toBe('');
            expect(resultado.mensaje).toBe(MENSAJE_QR_URL_UN_SOLO_USO);
            expect(resultado.mensaje).not.toBe(
                'Código inválido. Usa A-Z, 0-9, ., _, -; sin espacios; máximo 64 caracteres.'
            );
        }

        expect(MENSAJE_QR_URL_UN_SOLO_USO).toContain('un solo uso');
        expect(MENSAJE_QR_URL_UN_SOLO_USO).toContain('código de barras');
        expect(MENSAJE_QR_URL_UN_SOLO_USO).toContain('código impreso');
        expect(MENSAJE_QR_URL_UN_SOLO_USO).toContain('N9030250');
    });

    it('trata URL sin query producto como rechazo determinista confianza 0.0', () => {
        const resultado = interpretarCodigoIA(QR_TVS_REAL);

        expect(resultado).toEqual({
            tipo: 'baja_confianza',
            codigo: null,
            confianza: 0.0,
            candidatos: [],
        });
        if (resultado.tipo === 'baja_confianza') {
            expect(esConfianzaSuficiente(resultado.confianza)).toBe(false);
        }

        const serializado = JSON.stringify(resultado);
        for (const prohibido of [
            'FRMVALIDTPART',
            'CLIENT',
            'HTTPS',
            'IRCODE',
            '240330727975',
            '240330727975'.toUpperCase(),
        ]) {
            expect(serializado).not.toContain(prohibido);
        }
    });

    it('no envía URL completa ni query params a referenciaSchema ni CANDIDATO_REGEX', () => {
        const resultado = validarCodigoEscaneado(QR_TVS_REAL);
        expect(resultado.ok).toBe(false);
        expect(JSON.stringify(resultado)).not.toContain('ADVANTAGETVS');
        expect(JSON.stringify(resultado)).not.toContain('240330727975');

        const ia = interpretarCodigoIA(QR_TVS_REAL);
        expect(ia.tipo).toBe('baja_confianza');
        if (ia.tipo === 'baja_confianza') {
            expect(ia.candidatos).toEqual([]);
        }
    });

    it('extrae query param válido solo si pasa referenciaSchema y patrón de producto', () => {
        expect(extraerCodigoDeUrl(`${QR_TVS_REAL}&code=n9030250`)).toBe(
            'N9030250'
        );
        expect(extraerCodigoDeUrl('https://x.test/a?iRcode=N9030250')).toBe(
            'N9030250'
        );
        expect(
            extraerCodigoDeUrl(
                'https://x.test/a?foo=bar&referencia=11029238'
            )
        ).toBe('11029238');
        expect(extraerCodigoDeUrl('https://x.test/a?code=123456')).toBe(
            '123456'
        );
        expect(extraerCodigoDeUrl('https://x.test/a?code=12345678')).toBe(
            '12345678'
        );
        expect(extraerCodigoDeUrl('https://x.test/a?code=PGZ31210A7A00')).toBe(
            'PGZ31210A7A00'
        );
        expect(extraerCodigoDeUrl('https://x.test/a?code=N5040900')).toBe(
            'N5040900'
        );

        expect(validarCodigoEscaneado(`${QR_TVS_REAL}&code=N9030250`)).toEqual(
            {
                ok: true,
                codigo: 'N9030250',
                mensaje: null,
            }
        );
        expect(interpretarCodigoIA(`${QR_TVS_REAL}&code=n9030250`)).toEqual(
            {
                tipo: 'codigo',
                codigo: 'N9030250',
                confianza: 0.99,
            }
        );
    });

    it('C1: ?code=240330727975 no extrae aunque pase referenciaSchema', () => {
        expect(validarCodigoEscaneado('240330727975').ok).toBe(true);
        expect(
            extraerCodigoDeUrl('https://x.test/a?code=240330727975')
        ).toBeNull();
        expect(
            validarCodigoEscaneado(
                'https://x.test/a?code=240330727975'
            ).ok
        ).toBe(false);
    });

    it('rechaza query params inválidos y no recorta candidatos embebidos en URL', () => {
        for (const sufijo of [
            'code=N9030250%23',
            'code=N%209030250',
            'code=%24343.000',
            'code=FRMVALIDTPART',
            'code=GASKET%20CLUTCH%20COVER',
            'code=iRcode',
            'iRcode=240330727975',
        ]) {
            expect(extraerCodigoDeUrl(`https://x.test/a?${sufijo}`)).toBeNull();
        }

        expect(
            extraerCodigoDeUrl('https://x.test/a?code=N9030250&code=N5040900')
        ).toBe('N9030250');
        expect(
            extraerCodigoDeUrl(
                'https://x.test/a?code=240330727975&code=N5040900'
            )
        ).toBe('N5040900');
    });

    it('patrón TVS N\\d{7}: N9030250 y N5040900 aceptados, variantes rechazadas', () => {
        expect(CODIGO_TVS_REGEX.test('N9030250')).toBe(true);
        expect(CODIGO_TVS_REGEX.test('n9030250')).toBe(true);
        expect(CODIGO_TVS_REGEX.test('N5040900')).toBe(true);
        expect(CODIGO_TVS_REGEX.test('N903025')).toBe(false);
        expect(CODIGO_TVS_REGEX.test('N90302500')).toBe(false);
        expect(CODIGO_TVS_REGEX.test('N903025A')).toBe(false);
        expect(CODIGO_TVS_REGEX.test('N 9030250')).toBe(false);
        expect(CODIGO_TVS_REGEX.test('9030250')).toBe(false);

        for (const codigo of ['N9030250', 'n9030250', ' N9030250 ']) {
            const resultado = interpretarCodigoIA(codigo);
            expect(resultado.tipo).toBe('codigo');
            if (resultado.tipo === 'codigo') {
                expect(resultado.codigo).toBe('N9030250');
                expect(resultado.confianza).toBe(0.99);
            }
        }
    });

    it('EAN-13 11029238 sigue válido y agregarCodigoEscaneado no inyecta URLs', () => {
        expect(validarCodigoEscaneado('11029238')).toEqual({
            ok: true,
            codigo: '11029238',
            mensaje: null,
        });

        const agregado = agregarCodigoEscaneado(['N5040900'], '11029238');
        expect(agregado.estado).toBe('agregado');
        expect(agregado.alternativas).toEqual(['N5040900', '11029238']);

        const actuales = ['11029238'];
        const rechazado = agregarCodigoEscaneado(actuales, QR_TVS_REAL);
        expect(rechazado.estado).toBe('invalido');
        expect(rechazado.alternativas).toEqual(actuales);
        expect(rechazado.mensaje).toBe(MENSAJE_QR_URL_UN_SOLO_USO);
        expect(JSON.stringify(rechazado)).not.toContain('240330727975');
    });
});
