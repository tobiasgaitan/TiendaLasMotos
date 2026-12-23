# UPGRADE.md — WEB-SEC-DEPENDENCIES-UPGRADE-001 (CRITICAL, SCA)

**Certificación:** QWEN-WEB-20261222-SEC-004 · **Prioridad:** CRITICAL · **Tipo:** SCA
**Base:** `origin/beta` @ `c2fe4b8` (PSD v8.9.26, §34.45)
**Worktree:** `../TiendaLasMotos-dependencies-upgrade-001` (rama `security/web-sec-dependencies-upgrade-001`)
**Ejecutor:** OPENCODE · **Asignado por:** Director (ticket aprobado tras plan revisado v2 con C1–C10/O1–O3)

> Este ticket NO modifica `src/**`, `functions/src/**`, reglas, workflows ni manifests de índice.
> Solo se actualizan dependencias, overrides y la documentación del PSD/pin.

## 1. Objetivo y alcance

Actualizar las dependencias raíz y `functions` con CVEs CRITICAL/HIGH detectadas por
`WEB-SEC-AUDIT-INTEGRAL-001` (baseline Trivy: 190 vulns = 17 CRITICAL / 173 HIGH), manteniendo
Node 22, Next 16.x, React 19 y Firebase 11/13, con evidencia de tests, build y Trivy final.

**Archivos permitidos:**

- `package.json`, `package-lock.json`
- `functions/package.json`, `functions/package-lock.json`
- `Documento_Maestro_Pagina.md`, `.planning/STATE.md`, `.planning/ROADMAP.md`
- `.planning/web-doc-sync.pin.json`
- `.planning/quick/WEB-SEC-DEPENDENCIES-UPGRADE-001/UPGRADE.md` (este archivo)

## 2. Fase 0 — Baseline (worktree aislado)

| Elemento | Valor |
| --- | --- |
| Rama / base | `security/web-sec-dependencies-upgrade-001` desde `origin/beta` `c2fe4b8` |
| Node / npm / Trivy | v22.23.5 / 10.9.9 / 0.77.0 |
| `engines.node` raíz / functions | `22` / `22` |
| `npm ci --legacy-peer-deps` | EXIT 0 (1250 paquetes) |
| Trivy baseline (HIGH,CRITICAL) | **190 = 17 CRITICAL / 173 HIGH** (root 10C/89H; functions 7C/84H) — idéntico al baseline oficial |
| `npx tsc --noEmit` | EXIT 0 |
| `npm run lint` | EXIT 0 |
| `npm run test:ci` | EXIT 0 — 26 files/483 tests + 8 files/89 tests |
| `npm run build` | EXIT 0 — 35/35 páginas estáticas |
| `npm --prefix functions install` | EXIT 0 |
| `npm --prefix functions run build` | EXIT 0 |

Nota: el `npm install` inicial de functions reconcilió la metadata `engines` del lock
(`node: 20` obsoleto → `22`, acorde a `package.json`); el lock se restauró para mantener
el baseline intacto y se regenerará en Fase 2.

## 3. Decisiones C1–C10 / O1–O3

