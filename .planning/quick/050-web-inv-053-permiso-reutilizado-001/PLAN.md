---
task: 050
name: WEB-INV-053-PERMISO-REUTILIZADO-001-COMPLEMENTO-001 — Ceremonia documental y UAT/smoke
description: Materializar PLAN.md/SUMMARY.md faltantes de WEB-INV-053-PERMISO-REUTILIZADO-001 y registrar la comprobación UAT/smoke de la revisión desplegada, sin reabrir cambio funcional.
---

# Quick Task 050 — WEB-INV-053-PERMISO-REUTILIZADO-001-COMPLEMENTO-001

## Objective

Materializar la ceremonia documental faltante de `WEB-INV-053-PERMISO-REUTILIZADO-001` y registrar la comprobación UAT/smoke de la revisión desplegada, sin reabrir el cambio funcional. Si el UAT queda bloqueado por acceso, registrarlo como `BLOCKED` exacto y no como `PASS`.

## Scope

### In

- Crear `.planning/quick/050-web-inv-053-permiso-reutilizado-001/PLAN.md` y `SUMMARY.md`.
- Añadir la fila de la tarea 050 en `Quick Tasks Completed` de `.planning/STATE.md`.
- Hacer UAT/smoke de roles sobre la revisión desplegada.
- Registrar el resultado del UAT en `SUMMARY.md` y como complemento en `STATE.md`/SSOT (`Documento_Maestro_Pagina.md`).
- Verificar que no quedó residuo del prospecto de prueba `573154625477`.

### Out

- Cambios de código funcional.
- Volver a ejecutar `scripts/seed-permissions-categorias.ts`.
- `firestore.rules`, lógica de negocio, C4, God Nodes.
- `LOW-2`, confirmaciones condicionales de producto, F5.5/main.
- Auditoría del prompt de Juan Pablo.
- Crear/activar usuarios o datos en Firestore.
- Deploy nuevo (la evidencia muestra que el cambio ya está desplegado).
- Borrar el prospecto de prueba: ya fue limpiado por Tobias.

## Hechos registrados

### Commits

| SHA | Tipo | Descripción |
|---|---|---|
| `e2f8a1b` | docs | Cierre `WEB-INV-053-PERMISO-REUTILIZADO-001` (separación semántica `categorias_repuestos`) |
| `cce3ef2` | fix + pin | Código + pin atómico corregido (`ssot.bytes`/`sha256` físicos); 12 archivos |
| `d0fe4dc` | docs | Cierre operativo: seed de matriz ejecutado y verificado |
| `d944ab5` | docs | Remedio pin SSOT §34.72 (`ssot.bytes`/`sha256` físicos) |

### PRs

| PR | Merge | Base | Head | Merged at |
|---|---|---|---|---|
| #123 | `4738f55` | `beta` | `fix/web-inv-053-pin-remedio-001` | `2026-12-29T03:18:10Z` |
| #124 | `65dc557` | `main` | `beta` | `2026-12-29T03:23:46Z` |

### Cambios ya desplegados

- `src/types/roles.ts`: `categorias_repuestos` en `COLECCIONES` y `DEFAULT_MATRIZ` (superadmin/admin CRUD; auditor read; resto sin entrada).
- 4 Server Actions de `inventario-categorias` migradas a `requirePermiso(me, 'categorias_repuestos', ...)`.
- `page.tsx` (4 `puedeAccion`) y `sidebar-visibility.ts` migrados a `categorias_repuestos`.
- `scripts/seed-permissions-categorias.ts`: merge aditivo/idempotente vía spread en memoria + `ref.update()`.
- Tests: `categories-repuestos.test.ts`, `actions.test.ts` (incluye C-A.2 auditor bloqueado), `roles.test.ts`.

### Gates locales registrados (ticket original)

- `npx tsc --noEmit` EXIT 0
- `npm run lint` EXIT 0
- `npm run test:ci` EXIT 0 (562 unit + 113 render)
- `npm run build` EXIT 0
- `git diff --check` EXIT 0
- `scripts/web_doc_sync.ts check` PASS
- `src/test/vitest/web-ledger-pin.test.ts` PASS

### Seed

- Comando: `GCLOUD_PROJECT=tiendalasmotos npx tsx scripts/seed-permissions-categorias.ts`
- Resultado: superadmin/admin CRUD, auditor read, asesor/cobrador/inversor/admin_creditos AUSENTE; 7 docs sin documentos nuevos.
- Nota: `tiendalasmotos-beta` no existe como proyecto GCP; beta y producción comparten Firestore `tiendalasmotos`. **No re-ejecutar.**

### Matriz viva verificada (`sys_permissions_matrix`, `categorias_repuestos`)

| Rol | Acciones |
|---|---|
| superadmin | `create`, `read`, `update`, `delete` |
| admin | `create`, `read`, `update`, `delete` |
| auditor | `read` |
| asesor | `null` / AUSENTE |
| cobrador | `null` / AUSENTE |
| inversor | `null` / AUSENTE |
| admin_creditos | `null` / AUSENTE |

### Deploy / bundle

- Beta: run `52439866457` success en `4738f55` (PR #123).
- Beta posterior: `52650844456` success en `51b061e`; `52652157515` success en `a35448a`.
- Prod: run `52440592712` success en `65dc557` (PR #124); `52639292473` success en `51b061e`.
- `cce3ef2` es ancestro de `origin/beta` (`a35448a`) y `origin/main` (`51b061e`).
- URLs: `https://tiendalasmotos-beta.web.app` y `https://tiendalasmotos.com`.
- Chunks de beta y producción contienen `categorias_repuestos` en `DEFAULT_MATRIZ` y en `MAPA_NODOS` (`inventario-categorias` → `categorias_repuestos`).
- URL sin sesión `/admin/inventario-categorias` → `307 /admin/login`.

### Cuentas para UAT y limpieza

- `sys_admin_users`: 3 admin activos, 1 asesor activo, 1 superadmin activo, 1 auditor INACTIVO. No hay auditor activo.
- Limpieza verificada: `prospectos/573154625477` y `prospectos/+573154625477` ya no existen. No repetir borrado.

## Task atómica (T1–T5)

- [x] T1: crear `PLAN.md` y `SUMMARY.md` con los hechos registrados.
- [x] T2: añadir fila 050 en `Quick Tasks Completed` de `.planning/STATE.md`.
- [x] T3: UAT/smoke de roles en revisión desplegada — smoke HTTP/bundle/matriz PASS; UAT autenticado 4/4 PASS en `WEB-INV-053-PERMISO-REUTILIZADO-001-UAT-001` (admin/superadmin CRUD; auditor/asesor bloqueados en servidor; cuenta `conexion@tiendalasmotos.com` restaurada a admin). Previamente `BLOCKED` por ausencia de sesión/credenciales y auditor activo; resuelto con cuenta UAT por etapas gestionadas por Tobias.
- [x] T4: registrar resultado UAT (4/4 PASS + evidencia literal) en `SUMMARY.md` y complemento en `STATE.md`/SSOT.
- [x] T5: commit documental local (quick/050 + STATE + SSOT + pin), sin push; `git diff --check` y `web_doc_sync check` PASS.

## Invariantes

Sin cambios de código funcional, sin re-ejecutar seed, sin crear/activar usuarios o datos en Firestore, sin deploy nuevo, sin tocar `firestore.rules`, lógica de negocio, C4, God Nodes, `LOW-2`, F5.5/main ni auditoría del prompt de Juan Pablo. No borrar el prospecto de prueba (ya limpiado).
