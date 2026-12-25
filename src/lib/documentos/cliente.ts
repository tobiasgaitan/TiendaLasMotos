/**
 * BOT-SEC-DOCS-PRIV-PANEL-001 — Cliente del gateway privado de documentos.
 *
 * Pide el binario bajo demanda con el ID token de la sesión. Nunca construye
 * ni persiste URLs públicas: el servidor responde por streaming y aquí se
 * crea un object URL efímero para previsualizar/descargar.
 */

import { auth } from '@/lib/firebase';

export interface DocumentoPrivadoDescargado {
    blob: Blob;
    contentType: string;
}

export async function obtenerDocumentoPrivado(
    docId: string
): Promise<DocumentoPrivadoDescargado> {
    const usuario = auth.currentUser;
    if (!usuario) {
        throw new Error('Sesión no disponible. Inicia sesión de nuevo.');
    }

    const idToken = await usuario.getIdToken();
    const respuesta = await fetch(
        `/api/admin/documentos/${encodeURIComponent(docId)}`,
        {
            method: 'GET',
            headers: { Authorization: `Bearer ${idToken}` },
            cache: 'no-store',
            credentials: 'same-origin',
        }
    );

    if (!respuesta.ok) {
        if (respuesta.status === 401 || respuesta.status === 403) {
            throw new Error('No autorizado para ver este documento.');
        }
        if (respuesta.status === 404) {
            throw new Error('Documento no disponible.');
        }
        if (respuesta.status === 503) {
            throw new Error(
                'Acceso temporalmente denegado: auditoría no disponible.'
            );
        }
        throw new Error('No se pudo cargar el documento.');
    }

    return {
        blob: await respuesta.blob(),
        contentType:
            respuesta.headers.get('content-type') ??
            'application/octet-stream',
    };
}
