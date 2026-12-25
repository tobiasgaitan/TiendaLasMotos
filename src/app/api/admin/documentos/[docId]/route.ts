/**
 * BOT-SEC-DOCS-PRIV-PANEL-001 — Gateway HTTP de documentos privados.
 *
 * GET /api/admin/documentos/{docId}
 *   Authorization: Bearer <Firebase ID token>
 *
 * - 401 sin token o token inválido.
 * - 403 para roles distintos de admin/superadmin (asesor y auditor incluidos).
 * - 404 si el documento no existe o no tiene ubicación privada válida.
 * - 200 con streaming del objeto; sin URLs firmadas ni persistidas.
 * - 503 si la auditoría no pudo registrarse (fail-closed).
 */

import { NextResponse, type NextRequest } from 'next/server';
import { entregarDocumento } from '@/lib/documentos/gateway-core';
import { depsDocumentosReales } from '@/lib/documentos/gateway';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CABECERAS_SIN_CACHE = {
    'cache-control': 'no-store, max-age=0',
} as const;

function extensionDeMime(contentType: string): string {
    switch (contentType) {
        case 'image/jpeg':
            return 'jpg';
        case 'image/png':
            return 'png';
        case 'image/webp':
            return 'webp';
        case 'application/pdf':
            return 'pdf';
        default:
            return 'bin';
    }
}

function nombreSeguro(
    docId: string,
    tipoDocumento: string | null,
    contentType: string
): string {
    const base =
        (tipoDocumento ?? 'documento')
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, '-')
            .replace(/^-+|-+$/g, '') || 'documento';
    const id = docId.replace(/[^a-zA-Z0-9._-]+/g, '_');
    return `${base}-${id}.${extensionDeMime(contentType)}`;
}

export async function GET(
    request: NextRequest,
    context: { params: Promise<{ docId: string }> }
): Promise<Response> {
    const { docId } = await context.params;

    const resultado = await entregarDocumento(
        docId,
        request.headers.get('authorization'),
        depsDocumentosReales()
    );

    if (resultado.tipo === 'error') {
        return NextResponse.json(
            { error: resultado.mensaje },
            { status: resultado.status, headers: CABECERAS_SIN_CACHE }
        );
    }

    let stream: ReadableStream<Uint8Array>;
    try {
        stream = resultado.archivo.abrir();
    } catch {
        console.error('[documentos] apertura del stream falló:', {
            doc_id: resultado.docId,
        });
        return NextResponse.json(
            { error: 'No se pudo entregar el documento.' },
            { status: 500, headers: CABECERAS_SIN_CACHE }
        );
    }

    const headers = new Headers({
        ...CABECERAS_SIN_CACHE,
        'content-type': resultado.archivo.contentType,
        'x-content-type-options': 'nosniff',
        'content-disposition': `inline; filename="${nombreSeguro(
            resultado.docId,
            resultado.tipoDocumento,
            resultado.archivo.contentType
        )}"`,
    });

    if (resultado.archivo.contentLength !== undefined) {
        headers.set(
            'content-length',
            String(resultado.archivo.contentLength)
        );
    }

    return new Response(stream as unknown as BodyInit, {
        status: 200,
        headers,
    });
}
