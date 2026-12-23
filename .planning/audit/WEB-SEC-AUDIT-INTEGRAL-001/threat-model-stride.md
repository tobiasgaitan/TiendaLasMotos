# Threat Model STRIDE — WEB-SEC-AUDIT-INTEGRAL-001

**Sistema:** tiendalasmotos (Next.js 16 + Firebase) · **Base:** `origin/beta` @ `410b52c` (v8.9.25)
**Fecha:** 2026-12-22 · **Método:** STRIDE sobre DFD, con evidencia del código/reglas auditados.

## 1. Activos y actores

| Activo | Ubicación | Sensibilidad |
| --- | --- | --- |
| PII de prospectos y leads (nombre, celular, ingresos, monto, `reportado_datacredito`) | Firestore `prospectos`, `leads` | ALTA |
| Datos financieros de clientes (créditos, pagos, multas, remisiones) | `clientes_credito`, `creditos`, `pagos_y_multas`, `pagos_inversores`, `remisiones_dinero`, `historial_auditoria` | CRÍTICA |
| Documentos de identidad | Storage privado + `documentos` (gateway server-side) | CRÍTICA |
| Identidades y roles | `sys_admin_users`, `sys_permissions_matrix`, Firebase Auth | CRÍTICA |
| Parámetros financieros y de negocio | `financial_config/**`, `configuracion/**` | ALTA |
| Catálogo e inventario | `pagina/catalogo/items`, `inventario_repuestos` (21 257 docs) | MEDIA |
| Secretos de plataforma | GitHub Actions secrets, GCP service account, `CRON_SECRET_TOKEN`, `ADMIN_API_KEY`, bot key, OpenRouter key | CRÍTICA |
| Disponibilidad del sitio y costos de inferencia | Hosting + Cloud Run + APIs externas | MEDIA |

**Actores:** visitante anónimo; asesor autenticado; admin/superadmin; auditor; admin inactivo;
atacante externo; insider con acceso a repo/CI; procesos automatizados (CI/CD, cron, bots).

## 2. Diagrama de flujo de datos

```mermaid
flowchart LR
  subgraph Cliente
    B[Navegador / PWA]
  end
  subgraph "Firebase Hosting"
    CDN[CDN + cabeceras CSP/COOP/XFO]
  end
  subgraph "Cloud Run (SSR Next.js 16)"
    N[Next.js App Router<br/>Server Actions + API routes]
  end
  subgraph Firebase
    A[Firebase Auth]
    F[(Firestore)]
    S[(Storage)]
  end
  subgraph "Cloud Functions"
    CF[functions/src<br/>cron / bot / mailer]
  end
  X[APIs externas<br/>Auteco · OpenRouter visión]

  B -->|HTTPS| CDN --> N
  B -->|SDK cliente + cookie __session| A
  B -->|SDK cliente bajo firestore.rules| F
  N -->|Admin SDK (ignora reglas)| F
  N -->|Admin SDK| A
  N -->|Admin SDK| S
  CF --> F
  CF --> X
  N --> X
  GH[GitHub Actions] -->|deploy hosting + secrets| CDN
  GH -->|secrets build| N
```

**Flujos numerados:** F1 navegador→Hosting/SSR · F2 navegador→Auth · F3 navegador→Firestore
(reglas) · F4 Next.js→Firestore/Auth/Storage (Admin SDK) · F5 Next.js/Functions→APIs externas ·
F6 CI→Hosting/Cloud Run.

## 3. Trust boundaries

| # | Frontera | Qué cambia |
| --- | --- | --- |
| TB1 | Navegador ↔ Hosting/CDN | Entrada no confiable; CSP/cabeceras defienden el navegador. |
| TB2 | Navegador ↔ Firestore | El cliente es hostil; `firestore.rules` es la única barrera de datos. |
| TB3 | Next.js ↔ Admin SDK | Privilegio total: **ignora reglas**; la autorización debe estar en el código (guards). |
| TB4 | Servidor ↔ APIs externas | Salida a terceros; secretos y validación de respuestas. |
| TB5 | GitHub Actions ↔ GCP/secrets | Cadena de suministro: acciones pineadas a SHA. |
| TB6 | Panel admin ↔ sitio público | Mismo deploy; rutas y acciones mezcladas en un solo origen. |

