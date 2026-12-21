# 051-01 — P1: Export XLSX de conteos aprobados (Summary)

**Executed:** 2026-12-21
**Status:** Complete (local; UAT P1 runtime PASS)
**Ticket:** QWEN-WEB-20261222-001
**Commit:** `c722cdb`

## What Was Done

- `src/lib/inventario/export-aprobados-xlsx.ts`: helpers puros `COLUMNAS_D1_APROBADOS` (17 columnas congeladas), `formatearFechaBogota`, `estampaArchivoBogota`, `resolverNombreSede`, `normalizarConteoAprobado`, `aCeldasD1`; strings vacíos normalizados a `null`.
- `src/app/admin/inventario-aprobaciones/xlsx.ts`: módulo solo-servidor con `eval("require('exceljs')")`, hoja `Aprobados`, header estilizado, freeze pane y anchos. Nunca se importa desde `page.tsx`.
- `src/app/admin/inventario-aprobaciones/actions/exportarAprobadosXlsx.ts` (`'use server'`): Faraday Cage completo (`validarActor` → `requireActorInventario`/`verifyIdToken` → `requirePermiso('conteos_pendientes_repuestos','read')` → rol `admin`/`superadmin`), query propia `where('estado','==','aprobado').orderBy('creado_en','desc')` sin limit, sede desde `configuracion/general/sedes` campo `name` sin filtrar `isActive`, fallbacks `Sin sede`/`Sede no disponible` + `console.warn` forense, import dinámico `../xlsx`, respuesta `{ nombreArchivo, contenidoBase64, total }`.
- `AprobacionesClient.tsx`: botón `Descargar aprobados (.xlsx)` con `aria-label`, `aria-busy`, estado `Exportando…`, `disabled` durante la acción, descarga base64 → Blob → `URL.createObjectURL` + revoke y alerta inline `role="alert"`.
- Tests P1 añadidos a `src/test/vitest/actions.test.ts` (4 casos nuevos).

## Verification

| Check | Result |
|-------|--------|
| `npx tsc --noEmit` | EXIT 0 |
| `npm run lint` | EXIT 0 |
| `actions.test.ts` | 104/104 PASS |
| `npm run build` | EXIT 0; `grep exceljs` en `.next/static` = 0 |
| UAT P1 runtime (Chrome headless + `next start` local) | PASS |
| `grep -c '?\.'` en archivos nuevos | 0 |
| `git diff --check` | limpio |

## UAT P1 (2026-12-21)

- Evidencia write-once: `/Users/tobiasgaitangallego/opencode-evidence/qwen-web-20261222-001/p1-uat-20261221T193423Z/`.
- Página `/admin/inventario-aprobaciones` con sesión SUPERADMIN real (`tobiasgaitan@gmail.com`); botón presente, habilitado, `aria-busy=false`.
- Click real → Server Action POST `http://localhost:3000/admin/inventario-aprobaciones` con header `Next-Action`, HTTP 200.
- Descarga del navegador: `conteos-aprobados-20261221-143350.xlsx`, 7452 bytes, magic `PK`, SHA-256 `2d10447fcf45c4090cd73aa368fc900f3932952900ce7f7f536ab498ccf2a4ee`.
- ExcelJS: hoja `Aprobados`, 17 columnas, header D1 exacto (`headerMatch=true`), 1 fila (`f01eb5c8…`, aprobado, sede `Santa Marta`, fechas America/Bogota, precio nulo → celda vacía).
- LibreOffice: apertura y conversión a CSV EXIT 0.
- Consola: 0 errores; 0 excepciones; sin Service Worker registrado ni controlador (y `sw.js` ignora métodos no-GET).
- `FIRESTORE_WRITES=0`, `STORAGE_WRITES=0`, `DELETIONS=0`.
- Export físico previo read-only: `p1-export-20261221T190819Z/` (XLSX SHA-256 `d8dc352e…`, 17 columnas D1 match).

**Limitación:** no hubo push/deploy a beta en esta fase; la UAT se ejecutó contra el build local servido con `next start` y datos live del proyecto compartido en solo lectura. La UAT en beta queda pendiente tras la autorización.
