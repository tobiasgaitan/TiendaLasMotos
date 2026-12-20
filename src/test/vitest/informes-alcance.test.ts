import { describe, expect, it } from 'vitest';
import {
    creditoEnAlcance,
    resolverAlcance,
} from '@/app/admin/creditos/informes/alcance';
import { DEFAULT_MATRIZ, type PermisoColeccion, type ColeccionPermiso } from '@/types/roles';
import { MEDIDAS_DASHBOARD } from '@/app/admin/creditos/informes/motor';
import { campoScopeDe, medidasNoPermitidas, medidasPermitidas } from '@/app/admin/creditos/informes/alcance';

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

describe('informes · dashboard · C4 y mapeo de scope', () => {
    it('medidas visibles según permiso de la colección fuente', () => {
        const todas = medidasPermitidas(DEFAULT_MATRIZ.admin);
        expect(todas).toEqual([...MEDIDAS_DASHBOARD]);

        const cobrador = medidasPermitidas(DEFAULT_MATRIZ.cobrador);
        expect(cobrador).not.toContain('giros_inversor');
        expect(cobrador).toContain('remisiones');
        expect(cobrador).toContain('recaudo');

        const inversor = medidasPermitidas(DEFAULT_MATRIZ.inversor);
        expect(inversor).toContain('giros_inversor');
        expect(inversor).not.toContain('remisiones');

        expect(medidasPermitidas(DEFAULT_MATRIZ.asesor)).toEqual([]);
    });

    it('rechaza medidas sin permiso de fuente', () => {
        expect(medidasNoPermitidas(DEFAULT_MATRIZ.cobrador, ['giros_inversor'])).toEqual([
            'giros_inversor',
        ]);
        expect(medidasNoPermitidas(DEFAULT_MATRIZ.admin, ['giros_inversor', 'remisiones'])).toEqual(
            []
        );
    });

    it('mapea el campo real de cada colección (D7) y falla cerrado', () => {
        const cobrador = { tipo: 'propio', campo: 'email_usuario', email: 'c@x.co' } as const;
        const inversor = { tipo: 'propio', campo: 'email_inversor', email: 'i@x.co' } as const;
        expect(campoScopeDe('remisiones_dinero', cobrador)).toBe('email_cobrador');
        expect(campoScopeDe('pagos_inversores', inversor)).toBe('email_inversor');
        expect(campoScopeDe('clientes_credito', cobrador)).toBe('id_cliente');
        expect(campoScopeDe('creditos', { tipo: 'global' })).toBeNull();
        expect(() => campoScopeDe('remisiones_dinero', inversor)).toThrow(/fail-closed/);
        expect(() => campoScopeDe('pagos_inversores', cobrador)).toThrow(/fail-closed/);
    });
});
