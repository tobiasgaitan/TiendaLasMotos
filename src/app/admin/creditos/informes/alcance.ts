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
