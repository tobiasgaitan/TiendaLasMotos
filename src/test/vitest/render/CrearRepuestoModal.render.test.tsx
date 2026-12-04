import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CrearRepuestoModal from '@/components/inventario/CrearRepuestoModal';
import type { CategoriaRepuestoDTO } from '@/types/categorias-repuestos';

const escanerStub = vi.hoisted(() => ({
    codigo: 'N5040900',
}));

vi.mock('@/components/inventario/EscanerCodigo', () => ({
    default: ({
        onDetected,
    }: {
        isOpen?: boolean;
        onDetected: (codigo: string) => void;
    }) => (
        <button
            type="button"
            onClick={() => onDetected(escanerStub.codigo)}
        >
            stub-detectar
        </button>
    ),
}));

const toastMocks = vi.hoisted(() => ({
    success: vi.fn(),
    error: vi.fn(),
}));

vi.mock('sonner', () => ({
    toast: toastMocks,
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

vi.mock(
    '@/app/admin/inventario-repuestos/actions/crearRepuesto',
    () => ({
        crearRepuesto: vi.fn(),
    })
);

const CATEGORIA: CategoriaRepuestoDTO = {
    clave: 'FRENOS',
    nombre: 'Frenos',
    descripcion: 'Frenos',
    orden: 10,
    activo: true,
    creado_por: 'admin@test.com',
    creado_en: null,
    actualizado_por: 'admin@test.com',
    actualizado_en: null,
    version: 1,
};

function renderModal() {
    return render(
        <CrearRepuestoModal
            isOpen
            categorias={[CATEGORIA]}
            onClose={vi.fn()}
            onCreado={vi.fn(async () => undefined)}
        />
    );
}

async function abrirEscanerNuevo() {
    fireEvent.click(
        screen.getByRole('button', {
            name: 'Escanear nueva referencia alternativa',
        })
    );
    return screen.findByRole('button', { name: 'stub-detectar' });
}

describe('CrearRepuestoModal — escaneo de referencias', () => {
    beforeEach(() => {
        toastMocks.success.mockReset();
        toastMocks.error.mockReset();
        escanerStub.codigo = 'N5040900';
    });

    it('agrega el código escaneado y evita duplicados', async () => {
        renderModal();
        const boton = await abrirEscanerNuevo();

        fireEvent.click(boton);

        expect(screen.getByDisplayValue('N5040900')).toBeInTheDocument();
        expect(toastMocks.success).toHaveBeenCalledWith(
            'Código N5040900 agregado.'
        );

        fireEvent.click(boton);

        expect(toastMocks.error).toHaveBeenCalledWith(
            'Esa referencia alternativa ya está en la lista.'
        );
        expect(screen.getAllByDisplayValue('N5040900')).toHaveLength(1);
    });

    it('reemplaza una fila existente al escanear desde su icono', async () => {
        escanerStub.codigo = 'PGZ31210A7A00';
        renderModal();

        fireEvent.click(
            screen.getByRole('button', { name: '+ Agregar referencia' })
        );
        fireEvent.click(
            screen.getByRole('button', {
                name: 'Escanear referencia alternativa 1',
            })
        );
        fireEvent.click(
            await screen.findByRole('button', { name: 'stub-detectar' })
        );

        expect(
            screen.getByDisplayValue('PGZ31210A7A00')
        ).toBeInTheDocument();
        expect(
            screen.queryByDisplayValue('N5040900')
        ).not.toBeInTheDocument();
    });

    it('rechaza la referencia maestra y no crea fila', async () => {
        renderModal();

        fireEvent.change(
            screen.getByLabelText(/Referencia maestra/i),
            { target: { value: 'N5040900' } }
        );

        const boton = await abrirEscanerNuevo();
        fireEvent.click(boton);

        expect(toastMocks.error).toHaveBeenCalledWith(
            'La referencia maestra no se repite como alternativa.'
        );
        expect(
            screen.queryAllByPlaceholderText('Ej. 5VL-E1341-01')
        ).toHaveLength(0);
    });
});
