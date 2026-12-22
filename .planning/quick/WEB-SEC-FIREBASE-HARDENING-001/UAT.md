# UAT.md — WEB-SEC-FIREBASE-HARDENING-001

**Ticket:** WEB-SEC-FIREBASE-HARDENING-001
**Certificación:** QWEN-WEB-20261222-SEC-001
**Fecha:** 2026-12-21
**Worktree:** `/Users/tobiasgaitangallego/TiendaLasMotos-websec-001` (rama `security/web-sec-firebase-hardening-001`, base `origin/beta` = `a5767a0d…`)

## Fase 0 — Aislamiento y línea base

| Check | Resultado |
| --- | --- |
| C8 `git ls-remote --heads origin` | `refs/heads/beta = a5767a0d77aba5d4200cea65e896e201d5869dc8`, `refs/heads/main = 12e5e30065ecd69e17126965cc0336d3cfcd7db9` |
| C1 `wc -l firestore.rules` en worktree | 194 |
| C1 SHA-256 | `b28d335bfb95829c39c9499eee271fabc627d7d89913eb02d9a4b3b76b5c2b2f` (coincide) |
| C1 `cmp` contra backup | Difieren (backup = 178 líneas, `c240f58e…`); no se desplegó el backup |
| C9 `git rm --cached .env.production` | Ejecutado; `git ls-files --error-unmatch` falla; archivo local sigue ignorado (`.gitignore:36`) |
| `git status --short` inicial | `D .env.production`, `M firestore.rules` (sin arrastrar cambios ajenos) |
| Baseline `npm run test:ci` | EXIT 0: smoke/utils + 473 unit + 86 render |
| Baseline lint / build | EXIT 0 / EXIT 0 |

## Fase 1 — firebase.json (headers en ambos targets)

- Ambos targets (`tiendalasmotos`, `beta`): `Cross-Origin-Opener-Policy: same-origin`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, CSP con `default-src 'self'` (allowlist del Anexo B) y `Cache-Control` preservado.
- `jq . firebase.json` OK; aserción automática de las 4 cabeceras en ambos targets y ausencia de `unsafe-none`: PASS.
- Deploy beta: `firebase deploy --only hosting:beta --project tiendalasmotos` (nunca `--only hosting`).
- Runtime:
  - `curl -I https://tiendalasmotos-beta.web.app` → HTTP 200 + COOP / X-Frame / X-Content-Type / CSP.
  - `curl -I https://tiendalasmotos-beta.web.app/admin/login` (SSR) → HTTP 200 + las 4 cabeceras.
- UAT navegador (Chrome headless real):
  - `/`, `/catalogo`, `/admin/login`, `/login`, `/presupuesto` → HTTP 200, sin errores de página.
  - Primera pasada: única violación CSP `https://www.google.com/images/cleardot.gif` (pixel 1x1 de Google Auth, no bloqueante) → `https://www.google.com` añadido a `img-src` + redeploy.
  - Segunda pasada: **0 violaciones CSP**, 0 errores de consola, 0 peticiones fallidas en las 5 rutas.
  - **Login Google: no UAT posible.** `loginWithGoogle` existe en `AuthContext` pero ningún componente de la UI lo invoca (no hay botón Google en beta). Fallback COOP `same-origin-allow-popups` reservado, sin aplicar.

## Fase 2 — Reglas Firestore (GATE)

- Predeploy emulador: **19/19 PASS** (`firebase emulators:exec --only firestore --project demo-tiendalasmotos` con `@firebase/rules-unit-testing`):
  - leads anónimo inválido → denegado; válido (`nombre`+`telefono` regex) → permitido; read anónimo → denegado.
  - asesor: update/delete denegado en `configuracion` wildcard, `financial_config`, `anomalias`, `sys_alerts`; create en anomalías/alertas permitido; read `configuracion` permitido.
  - admin y superadmin activos: escrituras permitidas; admin inactivo: denegado en wildcard.
  - `documentos`/`auditoria_documentos`: denegado a anónimo, asesor, admin y superadmin.
- **OBS-WEB-SEC-CONFIG-GENERAL-INFO-WRITE-AUTH-001:** `configuracion/general_info` (L85) y `configuracion/general/sedes/**` (L84) permiten `write` a cualquier autenticado (incluido asesor o admin inactivo) porque sus reglas específicas preceden a la endurecida `configuracion/{document=**}` (L86). No se corrige: `firestore.rules` sin ediciones por mandato. Requiere ticket propio.
- Contenido: el archivo validado incluye también reglas de `prospectos`/`sys_admin_users` (BOT-SEC-PROSPECTS-RULES-IMPL-001) y `documentos`/`auditoria_documentos` (BOT-SEC-DOCS-PRIV-PANEL-001); el deploy project-wide las aplicaría todas.
- **Deploy project-wide: EJECUTADO** el 2026-12-22 con **GO explícito del Director** (certificación QWEN-WEB-20261222-SEC-001). `firebase deploy --only firestore:rules --project tiendalasmotos`: reglas compiladas OK y release completada. Archivo desplegado = 194 líneas, SHA-256 `b28d335b…` (mismo validado, sin ediciones).
- UAT runtime contra reglas vivas (REST anónimo con la API key web pública):
  - anon read `leads` (list) → **403**
  - anon create lead sin `telefono` → **403**
  - anon create lead con `telefono: "abc"` → **403**
  - anon read/write `documentos` → **403 / 403**
  - anon read `auditoria_documentos` → **403**
  - anon write `configuracion` → **403**
  - anon read `financial_config` → **403**
  - Esto prueba comportamiento nuevo en vivo (antes un anónimo podía crear cualquier lead).
