# Auditoría integral de seguridad web — WEB-SEC-AUDIT-INTEGRAL-001

**Certificación:** QWEN-WEB-20261222-SEC-003 · **Prioridad:** HIGH · **Tipo:** AUDIT
**Worktree:** `../TiendaLasMotos-audit-integral-001` (rama `security/web-sec-audit-integral-001`)
**Base:** `origin/beta` @ `410b52c` (PSD v8.9.25, §34.44)

> Auditoría de solo lectura sobre el código: este ticket NO modifica `src/**`,
> `firestore.rules`, `storage.rules`, workflows ni manifests. Los fixes derivados
> van en tickets posteriores.

## Fase 0 — Línea base

| Elemento | Valor |
| --- | --- |
| Rama / base | `security/web-sec-audit-integral-001` desde `origin/beta` `410b52c` |
| `firestore.rules` | 194 líneas · SHA-256 `b28d335bfb95829c39c9499eee271fabc627d7d89913eb02d9a4b3b76b5c2b2f` |
| Node / npm | v22.23.5 / 10.9.9 |
| Semgrep | 1.190.0 |
| Trivy | 0.77.0 |
| gitleaks | 8.30.1 (sin soporte `--exclude-path`) |
| Firebase CLI | 15.1.0 |
| Java | openjdk 27.0.1.1 |
| OWASP ZAP | **NO instalado** (`which zap`/`zap.sh` vacío, sin `/Applications/ZAP.app`) |
| Gates de seguridad en CI | **Ausentes**: `deploy-beta.yml` / `deploy-prod.yml` no ejecutan Semgrep/Trivy/gitleaks |
| `npm run test:rules` en beta | **Ausente** (script, config, tests y `@firebase/rules-unit-testing` solo existen en la rama no mergeada `security/bot-sec-prospects-rules-impl-001` @ `0104ff4`) |

Workspace principal (`Antigravity-TiendaLasMotos`) y worktree anterior
(`TiendaLasMotos-savefinancial-001`) intactos: la auditoría corre en un worktree
nuevo.

## Fase 1 — SAST con Semgrep (reglas custom)

Reglas en `.semgrep/nextjs-firebase.yml` (5 reglas, `semgrep --validate` OK):
`server-action-missing-verify-id-token`,
`server-action-missing-require-permiso`,
`dangerously-set-inner-html-without-dompurify`,
`firestore-write-without-admin-sdk`,
`hardcoded-api-key`.

Comando:
`semgrep scan --config .semgrep/ --exclude node_modules --exclude .next --exclude .firebase --exclude .serena --exclude .lighthouseci --exclude .planning --json --output .planning/audit/WEB-SEC-AUDIT-INTEGRAL-001/semgrep-report.json`

Resultado: **270 archivos, 41 hallazgos** (`semgrep-report.json`).

| Regla | Hallazgos |
| --- | --- |
| server-action-missing-verify-id-token | 7 |
| server-action-missing-require-permiso | 8 |
| dangerously-set-inner-html-without-dompurify | 4 |
| firestore-write-without-admin-sdk | 22 |
| hardcoded-api-key | 0 |

### Triage

**Acciones de servidor sin verificación de identidad (regla 1) / sin requirePermiso (regla 2)**

| Ubicación | Función | Clasificación | Evidencia |
| --- | --- | --- | --- |
| `src/app/actions.ts:137` | `saveProduct` | **VULN HIGH** | Solo comprueba *presencia* de cookie `__session` (no `verifySessionCookie`) y usa Admin SDK para escribir catálogo. Cookie falsificable por presencia. |
| `src/app/actions.ts:407` | `updateProspectAction` | **VULN HIGH** | Igual: presencia de cookie + Admin SDK sobre PII de `prospectos`. |
| `src/app/actions.ts:453` | `bulkImportProspectsAction` | **VULN HIGH** | Igual: presencia de cookie + batch masivo sobre `prospectos` (hasta 500). |
| `src/app/actions/inventory-normalization.ts:16` | `normalizeInventory` | **VULN HIGH** | Sin ninguna autenticación; muta en lote `pagina/catalogo/items` vía Admin SDK. Invocada desde `admin/config/page.tsx` con import dinámico. |
| `src/app/actions.ts:40` | `submitLead` | Aceptado con nota (MEDIUM residual) | Endpoint público por diseño (formulario); Zod estricto + Admin SDK create. Recomendación: rate limit/captcha. |
| `src/app/actions/auth.ts:12` | `createSession` | Aceptado con nota (LOW) | `createSessionCookie(idToken)` valida el token en Admin SDK; falta rate limit. |
| `src/app/admin/users/whitelist-actions.ts:35` | `verificarWhitelist` | Aceptado con nota (LOW) | Pre-autenticación por diseño (verificación de whitelist); rate limit en memoria no distribuido. |
| `src/app/actions.ts:319` | `saveFinancialParams` | Revisado / aceptado | Guard equivalente documentado `requireAdminFinancieroActivo()` (verifySessionCookie + rol activo, fail-closed; §34.43/§34.44). No usa `requirePermiso` porque `financial_config` no está en la matriz. |

