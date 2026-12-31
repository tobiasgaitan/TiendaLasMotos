# Quick Task 050 — WEB-INV-053-PERMISO-REUTILIZADO-001-COMPLEMENTO-001 — Summary

**Fecha:** 2026-12-29
**Estado:** **CERRADO documentalmente** — smoke + matriz viva read-only PASS; **UAT autenticado de roles 4/4 PASS** (`WEB-INV-053-PERMISO-REUTILIZADO-001-UAT-001`); cuenta UAT restaurada a `admin`.
**Alcance:** solo documentación (`quick/050`, `STATE.md`, SSOT y pin). Sin cambios de código funcional, sin seed, sin deploy nuevo.

## Qué se hizo

- Creados `.planning/quick/050-web-inv-053-permiso-reutilizado-001/PLAN.md` y `SUMMARY.md`.
- Fila 050 añadida en `Quick Tasks Completed` de `.planning/STATE.md`.
- Complemento UAT/smoke en `.planning/STATE.md` y SSOT (`Documento_Maestro_Pagina.md`, §34.74 y §34.74.1), con pin `.planning/web-doc-sync.pin.json` actualizado (`ssot.bytes`/`sha256` físicos + `last_addendum`).
- Smoke desplegado y matriz/cuentas/limpieza verificados read-only.
- UAT autenticado de roles con la cuenta `conexion@tiendalasmotos.com`, cambiando su rol por etapas administradas por Tobias (el Builder no modificó `sys_admin_users` ni roles).
- **Bloqueo previo resuelto:** `WEB-INV-053-PERMISO-REUTILIZADO-001-COMPLEMENTO-001` había registrado UAT `BLOCKED` por falta de sesión/credenciales y auditor activo; el ticket `UAT-001` aportó credenciales y cuenta activa por etapas, y las 4 etapas se ejecutaron con PASS.

## Hechos registrados

### Commits

| SHA | Tipo | Descripción |
|---|---|---|
| `e2f8a1b` | docs | Cierre `WEB-INV-053-PERMISO-REUTILIZADO-001` (separación semántica `categorias_repuestos`) |
| `cce3ef2` | fix + pin | Código + pin atómico corregido (`ssot.bytes`/`sha256` físicos); 12 archivos |
| `d0fe4dc` | docs | Cierre operativo: seed de matriz ejecutado y verificado |
| `d944ab5` | docs | Remedio pin SSOT §34.72 (`ssot.bytes`/`sha256` físicos) |

### PRs

- PR #123 — merge `4738f55`, base `beta`, head `fix/web-inv-053-pin-remedio-001`, merged at `2026-12-29T03:18:10Z`.
- PR #124 — merge `65dc557`, base `main`, head `beta`, merged at `2026-12-29T03:23:46Z`.

### Cambios funcionales ya desplegados (no reabiertos)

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
- Nota: `tiendalasmotos-beta` no existe como proyecto GCP; beta y producción comparten Firestore `tiendalasmotos`. **No re-ejecutado.**

### Matriz viva verificada (read-only, `sys_permissions_matrix` → `categorias_repuestos`)

```json
{
  "admin": ["create", "read", "update", "delete"],
  "admin_creditos": null,
  "asesor": null,
  "auditor": ["read"],
  "cobrador": null,
  "inversor": null,
  "superadmin": ["create", "read", "update", "delete"]
}
```

### Deploy verificado

| Entorno | Run | Head SHA | Resultado |
|---|---|---|---|
| Beta | `52652157515` | `a35448a` | success (`Deploy to Firebase Hosting (BETA)`) |
| Prod | `52639292473` | `51b061e` | success (`Deploy to Firebase Hosting`) |

