/**
 * BOT-SEC-DOCS-PRIV-PANEL-001 — Contrato puro del acceso privado a documentos.
 *
 * El bot guarda en `prospectos` una referencia OPACA (`doc_cedula_id` /
 * `doc_recibo_gas_id`) y la metadata del archivo en `documentos/{doc_id}`
 * (object_key, bucket, tipo, prospecto_id, content_type...). Nunca hay URLs
 * públicas en este flujo: el gateway resuelve el objeto privado en el servidor.
 *
 * Módulo sin SDK: usable por el gateway, la UI y los tests.
 */

import { resolverRol } from '@/lib/auth/resolve-rol';

export const COLECCION_DOCUMENTOS = 'documentos';
export const COLECCION_AUDITORIA_DOCUMENTOS = 'auditoria_documentos';
export const COLECCION_MATRIZ_PERMISOS = 'sys_permissions_matrix';

/** Prefijo canónico de los objetos privados escritos por el bot. */
export const PREFIJO_OBJETOS_DOCUMENTOS = 'documentos/';

/** Únicos roles con acceso al expediente. Asesor y auditor quedan fuera. */
export const ROLES_ACCESO_DOCUMENTOS = ['admin', 'superadmin'] as const;

export type ResultadoEntregaDocumento =
    | 'entregado'
    | 'denegado'
    | 'no_encontrado'
    | 'error';

export interface MatrizPermisosDocumentos {
    activo?: unknown;
    permisos?: unknown;
}

export interface UbicacionDocumento {
    bucket: string;
    objectKey: string;
}

/**
 * Campos tolerados para localizar el objeto. Todos son rutas/claves de
 * Storage, NUNCA URLs: `object_key` es el canónico del bot y el resto son
 * alias legados aceptados para no romper documentos ya registrados.
 */
const CAMPOS_RUTA = [
    'object_key',
    'storage_path',
    'path',
    'ruta',
    'gcs_path',
    'archivo_path',
    'blob_path',
] as const;

/** Firestore prohíbe `/` en IDs; además cortamos payloads absurdos. */
export function esDocIdValido(docId: unknown): docId is string {
    if (typeof docId !== 'string') return false;
    if (docId.length === 0 || docId.length > 128) return false;
    if (docId === '.' || docId === '..') return false;
    return !docId.includes('/') && !docId.includes('\0');
}

/** Nombre de bucket GCS válido (3-63 chars, minúsculas, dígitos, . _ -). */
export function normalizarBucket(valor: unknown): string | null {
    if (typeof valor !== 'string') return null;
    const bucket = valor.trim();
    if (!/^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/.test(bucket)) return null;
    return bucket;
}

/**
 * Extrae `{ bucket, objectKey }` de la metadata de `documentos/{doc_id}`.
 *
 * - Tolera `object_key` y alias de ruta.
 * - Acepta `gs://bucket/key` (sin conservar el esquema).
 * - Ignora cualquier valor con esquema URL (http/https): este flujo no usa URLs.
 * - Exige el prefijo `documentos/` y rechaza segmentos vacíos, `.` o `..`.
 * - `bucket` sale de la metadata o del bucket por defecto configurado.
 */
export function extraerUbicacionDocumento(
    metadata: Record<string, unknown> | null | undefined,
    bucketPorDefecto: string | null = null
): UbicacionDocumento | null {
    if (!metadata || typeof metadata !== 'object') return null;

    const bucketMetadata = normalizarBucket(metadata.bucket);
    const bucketFallback = normalizarBucket(bucketPorDefecto);

    for (const campo of CAMPOS_RUTA) {
        const valor = metadata[campo];
        if (typeof valor !== 'string') continue;

        let bruto = valor.trim();
        if (!bruto) continue;

        let bucket = bucketMetadata ?? bucketFallback;

        if (bruto.startsWith('gs://')) {
            const sinEsquema = bruto.slice('gs://'.length);
            const corte = sinEsquema.indexOf('/');
            if (corte <= 0) continue;
            bucket = normalizarBucket(sinEsquema.slice(0, corte));
            bruto = sinEsquema.slice(corte + 1);
        }

        // Cualquier otro esquema (http, https, file...) se descarta sin leerlo.
        if (/^[a-z][a-z0-9+.-]*:\/\//i.test(bruto)) continue;

        const objectKey = bruto.replace(/^\/+/, '');
        if (!objectKey.startsWith(PREFIJO_OBJETOS_DOCUMENTOS)) continue;

        const segmentos = objectKey.split('/');
        if (segmentos.some((s) => s === '' || s === '.' || s === '..')) continue;

        if (!bucket) continue;
        return { bucket, objectKey };
    }

    return null;
}

/**
 * Rol efectivo de un usuario del panel para este gateway.
 * La baja lógica (`active: false` / `activo: false`) degrada a `guest`
 * aunque el documento conserve `rol: admin`.
 */
export function rolDocumentosDesdeUsuario(
    doc: Record<string, unknown> | null | undefined
): string {
    if (!doc) return 'guest';
    if (doc.active === false || doc.activo === false) return 'guest';
    return resolverRol(doc);
}

/**
 * Autorización del gateway: rol admin/superadmin y, si la matriz define una
 * entrada explícita para `documentos`, esta debe conceder `read`. La matriz
 * solo puede restringir el acceso, nunca ampliarlo a otros roles.
 */
export function evaluarAccesoDocumentos(
    rol: unknown,
    matriz: MatrizPermisosDocumentos | null | undefined
): boolean {
    const rolCanon = typeof rol === 'string' ? rol.toLowerCase().trim() : '';
    if (
        !(ROLES_ACCESO_DOCUMENTOS as readonly string[]).includes(rolCanon)
    ) {
        return false;
    }

    if (!matriz) return true;
    if (matriz.activo === false) return false;
    if (!matriz.permisos || typeof matriz.permisos !== 'object') return true;

    const permisos = matriz.permisos as Record<string, unknown>;
    if (!Object.prototype.hasOwnProperty.call(permisos, 'documentos')) {
        return true;
    }

    const entrada = permisos.documentos;
    if (!entrada || typeof entrada !== 'object') return false;
    const acciones = (entrada as { acciones?: unknown }).acciones;
    return Array.isArray(acciones) && acciones.includes('read');
}

/** MIME seguro para la respuesta; cualquier otro valor cae a binario. */
export function normalizarMimeDocumento(valor: unknown): string {
    if (typeof valor !== 'string') return 'application/octet-stream';
    const mime = valor.split(';')[0].trim().toLowerCase();
    const permitidos = [
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/pdf',
    ];
    return permitidos.includes(mime) ? mime : 'application/octet-stream';
}
