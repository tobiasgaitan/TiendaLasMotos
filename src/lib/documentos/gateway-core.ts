/**
 * BOT-SEC-DOCS-PRIV-PANEL-001 — Núcleo del gateway privado de documentos.
 *
 * Orden de seguridad (fail-closed):
 *  1. ID token de Firebase verificado.
 *  2. Rol resuelto desde `sys_admin_users` y contrastado con
 *     `sys_permissions_matrix` (solo admin/superadmin).
 *  3. Metadata leída de `documentos/{doc_id}` con Admin SDK.
 *  4. Objeto verificado (existencia/metadata) sin leer bytes.
 *  5. Asiento de auditoría append-only ANTES de abrir el stream.
 *     Si la auditoría falla, se deniega la entrega.
 *
 * Sin dependencias de SDK: las dependencias reales se inyectan desde
 * `gateway.ts` y los tests usan dobles en memoria.
 */

import {
    COLECCION_DOCUMENTOS,
    ROLES_ACCESO_DOCUMENTOS,
    esDocIdValido,
    evaluarAccesoDocumentos,
    extraerUbicacionDocumento,
    type MatrizPermisosDocumentos,
    type ResultadoEntregaDocumento,
    type UbicacionDocumento,
} from './contrato';

export interface TokenVerificado {
    uid: string;
    email?: string | null;
}

export interface EntradaAuditoriaDocumento {
    doc_id: string;
    prospecto_id: string | null;
    tipo: string | null;
    actor: string;
    actor_uid: string;
    rol: string;
    accion: 'read';
    resultado: ResultadoEntregaDocumento;
}

export interface ArchivoPrivado {
    contentType: string;
    contentLength?: number;
    /** Abre el stream real; nunca se invoca antes de auditar. */
    abrir: () => ReadableStream<Uint8Array>;
}

export interface DependenciasGatewayDocumentos {
    verificarToken: (idToken: string) => Promise<TokenVerificado>;
    resolverRol: (email: string) => Promise<string>;
    leerMatriz: (rol: string) => Promise<MatrizPermisosDocumentos | null>;
    leerDocumento: (
        docId: string
    ) => Promise<Record<string, unknown> | null>;
    verificarObjeto: (
        ubicacion: UbicacionDocumento
    ) => Promise<ArchivoPrivado | null>;
    auditar: (entrada: EntradaAuditoriaDocumento) => Promise<void>;
    bucketPorDefecto?: string | null;
}

export type ResultadoGatewayDocumentos =
    | {
          tipo: 'archivo';
          docId: string;
          tipoDocumento: string | null;
          archivo: ArchivoPrivado;
      }
    | { tipo: 'error'; status: number; mensaje: string };

function extraerBearer(authorization: string | null): string | null {
    if (!authorization) return null;
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
    const token = match?.[1]?.trim();
    return token ? token : null;
}

function emailCanonico(valor: unknown): string {
    return typeof valor === 'string' ? valor.toLowerCase().trim() : '';
}

function textoOMetadata(valor: unknown): string | null {
    return typeof valor === 'string' && valor.trim() ? valor.trim() : null;
}

async function auditarIntento(
    deps: DependenciasGatewayDocumentos,
    entrada: EntradaAuditoriaDocumento
): Promise<void> {
    try {
        await deps.auditar(entrada);
    } catch (error) {
        // En denegaciones la auditoría es best-effort: nunca convierte un
        // rechazo en entrega. En la entrega autorizada es obligatoria y se
        // maneja en el flujo principal.
        console.error('[documentos] auditoría de intento falló:', {
            doc_id: entrada.doc_id,
            resultado: entrada.resultado,
        });
    }
}