## 4. Análisis STRIDE

### S — Spoofing (suplantación)

| # | Amenaza | Evidencia | Mitigación existente | Residual |
| --- | --- | --- | --- | --- |
| S1 | Invocar Server Actions con cualquier cookie `__session` presente | `saveProduct` (`src/app/actions.ts:137`), `updateProspectAction` (:407), `bulkImportProspectsAction` (:453) solo comprueban **presencia** de cookie | Ninguna verificación de firma en esas funciones | **ALTO** |
| S2 | Sesión robada/reutilizada | Cookie `__session` httpOnly/secure/lax (`actions/auth.ts`) | Session cookie oficial de Firebase (firma verificada solo donde se usa `verifySessionCookie`) | MEDIO |
| S3 | Endpoint de login/whitelist abusado | `verificarWhitelist` pre-auth con rate limit en memoria | Límite 5/60s no distribuido | MEDIO |
| S4 | Suplantar a Firebase/GCP en respuestas externas | Calls a APIs externas | TLS hacia dominios allowlisted en CSP | BAJO |

### T — Tampering (manipulación)

| # | Amenaza | Evidencia | Mitigación existente | Residual |
| --- | --- | --- | --- | --- |
| T1 | Cliente autenticado edita/borra catálogo | `firestore.rules:48` `allow write: if request.auth != null`; `EditProductModal.tsx` escribe desde cliente | Regla solo exige auth | **ALTO** |
| T2 | Escritura en `general_info`/`sedes` por cualquier autenticado | `firestore.rules:84-85` preceden a L86 | Ninguna | **ALTO** (OBS conocida) |
| T3 | Acción de normalización masiva sin autenticación | `normalizeInventory` (`src/app/actions/inventory-normalization.ts:16`) | Ninguna | **ALTO** |
| T4 | Manipulación de parámetros financieros | `saveFinancialParams` | Guard de rol §34.43/§34.44 | BAJO |
| T5 | Cadena de suministro: acción de GitHub comprometida | Workflows con `uses: ...@SHA` | SHA pinning completo | BAJO |
| T6 | Manipulación de la matriz de permisos | `sys_permissions_matrix` write false en reglas | Admin SDK desde actions con permisos | MEDIO |

### R — Repudiation (repudio)

| # | Amenaza | Evidencia | Mitigación existente | Residual |
| --- | --- | --- | --- | --- |
| R1 | Acción admin sin rastro de quién la hizo | Acciones Admin SDK sin `appendAuditoria` (p. ej. `saveProduct`, `updateProspectAction`, `normalizeInventory`) | `runAction` audita solo cuando se usa; ledger append-only en módulos de crédito/inventario | MEDIO |
| R2 | Borrado de evidencia por cliente | `historial_auditoria` y ledger de inventario: W false (`rules:117-122,162-167`) | Inmutabilidad en reglas + Admin SDK | BAJO |
| R3 | Logs de CI no retenidos | GitHub Actions default | Retención del proveedor | BAJO |

### I — Information Disclosure (divulgación)

| # | Amenaza | Evidencia | Mitigación existente | Residual |
| --- | --- | --- | --- | --- |
| I1 | Lectura de datos financieros de clientes por cualquier autenticado | `rules:117-122` `allow read: if request.auth != null` | Ninguna de scoping | **ALTO** (Ley 1266/1581) |
| I2 | Lectura de PII (usuarios, prospectos por doc, imported_tables) | `rules:70-71,80,83` | Auth requerida | MEDIO |
| I3 | Matriz de permisos pública | `rules:76` `allow read: if true` | Ninguna | MEDIO |
| I4 | Secreto histórico en git | `.env.production` (`CRON_SECRET_TOKEN`) en commit `c6e9c51b`, retirado en `464a8ae` | Fuera del árbol actual | **ALTO** hasta rotar |
| I5 | API key web pública | `firebase_config.json`, `.lighthouseci/*` | Es pública por diseño (restricción por dominio en GCP recomendada) | BAJO |
| I6 | Mensajes de error internos al cliente | Varias actions devuelven `error.message` | Parcial | MEDIO |
| I7 | XSS que exfiltre sesión/datos | `dangerouslySetInnerHTML` en 4 sitios; FlipCard sanitiza con DOMPurify, 3 JSON-LD estáticos | DOMPurify + allowlist; JSON-LD solo datos estáticos | BAJO-MEDIO |
| I8 | CSP con `unsafe-inline` | `firebase.json` (ambos targets) | Resto de la política es restrictiva (`object-src none`, `frame-ancestors none`) | MEDIO |