**XSS (`dangerouslySetInnerHTML`, regla 3)**

| Ubicación | Clasificación | Evidencia |
| --- | --- | --- |
| `src/components/FlipCard.tsx` | No vulnerable | Sanitiza vía `sanitizeGarantia()` → DOMPurify con allowlist; test `FlipCard.xss` 3/3. |
| `src/components/JsonLd.tsx` | Aceptado | `JSON.stringify(data)` de datos server-side estáticos; sin input de usuario. Recomendación: escapar `<` si alguna vez se alimenta de datos de usuario. |
| `src/app/financiacion/page.tsx` | Aceptado | JSON-LD estático (FAQ estructurada). |
| `src/app/blog/motos-credito-brilla-gas/page.tsx` | Aceptado | JSON-LD estático. |

**Escrituras Firestore desde cliente (regla 4, 22 hallazgos)**

| Ubicación | Nº | Clasificación | Evidencia |
| --- | --- | --- | --- |
| `scripts/web_doc_sync.ts` | 6 | Falso positivo | `runTransaction` es un helper local de escritura atómica de archivos, no Firestore. |
| `scripts/urgent_db_fix.ts` | 1 | Aceptado | Script operativo local con SDK cliente; no forma parte de la app desplegada. |
| `src/app/admin/config/page.tsx` | 3 | Revisar (MEDIUM) | Cliente escribe `financial_config/general/financieras`; reglas exigen `esAdminActivo()` (defensa en reglas), pero la UI no re-verifica rol. |
| `src/app/admin/general/page.tsx` | 1 | **OBS conocida** | `configuracion/general_info` write any-auth (`OBS-WEB-SEC-CONFIG-GENERAL-INFO-WRITE-AUTH-001`). |
| `src/app/admin/sedes/page.tsx` | 3 | **OBS conocida** | `configuracion/general/sedes/**` write any-auth (misma OBS). |
| `src/app/admin/novedades/page.tsx` | 2 | Aceptado con nota | `deleteDoc` sobre `anomalias`/`sys_alerts`; reglas exigen admin activo. |
| `src/app/admin/prospectos/page.tsx` | 2 | Aceptado con nota | `human_help_requested` y `deleteDoc`; reglas exigen admin activo. |
| `src/components/EditProductModal.tsx` | 3 | **VULN HIGH** | `pagina/catalogo/items` tiene `allow write: if request.auth != null`: cualquier autenticado puede crear/editar/borrar productos desde cliente. |
| `src/lib/actions/quotation.ts` | 1 | Revisar (MEDIUM) | `runTransaction` cliente sobre `configuracion/counters`; lógica de negocio en cliente, depende de reglas. |

### Observaciones de la ejecución

- `semgrep --validate`: 5 reglas válidas. La primera iteración de las reglas 1–2
  produjo FPs porque `pattern-not` evalúa contra el rango final del match; se
  reescribieron con negativos de función completa y se añadieron guards
  canónicos (`requireActorInventario`, `$AUTH.verifyIdToken`,
  `$AUTH.verifySessionCookie`). Los FPs corregidos quedan documentados aquí.
- Semgrep 1.190.0 (OSS) devuelve `extra.lines: "requires login"` en el JSON en
  lugar del snippet de código; las ubicaciones (`path`, `start`, `end`) y el
  código se verificaron manualmente con salida de texto.
- Aviso de parseo parcial preexistente en `src/app/maintenance/page.tsx`
  (syntax error en JSX, también reportado por graphify). No afecta a las reglas
  disparadas; se registra como OBS de calidad de código.

## Fase 2 — SCA con Trivy