| ID | Resolución |
| --- | --- |
| C1 | `jspdf ^4.2.1` + `jspdf-autotable ^5.0.9`; interop ESM/TS/CJS compatible con `src/lib/pdf/generator.ts` (default imports) sin tocarlo. |
| C2 | `firebase-functions` se mantiene en `^4.9.0`: 7.4.1 rompe la compilación con `TS2339 Property 'runWith' does not exist` en `functions/src/index.ts:289,306` y `functions/src/usuryRateBot.ts:45` (código prohibido). Ticket separado: `WEB-SEC-FIREBASE-FUNCTIONS-V2-MIGRATION-001`. |
| C3 | `firebase-admin ^13.10.0` en raíz y functions; smoke `initializeApp`/`firestore`/`FieldValue.serverTimestamp()` OK. |
| C4 | `next` exacto `16.5.3`; `eslint-config-next` se mantiene `^16.1.1` (16.4.1 dispara 48 errores `react-hooks/set-state-in-effect` en `src/**`; 16.4.1 además aborta el build con `SecurityFatalError`). |
| C5 | `sharp ^0.35.6` + opcional `@img/sharp-linux-x64 ^0.35.6`; smoke Node 22 OK (`vips 8.18.8`). |
| C6 | `firebase-tools ^16.0.1` (16.0.1); CLI y `deploy --help` EXIT 0; breaking changes v16 revisados contra `firebase.json`. |
| C7 | `nodemailer ^10.6.11`; build functions + smoke `createTransport`/`sendMail` OK. |
| C8 | `cheerio ^1.2.0`; smoke `.load/.attr/.text/.find/.first/.parent` OK. |
| C9 | Bump documental anclado v8.9.27 §34.46: `append-milestone` → `certify --dry-run` → `certify` → pin anclado por campos JSON → `check` → `web-ledger-pin.test.ts`. Sin `sed` global. |
| C10 | Matriz ponderada requisito→evidencia→estado y Coherence Score `S = Σ(w_i·s_i)/Σ(w_i)` ≥ 0.95 (sección 8). |
| O1 | Peer de CI resuelto sin tocar workflows ni `.npmrc`: override `firebase-functions.firebase-admin: $firebase-admin` en `functions/package.json` (CI ejecuta `npm --prefix functions install` sin `--legacy-peer-deps`). |
| O2 | `engines.node = "22"` intacto; overrides `@firebase/database-types 1.0.22` y `@firebase/util 1.15.3` evitan `@firebase/util@1.15.4` (Node >=24.12.0). Warning `EBADENGINE` preexistente admitido: `@zxing/library@0.23.0` (Node >=24). |
| O3 | Breaking changes y residuales aceptados documentados en la sección 6 (con tickets de seguimiento); `npm audit` no es oráculo de aceptación (Trivy sí); no se usa `npm audit fix --force`. |

## 4. Versiones directas (baseline → objetivo validado)

| Paquete | Baseline | Objetivo | Resuelto validado |
| --- | --- | --- | --- |
| `next` (raíz) | `^16.1.1` | `16.5.3` (exacto) | 16.5.3 |
| `eslint-config-next` | `^16.1.1` | sin cambio | 16.1.1 |
| `jspdf` | `^3.0.4` | `^4.2.1` | 4.2.1 |
| `jspdf-autotable` | `^5.0.2` | `^5.0.9` | 5.0.9 |
| `hono` | `^4.11.9` | `^4.12.25` | 4.13.28 |
| `markdown-it` | `^14.1.0` | `^14.3.4` | 14.4.0 |
| `papaparse` | `^5.5.3` | `^5.7.1` | 5.7.2 |
| `sharp` | `^0.33.5` | `^0.35.6` | 0.35.6 |
| `@img/sharp-linux-x64` (opcional) | `^0.34.5` | `^0.35.6` | 0.35.6 |
| `firebase-admin` (raíz) | `^13.0.1` | `^13.10.0` | 13.10.0 |
| `firebase-tools` (dev) | `^15.1.0` | `^16.0.1` | 16.0.1 |
| `firebase-admin` (functions) | `^11.11.1` | `^13.10.0` | 13.10.0 |
| `axios` (functions) | `^1.13.2` | `^1.23.0` | 1.23.0 |
| `nodemailer` (functions) | `^7.0.12` | `^10.6.11` | 10.6.11 |
| `cheerio` (functions) | `^1.0.0-rc.12` | `^1.2.0` | 1.2.0 |
| `firebase-functions` (functions) | `^4.9.0` | sin cambio | 4.9.0 |

Sin cambio: `firebase` 11.x, `react`/`react-dom` 19, `zod` 3.x, `tailwindcss` 4.x.

