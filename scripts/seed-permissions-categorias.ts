/**
 * WEB-INV-053 — Semilla/merge aditivo de `categorias_repuestos` en
 * sys_permissions_matrix.
 *
 * Uso:
 *   npx tsx scripts/seed-permissions-categorias.ts
 *
 * Requiere credenciales de Firebase Admin (ADC o GOOGLE_APPLICATION_CREDENTIALS).
 *
 * Merge en memoria: lee el doc, copia `permisos` con spread y llama
 * `ref.update({ permisos })` (no `set` ni `FieldValue.arrayUnion`: `permisos`
 * es un mapa de objetos, no un arreglo). Idempotente: si la clave ya existe,
 * no escribe. No toca otras colecciones ni datos de negocio.
 */
import { deleteApp, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import {
    DEFAULT_MATRIZ,
    type ColeccionPermiso,
    type Rol,
} from '../src/types/roles';

const projectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    process.env.GCLOUD_PROJECT ||
    'tiendalasmotos-beta';

if (getApps().length === 0) {
    initializeApp({ projectId });
}
const app = getApp();

const db = getFirestore(app);

const NUEVAS_COLECCIONES: ColeccionPermiso[] = ['categorias_repuestos'];

const ROLES_A_SEMBRAR: Rol[] = ['superadmin', 'admin', 'auditor'];

async function seedPermisosCategorias(): Promise<void> {
    console.log(`[seed] Proyecto: ${projectId}`);
    console.log(`[seed] Roles: ${ROLES_A_SEMBRAR.join(', ')}`);

    for (const rol of ROLES_A_SEMBRAR) {
        const ref = db.collection('sys_permissions_matrix').doc(rol);
        const snap = await ref.get();

        if (!snap.exists) {
            await ref.set({
                rol,
                permisos: DEFAULT_MATRIZ[rol],
                activo: true,
                updated_at: FieldValue.serverTimestamp(),
            });
            console.log(`[seed] ${rol}: documento creado con DEFAULT_MATRIZ.`);
            continue;
        }

        const data = snap.data();
        if (!data) {
            console.error(`[seed] ${rol}: documento sin datos; se omite.`);
            continue;
        }

        if (data.activo === false) {
            console.log(`[seed] ${rol}: inactivo; no se modifica.`);
            continue;
        }

        if (!data.permisos || typeof data.permisos !== 'object') {
            console.error(`[seed] ${rol}: permisos inválidos; se omite para no sobrescribir.`);
            continue;
        }

        const permisosActuales = data.permisos as Record<string, unknown>;
        const permisosActualizados: Record<string, unknown> = { ...permisosActuales };
        let agregadas = 0;

        for (const coleccion of NUEVAS_COLECCIONES) {
            if (coleccion in permisosActualizados) continue;

            const permiso = DEFAULT_MATRIZ[rol][coleccion];
            if (!permiso) {
                console.error(
                    `[seed] ${rol}: DEFAULT_MATRIZ no define ${coleccion}; se omite.`
                );
                continue;
            }

            permisosActualizados[coleccion] = permiso;
            agregadas++;
        }

        if (agregadas === 0) {
            console.log(`[seed] ${rol}: sin cambios.`);
            continue;
        }

        await ref.update({
            permisos: permisosActualizados,
            updated_at: FieldValue.serverTimestamp(),
        });
        console.log(`[seed] ${rol}: ${agregadas} colección(es) agregada(s).`);
    }
}

seedPermisosCategorias()
    .then(async () => {
        console.log('[seed] Completado.');
        await deleteApp(app);
    })
    .catch((error: unknown) => {
        console.error('[seed] Falló la semilla de permisos:', error);
        process.exit(1);
    });