Comando:
`trivy fs . --scanners vuln --severity HIGH,CRITICAL --format json --output .planning/audit/WEB-SEC-AUDIT-INTEGRAL-001/trivy-report.json`

Resultado (`trivy-report.json`, DB de vulnerabilidades descargada en la ejecución):

| Target | CRITICAL | HIGH | Total |
| --- | --- | --- | --- |
| `package-lock.json` (raíz) | 10 | 89 | 99 |
| `functions/package-lock.json` | 7 | 84 | 91 |
| **Total** | **17** | **173** | **190** |

Paquetes con más hallazgos: `node-forge` (24), `next` (19), `protobufjs`
(19), `websocket-driver` (18), `brace-expansion` (15), `axios` (13), `undici`
(10), `@grpc/grpc-js` (9), `minimatch` (9), `jspdf` (8).

Hallazgos CRITICAL destacados (no se aplica ningún fix en este ticket):

| Paquete | Versión | CVE/GHSA | Fix disponible |
| --- | --- | --- | --- |
| `next` | 16.1.1 | CVE-2026-75604, GHSA-2464-fhr4-w9xw, GHSA-2xp9-vwfh-vxw4, GHSA-673q-mjm6-r5xr | 15.5.24+/16.3.3+/16.4.1 |
| `jspdf` | 3.0.4 | CVE-2025-68428, CVE-2026-31938 | 4.0.0 / 4.2.1 (major) |
| `protobufjs` | 7.2.4 / 7.5.4 | CVE-2026-41242 | 7.5.5 / 8.0.1 / 6.11.6 (el `overrides` actual `^7.5.4` resolvió a 7.5.4, aún vulnerable) |
| `websocket-driver` | 0.7.4 | CVE-2026-140004, CVE-2026-54466 | 0.8.0 / 0.7.5 |
| `fast-xml-parser` | 4.5.3 | CVE-2026-25896 | 4.5.4 / 5.3.5 |
| `proxy-addr` | 2.0.7 (functions) | CVE-2026-90711 | 2.0.8 |

Dependencias abandonadas (>2 años sin mantenimiento): **ninguna directa**.
Última publicación consultada en npm: `exceljs` 2024-12-20 (≈2 años, vigilar),
`jspdf` 2026-03-17; el resto de directas publicó en 2026. No se ejecutó
`npm audit fix` ni se modificaron manifests/locks.

Recomendación: tickets de actualización por paquete (Next.js patch dentro de
16.x, jspdf major 4, bump de `overrides.protobufjs`, actualización de
`functions`), priorizando los CRITICAL de runtime servidor.

## Fase 3 — Secrets con gitleaks

gitleaks 8.30.1 no soporta `--exclude-path`; se usó una config **temporal fuera
del repo** (`[allowlist].paths`: `.next/`, `.firebase/`, `.serena/`,
`node_modules/`, `.lighthouseci/`, `.git/`, `.planning/audit/`). Todos los
escaneos con `--redact` (los valores nunca se imprimen).

| Pase | Comando | Hallazgos |
| --- | --- | --- |
| 1. Árbol de trabajo | `gitleaks detect --source . --no-git --redact --config <tmp>` | 2 |
| 2. Archivos versionados (export `git archive HEAD`) | `gitleaks detect --source <export> --no-git --redact` | 2 |
| 3. Histórico (839 commits) | `gitleaks detect --source . --redact --config <tmp>` | 5 |

Pases 1–2 (`gitleaks-report.json`): ambos son falsos positivos conocidos:
- `firebase_config.json:12` (regla `gcp-api-key`): API key **web pública** de
  Firebase, embebida por diseño en el cliente.
- `scripts/lib/inv-ingesta-utils.ts:559` (regla `generic-api-key`): literal
  `EAN13_COLISION_MAESTRA`, no es un secreto.

Pase 3 (histórico, redactado): además de los dos anteriores,
- `src/lib/firebase.ts:6` en commit `f7502ee5`: la misma API key web pública
  (falso positivo).
- **`.env.production:1` en commit `c6e9c51b`: SECRETO REAL HISTÓRICO.**
  Contenía `CRON_SECRET_TOKEN` (y `NEXT_PUBLIC_SCRAPING_FUNCTION_URL`). Se
  retiró del índice en `464a8ae` (`chore(secrets): untrack .env.production`),
  pero **permanece en el historial de git**: rotación de `CRON_SECRET_TOKEN`
  obligatoria (relacionado con `OBS-WEB-SEC-ENV-PROD-SHARED-BOT-KEY-001`,
  rotación beta bloqueada por falta de separación de secretos beta/prod).