## 5. Overrides acotados

**Raíz (`package.json`):** `protobufjs ^7.6.6`, `websocket-driver ^0.8.3`, `tmp ^0.2.7`,
`path-to-regexp@0 ^0.1.13`, `brace-expansion@1 1.1.22`, `brace-expansion@2 2.1.8`,
`minimatch@3 3.1.5`, `minimatch@5 5.1.9`, `@grpc/grpc-js@1.9 1.9.16`,
`@grpc/grpc-js@1.14 1.14.7`, `@fastify/busboy ^3.2.1`, `@types/request → form-data 2.5.7`,
`form-data 4.0.7`, `unzipper 0.12.5`, `@firebase/database-types 1.0.22`,
`eslint-plugin-react-hooks 7.0.1`.

**Functions (`functions/package.json`):** `firebase-functions.firebase-admin: $firebase-admin`,
`protobufjs ^7.6.6`, `undici ^7.30.2`, `body-parser ^1.20.9`, `path-to-regexp@0 ^0.1.13`,
`proxy-addr ^2.0.8`, `brace-expansion@1 1.1.22`, `brace-expansion@2 2.1.8`,
`minimatch@3 3.1.5`, `minimatch@5 5.1.9`, `@firebase/database-types 1.0.22`,
`@firebase/util 1.15.3`.

No se usan overrides globales de `path-to-regexp`, `undici` ni `@grpc/grpc-js`: degradaban
`router`, `firebase-tools`, `node-gyp` u otros consumidores.

## 6. Breaking changes y residuales aceptados (O3)

| Elemento | Decisión / riesgo | Seguimiento |
| --- | --- | --- |
| `firebase-functions 7.4.1` | Excluido (TS2339 `runWith` en `functions/src/**` prohibido); se mantiene 4.9.0. | `WEB-SEC-FIREBASE-FUNCTIONS-V2-MIGRATION-001` |
| `firebase-tools 16.0.1` | Breaking v16 revisados: Node 20 eliminado (usamos 22), Java 25 en emuladores, retirada de claves top-level `firebase`/`rules` en `firebase.json` (el actual usa `firestore`/`storage`/`functions`/`hosting`). CLI + `deploy --help` OK; workflows intactos. | `WEB-SEC-FIREBASE-TOOLS-16-BREAKING-REVIEW-001` |
| `eslint-config-next 16.1.1` | Se mantiene 16.1.1 con Next 16.5.3 (16.4.1 rompe lint en `src/**`). | `WEB-SEC-NEXT-ESLINT-CONFIG-ALIGN-001` |
| `unzipper 0.12.5` | Fuera del rango declarado por ExcelJS (`^0.10.11`); smoke real write/read xlsx PASS. Riesgo aceptado por evidencia. | `WEB-SEC-UNZIPPER-EXCELJS-CONTRACT-001` |
| `@grpc/grpc-js 1.9.16` | CVE-2026-101916 HIGH sin fix en línea 1.9 (fix 1.13.6/1.14.5); lo exige `@firebase/firestore ~1.9`. Override `@grpc/grpc-js@1.14` resuelve 1.14.7 en el resto. Residual aceptado. | `WEB-SEC-FIREBASE-GRPC-1-9-RESIDUAL-001` |
| `parse5 7.3.0` | CVE-2026-133245 HIGH; fix solo major 8.1.1; transitiva de `cheerio 1.2.0` en functions. Build/smoke OK. Residual aceptado. | `WEB-SEC-CHEERIO-PARSE5-MAJOR-001` |
| `npm audit` vs Trivy | Catálogos distintos; advisories que exigen majors fuera de alcance. No es oráculo; salida exacta registrada abajo. | `WEB-SEC-NPM-AUDIT-RESIDUAL-TRIAGE-001` |

## 7. Evidencia por fase

