/**
 * Semilla ADITIVA de `creditos_informes` en sys_permissions_matrix.
 *
 * Uso:
 *   npx tsx scripts/seed-permissions-informes.ts            # dry-run (solo lectura)
 *   npx tsx scripts/seed-permissions-informes.ts --apply    # escribe el permiso faltante
 *
 * Reglas:
 * - Nunca sobrescribe permisos existentes: solo agrega `creditos_informes`
 *   cuando falta en un documento activo con `permisos` válido.
 * - No crea colecciones nuevas ni toca otras claves.
 * - Se niega a escribir contra el proyecto de producción sin --allow-prod.
 */

import { deleteApp, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { DEFAULT_MATRIZ, type Rol } from '../src/types/roles';

const ROLES_A_SEMBRAR: Rol[] = [
    'superadmin',
    'admin',
    'cobrador',
    'inversor',
    'auditor',
    'admin_creditos',
];

const aplicar = process.argv.includes('--apply');
const allowProd = process.argv.includes('--allow-prod');

const projectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    process.env.GCLOUD_PROJECT ||
    'tiendalasmotos-beta';

if (aplicar && projectId === 'tiendalasmotos' && !allowProd) {
    console.error('[seed] Proyecto de producción detectado. Usa --allow-prod solo con autorización.');
    process.exit(2);
}

if (getApps().length === 0) {
    initializeApp({ projectId });
}
const app = getApp();
const db = getFirestore(app);

async function sembrar(): Promise<void> {
    console.log(`[seed] Proyecto: ${projectId} · modo: ${aplicar ? 'APPLY' : 'DRY-RUN'}`);
    for (const rol of ROLES_A_SEMBRAR) {
        const ref = db.collection('sys_permissions_matrix').doc(rol);
        const snap = await ref.get();
        if (!snap.exists) {
            console.log(`[seed] ${rol}: documento inexistente; se omite (no se crea desde aquí).`);
            continue;
        }
        const data = snap.data();
        if (!data || data.activo === false) {
            console.log(`[seed] ${rol}: inactivo; se omite.`);
            continue;
        }
        if (!data.permisos || typeof data.permisos !== 'object') {
            console.log(`[seed] ${rol}: permisos inválidos; se omite para no sobrescribir.`);
            continue;
        }
        const permisos = data.permisos as Record<string, unknown>;
        if ('creditos_informes' in permisos) {
            console.log(`[seed] ${rol}: creditos_informes ya existe; sin cambios.`);
            continue;
        }
        const permiso = DEFAULT_MATRIZ[rol].creditos_informes;
        if (!permiso) {
            console.error(`[seed] ${rol}: DEFAULT_MATRIZ no define creditos_informes; se omite.`);
            continue;
        }
        if (!aplicar) {
            console.log(`[seed] ${rol}: agregaría creditos_informes=${JSON.stringify(permiso)} (dry-run).`);
            continue;
        }
        await ref.update({
            permisos: { ...permisos, creditos_informes: permiso },
            updated_at: FieldValue.serverTimestamp(),
        });
        console.log(`[seed] ${rol}: creditos_informes agregado.`);
    }
}

sembrar()
    .then(async () => {
        console.log('[seed] Completado.');
        await deleteApp(app);
    })
    .catch((error: unknown) => {
        console.error('[seed] Falló la semilla de permisos:', error);
        process.exit(1);
    });
