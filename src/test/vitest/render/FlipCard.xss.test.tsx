import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import FlipCard from '@/components/FlipCard';

vi.mock('next/image', () => ({
    default: ({ src, alt }: { src: string; alt: string }) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} />
    ),
}));

const PRODUCT_BASE = {
    id: 'prod-001',
    referencia: 'MOTO-TEST-001',
    precio: 4500000,
    imagenUrl: 'https://example.com/foto.jpg',
    fichatecnica: { motor: '150cc' },
};

function renderGarantia(garantia: string) {
    const view = render(<FlipCard product={{ ...PRODUCT_BASE, garantia }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Garantía' }));
    return view;
}

describe('FlipCard garantía XSS', () => {
    it('elimina script, manejadores de eventos y javascript: del HTML de garantía', () => {
        const { container } = renderGarantia(
            '<script>window.__xss = 1</script><img src="x" onerror="window.__xss = 2"><a href="javascript:alert(1)" onclick="alert(2)">enlace</a><b>negrita</b>'
        );

        expect(container.querySelector('script')).toBeNull();
        expect(container.querySelector('[onerror]')).toBeNull();
        expect(container.querySelector('[onclick]')).toBeNull();
        expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
        // El HTML legítimo sobrevive a la sanitización.
        expect(container.querySelector('b')).not.toBeNull();
        expect(container.textContent).toContain('negrita');
    });

    it('conserva HTML enriquecido básico y saltos de línea', () => {
        const { container } = renderGarantia('<b>12 meses</b>\n<ul><li>Cobertura nacional</li></ul>');

        expect(container.querySelector('b')).not.toBeNull();
        expect(container.querySelector('ul li')).not.toBeNull();
        expect(container.innerHTML).toContain('<br');
    });

    it('renderiza texto plano sin alterarlo', () => {
        const { container } = renderGarantia('24 meses o 24.000 km');
        expect(container.textContent).toContain('24 meses o 24.000 km');
    });
});