### Fase 0 (baseline)
- Ver sección 2. Trivy baseline 190 (17C/173H) idéntico al informe oficial.

### Fase 2 (root)

- `npm install --legacy-peer-deps` (resolución limpia desde manifiestos finales) EXIT 0; `npm ci --legacy-peer-deps` EXIT 0 (lock reproducible).
- Versiones resueltas: next 16.5.3, eslint-config-next 16.1.1, jspdf 4.2.1, jspdf-autotable 5.0.9, hono 4.13.28, markdown-it 14.4.0, papaparse 5.7.2, sharp 0.35.6, firebase-admin 13.10.0, firebase-tools 16.0.1.
- `npx tsc --noEmit` EXIT 0; `npm run lint` EXIT 0; `npm run test:ci` EXIT 0 (26 files/483 + 8 files/89); `npm run build` EXIT 0 (Next 16.5.3, 35/35 páginas).
- Único warning de engine: `@zxing/library@0.23.0` (`>=24.0.0`), preexistente bajo Node 22.
- Ajuste de resolución documentado: la resolución limpia subió `eslint-config-next` a 16.5.3 y `eslint-plugin-react-hooks` a 7.1.1 (dentro de `^16.1.1`/`^7.0.0`), lo que reproducía los 48 errores `react-hooks/set-state-in-effect` en `src/**`. Se fijó `eslint-config-next` 16.1.1 y se añadió el override acotado `eslint-plugin-react-hooks: 7.0.1` (solo lo consume eslint-config-next); lint vuelve a EXIT 0 sin tocar `src/**`.
- Deriva de rango aceptada (registro npm): `markdown-it` 14.4.0 (plan: 14.3.4), `react` 19.3.1, `@types/react` 19.3.4, `undici` 7.30.5. Gates verdes con estas versiones.

### Fase 2 (functions)

- `npm --prefix functions install` EXIT 0 (sin `ERESOLVE`, sin `EBADENGINE`, 576 paquetes auditados).
- Resueltos: firebase-admin 13.10.0, firebase-functions 4.9.0 (overridden), axios 1.23.0, nodemailer 10.6.11, cheerio 1.2.0, protobufjs 7.6.6, undici 7.30.5, body-parser 1.20.9, path-to-regexp 0.1.13, proxy-addr 2.0.8, @firebase/database-types 1.0.22, @firebase/util 1.15.3, @grpc/grpc-js 1.14.7.
- `npm --prefix functions run build` EXIT 0.
- Smokes en worktree: C1 (`tsx` default import `pages:1, bytes:3672`; CJS `__esModule`, `.default`/`.jsPDF` función, autoTable `.default` función) EXIT 0; C5 (`sharp 0.35.6`, `vips 8.18.8`, PNG 97 bytes) EXIT 0; C3/C7/C8 (admin 13.10.0, `serverTimestamp` `ServerTimestampTransform`, nodemailer 10.6.11 + `sendMail` resuelto, cheerio 1.2.0 con `attr/text/data/find/first/parent` OK) EXIT 0; C6 (`firebase 16.0.1`, `deploy --help` EXIT 0); ExcelJS 4.4.0 + unzipper 0.12.5 (xlsx write/load, `A2 123`, `B2 ok`, 16 entries) EXIT 0.
- `npm ls --depth=0` raíz y functions EXIT 0; `git diff --check` EXIT 0.

### Fase 3 (Trivy final)

- `trivy fs . --scanners vuln --severity HIGH,CRITICAL` sobre el worktree con dependencias instaladas: **0 CRITICAL / 2 HIGH** (baseline 17C/173H; reducción HIGH 171/173 = 98,8%).
- Residuales exactos: `functions/package-lock.json` → `parse5 7.3.0` CVE-2026-133245 (fix 8.1.1, major fuera de rango); `package-lock.json` → `@grpc/grpc-js 1.9.16` CVE-2026-101916 (fix 1.13.6/1.14.5, exigido por `@firebase/firestore ~1.9`).

