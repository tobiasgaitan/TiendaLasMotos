/**
 * Alcance por rol del informe de créditos (G3).
 *
 * Regla: el informe exige `read` sobre `creditos_informes`, `creditos` y
 * `pagos_y_multas`. Si el rol tiene scope de propiedad en `creditos`, ese scope
 * debe ser uno de los soportados (`email_usuario` | `email_inversor`) y debe
 * coincidir con el de `pagos_y_multas`; cualquier otro scope o una combinación
 * incoherente se rechaza (fail-closed).
 *
 * Módulo puro: sin SDK, sin I/O.
 */

import {
    esRolValido,
    puede,
    scopeDe,
    type ColeccionPermiso,
    type PermisoColeccion,
    type Rol,
} from '@/types/roles';
import { MEDIDAS_DASHBOARD, type MedidaDashboard } from './motor';

export type CampoAlcance = 'email_usuario' | 'email_inversor';

export type AlcanceInforme =
    | { tipo: 'global' }
    | { tipo: 'propio'; campo: CampoAlcance; email: string };

export type ResultadoAlcance =
    | { ok: true; rol: Rol; alcance: AlcanceInforme }
    | { ok: false; motivo: string };

type PermisosRol = Partial<Record<ColeccionPermiso, PermisoColeccion>>;

function canonizarEmail(valor: unknown): string {
    return typeof valor === 'string' ? valor.toLowerCase().trim() : '';
}

function esCampoAlcance(valor: unknown): valor is CampoAlcance {
    return valor === 'email_usuario' || valor === 'email_inversor';
}

export function resolverAlcance(
    rol: string | null | undefined,
    permisos: PermisosRol | null | undefined,
    emailActor: string | null | undefined
): ResultadoAlcance {
    if (!esRolValido(rol)) {
        return { ok: false, motivo: 'Tu rol no tiene acceso a los informes de créditos.' };
    }
    const rolValido = rol.toLowerCase() as Rol;
    const email = canonizarEmail(emailActor);
    if (!email) {
        return { ok: false, motivo: 'La sesión no tiene email verificado.' };
    }

    const puedeLeer =
        puede(permisos, 'creditos_informes', 'read') &&
        puede(permisos, 'creditos', 'read') &&
        puede(permisos, 'pagos_y_multas', 'read');
    if (!puedeLeer) {
        return { ok: false, motivo: 'No tienes permiso para generar informes de créditos.' };
    }

    const scopeCreditos = scopeDe(permisos, 'creditos');
    const scopePagos = scopeDe(permisos, 'pagos_y_multas');

    if (scopeCreditos === null && scopePagos === null) {
        return { ok: true, rol: rolValido, alcance: { tipo: 'global' } };
    }
    if (
        esCampoAlcance(scopeCreditos) &&
        scopePagos === scopeCreditos
    ) {
        return {
            ok: true,
            rol: rolValido,
            alcance: { tipo: 'propio', campo: scopeCreditos, email },
        };
    }
    return {
        ok: false,
        motivo: 'Tu rol tiene un alcance no soportado por este informe.',
    };
}

/** ¿El crédito cae en el alcance resuelto? (defensa en profundidad del filtro). */
export function creditoEnAlcance(
    alcance: AlcanceInforme,
    asignaciones: { email_usuario?: unknown; email_inversor?: unknown } | null | undefined
): boolean {
    if (alcance.tipo === 'global') return true;
    return canonizarEmail(asignaciones?.[alcance.campo]) === alcance.email;
}

// ==========================================
// Fuente de cada medida (C4) y campo de scope por colección (D7)
// ==========================================

type Permisos = Partial<Record<ColeccionPermiso, PermisoColeccion>>;

/** Colección de origen de cada medida: sin `read` no se ofrece ni se acepta. */
export const FUENTE_MEDIDA: Record<MedidaDashboard, ColeccionPermiso> = {
    contratos: 'creditos',
    exigible: 'creditos',
    saldo_mora: 'creditos',
    dias_cobrables: 'creditos',
    restante_semana: 'creditos',
    recaudo: 'pagos_y_multas',
    comision: 'pagos_y_multas',
    neto_empresa: 'pagos_y_multas',
    giros_inversor: 'pagos_inversores',
    remisiones: 'remisiones_dinero',
};

export function medidasPermitidas(permisos: Permisos | null | undefined): MedidaDashboard[] {
    return MEDIDAS_DASHBOARD.filter((medida) => puede(permisos, FUENTE_MEDIDA[medida], 'read'));
}

export function medidasNoPermitidas(
    permisos: Permisos | null | undefined,
    medidas: readonly MedidaDashboard[]
): MedidaDashboard[] {
    return medidas.filter((medida) => !puede(permisos, FUENTE_MEDIDA[medida], 'read'));
}

export type CampoScopeColeccion =
    | 'email_usuario'
    | 'email_inversor'
    | 'email_cobrador'
    | 'id_cliente';

/**
 * Campo de propiedad que acota una colección para el alcance propio.
 * `null` = sin restricción (alcance global).
 * Lanza si no hay mapeo seguro (fail-closed).
 */
export function campoScopeDe(
    coleccion: ColeccionPermiso,
    alcance: AlcanceInforme
): CampoScopeColeccion | null {
    if (alcance.tipo === 'global') return null;
    switch (coleccion) {
        case 'creditos':
        case 'pagos_y_multas':
            return alcance.campo;
        case 'pagos_inversores':
            if (alcance.campo === 'email_inversor') return 'email_inversor';
            break;
        case 'remisiones_dinero':
            // El documento usa email_cobrador, no email_usuario (D7).
            if (alcance.campo === 'email_usuario') return 'email_cobrador';
            break;
        case 'clientes_credito':
            // Solo por IDs de detalle ya acotados por créditos.
            return 'id_cliente';
        default:
            break;
    }
    throw new Error(
        `Sin mapeo de alcance para ${coleccion} con scope ${alcance.campo} (fail-closed).`
    );
}
