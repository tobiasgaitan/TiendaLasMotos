import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DocumentoPrivado from '@/components/admin/DocumentoPrivado';

const mocks = vi.hoisted(() => ({
    obtenerDocumentoPrivado: vi.fn(),
    toastError: vi.fn(),
}));

vi.mock('@/lib/documentos/cliente', () => ({
    obtenerDocumentoPrivado: mocks.obtenerDocumentoPrivado,
}));

vi.mock('sonner', () => ({
    toast: { error: mocks.toastError, success: vi.fn() },
}));

describe('DocumentoPrivado', () => {
    beforeEach(() => {
        mocks.obtenerDocumentoPrivado.mockReset();
        mocks.toastError.mockReset();
        URL.createObjectURL = vi.fn(() => 'blob:documento');
        URL.revokeObjectURL = vi.fn();
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
            () => {}
        );
    });

    it('no renderiza enlaces públicos y pide el documento solo al hacer click', async () => {
        mocks.obtenerDocumentoPrivado.mockResolvedValue({
            blob: new Blob(['x'], { type: 'image/jpeg' }),
            contentType: 'image/jpeg',
        });

        render(
            <DocumentoPrivado docId="doc-1" tipo="CEDULA" variante="ficha" />
        );

        expect(screen.queryByRole('link')).toBeNull();
        expect(mocks.obtenerDocumentoPrivado).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: /^ver$/i }));

        const imagen = await screen.findByAltText(
            'Vista previa de Documento de Identidad'
        );
        expect(imagen).toHaveAttribute('src', 'blob:documento');
        expect(mocks.obtenerDocumentoPrivado).toHaveBeenCalledWith('doc-1');
    });

    it('deshabilita el acceso cuando no hay referencia opaca', () => {
        render(<DocumentoPrivado tipo="RECIBO_GAS" />);
        expect(
            screen.getByRole('button', { name: /ver recibo de gas/i })
        ).toBeDisabled();
    });

    it('muestra el error del gateway sin abrir el visor', async () => {
        mocks.obtenerDocumentoPrivado.mockRejectedValue(
            new Error('No autorizado para ver este documento.')
        );

        render(
            <DocumentoPrivado docId="doc-2" tipo="CEDULA" variante="ficha" />
        );
        fireEvent.click(screen.getByRole('button', { name: /^ver$/i }));

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'No autorizado para ver este documento.'
        );
        expect(mocks.toastError).toHaveBeenCalled();
    });
});