Conclusión: **0 secretos activos en el árbol versionado actual**; 1 secreto
real histórico pendiente de rotación. No se creó `.gitleaks.toml` en el repo.



## Fase 4 — Cobertura de reglas Firestore

Detalle completo en `firestore-rules-coverage.md`. Resumen:

- `origin/beta` **no** tiene `npm run test:rules`, `vitest.rules.config.mts`,
  `src/test/rules/` ni `@firebase/rules-unit-testing`: cobertura automatizada en CI = 0%.
- Harness de referencia fuera del repo (`0104ff4` + `firestore.rules` de beta
  194 líneas `b28d335b…`): **32/32 tests PASS**, EXIT 0.
- Matriz de ~30 rutas de regla: solo `prospectos` y `documentos` tienen tests.
- Brechas: precedencia `configuracion/general_info|sedes` (OBS conocida),
  lecturas any-auth de PII/financiero, `rolActual()` sin `active`, escritura de
  cliente en catálogo, `sys_permissions_matrix` público.
- Propuesta: `WEB-SEC-RULES-TESTS-PORT-001` (portar suite + gate CI).

## Fase 5 — DAST con OWASP ZAP (pasivo + active scan acotado)

ZAP 2.17.1 instalado en `/Applications/ZAP.app` (CLI real:
`/Applications/ZAP.app/Contents/Java/zap.sh`; la ruta `Contents/Helpers/zap.sh` no existe).
Primero se ejecutó **spider tradicional + passive scan** vía API del daemon y luego,
con autorización del Director (Opción A), un **active scan acotado**. El
`zap-report.html` final es el reporte oficial de ZAP del active scan
(`core.htmlreport`), con sección de alcance. Se evitó `-quickurl`, que el CLI
define como "The URL to attack" (incluye active scan sin restricción de alcance).

Resultado pasivo sobre `https://tiendalasmotos-beta.web.app`:

| Riesgo | Alertas únicas | Instancias |
| --- | --- | --- |
| High | 0 | 0 |
| Medium | 3 | 18 |
| Low | 4 | 13 |
| Informational | 2 | 3 |

- Medium: `CSP: script-src unsafe-inline` (8), `CSP: style-src unsafe-inline` (8), `Content Security Policy (CSP) Header Not Set` (2: `/presupuesto`, `/robots.txt`).
- Low: `Server Leaks Information via "X-Powered-By"` (9), `Strict-Transport-Security Header Not Set` (2: `/presupuesto`, `/robots.txt`), `Application Error Disclosure` (`/presupuesto`), `Timestamp Disclosure - Unix` (chunk CSS).
- Informational: `Modern Web Application`, `Re-examine Cache-control Directives` (`/manifest.json`, `/sitemap.xml`).
- 32 URLs crawleadas (páginas: `/`, `/blog`, `/blog/motos-credito-brilla-gas`, `/financiacion`, `/presupuesto`, `/politica-de-privacidad`, `/sedes`, `robots.txt`, `sitemap.xml`, `manifest.json` + chunks estáticos).
- Limitación: spider tradicional (sin AJAX spider ni autenticación); las rutas tras login y las Server Actions no se ejercitaron.

### Active scan acotado (Opción A, autorizado por el Director)

- Contexto `audit-beta`: 10 URLs incluidas; excluidas `/api/**`, `/admin/**` (salvo `/admin/login` GET), `/auth/**`, `/login*`, `/_next/**` y favicon.
- Política `audit-safe` (base Default Policy, no Full Scan): SQLi (40018-40022, 40027) y XSS persistente (40014) deshabilitados; XSS reflejado (40012), DOM (40026) y header injection habilitados.
- Resultado: **330 peticiones · 0 High · 3 Medium · 4 Low · 2 Informational** (alertas únicas; 14/10/46 instancias).
- **53 mensajes registrados, todos GET, 0 POST**: no se invocaron Server Actions ni formularios (incluido el de leads).
- Comparación con el pasivo: mismo conjunto Medium/Low; sin XSS ni header injection explotables; solo informativas nuevas (`User Agent Fuzzer`, `Retrieved from Cache`).
- Observación: un `GET /admin` (sin slash) escapó al regex de exclusión; sin respuesta válida (HTTP/1.0 0), solo lectura, sin impacto. Usar `/admin($|/.*)` en futuras corridas.