- Beta histórica: `52439866457` success en `4738f55` (PR #123); `52650844456` success en `51b061e`.
- Prod histórica: `52440592712` success en `65dc557` (PR #124).
- `cce3ef2` es ancestro de `origin/beta` (`a35448a`) y `origin/main` (`51b061e`).
- URLs: `https://tiendalasmotos-beta.web.app` y `https://tiendalasmotos.com`.
- Chunks desplegados contienen `categorias_repuestos` e `inventario-categorias`: beta `/_next/static/chunks/2ys3t359bq1s0.js`; prod `/_next/static/chunks/3hf6wagcyu-g9.js`.

### Cuentas y limpieza verificadas (read-only)

- `sys_admin_users` total 6: `{"activo":{"admin":3,"asesor":1,"superadmin":1},"inactivo":{"auditor":1}}` (estado previo al UAT).
- `prospectos/573154625477` y `prospectos/+573154625477`: `exists: false` (ya limpiados por Tobias; no se repitió borrado).

## Smoke desplegado sin sesión

| Caso | Esperado | Observado | Estado |
|---|---|---|---|
| `GET /admin/inventario-categorias` beta | redirección a login | `HTTP 307` → `/admin/login?callbackUrl=%2Fadmin%2Finventario-categorias`; `/admin/login` `HTTP 200` | PASS |
| `GET /admin/inventario-categorias` prod | redirección a login | `HTTP 307` → `/admin/login?callbackUrl=%2Fadmin%2Finventario-categorias`; `/admin/login` `HTTP 200` | PASS |
| Bundle beta `2ys3t359bq1s0.js` y prod `3hf6wagcyu-g9.js` | contener `categorias_repuestos` e `inventario-categorias` | ambos strings presentes | PASS |
| Matriz viva `sys_permissions_matrix` | superadmin/admin CRUD; auditor read; resto sin entrada | JSON arriba coincide | PASS (lectura) |
| Limpieza de prospecto de prueba | sin residuo | `prospectos/573154625477` y `+573154625477` ausentes | PASS (lectura) |

## UAT autenticado de roles — `WEB-INV-053-PERMISO-REUTILIZADO-001-UAT-001`

**Cuenta:** `conexion@tiendalasmotos.com` · **Gestión de rol:** Tobias (superadmin) desde `/admin/users`; el Builder no modificó `sys_admin_users` ni roles.
**URL:** `https://tiendalasmotos-beta.web.app` · **Revisión/deploy:** beta `a35448a` / run `52652157515` success.
**Método de rechazo:** DevTools/Network equivalente vía Playwright: POST `Next-Action` a `/admin/inventario-categorias` con cookie de sesión y `idToken` auditor/asesor reales; se capturó la respuesta literal de cada Server Action y se verificó el hash de `categorias_repuestos` antes/después.

### Etapa 1 — admin (CRUD permitido) — PASS

**Fecha/hora:** 2026-12-30 02:35:51–02:36:07 UTC (2026-12-29 21:35–21:36 local).

| Acción / ruta | Esperado | Observado |
|---|---|---|
| Login `/admin/login` | Login exitoso, rol ADMIN | Redirigió a `/admin/simulador?defaultLanding=1`; `ADMIN` visible |
| Abrir `/admin/inventario-categorias` (listar) | Lista categorías + botón Nueva Categoría | 16 filas; `Nueva Categoría` visible; `listarCategoriasRepuestos` → `success:true` con `categorias` |
| Crear `UAT-050-1798598151665` | Creada y visible | Fila: `950 · UAT-050-1798598151665 · Categoria temporal UAT 050 · Activa` |
| Editar descripción/orden/activo=false | Persistido: orden 951, descripción editada, Archivada | Fila: `951 · UAT-050-1798598151665 · Categoria UAT 050 editada · Archivada` |
| Editar activo=true | Vuelve a Activa | Fila: `951 · UAT-050-1798598151665 · Categoria UAT 050 editada · Activa` |
| Eliminar con UI | Desaparece de la lista | 0 filas con `UAT-050-1798598151665`; Firestore 16 docs, UAT-050 restantes `[]` |

### Etapa 2 — superadmin (CRUD permitido) — PASS

**Fecha/hora:** 2026-12-30 02:37:58–02:38:12 UTC (2026-12-29 21:37–21:38 local).

| Acción / ruta | Esperado | Observado |
|---|---|---|
| Login tras cambio de rol (contexto nuevo) | Rol SUPERADMIN | `SUPERADMIN` visible; `ADMIN`-only=false |
| Listar `/admin/inventario-categorias` | Lista + botón Nueva Categoría | 16 filas; `Nueva Categoría` visible |
| Crear `UAT-050-SUPER-1798598278999` | Creada y visible | Fila: `960 · UAT-050-SUPER-1798598278999 · Categoria temporal UAT 050 superadmin · Activa`; literal Server Action: `1:{"success":true,"id":"UAT_050_SUPER_1798598278999","idempotente":false}` |
| Editar descripción/orden/activo=false | Orden 961, descripción editada, Archivada | Fila: `961 · UAT-050-SUPER-1798598278999 · Categoria UAT 050 superadmin editada · Archivada` |
| Editar activo=true | Vuelve a Activa | Fila `Activa` con orden 961 |
| Eliminar con UI | Desaparece de la lista | 0 filas; Firestore 16 docs, UAT-050 restantes `[]` |

### Etapa 3 — auditor (read en matriz; Server Actions bloqueadas) — PASS

**Fecha/hora:** 2026-12-30 02:41:49–02:42:01 UTC (2026-12-29 21:41–21:42 local).

- Matriz viva: `sys_permissions_matrix/auditor.categorias_repuestos = {"acciones":["read"]}`.
- `/admin/inventario-categorias`: **Acceso denegado** — `Solo administradores con permiso de inventario pueden gestionar las categorías.`; `tabla=0`.
- Literales de Server Actions con actor auditor (idToken real + cookie `__session`):

| Action | Literal observado |
|---|---|
| `listarCategoriasRepuestos` | `1:{"success":false,"message":"Solo un administrador puede consultar categorías.","categorias":[]}` |
| `crearCategoriaRepuesto` | `1:{"success":false,"message":"Error al crear la categoría: No autorizado: permiso insuficiente."}` |
| `editarCategoriaRepuesto` | `1:{"success":false,"message":"Error al editar la categoría: No autorizado: permiso insuficiente."}` |
| `eliminarCategoriaRepuesto` | `1:{"success":false,"message":"Error al eliminar la categoría: No autorizado: permiso insuficiente."}` |

- **Sin escrituras:** `categorias_repuestos` antes y después: 16 docs, sha256 `ca7f08b8600b1b35…`, `unchanged=true`; sin `UAT_050_AUD`.
- **Observación de literal:** `listar` contiene `administrador` (hard-check admin/superadmin); `crear`/`editar`/`eliminar` son rechazadas antes por `requirePermiso` (matriz auditor solo `read`) con `No autorizado: permiso insuficiente.`. Ambas rutas devuelven `success:false` y cero escrituras; el hard-check admin/superadmin permanece en el código desplegado (test C-A.2 del ticket original).

### Etapa 4 — asesor (sin entrada en matriz; bloqueado en servidor) — PASS

**Fecha/hora:** 2026-12-30 02:43:16–02:43:29 UTC (2026-12-29 21:43 local).

- Matriz viva: `sys_permissions_matrix/asesor.categorias_repuestos = null`; cuenta `rol=asesor, activo=true`.
- Login → `/admin/inventario-asesor`; `ASESOR` visible.
- `/admin/inventario-categorias`: **Acceso denegado** (mismo mensaje); `tabla=0`.
- Literales de Server Actions con actor asesor (idToken real + cookie `__session`):

| Action | Literal observado |
|---|---|
| `listarCategoriasRepuestos` | `1:{"success":false,"message":"No se pudieron cargar las categorías.","categorias":[]}` |
| `crearCategoriaRepuesto` | `1:{"success":false,"message":"Error al crear la categoría: No autorizado: permiso insuficiente."}` |
| `editarCategoriaRepuesto` | `1:{"success":false,"message":"Error al editar la categoría: No autorizado: permiso insuficiente."}` |
| `eliminarCategoriaRepuesto` | `1:{"success":false,"message":"Error al eliminar la categoría: No autorizado: permiso insuficiente."}` |

- **Sin escrituras:** `categorias_repuestos` antes y después: 16 docs, sha256 `ca7f08b8600b1b35…`, `unchanged=true`; sin `UAT_050_AS`.

### Restauración de rol

- Verificado 2026-12-30 02:45:26 UTC (2026-12-29 21:45 local): Firestore `sys_admin_users` → `conexion@tiendalasmotos.com` `rol=admin`, `activo=true`; login UI muestra `ADMIN` y redirige a `/admin/simulador?defaultLanding=1`.
- `categorias_repuestos`: 16 docs, `UAT-050 restantes = []` (limpieza total de las categorías temporales creadas/eliminadas en etapas 1 y 2).

## Verificación documental

- `npx tsx scripts/web_doc_sync.ts check` → PASS (D1 tri-header, D2 naming lock, D3 ledger arithmetic).
- `npx vitest run src/test/vitest/web-ledger-pin.test.ts` → PASS (pin SSOT `bytes`/`sha256` actualizado).
- `git diff --check` → EXIT 0.
- Commit documental local creado; sin push; sin cambios de código funcional ni seed.

## Invariantes

- Sin cambios de código funcional, `firestore.rules`, lógica de negocio, C4, God Nodes, `LOW-2`, F5.5/main ni auditoría del prompt de Juan Pablo.
- Sin re-ejecutar `scripts/seed-permissions-categorias.ts`; sin crear/activar usuarios; sin deploy nuevo; sin borrar el prospecto de prueba; el Builder no cambió roles.
- `v8.9.50` sin bump.