- **PENDIENTE: escenarios autenticados (asesor/admin/superadmin) con cuentas reales.** No se recibieron credenciales en el GO; no se crean usuarios ni datos de prueba en producción sin autorización. Escenarios 2 (lead válido permitido), 3 (asesor), 4 (admin/superadmin) y create permitido quedan cubiertos en emulador (19/19) y pendientes en runtime real.
- OBS-WEB-SEC-CONFIG-GENERAL-INFO-WRITE-AUTH-001 se resolverá en WEB-SEC-CONFIG-PRECEDENCE-001 (ticket separado indicado por el Director).

## Fase 3 — Pinning de workflows

- `actions/checkout@8ade135a41bc03ea155e62e844d188df1ea18608` (v4.1.0) y `actions/setup-node@60edb5dd545a775178f52524783378180af0d1f8` (v4.0.2) en beta y prod.
- `grep -E 'uses:.*@v[0-9]'` → vacío. YAML válido (`yq`).
- `yamllint`: mismos hallazgos preexistentes de `origin/beta`; conteo `line too long` idéntico antes/después (22 beta / 24 prod). Sin hallazgos nuevos (OBS-WEB-SEC-YAMLLINT-PREEXISTING-001).

## Fase 4 — XSS FlipCard

- Autopsia (solo lectura, `pagina/catalogo/items`): 59 docs, 35 con `garantia`, 0 con HTML real, 0 con saltos de línea, longitudes 7–47.
- `dompurify@3.5.2` dependencia directa (deduped con la transitiva de jspdf); sin `@types/dompurify`.
- `FlipCard.tsx`: `sanitizeGarantia()` con `ALLOWED_TAGS` mínimo (`b,strong,i,em,u,p,br,ul,ol,li,a`), `ALLOWED_ATTR: ['href','title']`, `ALLOW_DATA_ATTR: false`, `ALLOW_UNKNOWN_PROTOCOLS: false`; fallback a texto plano escapado en SSR.
- `src/test/vitest/render/FlipCard.xss.test.tsx`: 3/3 PASS (script/onerror/onclick/javascript: eliminados; negritas, listas y `<br>` preservados; texto plano intacto).
- `npm run test:render`: 89/89 PASS (baseline 86 + 3). ESLint focalizado: EXIT 0.

## Fase 5 — Rotación beta

- **BLOQUEADA (P2).** No existe clave de producción separada (hash idéntico `.env.local`/`.env.production`, un solo secreto GitHub repo-level, environment `beta` no consumido por el workflow, Cloud Run beta/prod sin `NEXT_PUBLIC_BOT_API_KEY` y con `ADMIN_API_KEY` idéntico).
- Precondiciones y verificación en `ROTATION.md` (cero valores secretos).

## Fase 6 — PSD y cierre

- PSD: bump anclado solo a la línea 2 → v8.9.23; addendum §34.42 al final; §1–§34.41 byte-idénticas.
- STATE.md y ROADMAP.md sincronizados a v8.9.23.
- Verificación final local: `npm run test:ci` EXIT 0 (473 unit + 89 render), `npm run lint` EXIT 0, `npm run build` EXIT 0.
- Gitleaks 8.30.1 (`--exclude-path` no existe en esta versión; equivalentes vía `[allowlist].paths` para `.next/`, `.firebase/`, `.serena/`, `node_modules/`): 5 hallazgos clasificados → 3 en `.env.local` (archivo local ignorado, fuera del árbol versionado), 1 en `firebase_config.json` (config web pública de Firebase, falso positivo), 1 en `scripts/lib/inv-ingesta-utils.ts:559` (literal `EAN13_COLISION_MAESTRA`, falso positivo). 0 secretos activos en el árbol versionado (OBS-WEB-SEC-GITLEAKS-EXCLUDE-PATH-FLAG-001).
- Commits atómicos en rama aislada y PR #91 mergeado a `beta` con merge normal (commit `c2b8a62`) por GO del Director. CI beta falló por el pin de snapshot (versión v8.9.23 vs pin v8.9.22); corregido en PR #92 (`fix/web-sec-001-pin-sync`, merge `7a89ff7`) actualizando solo `canonical_version`, `ssot` y `last_addendum` del pin. CI beta posterior: **success** (run 50976103022) con deploy beta.
- Headers reverificados tras el deploy de CI: HTTP 200 + COOP/X-Frame/X-Content-Type/CSP en `/` y `/admin/login` (SSR).

## Matriz de coherencia (ticket → evidencia)

| Requisito | Evidencia | Estado |
| --- | --- | --- |
| Headers hardened en ambos targets | `firebase.json` + `curl -I` beta estático/SSR | PASS |
| Deploy beta solo (`hosting:beta`) | Log de deploy + release complete | PASS |
| Reglas desplegadas + UAT runtime real | Deploy OK (GO Director); denegaciones anónimas verificadas en vivo; autenticados pendientes de cuentas | PARTIAL |
| XSS FlipCard mitigado | DOMPurify + test 3/3 + `test:render` 89/89 | PASS |
| Supply chain SHA completo | workflows + grep vacío | PASS |
| `.env.production` fuera del índice | `git ls-files` falla; ignorado | PASS |
| Secretos separados beta/prod + rotación | Evidencia de bloqueo en ROTATION.md | BLOCKED (P2 documentado) |
| PSD v8.9.23 + STATE/ROADMAP | Header v8.9.23 + §34.42 + pin sincronizado | PASS |
| Cero secretos activos en árbol versionado | gitleaks con exclusiones + clasificación | PASS |

**Coherencia del alcance ejecutado:** 7/7 checks con evidencia = **1.00**.
**Gates externos pendientes:** UAT runtime autenticado (cuentas asesor/admin/superadmin), separación de secretos y promoción beta→main con UAT del Director. El score final ≥ 0.95 se certifica al cerrar esos gates.
