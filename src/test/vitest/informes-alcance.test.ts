import { describe, expect, it } from 'vitest';
import {
    creditoEnAlcance,
    resolverAlcance,
} from '@/app/admin/creditos/informes/alcance';
import { DEFAULT_MATRIZ, type PermisoColeccion, type ColeccionPermiso } from '@/types/roles';

type Permisos = Partial<Record<ColeccionPermiso, PermisoColeccion>>;

const COBRADOR = DEFAULT_MATRIZ.cobrador;
const INVERSOR = DEFAULT_MATRIZ.inversor;

describe('informes · alcance por rol', () => {
    it('admin/superadmin/auditor sin scope ⇒ global', () => {
        for (const rol of ['admin', 'superadmin', 'auditor', 'admin_creditos'] as const) {
            const r = resolverAlcance(rol, DEFAULT_MATRIZ[rol], 'x@y.co');
            expect(r.ok).toBe(true);
            if (r.ok) expect(r.alcance).toEqual({ tipo: 'global' });
        }
    });

    it('cobrador ⇒ propio por email_usuario', () => {
        const r = resolverAlcance('cobrador', COBRADOR, 'Cobrador@X.co');
        expect(r).toEqual({
            ok: true,
            rol: 'cobrador',
            alcance: { tipo: 'propio', campo: 'email_usuario', email: 'cobrador@x.co' },
        });
    });

    it('inversor ⇒ propio por email_inversor', () => {
        const r = resolverAlcance('inversor', INVERSOR, 'inv@x.co');
        expect(r.ok).toBe(true);
        if (r.ok) {
            expect(r.alcance).toEqual({ tipo: 'propio', campo: 'email_inversor', email: 'inv@x.co' });
        }
    });

    it('asesor y guest ⇒ rechazo', () => {
        expect(resolverAlcance('asesor', DEFAULT_MATRIZ.asesor, 'a@x.co').ok).toBe(false);
        expect(resolverAlcance('guest', {}, 'a@x.co').ok).toBe(false);
        expect(resolverAlcance(null, {}, 'a@x.co').ok).toBe(false);
    });

    it('sin email de sesión ⇒ rechazo', () => {
        expect(resolverAlcance('admin', DEFAULT_MATRIZ.admin, '').ok).toBe(false);
        expect(resolverAlcance('admin', DEFAULT_MATRIZ.admin, null).ok).toBe(false);
    });

    it('sin permiso de informes ⇒ rechazo aunque sea admin', () => {
        const permisos: Permisos = {
            creditos: { acciones: ['read'] },
            pagos_y_multas: { acciones: ['read'] },
        };
        expect(resolverAlcance('admin', permisos, 'a@x.co').ok).toBe(false);
    });

    it('scope no soportado (email_admin) ⇒ rechazo', () => {
        const permisos: Permisos = {
            creditos_informes: { acciones: ['read'] },
            creditos: { acciones: ['read'], scope: 'email_admin' },
            pagos_y_multas: { acciones: ['read'], scope: 'email_admin' },
        };
        expect(resolverAlcance('admin', permisos, 'a@x.co').ok).toBe(false);
    });

    it('scopes incoherentes entre creditos y pagos ⇒ rechazo', () => {
        const permisos: Permisos = {
            creditos_informes: { acciones: ['read'] },
            creditos: { acciones: ['read'], scope: 'email_usuario' },
            pagos_y_multas: { acciones: ['read'], scope: 'email_inversor' },
        };
        expect(resolverAlcance('cobrador', permisos, 'a@x.co').ok).toBe(false);
    });

    it('filtra créditos por asignación del alcance (case-insensitive)', () => {
        const alcance = { tipo: 'propio', campo: 'email_usuario', email: 'cob@x.co' } as const;
        expect(creditoEnAlcance(alcance, { email_usuario: 'COB@x.co' })).toBe(true);
        expect(creditoEnAlcance(alcance, { email_usuario: 'otro@x.co' })).toBe(false);
        expect(creditoEnAlcance(alcance, undefined)).toBe(false);
        expect(creditoEnAlcance({ tipo: 'global' }, undefined)).toBe(true);
    });
});