### Fase 4 (PR/CI/UAT)

- Commit atómico `7eca88b` (solo los 4 archivos de dependencias).
- PR #100 a `beta`, merge normal (NO squash) → merge commit `a4f4112` (2026-12-23T09:35:35Z).
- CI beta `deploy-beta.yml` run `51299427668` (head `a4f4112`): **SUCCESS** (job `build_and_deploy`, deploy a `hosting:beta` incluido).
- UAT runtime beta: pendiente de certificación del Director.

### Fase 5 (documentación anclada v8.9.27 §34.46)

- `head -5` antes: SSOT L2 v8.9.26, STATE L2 v8.9.26, ROADMAP L3 v8.9.26.
- `append-milestone`: §34.46 en SSOT, bloque ROADMAP, STATE y pin (4 archivos en una transacción); D1/D2/D3 post-append PASS.
- `certify --dry-run --version=v8.9.27`: exactamente 4 líneas ancladas (SSOT L2/L4, STATE L2, ROADMAP L3); `certify` real: 3 archivos escritos atómicamente; D1 post-certify PASS.
- Pin actualizado por campos JSON (script node anclado, sin `sed`): `canonical_version v8.9.27`, `last_addendum §34.46`, `ssot 253837 bytes / sha256 4dbf6d39…`.
- `check`: D1 PASS (SSOT/STATE/ROADMAP=v8.9.27), D2 PASS (registry sha256:ee4ed3dad292), D3 PASS (17 colecciones); RESULT PASS.
- `web-ledger-pin.test.ts`: 1 file / 1 test PASS.
- `head -5` después: SSOT L2/L4 v8.9.27, STATE L2 v8.9.27, ROADMAP L3 v8.9.27. `git diff --check` EXIT 0.

## 8. Matriz C10 y Coherence Score

| ID | Requisito | Peso `w_i` | Evidencia | Estado | `s_i` |
| --- | --- | ---: | --- | --- | ---: |
| C1 | jsPDF 4.2.1 + autotable 5.0.9 interop ESM/TS/CJS | 8 | `tsx` default import `pages:1 bytes:3672` + formas CJS | PASS | 1.0 |
| C2 | `firebase-functions` 7.4.1 excluido; breaking + ticket | 8 | TS2339 `runWith` + ticket propuesto | PASS | 1.0 |
| C3 | `firebase-admin` 13.10.0 compile/runtime | 6 | functions build + smoke `ServerTimestampTransform` | PASS | 1.0 |
| C4 | Next exacto 16.5.3 + `eslint-config-next` 16.1.1 gates | 10 | build 35/35 + tsc/lint/test:ci | PASS | 1.0 |
| C5 | `sharp` 0.35.6 Node 22 | 5 | `sharp 0.35.6`/`vips 8.18.8` + PNG 97 bytes | PASS | 1.0 |
| C6 | `firebase-tools` 16.0.1 CLI/deploy-help | 5 | `--version` 16.0.1 + help EXIT 0 | PASS | 1.0 |
| C7 | `nodemailer` 10.6.11 compile/runtime | 5 | build + `sendMail` resuelto | PASS | 1.0 |
| C8 | `cheerio` 1.2.0 runtime | 5 | smoke `.load/.attr/.find/.parent` | PASS | 1.0 |
| C9 | PSD/STATE/ROADMAP v8.9.27 anclado + pin/check | 10 | `head -5`, `certify`, `check` PASS, pin test 1/1 | PASS | 1.0 |
| C10 | Matriz + fórmula en `UPGRADE.md` | 5 | este documento y score | PASS | 1.0 |
| O1 | Override peer CI + `npm --prefix functions install` | 10 | install EXIT 0 sin ERESOLVE + `npm ls` | PASS | 1.0 |
| O2 | Node 22 engines/overrides/warnings | 10 | `npm ci` + functions install; solo `@zxing` preexistente | PASS | 1.0 |
| O3 | Breaking changes y residuales documentados | 10 | Trivy 0C/2H, ExcelJS smoke, notas v16, tickets | PASS | 1.0 |
| G1 | Gates root: install/tsc/lint/test:ci/build | 10 | `npm ci` 0; tsc 0; lint 0; test:ci 0 (483+89); build 0 | PASS | 1.0 |
| G2 | Functions build + ExcelJS/unzipper smoke | 8 | functions build 0; xlsx write/load `A2 123 B2 ok` | PASS | 1.0 |
| G3 | Trivy final 0 C / 2 H (≥90% reducción) | 12 | JSON Trivy final: 0C/2H; HIGH −98,8% | PASS | 1.0 |
| G4 | Prohibiciones/alcance intactos | 10 | `git diff --name-only`: solo permitidos | PASS | 1.0 |
| G5 | UAT runtime beta (Director) | 5 | certificación del Director | PENDIENTE | 0.0 |