## Fase 6 — Threat model STRIDE

`threat-model-stride.md`: activos/actores (PII, datos financieros, documentos de
identidad, identidades/roles, secretos), DFD Mermaid con 6 flujos y 6 trust
boundaries, tablas S/T/R/I/D/E con amenazas, mitigaciones existentes y
residuales. Destacados: S1 (cookie por presencia), T1/T2/T3, I1 (lecturas
any-auth de datos financieros), I4 (secreto histórico), E4.

## Fase 7 — Compliance regulatorio

`compliance-map.md`: inventario de datos personales, mapeo a Ley 1266/2008,
Ley 1581/2012 (+ Decreto 1377/2013, Ley 2157/2021) y Circular Básica
Jurídica SFC (aplicabilidad condicionada), 12 hallazgos C1-C12 con deber,
evidencia y recomendación. Declarado como insumo técnico, no asesoría legal.

## Fase 8 — Incident Response Plan

`incident-response-plan.md`: roles, matriz de severidad (Crítico <1h, Alto <4h,
Medio <24h, Bajo <72h), contención (revocar sesiones, desactivar usuarios,
rotar secretos, rollback con `git revert` + deploy por target), erradicación,
recuperación (backups/PITR, ledger append-only intacto), notificación externa
evaluada (SIC, titulares, SFC si aplica), preservación de evidencia y
postmortem ≤5 días hábiles.

## Fase 9 — Gates de seguridad para CI

`ci-security-gates.md`: gates G-SAST/G-SCA/G-SECRETS/G-RULES con umbrales,
workflow PR de ejemplo (permissions mínimos, sin secretos en forks), pasos
para `deploy-beta.yml`/`deploy-prod.yml`, política CRITICAL/HIGH bloquean,
allowlist timeboxed, plan de adopción en 4 fases (necesario porque hoy hay 190
vulnerabilidades HIGH/CRITICAL preexistentes) y tickets de seguimiento. **No se
modificó ningún workflow.**

---

# Resumen ejecutivo

**Alcance:** auditoría integral de solo lectura sobre `origin/beta` @ `410b52c`
(v8.9.25): SAST, SCA, secrets, cobertura de reglas, DAST pasivo (active scan no ejecutado), threat
model, compliance, IRP y propuesta de gates. **No se modificó código de
aplicación, reglas, workflows ni manifests.**

## Hallazgos priorizados

| Sev | ID | Hallazgo | Evidencia |
| --- | --- | --- | --- |
| **ALTA** | A1 | Server Actions con chequeo de **presencia** de cookie (no firma) o sin auth: `saveProduct`, `updateProspectAction`, `bulkImportProspectsAction`, `normalizeInventory` | `semgrep-report.json`, `threat-model-stride.md` S1/T3/E4 |
| **ALTA** | A2 | `pagina/catalogo/items` escribible por cualquier autenticado desde cliente; precedencia `configuracion/general_info`/`sedes` permite write any-auth | `firestore-rules-coverage.md`, `OBS-WEB-SEC-CONFIG-GENERAL-INFO-WRITE-AUTH-001` |
| **ALTA** | A3 | Lecturas any-auth de datos financieros de clientes y PII | `firestore-rules-coverage.md`, `compliance-map.md` C1/C3 |
| **ALTA** | A4 | Secreto histórico real `CRON_SECRET_TOKEN` en el historial de git (`.env.production`, commit `c6e9c51b`) | `README.md` Fase 3, rotación obligatoria |
| **ALTA** | A5 | Dependencias con CVEs CRITICAL: `next` 16.1.1 (4), `jspdf` 3.0.4 (2), `protobufjs`, `websocket-driver`, `fast-xml-parser`, `proxy-addr`; 190 HIGH/CRITICAL en total | `trivy-report.json` |
| MEDIA | M1 | Sin tests de reglas en beta/main ni en CI | `firestore-rules-coverage.md` |
| MEDIA | M2 | DAST pasivo + active scan acotado ejecutados (ZAP 2.17.1, Opción A); 0 High, 0 POST | `zap-report.html` |
| MEDIA | M3 | CSP con `unsafe-inline`; sin `Referrer-Policy` ni `Permissions-Policy` | `zap-report.html` §2, `threat-model-stride.md` I8 |
| MEDIA | M4 | `submitLead` público sin rate limit; `verificarWhitelist` pre-auth con rate limit en memoria; `getNextQuoteNumber` en cliente | `semgrep-report.json` |
| MEDIA | M5 | Sin canal ARCO, retención ni cláusulas de transferencia documentadas | `compliance-map.md` C7/C8/C9 |
| BAJA | B1 | Falsos positivos clasificados: JSON-LD estáticos, `firebase_config.json` (API key web pública), literal `EAN13_COLISION_MAESTRA`, `runTransaction` de filesystem | reportes |

