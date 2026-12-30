# Quick Task 050 — WEB-INV-053-PERMISO-REUTILIZADO-001-COMPLEMENTO-001 — Summary

**Fecha:** 2026-12-29
**Estado:** Ceremonia documental materializada. **UAT de roles: BLOCKED por acceso — ticket NO CERRADO end-to-end.**
**Alcance:** solo documentación (`quick/050`, `STATE.md`, SSOT y pin). Sin cambios de código funcional, sin seed, sin deploy nuevo.

## Qué se hizo

- Creados `.planning/quick/050-web-inv-053-permiso-reutilizado-001/PLAN.md` y `SUMMARY.md`.
- Fila 050 añadida en `Quick Tasks Completed` de `.planning/STATE.md`.
- Complemento UAT/smoke añadido en `.planning/STATE.md` y en SSOT (`Documento_Maestro_Pagina.md`, §34.74), con pin `.planning/web-doc-sync.pin.json` actualizado (`ssot.bytes`/`sha256` físicos + `last_addendum` §34.74).
- Smoke desplegado y matriz/cuentas/limpieza verificados read-only.
- UAT de roles **BLOCKED** por falta de sesión/credenciales de rol y ausencia de auditor activo; no se inventó PASS.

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

- `sys_admin_users` total 6: `{"activo":{"admin":3,"asesor":1,"superadmin":1},"inactivo":{"auditor":1}}`.
- No hay auditor activo.
- `prospectos/573154625477` y `prospectos/+573154625477`: `exists: false` (ya limpiados por Tobias; no se repitió borrado).

## UAT/smoke sobre revisión desplegada

**Resultado global del UAT de roles: BLOCKED.** El smoke sin sesión y las comprobaciones read-only sí se ejecutaron; el UAT autenticado por rol no.

| Rol | Acción / ruta | Esperado | Observado | Estado | Fecha | URL | Revisión / deploy | Evidencia |
|---|---|---|---|---|---|---|---|---|
| anónimo (smoke) | `GET /admin/inventario-categorias` | redirección a login | `HTTP 307` → `/admin/login?callbackUrl=%2Fadmin%2Finventario-categorias`; `/admin/login` `HTTP 200` | PASS (smoke) | 2026-12-29 | beta y prod | beta run `52652157515` (`a35448a`); prod run `52639292473` (`51b061e`) | salida curl literal |
| anónimo (bundle) | chunks JS desplegados | contener `categorias_repuestos` e `inventario-categorias` | beta `2ys3t359bq1s0.js` y prod `3hf6wagcyu-g9.js` contienen ambos strings | PASS (smoke) | 2026-12-29 | beta y prod | idem | inspección de chunks |
| n/a (read-only) | Firestore `sys_permissions_matrix` | superadmin/admin CRUD; auditor read; resto sin entrada | matriz observada coincide exactamente | PASS (lectura) | 2026-12-29 | Firestore `tiendalasmotos` | bundle desplegado | JSON arriba |
| n/a (read-only) | Firestore `sys_admin_users` / `prospectos` | auditor activo disponible; sin residuo de prueba | 1 auditor INACTIVO; 0 auditores activos; residuo `573154625477` y `+573154625477` ausente | evidencia de bloqueo / limpieza OK | 2026-12-29 | Firestore `tiendalasmotos` | n/a | salida read-only |
| superadmin | listar / crear / editar / eliminar categorías (Server Actions + `/admin/inventario-categorias`) | CRUD permitido | **No ejecutado**: sin sesión/credenciales de rol superadmin disponibles en el entorno del Builder | **BLOCKED** | 2026-12-29 | beta y prod | beta `52652157515` / prod `52639292473` | bloqueo de acceso; no se crean datos |
| admin | listar / crear / editar / eliminar categorías | CRUD permitido | **No ejecutado**: sin sesión/credenciales de rol admin disponibles | **BLOCKED** | 2026-12-29 | beta y prod | idem | bloqueo de acceso; no se crean datos |
| auditor | read permitido en matriz; crear/editar/eliminar debe devolver `success:false` con mensaje que contenga `administrador` y sin escrituras | read permitido; escritura bloqueada a nivel de Server Action | **No ejecutado en vivo**: no existe auditor activo (`sys_admin_users`: 1 auditor INACTIVO) y no hay sesión/credenciales; prohibido activar/crear usuarios | **BLOCKED** | 2026-12-29 | beta y prod | idem | bloqueo conocido: sin auditor activo ni sesión; no se usó sidebar como prueba |
| asesor (u otro sin entrada) | listar / crear / editar / eliminar categorías | rechazo en servidor | **No ejecutado**: sin sesión/credenciales de rol asesor disponibles | **BLOCKED** | 2026-12-29 | beta y prod | idem | bloqueo de acceso; matriz muestra `asesor: null` |

### Bloqueo exacto

- No hay sesión ni credenciales de rol disponibles en el entorno del Builder para superadmin, admin, auditor ni asesor.
- `sys_admin_users` solo tiene **1 auditor INACTIVO**; no hay auditor activo.
- Prohibido crear/activar usuarios o datos en Firestore para habilitar el UAT.
- Por tanto, no se ejecutaron acciones autenticadas de listar/crear/editar/eliminar ni se capturó en vivo la salida literal de rechazo de Server Action. El UAT de roles queda **BLOCKED** y el ticket **NO CERRADO end-to-end**; no se presenta como PASS.

## Verificación documental

- `npx tsx scripts/web_doc_sync.ts check` → PASS (D1 tri-header, D2 naming lock, D3 ledger arithmetic).
- `npx vitest run src/test/vitest/web-ledger-pin.test.ts` → PASS (pin SSOT `bytes`/`sha256` actualizado).
- `git diff --check` → EXIT 0.
- Commit documental local creado; sin push; sin cambios de código funcional ni seed.

## Invariantes

- Sin cambios de código funcional, `firestore.rules`, lógica de negocio, C4, God Nodes, `LOW-2`, F5.5/main ni auditoría del prompt de Juan Pablo.
- Sin re-ejecutar `scripts/seed-permissions-categorias.ts`; sin crear/activar usuarios; sin deploy nuevo; sin borrar el prospecto de prueba.
- `v8.9.50` sin bump.
