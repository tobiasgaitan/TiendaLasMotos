# Cobertura de reglas Firestore — WEB-SEC-AUDIT-INTEGRAL-001

**Base auditada:** `origin/beta` @ `410b52c` · `firestore.rules` 194 líneas · SHA-256 `b28d335bfb95829c39c9499eee271fabc627d7d89913eb02d9a4b3b76b5c2b2f`
**Fecha:** 2026-12-22

## 1. Estado de la suite de tests

| Elemento | Estado en `origin/beta` (v8.9.25) |
| --- | --- |
| `npm run test:rules` | **Ausente** (`npm error Missing script: "test:rules"`) |
| `vitest.rules.config.mts` | **Ausente** |
| `src/test/rules/` | **Ausente** |
| `@firebase/rules-unit-testing` | **Ausente** de `package.json` |
| Cobertura de reglas en CI | **0%** (los workflows no ejecutan reglas ni emulador) |

La única suite existe en la rama **no mergeada** `security/bot-sec-prospects-rules-impl-001` @ `0104ff4`
(`src/test/rules/prospectos.rules.test.ts`, 232 líneas, 32 tests) y su base de reglas
era un `firestore.rules` viejo de 167 líneas.

### Harness de referencia (desechable, fuera del repo)

Por mandato, la suite **no se porta a beta en este ticket**. Para medir cobertura real se
ejecutó en `/private/var/folders/…/opencode/rules-harness` (directorio temporal):

1. Export de `0104ff4` (`git archive`).
2. Copia de `firestore.rules` de beta (verificado SHA-256 `b28d335b…`, 194 líneas).
3. `npm ci --legacy-peer-deps` + `npm run test:rules` (emulador Firestore, Java 27).

**Resultado real: `Test Files 1 passed (1)`, `Tests 32 passed (32)`, EXIT 0.**
Es decir, la suite existente (prospectos + reglas vecinas) pasa contra las reglas vigentes de beta.

## 2. Matriz de cobertura (colección/ruta → regla → test → cobertura)

Leyenda: `R` = lectura, `W` = escritura. "Auth" = `request.auth != null`.
`esAdminActivo()` = perfil existe + `active == true` + rol `admin|superadmin` (L32-40).
`rolActual()` = solo `get(...).data.rol`, **sin** chequear `active` (L11-15).

