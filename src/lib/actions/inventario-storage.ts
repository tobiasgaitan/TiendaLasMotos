/**
 * WEB-INV-052 — Validación pura de URLs de imágenes de inventario.
 *
 * Se comparte entre Server Actions. No importa Firestore ni React. La foto del
 * asesor exige su prefijo; las imágenes de referencia del catálogo solo exigen
 * el prefijo `inventario_repuestos/`.
 */

import {
    FIREBASE_STORAGE_HOST,
    esStoragePathDeAsesor,
    extraerStoragePath,
} from './inventario-schemas';

export interface UrlImagenInventarioValidada {
    ok: boolean;
    storagePath: string | null;
}

export function validarUrlImagenInventario(
    value: string,
    prefijoAsesorEmail: string | null
): UrlImagenInventarioValidada {
    try {
        const url = new URL(value);
        if (url.protocol !== 'https:') {
            return { ok: false, storagePath: null };
        }
        if (url.host !== FIREBASE_STORAGE_HOST) {
            return { ok: false, storagePath: null };
        }
        if (url.username || url.password) {
            return { ok: false, storagePath: null };
        }
        const storagePath = extraerStoragePath(value);
        if (!storagePath) return { ok: false, storagePath: null };
        if (!storagePath.startsWith('inventario_repuestos/')) {
            return { ok: false, storagePath: null };
        }
        if (
            storagePath
                .split('/')
                .some((segmento) => segmento === '.' || segmento === '..')
        ) {
            return { ok: false, storagePath: null };
        }
        if (
            prefijoAsesorEmail !== null &&
            !esStoragePathDeAsesor(storagePath, prefijoAsesorEmail)
        ) {
            return { ok: false, storagePath: null };
        }
        return { ok: true, storagePath };
    } catch {
        return { ok: false, storagePath: null };
    }
}