### D — Denial of Service

| # | Amenaza | Evidencia | Mitigación existente | Residual |
| --- | --- | --- | --- | --- |
| D1 | Abuso del formulario público `submitLead` | Sin rate limit visible en la action | Validación Zod | MEDIO |
| D2 | Abuso de acciones costosas (visión multimodal, scraping) | Llamadas a OpenRouter/Auteco | Auth + permisos en la mayoría; sin cuota global | MEDIO |
| D3 | Bulk import 500 docs por llamada | `bulkImportProspectsAction` | Límite 500 | MEDIO (con auth débil, ALTO) |
| D4 | Saturación por consultas Firestore con `get()` por documento en reglas | `esAdminActivo()` evalúa 1-3 `get()` | Documentado en OBS | BAJO-MEDIO |
| D5 | Costos de inferencia descontrolados | APIs externas | Límites de input en schemas | MEDIO |

### E — Elevation of Privilege (escalada)

| # | Amenaza | Evidencia | Mitigación existente | Residual |
| --- | --- | --- | --- | --- |
| E1 | Escalar rol mediante escritura en `sys_admin_users` | `rules:74` write false | Admin SDK desde `users/actions.ts` con `requirePermiso` | BAJO-MEDIO |
| E2 | Rol legacy `role` tolerado | `resolverRol` acepta `role` | Solo Admin SDK escribe perfiles | BAJO |
| E3 | Admin inactivo conserva lecturas | `rolActual()` no chequea `active` (`rules:11-15`) | `esAdminActivo()` sí para escrituras | MEDIO |
| E4 | Bypass del Admin SDK en acciones sin guard | Acciones de S1/T3 | Guards en módulos nuevos (`runAction`, `requirePermiso`) | **ALTO** |
| E5 | Escalada vía `finance config` desde cliente | `admin/config/page.tsx` escribe `financial_config` | Reglas exigen `esAdminActivo()` | MEDIO |

## 5. Resumen de residuales clave

1. **A1 (ALTO):** Server Actions con chequeo de cookie por presencia (`saveProduct`, `updateProspectAction`, `bulkImportProspectsAction`, `normalizeInventory`).
2. **A2 (ALTO):** Escrituras de cliente a catálogo y precedencia `configuracion/general_info|sedes`.
3. **A3 (ALTO):** Lecturas any-auth de datos financieros/PII; sin scoping por rol.
4. **A4 (ALTO):** Secreto histórico `CRON_SECRET_TOKEN` pendiente de rotación.
5. **A5 (MEDIO):** Sin DAST (ZAP pendiente), sin tests de reglas en CI, CSP `unsafe-inline`, sin `Referrer-Policy`/`Permissions-Policy`.

## 6. Mitigaciones propuestas (no implementadas)

| Ticket propuesto | Cierra |
| --- | --- |
| `WEB-SEC-SERVER-ACTION-GUARDS-001` (verifySessionCookie/requirePermiso en `saveProduct`, `updateProspectAction`, `bulkImportProspectsAction`, `normalizeInventory`) | S1, T3, E4 |
| `WEB-SEC-CONFIG-PRECEDENCE-001` (ya registrado) | T2 |
| `WEB-SEC-CATALOG-CLIENT-WRITE-001` | T1 |
| `WEB-SEC-RULES-READ-SCOPING-001` | I1, I2, I3 |
| `WEB-SEC-ROTATE-CRON-SECRET-001` + separación beta/prod | I4 |
| `WEB-SEC-RULES-TESTS-PORT-001` + gate CI | Sin regresión de reglas |
| `WEB-SEC-ZAP-DAST-001` | A5 |
| `WEB-SEC-CSP-NONCE-001` (evaluar `unsafe-inline` → nonce/hash) y añadir `Referrer-Policy`/`Permissions-Policy` | I8 |
