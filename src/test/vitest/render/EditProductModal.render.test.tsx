import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import EditProductModal from '@/components/EditProductModal';
import { hoyLocalISO } from '@/lib/precio-bono';
import type { Product } from '@/lib/hooks/useInventory';

const firestoreMocks = vi.hoisted(() => ({
    doc: vi.fn(() => ({ id: 'doc-ref' })),
    updateDoc: vi.fn(
        async (_ref: unknown, _data: Record<string, unknown>) => undefined
    ),
    setDoc: vi.fn(async () => undefined),
    deleteDoc: vi.fn(async () => undefined),
}));

vi.mock('@/lib/firebase', () => ({ db: {} }));

vi.mock('firebase/firestore', () => ({
    ...firestoreMocks,
    collection: vi.fn(),
    onSnapshot: vi.fn(),
    query: vi.fn(),
}));

vi.mock('@/components/ImageUploader', () => ({
    default: () => null,
}));

const PRODUCTO: Product = {
    id: 'moto-prueba',
    brand: 'KTM',
    model: 'Duke 200',
    price: 10000000,
    status: 'Activo',
    imagen_url: 'https://example.com/moto.jpg',
    categories: ['motos'],
    category: 'motos',
};

function fechaLocalDesplazada(dias: number): string {
    const d = new Date();
    d.setDate(d.getDate() + dias);
    return hoyLocalISO(d);
}

async function guardarCambios(cambios: {
    price?: number;
    bonusAmount?: number;
    bonusEndDate?: string;
}): Promise<Record<string, unknown>> {
    render(
        <EditProductModal product={PRODUCTO} isOpen onClose={vi.fn()} />
    );

    if (cambios.price !== undefined) {
        fireEvent.change(screen.getByLabelText('Precio Compra'), {
            target: { value: String(cambios.price) },
        });
    }
    if (cambios.bonusAmount !== undefined) {
        fireEvent.change(screen.getByLabelText('Monto del bono'), {
            target: { value: String(cambios.bonusAmount) },
        });
    }
    if (cambios.bonusEndDate !== undefined) {
        fireEvent.change(screen.getByLabelText('Fecha límite del bono'), {
            target: { value: cambios.bonusEndDate },
        });
    }

    fireEvent.click(
        screen.getByRole('button', { name: 'Guardar Cambios' })
    );

    await waitFor(() =>
        expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1)
    );

    return firestoreMocks.updateDoc.mock.calls[0][1];
}

describe('EditProductModal: cálculo de precio con bono', () => {
    beforeEach(() => {
        firestoreMocks.updateDoc.mockClear();
    });

    it('aplica el bono cuando vence hoy (inclusive) y conserva price', async () => {
        const data = await guardarCambios({
            price: 10000000,
            bonusAmount: 500000,
            bonusEndDate: fechaLocalDesplazada(0),
        });

        expect(data.price).toBe(10000000);
        expect(data.precio).toBe(9500000);
    });

    it('aplica el bono cuando la fecha de vencimiento es futura', async () => {
        const data = await guardarCambios({
            price: 10000000,
            bonusAmount: 500000,
            bonusEndDate: fechaLocalDesplazada(5),
        });

        expect(data.price).toBe(10000000);
        expect(data.precio).toBe(9500000);
    });

    it('no aplica bono cuando bonusAmount es 0', async () => {
        const data = await guardarCambios({
            price: 10000000,
            bonusAmount: 0,
            bonusEndDate: fechaLocalDesplazada(5),
        });

        expect(data.price).toBe(10000000);
        expect(data.precio).toBe(10000000);
    });

    it('no aplica bono cuando ya expiró (bonusEndDate < hoy)', async () => {
        const data = await guardarCambios({
            price: 10000000,
            bonusAmount: 500000,
            bonusEndDate: fechaLocalDesplazada(-1),
        });

        expect(data.price).toBe(10000000);
        expect(data.precio).toBe(10000000);
    });

    it('no aplica bono cuando bonusEndDate está vacío y persiste los controles del bono', async () => {
        const data = await guardarCambios({
            price: 10000000,
            bonusAmount: 500000,
            bonusEndDate: '',
        });

        expect(data.precio).toBe(10000000);
        expect(data.bonusAmount).toBe(500000);
        expect(data.bonusEndDate).toBe('');
    });
});