```text
S = Σ(w_i · s_i) / Σ(w_i)
s_i ∈ {1.0 = PASS con evidencia reproducible; 0.5 = evidencia parcial/aceptada con riesgo y ticket; 0.0 = FAIL/ausente}
Gate: S ≥ 0.95 y las filas marcadas como hard gate (O1, G3, G4) deben tener s_i = 1.0.
```

Filas locales (C1–C10, O1–O3, G1–G4) = peso 137, todas `s_i = 1.0`: **S_local = 137/137 = 1.000**. En Fase 5 se añade G5 (UAT runtime beta, peso 5; peso total 142): con UAT pendiente **S = 137/142 = 0.9648 ≥ 0.95** (bloquea promoción, no el score documental); con UAT certificado `142/142 = 1.000`. Un fallo local de peso 5 daría `132/142 = 0.9296 < 0.95`. Hard gates O1, G3 y G4 = 1.0.

## 9. Gates y rollback

- Gate por fase según el plan aprobado; cualquier fallo se corrige en la rama (nunca force-push,
  nunca squash, nunca push directo a beta/main).
- Si un update rompe código prohibido: revertir solo ese update, documentarlo y proponer ticket.
- Sin deploy manual; beta despliega por CI (`deploy-beta.yml`) tras merge normal.
- Promoción beta→main solo con UAT runtime del Director; el merge a main dispara `deploy-prod.yml`.

## 10. Promoción a main y verificación en producción (2026-12-23)

- **Orden de promoción:** QWEN-WEB-20261222-SEC-004, UAT runtime beta certificado por el Director (escenarios A/B/C PASS).
- **Estado:** la promoción ya quedó materializada en la PR #103 (`beta → main`, merge normal `a1cac09`, 2026-12-23T15:10:45Z), autorizada previamente; `origin/main..origin/beta` = 0 commits, por lo que no procede una PR beta→main adicional (sería vacía).
- **CI producción:** `deploy-prod.yml` run `51365174343` sobre `a1cac09` → SUCCESS.
- **Verificación live (producción):** `curl -sI https://tiendalasmotos.com/presupuesto` → `HTTP/2 200`; `curl -sI https://tiendalasmotos.com/admin/creditos` → `HTTP/2 307` (redirección sin sesión, esperado).
- **Sin acciones adicionales de deploy:** no se ejecutó `firebase deploy --only hosting` ni redeploy de reglas.

| Requisito | Evidencia | Estado |
| --- | --- | --- |
| UAT runtime beta (A/B/C) | Certificación del Director (QWEN-WEB-20261222-SEC-004) | PASS |
| Promoción beta→main | PR #103, merge normal `a1cac09` | PASS |
| CI producción | run `51365174343` SUCCESS | PASS |
| `/presupuesto` producción | HTTP 200 | PASS |
| `/admin/creditos` producción | HTTP 307 sin sesión | PASS |
