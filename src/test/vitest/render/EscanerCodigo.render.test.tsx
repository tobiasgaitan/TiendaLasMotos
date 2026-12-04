import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import EscanerCodigo from '@/components/inventario/EscanerCodigo';

const zxing = vi.hoisted(() => ({
    decodeFromConstraints: vi.fn(),
    stop: vi.fn(),
}));

vi.mock('@zxing/browser', () => ({
    BrowserMultiFormatReader: class {
        decodeFromConstraints = zxing.decodeFromConstraints;
    },
}));

const storageMocks = vi.hoisted(() => ({
    ref: vi.fn((_storage: unknown, path: string) => ({ path })),
    uploadBytes: vi.fn(async () => undefined),
    getDownloadURL: vi.fn(async (referencia: { path: string }) => {
        const encoded = encodeURIComponent(referencia.path);
        return `https://firebasestorage.googleapis.com/v0/b/tiendalasmotos.appspot.com/o/${encoded}?alt=media&token=abc`;
    }),
}));

vi.mock('firebase/storage', () => storageMocks);

vi.mock('@/lib/firebase', () => ({
    storage: {},
}));

vi.mock('@/context/AuthContext', () => ({
    useAuth: () => ({
        user: {
            uid: 'uid-admin',
            email: 'admin@test.com',
            getIdToken: vi.fn(async () => 'token'),
        },
    }),
}));

vi.mock('sonner', () => ({
    toast: {
        success: vi.fn(),
        error: vi.fn(),
    },
}));

const actionMocks = vi.hoisted(() => ({
    extraerCodigoDeImagen: vi.fn(),
}));

vi.mock(
    '@/app/admin/inventario-repuestos/actions/extraerCodigoDeImagen',
    () => actionMocks
);

function archivoJpeg(nombre = 'codigo.jpg'): File {
    return new File([new Uint8Array([1, 2, 3])], nombre, {
        type: 'image/jpeg',
    });
}

describe('EscanerCodigo', () => {
    beforeEach(() => {
        zxing.decodeFromConstraints.mockReset();
        zxing.stop.mockReset();
        storageMocks.ref.mockClear();
        storageMocks.uploadBytes.mockClear();
        storageMocks.getDownloadURL.mockClear();
        actionMocks.extraerCodigoDeImagen.mockReset();

        Object.defineProperty(URL, 'createObjectURL', {
            configurable: true,
            value: vi.fn(() => 'blob:foto'),
        });
        Object.defineProperty(URL, 'revokeObjectURL', {
            configurable: true,
            value: vi.fn(),
        });
        Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: {
                getUserMedia: vi.fn(async () => ({
                    getTracks: () => [],
                })),
            },
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('no carga la cámara ni la librería si está cerrado', async () => {
        render(
            <EscanerCodigo
                isOpen={false}
                origen="filtro"
                onClose={vi.fn()}
                onDetected={vi.fn()}
            />
        );

        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(zxing.decodeFromConstraints).not.toHaveBeenCalled();
    });

    it('detecta un código, lo normaliza y cierra el escáner', async () => {
        zxing.decodeFromConstraints.mockImplementation(
            async (
                _constraints: unknown,
                _video: unknown,
                callback: (resultado: { getText: () => string }) => void
            ) => {
                callback({ getText: () => ' n5040900 ' });
                return { stop: zxing.stop };
            }
        );

        const onDetected = vi.fn();
        const onClose = vi.fn();

        render(
            <EscanerCodigo
                isOpen
                origen="filtro"
                onClose={onClose}
                onDetected={onDetected}
            />
        );

        await waitFor(() => {
            expect(onDetected).toHaveBeenCalledWith('N5040900');
        });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('muestra el fallback de foto si la cámara es rechazada', async () => {
        const errorCamara = new Error('permiso denegado');
        errorCamara.name = 'NotAllowedError';
        zxing.decodeFromConstraints.mockRejectedValue(errorCamara);

        render(
            <EscanerCodigo
                isOpen
                origen="filtro"
                onClose={vi.fn()}
                onDetected={vi.fn()}
            />
        );

        expect(
            await screen.findByText(/No se pudo acceder a la cámara/i)
        ).toBeInTheDocument();
        expect(
            screen.getByLabelText(/Usar foto \(IA\)/i)
        ).toBeInTheDocument();
    });

    it('sube la foto con prefijo canónico y aplica el código de la IA', async () => {
        const errorCamara = new Error('sin cámara');
        errorCamara.name = 'NotFoundError';
        zxing.decodeFromConstraints.mockRejectedValue(errorCamara);
        actionMocks.extraerCodigoDeImagen.mockResolvedValue({
            success: true,
            codigo: 'PGZ31210A7A00',
            confianza: 0.99,
        });

        const onDetected = vi.fn();
        render(
            <EscanerCodigo
                isOpen
                origen="filtro"
                onClose={vi.fn()}
                onDetected={onDetected}
            />
        );

        const input = await screen.findByLabelText(/Usar foto \(IA\)/i);
        fireEvent.change(input, {
            target: { files: [archivoJpeg()] },
        });
        fireEvent.click(
            screen.getByRole('button', { name: /Analizar foto/i })
        );

        await waitFor(() => {
            expect(onDetected).toHaveBeenCalledWith('PGZ31210A7A00');
        });

        expect(storageMocks.uploadBytes).toHaveBeenCalledTimes(1);
        const ruta = storageMocks.ref.mock.calls[0]?.[1] as string;
        expect(ruta).toMatch(
            /^inventario_repuestos\/admin@test\.com\/escaneo-\d+\.jpg$/
        );
        expect(actionMocks.extraerCodigoDeImagen).toHaveBeenCalledWith(
            expect.objectContaining({
                foto_url: expect.stringContaining(
                    'firebasestorage.googleapis.com'
                ),
                origen: 'filtro',
            }),
            { uid: 'uid-admin', idToken: 'token' }
        );
    });

    it('en SIN_CODIGO muestra alerta y no aplica ningún código', async () => {
        const errorCamara = new Error('sin cámara');
        errorCamara.name = 'NotFoundError';
        zxing.decodeFromConstraints.mockRejectedValue(errorCamara);
        actionMocks.extraerCodigoDeImagen.mockResolvedValue({
            success: false,
            motivo: 'sin_codigo',
            message: 'No se detectó ningún código en la foto.',
        });

        const onDetected = vi.fn();
        render(
            <EscanerCodigo
                isOpen
                origen="filtro"
                onClose={vi.fn()}
                onDetected={onDetected}
            />
        );

        const input = await screen.findByLabelText(/Usar foto \(IA\)/i);
        fireEvent.change(input, {
            target: { files: [archivoJpeg()] },
        });
        fireEvent.click(
            screen.getByRole('button', { name: /Analizar foto/i })
        );

        expect(
            await screen.findByText(
                'No se detectó ningún código en la foto.'
            )
        ).toBeInTheDocument();
        expect(onDetected).not.toHaveBeenCalled();
    });

    it('muestra fallback si el navegador no soporta cámara', async () => {
        Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: undefined,
        });

        render(
            <EscanerCodigo
                isOpen
                origen="filtro"
                onClose={vi.fn()}
                onDetected={vi.fn()}
            />
        );

        expect(
            await screen.findByText(/no permite escanear con cámara/i)
        ).toBeInTheDocument();
    });
});