| Ruta (match) | Líneas | Condición | Test existente | Cobertura | Riesgo / observación |
| --- | --- | --- | --- | --- | --- |
| `pagina/catalogo/items` | 48 | R: público · W: auth | No | 0% | **ALTO**: cualquier autenticado puede crear/editar/borrar catálogo (`EditProductModal` escribe desde cliente). |
| `leads` | 49-57 | create anónimo validado (`nombre`+`telefono` regex) · R/U/D: auth | No | 0% | MEDIO: lectura/edición/borrado de leads (PII) abiertos a cualquier autenticado; create anónimo solo valida forma. |
| `prospectos` | 63-69 | create false · get/list/delete admin activo · update solo `human_help_requested` | **Sí** (create, get, list, update, delete, fail-closed sin email, rol legacy) | **ALTA** | Residual: `get()` por documento con email en minúsculas campo a campo; sin test de list > 10 ya cubierto. |
| `sys_admin_users` | 70-75 | get auth · list auth + rol en `[admin,superadmin,auditor]` · write false | No | 0% | MEDIO: cualquier autenticado lee perfiles; **L73 usa `request.auth.token.email` sin `.lower()`** (inconsistente con `emailActual()`); PII/roles. |
| `sys_permissions_matrix` | 76 | R: público · W: false | No | 0% | BAJO/MEDIO: la matriz de permisos es legible sin autenticación. |
| `usuarios` | 80 | R: auth | No | 0% | MEDIO: PII de usuarios legible por cualquier autenticado. |
| `sedes`, `sucursales` | 81-82 | R: público | No | 0% | BAJO: datos operativos públicos. |
| `imported_tables` | 83 | R: auth | No | 0% | MEDIO: tablas importadas legibles por cualquier autenticado. |
| `configuracion/general/sedes/**` | 84 | R: público · **W: auth** | No | 0% | **ALTO**: `OBS-WEB-SEC-CONFIG-GENERAL-INFO-WRITE-AUTH-001` (precedencia sobre L86; permite write a asesor o admin inactivo). |
| `configuracion/general_info` | 85 | R: público · **W: auth** | No | 0% | **ALTO**: misma OBS; datos públicos + escritura de cualquier autenticado. |
| `configuracion/**` | 86 | R: auth · W: `esAdminActivo()` | No | 0% | MEDIO: `esAdminActivo()` hace 1-3 `get()` por evaluación (costo/latencia documentada en la OBS de precedencia). |
| `settings`, `config`, `panel`, `tables` | 87-90 | R: público/auth · W: false | No | 0% | BAJO. |
| `formularios/moto_ideal`, `formularios/**` | 93-94 | R: público / auth | No | 0% | BAJO. |
| `labels`, `etiquetas`, `ui_texts` | 96-99 | R: público | No | 0% | BAJO. |
| `traducciones` | 98 | R: auth | No | 0% | BAJO. |
| `financial_config/**` | 100 | R: auth · W: `esAdminActivo()` | No | 0% | **ALTO**: parámetros financieros legibles por cualquier autenticado; escritura Admin SDK cubierta por guard §34.43/§34.44 solo en `saveFinancialParams`. |
| `anomalias`, `sys_alerts` | 103-112 | R/create: auth · U/D: admin activo | No | 0% | MEDIO: cualquier autenticado puede crear alertas/anomalías (spam/ruido). |
| `clientes_credito`, `creditos`, `pagos_y_multas`, `pagos_inversores`, `remisiones_dinero`, `historial_auditoria` | 117-122 | R: auth · W: false | No | 0% | **ALTO (privacidad)**: datos financieros y PII de clientes legibles por cualquier autenticado; escrituras por Admin SDK con `requirePermiso`. |
| `conteos_pendientes_repuestos` | 126-134 | R: rol admin/auditor o dueño · W: false | No | 0% | MEDIO: `rolActual()` no exige `active`; `get()` por documento. |
| `inventario_repuestos` | 136-141 | R: roles con `rolActual()` · W: false | No | 0% | MEDIO: ídem; colección grande (21 257 docs). |
| `categorias_repuestos` | 145-150 | R: admin/auditor · W: false | No | 0% | MEDIO. |
| `fotos_inventario` | 152-160 | R: admin/auditor o dueño · W: false | No | 0% | MEDIO. |
| `historial_auditoria_inventario` | 162-167 | R: roles · W: false | No | 0% | MEDIO: ledger append-only, escrituras por Admin SDK. |
| `auditoria_matching_visual` | 171-176 | R: admin/superadmin · W: false | No | 0% | BAJO. |
| `documentos`, `auditoria_documentos` | 182-187 | R/W: false | **Sí** (vecinas intactas: admin activo denegado) | **MEDIA** | Sin hallazgos. |
| default deny `/{document=**}` | 190-192 | R/W: false | No (implícito en vecinas) | 0% | Cubre colecciones legacy de índices (`citas`, `posts`, `compradores`, `productos`, `products`, `records`, `entradas`, `eventos`, `inputs`, `listaProductos`, `clientes`) sin uso en código cliente: seguro, pero son índices muertos a limpiar. |

## 3. Brechas explícitas

1. **Cobertura automatizada ≈ 0** salvo `prospectos` y `documentos`: 2 de ~30 rutas con regla.
2. **Precedencia de reglas**: `configuracion/general_info` y `configuracion/general/sedes/**`
   (L84-85) permiten `write` a cualquier autenticado por ir antes de L86
   (`OBS-WEB-SEC-CONFIG-GENERAL-INFO-WRITE-AUTH-001`; ticket `WEB-SEC-CONFIG-PRECEDENCE-001`).
3. **Lecturas any-auth de PII/financiero** (`usuarios`, `imported_tables`, colecciones de crédito,
   `financial_config`, `anomalias`, `sys_alerts`, `sys_admin_users.get`): sin scoping por rol.
   Relevante para Ley 1581/2012 y 1266/2008 (ver `compliance-map.md`).
4. **`rolActual()` no verifica `active`**: un asesor/admin inactivo conserva las lecturas de
   inventario/contadores mientras su doc siga existiendo.
5. **Escritura de cliente en catálogo** (`pagina/catalogo/items`, L48) abierta a todo autenticado.
6. **Inconsistencia de email**: L73 sin `.lower()` frente a `emailActual()` (L7-9).
7. **Sin tests en CI**: el emulador (Java + firebase-tools) no está integrado en los workflows.

## 4. Propuesta de seguimiento (no implementada)

- **WEB-SEC-RULES-TESTS-PORT-001**: portar `vitest.rules.config.mts`, `src/test/rules/**` y
  `@firebase/rules-unit-testing` a beta; ampliar la matriz a las rutas de la tabla (prioridad:
  `configuracion` precedencia, `financial_config`, crédito, inventario, `sys_admin_users`);
  añadir gate `npm run test:rules` en CI.
- **WEB-SEC-CONFIG-PRECEDENCE-001** (ya existente): reordenar/estrechar L84-85.
- **WEB-SEC-CATALOG-CLIENT-WRITE-001**: migrar escrituras de catálogo a Server Actions con
  Admin SDK + auditoría.
- **WEB-SEC-RULES-READ-SCOPING-001**: scoping por rol/scope en lecturas de PII y datos financieros.
- **WEB-SEC-ROLE-ACTIVE-001**: hacer que `rolActual()` exija `active == true`.
