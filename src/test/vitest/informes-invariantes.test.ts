import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Invariantes estáticas del ticket WEB-CREDITOS-INFORMES-001:
 * - Server Actions de solo lectura (cero escrituras / transacciones).
 * - Página cliente sin SDK de Firestore ni colecciones en cliente.
 * - El motor importa creditos-calc (no lo reimplementa).
 * - Índice del join declarado en el repo y cero fieldOverrides.
 */

const actions = readFileSync('src/app/admin/creditos/informes/actions.ts', 'utf8');
const page = readFileSync('src/app/admin/creditos/informes/page.tsx', 'utf8');
const motor = readFileSync('src/app/admin/creditos/informes/motor.ts', 'utf8');
const csv = readFileSync('src/app/admin/creditos/informes/csv.ts', 'utf8');
const sidebar = readFileSync('src/components/AdminSidebar.tsx', 'utf8');
const indexes = JSON.parse(readFileSync('firestore.indexes.json', 'utf8')) as {
    indexes: Array<{ collectionGroup: string; fields: Array<{ fieldPath: string }> }>;
    fieldOverrides: unknown[];
};

describe('informes · invariantes', () => {
    it('las actions son de servidor y no escriben', () => {
        expect(actions.startsWith("'use server'")).toBe(true);
        expect(actions).not.toContain('runTransaction');
        expect(actions).not.toContain('writeBatch');
        expect(actions).not.toContain('.add(');
        expect(actions).not.toContain('.update(');
        expect(actions).not.toContain('.delete(');
        expect(actions).toContain('export async function generarInformeCreditos');
        expect(actions).toContain('export async function exportarDetalleCreditosCsv');
    });

    it('la página cliente no lee Firestore', () => {
        expect(page).not.toContain('firebase/firestore');
        expect(page).not.toContain('@/lib/firebase');
        expect(page).not.toContain('collection(');
        expect(page).toContain("puedeVerNodo('creditos-informes')");
    });

    it('el motor importa creditos-calc y no lo reimplementa', () => {
        expect(motor).toContain("from '@/lib/actions/creditos-calc'");
        expect(motor).toContain('calcularMoraRenting(');
        expect(motor).not.toContain('firebase');
        expect(motor).not.toContain('getDay()');
    });

    it('el CSV enmascara PII', () => {
        expect(csv).toContain('enmascararDocumento');
        expect(csv).toContain('DIRECCION_ENMASCARADA');
        expect(csv).toContain('BOM_CSV');
    });

    it('el sidebar aloja el sexto nodo con altura suficiente', () => {
        expect(sidebar).toContain('max-h-[26rem]');
        expect(sidebar).toContain('href="/admin/creditos/informes"');
        const nodos = sidebar.match(/puedeVerNodo\('creditos-/g) ?? [];
        expect(nodos).toHaveLength(6);
    });

    it('declara el índice del join y cero fieldOverrides', () => {
        const indice = indexes.indexes.find(
            (i) =>
                i.collectionGroup === 'pagos_y_multas' &&
                i.fields.some((f) => f.fieldPath === 'id_credito') &&
                i.fields.some((f) => f.fieldPath === 'fecha_registro')
        );
        expect(indice).toBeDefined();
        expect(indexes.fieldOverrides).toEqual([]);
    });
});