## Inventario de reportes

| Archivo | Fase | Estado |
| --- | --- | --- |
| `README.md` | 0-10 | Este documento |
| `semgrep-report.json` | 1 | 41 hallazgos (5 reglas) |
| `.semgrep/nextjs-firebase.yml` (repo) | 1 | 5 reglas válidas |
| `trivy-report.json` | 2 | 190 vulns (17 CRITICAL / 173 HIGH) |
| `gitleaks-report.json` | 3 | 2 FPs; histórico con 1 secreto real |
| `firestore-rules-coverage.md` | 4 | Matriz + harness 32/32 PASS |
| `zap-report.html` | 5 | PENDIENTE documentado (ZAP no instalado) |
| `threat-model-stride.md` | 6 | DFD + STRIDE completo |
| `compliance-map.md` | 7 | 12 hallazgos C1-C12 |
| `incident-response-plan.md` | 8 | Roles, tiempos, procedimientos |
| `ci-security-gates.md` | 9 | Propuesta YAML + adopción |

## Matriz de coherencia (objetivo ≥ 0.95)

| Requisito | Evidencia | Estado |
| --- | --- | --- |
| SAST con 5 reglas custom | `.semgrep/nextjs-firebase.yml` + `semgrep-report.json` | PASS |
| SCA HIGH/CRITICAL | `trivy-report.json` | PASS |
| Secrets con exclusiones | `gitleaks-report.json` + config temporal | PASS |
| Cobertura de reglas documentada | `firestore-rules-coverage.md` + harness ejecutado | PASS |
| DAST | ZAP 2.17.1: spider + passive scan + active scan acotado; `zap-report.html` real (0 High / 3 Medium / 4 Low / 2 Info; 0 POST) | PASS |
| Threat model STRIDE | `threat-model-stride.md` | PASS |
| Compliance colombiano | `compliance-map.md` | PASS |
| IRP | `incident-response-plan.md` | PASS |
| Gates CI propuestos | `ci-security-gates.md` | PASS |
| Restricciones (sin cambios en `src/**`, reglas, workflows, manifests) | `git diff --name-only origin/beta...HEAD` | PASS |
| PSD v8.9.26 §34.45 + pin | commit documental + `web_doc_sync check` | PASS (local) |
| PR a beta + CI beta | PR #97 merge normal (NO squash) `b12bef4` · run `51220786206` success; PR #98 (evidencia ZAP) merge normal `c2fe4b8` · run `51236777164` success | PASS |
| Promoción beta→main + CI prod | PR #99 merge normal (NO squash; bypass admin autorizado, `OBS-PROMOTE-ADMIN-BYPASS-MONO-USUARIO`) `eada785` · run `51237641816` success | PASS |

**Coherencia del alcance ejecutado: 1.00** en los 11 checks locales con salida
real. Pendientes externos declarados sin falso PASS: DAST completo (el acotado ya se ejecutó), UAT runtime y promoción a `main`.

## OBS registradas

- `OBS-WEB-SEC-HISTORICAL-CRON-SECRET-001`: `CRON_SECRET_TOKEN` en historial de git; rotación obligatoria.
- `OBS-WEB-SEC-RULES-TESTS-MISSING-BETA-001`: suite de reglas ausente en beta/main y CI.
- `OBS-WEB-SEC-ZAP-NOT-INSTALLED-001`: superada el 2026-12-22 — ZAP 2.17.1 instalado por el Director; DAST pasivo ejecutado, active scan pendiente de go/no-go.
- `OBS-WEB-SEC-SEMGREP-JSON-LINES-STUB-001`: Semgrep 1.190.0 (OSS) devuelve `requires login` en `extra.lines` del JSON; ubicaciones verificadas manualmente.
- `OBS-WEB-CODE-MAINTENANCE-PAGE-PARSE-001`: error de sintaxis JSX preexistente en `src/app/maintenance/page.tsx`.
