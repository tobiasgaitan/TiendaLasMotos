/**
 * BOT-SEC-DOCS-PRIV-PANEL-001 — Dependencias reales del gateway.
 *
 * Solo se importa desde el route handler del servidor. Usa Admin SDK
 * (ADC, sin claves nuevas): Firestore para rol/matriz/metadata/auditoría y
 * Cloud Storage para verificar el objeto privado. La entrega es streaming:
 * nunca se firma ni se persiste una URL.
 *
 * IAM mínimo (roles del panel: ticket hermano, aquí no se crean claves):
 * - Firestore: lectura/escritura de metadata y auditoría (`datastore.user`).
 * - Storage: `storage.objects.get` sobre el bucket de documentos.
 * - NO requiere `iam.serviceAccountTokenCreator`: no se firman URLs.
 */

import { Readable } from 'node:stream';
import { getAdminAuth, getDb, getFieldValue, getStorageAdmin } from '@/lib/firebase-admin';
import {
    COLECCION_AUDITORIA_DOCUMENTOS,
    COLECCION_DOCUMENTOS,
    COLECCION_MATRIZ_PERMISOS,
    normalizarBucket,
    normalizarMimeDocumento,
    rolDocumentosDesdeUsuario,
    type MatrizPermisosDocumentos,
    type UbicacionDocumento,
} from './contrato';
import type {
    ArchivoPrivado,
    DependenciasGatewayDocumentos,
    EntradaAuditoriaDocumento,
    TokenVerificado,
} from './gateway-core';

async function verificarTokenReal(idToken: string): Promise<TokenVerificado> {
    const decoded = await getAdminAuth().verifyIdToken(idToken);
    if (!decoded?.uid) throw new Error('Token sin uid.');
    return { uid: decoded.uid, email: decoded.email ?? null };
}

async function resolverRolReal(email: string): Promise<string> {
    const snap = await getDb()
        .collection('sys_admin_users')
        .where('email', '==', email)
        .limit(1)
        .get();
    if (snap.empty) return 'guest';
    return rolDocumentosDesdeUsuario(
        snap.docs[0].data() as Record<string, unknown>
    );
}

async function leerMatrizReal(
    rol: string
): Promise<MatrizPermisosDocumentos | null> {
    const snap = await getDb()
        .collection(COLECCION_MATRIZ_PERMISOS)
        .doc(rol)
        .get();
    return snap.exists
        ? (snap.data() as MatrizPermisosDocumentos)
        : null;
}

async function leerDocumentoReal(
    docId: string
): Promise<Record<string, unknown> | null> {
    const snap = await getDb()
        .collection(COLECCION_DOCUMENTOS)
        .doc(docId)
        .get();
    return snap.exists
        ? (snap.data() as Record<string, unknown>)
        : null;
}

async function verificarObjetoReal(
    ubicacion: UbicacionDocumento
): Promise<ArchivoPrivado | null> {
    const file = getStorageAdmin()
        .bucket(ubicacion.bucket)
        .file(ubicacion.objectKey);

    const [existe] = await file.exists();
    if (!existe) return null;

    const [metadata] = await file.getMetadata();
    const tamano = Number(metadata.size);
    const contentType = normalizarMimeDocumento(metadata.contentType);

    return {
        contentType,
        contentLength:
            Number.isFinite(tamano) && tamano >= 0 ? tamano : undefined,
        abrir: () =>
            Readable.toWeb(
                file.createReadStream()
            ) as unknown as ReadableStream<Uint8Array>,
    };
}

async function auditarReal(
    entrada: EntradaAuditoriaDocumento
): Promise<void> {
    // Append-only: add() con ID generado; nunca update/set/delete.
    await getDb()
        .collection(COLECCION_AUDITORIA_DOCUMENTOS)
        .add({
            ...entrada,
            timestamp: getFieldValue().serverTimestamp(),
        });
}

export function depsDocumentosReales(): DependenciasGatewayDocumentos {
    return {
        verificarToken: verificarTokenReal,
        resolverRol: resolverRolReal,
        leerMatriz: leerMatrizReal,
        leerDocumento: leerDocumentoReal,
        verificarObjeto: verificarObjetoReal,
        auditar: auditarReal,
        bucketPorDefecto: normalizarBucket(
            process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
        ),
    };
}
