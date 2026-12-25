/**
 * BOT-SEC-PROSPECTS-RULES-IMPL-001 — endurecimiento de `submitLead`.
 *
 * Verifica el contrato estricto del Server Action público:
 *  - claves fuera de la allowlist se rechazan
 *  - banderas/estado/refs enviadas por el cliente se ignoran
 *  - defaults y fechas los fija el servidor
 *  - un documento existente no se sobreescribe con datos de otro
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({
    existing: null as Record<string, unknown> | null,
    docId: '',
    writes: [] as Array<{
        id: string;
        data: Record<string, unknown>;
        options?: { merge?: boolean };
    }>,
}));

vi.mock('next/headers', () => ({ cookies: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

vi.mock('@/lib/firebase-admin', () => ({
    getDb: () => ({
        collection: (nombre: string) => ({
            doc: (id: string) => {
                estado.docId = id;
                return { id, path: `${nombre}/${id}` };
            },
        }),
        runTransaction: async (fn: (tx: unknown) => Promise<void>) =>
            fn({
                get: async () => ({
                    exists: estado.existing !== null,
                    data: () => estado.existing,
                }),
                set: (
                    _ref: unknown,
                    data: Record<string, unknown>,
                    options?: { merge?: boolean }
                ) => {
                    estado.writes.push({ id: estado.docId, data, options });
                },
            }),
    }),
}));

import { submitLead } from '@/app/actions';

function formulario(overrides: Record<string, string | null> = {}): FormData {
    const base: Record<string, string> = {
        nombre: 'Juan Pérez',
        celular: '3001234567',
        moto_interes: 'Moto X',
        motivo_inscripcion: 'Asesoría General',
        habeas_data: 'true',
    };
    const fd = new FormData();
    for (const [k, v] of Object.entries({ ...base, ...overrides })) {
        if (v !== null) fd.append(k, v);
    }
    return fd;
}

beforeEach(() => {
    estado.existing = null;
    estado.docId = '';
    estado.writes.length = 0;
});

describe('submitLead · allowlist estricta', () => {
    it('acepta el formulario base y persiste con defaults del servidor', async () => {
        const result = await submitLead({ success: false }, formulario());

        expect(result.success).toBe(true);
        expect(estado.writes).toHaveLength(1);
        const [write] = estado.writes;
        expect(write.id).toBe('573001234567');
        expect(write.data.celular).toBe('573001234567');
        expect(write.data.status).toBe('PENDING');
        expect(write.data.chatbot_status).toBe('ACTIVE');
        expect(write.data.human_help_requested).toBe(false);
        expect(write.data.created_at).toBeInstanceOf(Date);
        expect(write.data.fecha).toBeInstanceOf(Date);
        expect(write.data.updated_at).toBeInstanceOf(Date);
        expect(write.options?.merge).toBeUndefined();
    });

    it('rechaza claves fuera de la allowlist', async () => {
        for (const clave of ['es_admin', 'rol', 'notes', 'active_tool']) {
            estado.writes.length = 0;
            const result = await submitLead({ success: false }, formulario({ [clave]: 'x' }));
            expect(result.success, clave).toBe(false);
            expect(estado.writes, clave).toHaveLength(0);
        }
    });

    it('ignora las banderas enviadas por el cliente y fija las del servidor', async () => {
        const result = await submitLead(
            { success: false },
            formulario({
                human_help_requested: 'true',
                chatbot_status: 'PAUSED',
            })
        );

        expect(result.success).toBe(true);
        const [write] = estado.writes;
        expect(write.data.human_help_requested).toBe(false);
        expect(write.data.chatbot_status).toBe('ACTIVE');
        expect(write.data.status).toBe('PENDING');
        expect(write.data.created_at).toBeInstanceOf(Date);
        expect(write.data.updated_at).toBeInstanceOf(Date);
    });

    it('rechaza estado, refs y fechas enviadas por el cliente', async () => {
        for (const clave of [
            'status',
            'created_at',
            'updated_at',
            'fecha',
            'document_id',
            'id',
            'ref',
            'path',
            'metadata',
            'habeas_data_sent',
        ]) {
            estado.writes.length = 0;
            const result = await submitLead({ success: false }, formulario({ [clave]: 'x' }));
            expect(result.success, clave).toBe(false);
            expect(estado.writes, clave).toHaveLength(0);
        }
    });

    it('mapea el alias moto_interest a moto_interes', async () => {
        const fd = formulario({ moto_interest: 'Moto Alias', moto_interes: null });
        const result = await submitLead({ success: false }, fd);

        expect(result.success).toBe(true);
        expect(estado.writes[0].data.moto_interes).toBe('Moto Alias');
    });

    it('rechaza datos inválidos sin escribir', async () => {
        const casosInvalidos: Array<Record<string, string | null>> = [
            { nombre: 'ab' },
            { celular: '123' },
            { habeas_data: 'false' },
            { motivo_inscripcion: '' },
        ];
        for (const overrides of casosInvalidos) {
            estado.writes.length = 0;
            const result = await submitLead({ success: false }, formulario(overrides));
            expect(result.success, JSON.stringify(overrides)).toBe(false);
            expect(estado.writes, JSON.stringify(overrides)).toHaveLength(0);
        }
    });
});

describe('submitLead · documento existente', () => {
    it('no sobreescribe un documento existente con datos de otro envío', async () => {
        estado.existing = {
            nombre: 'Cliente Original',
            celular: '573001234567',
            status: 'IN_PROGRESS',
            human_help_requested: true,
            created_at: 'fecha-original',
        };

        const result = await submitLead(
            { success: false },
            formulario({ nombre: 'Nombre Nuevo', ciudad: 'Bogotá' })
        );

        expect(result.success).toBe(true);
        const [write] = estado.writes;
        expect(write.options?.merge).toBe(true);
        expect(write.data.nombre).toBeUndefined();
        expect(write.data.celular).toBeUndefined();
        expect(write.data.status).toBeUndefined();
        expect(write.data.human_help_requested).toBeUndefined();
        expect(write.data.created_at).toBeUndefined();
        expect(write.data.ciudad).toBe('Bogotá'); // campo ausente: sí se completa
        expect(write.data.updated_at).toBeInstanceOf(Date);
    });

    it('rechaza si el docId ya pertenece a otro celular', async () => {
        estado.existing = {
            nombre: 'Otro Titular',
            celular: '573009999999',
        };

        const result = await submitLead({ success: false }, formulario());

        expect(result.success).toBe(false);
        expect(estado.writes).toHaveLength(0);
    });
});