export async function entregarDocumento(
    docId: unknown,
    authorization: string | null,
    deps: DependenciasGatewayDocumentos
): Promise<ResultadoGatewayDocumentos> {
    if (!esDocIdValido(docId)) {
        return { tipo: 'error', status: 400, mensaje: 'Documento inválido.' };
    }

    const idToken = extraerBearer(authorization);
    if (!idToken) {
        return { tipo: 'error', status: 401, mensaje: 'No autorizado.' };
    }

    let actor: TokenVerificado;
    try {
        actor = await deps.verificarToken(idToken);
    } catch {
        return { tipo: 'error', status: 401, mensaje: 'No autorizado.' };
    }
    if (!actor?.uid) {
        return { tipo: 'error', status: 401, mensaje: 'No autorizado.' };
    }

    const email = emailCanonico(actor.email);
    if (!email) {
        return { tipo: 'error', status: 403, mensaje: 'Acceso denegado.' };
    }

    let rol = 'guest';
    try {
        rol = await deps.resolverRol(email);
    } catch {
        rol = 'guest';
    }

    const baseAuditoria = {
        doc_id: docId,
        prospecto_id: null as string | null,
        tipo: null as string | null,
        actor: email,
        actor_uid: actor.uid,
        accion: 'read' as const,
    };

    if (!(ROLES_ACCESO_DOCUMENTOS as readonly string[]).includes(rol)) {
        await auditarIntento(deps, {
            ...baseAuditoria,
            rol,
            resultado: 'denegado',
        });
        return { tipo: 'error', status: 403, mensaje: 'Acceso denegado.' };
    }

    let matriz: MatrizPermisosDocumentos | null = null;
    try {
        matriz = await deps.leerMatriz(rol);
    } catch {
        await auditarIntento(deps, {
            ...baseAuditoria,
            rol,
            resultado: 'denegado',
        });
        return { tipo: 'error', status: 403, mensaje: 'Acceso denegado.' };
    }

    if (!evaluarAccesoDocumentos(rol, matriz)) {
        await auditarIntento(deps, {
            ...baseAuditoria,
            rol,
            resultado: 'denegado',
        });
        return { tipo: 'error', status: 403, mensaje: 'Acceso denegado.' };
    }

    let metadata: Record<string, unknown> | null = null;
    try {
        metadata = await deps.leerDocumento(docId);
    } catch (error) {
        console.error('[documentos] lectura de metadata falló:', {
            doc_id: docId,
        });
        await auditarIntento(deps, {
            ...baseAuditoria,
            rol,
            resultado: 'error',
        });
        return {
            tipo: 'error',
            status: 500,
            mensaje: 'No se pudo leer el documento.',
        };
    }

    if (!metadata) {
        await auditarIntento(deps, {
            ...baseAuditoria,
            rol,
            resultado: 'no_encontrado',
        });
        return {
            tipo: 'error',
            status: 404,
            mensaje: 'Documento no encontrado.',
        };
    }

    const prospectoId = textoOMetadata(metadata.prospecto_id);
    const tipoDocumento = textoOMetadata(metadata.tipo);
    const auditoriaCompleta: Omit<EntradaAuditoriaDocumento, 'resultado'> = {
        ...baseAuditoria,
        prospecto_id: prospectoId,
        tipo: tipoDocumento,
        rol,
    };

    const ubicacion = extraerUbicacionDocumento(
        metadata,
        deps.bucketPorDefecto ?? null
    );
    if (!ubicacion) {
        await auditarIntento(deps, {
            ...auditoriaCompleta,
            resultado: 'error',
        });
        return {
            tipo: 'error',
            status: 404,
            mensaje: 'Documento no encontrado.',
        };
    }

    let archivo: ArchivoPrivado | null = null;
    try {
        archivo = await deps.verificarObjeto(ubicacion);
    } catch (error) {
        archivo = null;
    }
    if (!archivo) {
        await auditarIntento(deps, {
            ...auditoriaCompleta,
            resultado: 'no_encontrado',
        });
        return {
            tipo: 'error',
            status: 404,
            mensaje: 'Documento no encontrado.',
        };
    }

    // Fail-closed: el asiento debe existir antes de entregar un solo byte.
    try {
        await deps.auditar({
            ...auditoriaCompleta,
            resultado: 'entregado',
        });
    } catch {
        console.error('[documentos] auditoría de entrega falló; acceso denegado:', {
            doc_id: docId,
        });
        return {
            tipo: 'error',
            status: 503,
            mensaje: 'Acceso denegado: auditoría no disponible.',
        };
    }

    return { tipo: 'archivo', docId, tipoDocumento, archivo };
}

export { COLECCION_DOCUMENTOS };
