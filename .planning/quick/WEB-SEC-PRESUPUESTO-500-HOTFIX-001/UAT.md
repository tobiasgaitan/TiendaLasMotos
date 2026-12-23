# UAT.md — WEB-SEC-PRESUPUESTO-500-HOTFIX-001

**Ticket:** WEB-SEC-PRESUPUESTO-500-HOTFIX-001 · **Certificación:** QWEN-WEB-20261223-SEC-005
**Prioridad:** CRITICAL · **Tipo:** BACKEND_LOGIC · **Fecha:** 2026-12-23
**Worktree:** `../TiendaLasMotos-presupuesto-500-hotfix-001` (rama `hotfix/web-sec-presupuesto-500-001`, base `origin/beta` = `a8a8485`)

## 1. Causa raíz

`/presupuesto` (SSR público, `src/app/presupuesto/page.tsx` L27/L30/L33) lee
`financial_config/general/{cities,tarifas_soat,financieras}` con el SDK cliente sin sesión.
La regla `firestore.rules:100` exigía `request.auth != null` en todo `financial_config`
→ `permission-denied` → HTTP 500 en beta y producción.
La ficha de producto pública (`src/app/[slug]/[model]/page.tsx:75,78`) estaba afectada igual.
`/admin/presupuesto` no se rompía (307 sin sesión).

Reproducción (antes): beta y producción `/presupuesto` → **500**; `/admin/presupuesto` → **307**.
REST anónimo antes: `cities`/`tarifas_soat`/`financieras`/`global_params`/resto → **403**; escrituras → **403**.

## 2. Cambio aplicado (solo `firestore.rules`, +6 líneas)

```text
match /financial_config/general/cities/{city} { allow read: if true; }
match /financial_config/general/tarifas_soat/{rate} { allow read: if true; }
match /financial_config/general/financieras/{entity} { allow read: if true; }
match /financial_config/{document=**} { allow read: if request.auth != null; allow write: if esAdminActivo(); }
```

`global_params` y el resto de `financial_config` conservan auth obligatoria; escrituras solo admin activo.
Sin cambios en `src/**` (presupuesto, ficha, buscador, SmartQuotaSlider, QuoteGenerator), God Nodes,
`firestore.indexes.json`, `storage.rules`, `bot-tiendalasmotos`, `functions/src` ni workflows.

## 3. Evidencia local

| Gate | Resultado |
| --- | --- |
| Emulador (`@firebase/rules-unit-testing`, arnés externo) | **11/11 PASS**: anónimo lee las 3 colecciones; anónimo denegado en `global_params`, resto y escrituras; autenticado lee `global_params`; no-admin no escribe; admin activo escribe |
| `npx tsc --noEmit` | EXIT 0 |
| `npm run lint` | EXIT 0 |
| `npm run test:ci` | EXIT 0 (26 files/483 unit + 8 files/89 render) |
| `npm run build` | EXIT 0 (Next 35/35) |
| `web_doc_sync check` | D1/D2/D3 PASS |
| `web-ledger-pin.test.ts` | 1/1 PASS |

## 4. Deploy de reglas (Fase 3, GO explícito del Director)

`npx firebase deploy --only firestore:rules --project tiendalasmotos` (project-wide, beta y producción):
`rules file firestore.rules compiled successfully` → `released rules firestore.rules to cloud.firestore` → `Deploy complete!`

Verificación REST anónima después: `cities`/`tarifas_soat`/`financieras` → **200**; `global_params` y resto → **403**; escrituras → **403**.

## 5. Promoción a main y CI

| Elemento | Valor |
| --- | --- |
| PR de dependencias/hotfix a beta | #102, merge normal `c296781`, CI beta run `51360136696` SUCCESS |
| PR promoción beta→main | #103, merge normal con autorización explícita `--admin` (review requerido por protección de rama) |
| Merge commit en main | `a1cac09` (2026-12-23T15:10:45Z) |
| CI producción `deploy-prod.yml` | run `51365174343` — **SUCCESS** |

## 6. Verificación en vivo tras la promoción

```text
$ curl -sI https://tiendalasmotos.com/presupuesto | head -3
HTTP/2 200
$ curl -sI https://tiendalasmotos.com/admin/presupuesto | head -3
HTTP/2 307
$ curl -sS -o /dev/null -w '%{http_code}' https://tiendalasmotos.com/presupuesto
200
$ curl -sS -o /dev/null -w '%{http_code}' https://tiendalasmotos.com/admin/presupuesto
307
```

Beta (tras deploy de reglas): `/presupuesto` **200**, `/admin/presupuesto` **307**, `/` y `/catalogo` **200**.

## 7. UAT runtime

- **UAT runtime beta: CERTIFICADO por el Director** (orden QWEN-WEB-20261223-SEC-005, 2026-12-23), con autorización de promoción beta→main.

## 8. Residual documentado

Las lecturas de `global_params` desde cliente público (`/buscador`, `SmartQuotaSlider`, `QuoteGenerator`)
siguen recibiendo `permission-denied` y caen a valores por defecto. Ticket de seguimiento propuesto:
`WEB-SEC-GLOBAL-PARAMS-PUBLIC-READ-001`.

## 9. Matriz de coherencia

| Requisito | Evidencia | Estado |
| --- | --- | --- |
| `/presupuesto` 200 en beta | curl tras deploy de reglas | PASS |
| `/presupuesto` 200 en producción | curl tras promoción | PASS |
| `/admin/presupuesto` 307/200 | curl sin sesión (307) | PASS |
| `global_params` protegido | REST anónimo 403 | PASS |
| Lectura anónima 3 colecciones | REST anónimo 200 | PASS |
| Escrituras solo admin activo | Emulador 11/11 (admin permitido, anón/asesor denegados) | PASS |
| Gates locales | tsc/lint/test:ci/build EXIT 0 | PASS |
| PSD v8.9.28 §34.47 + pin | check PASS, pin test PASS | PASS |
| PR beta + CI beta | #102 `c296781`, run `51360136696` SUCCESS | PASS |
| PR beta→main + CI prod | #103 `a1cac09`, run `51365174343` SUCCESS | PASS |
| UAT runtime beta | Certificación del Director | PASS |

**Coherence Score: 11/11 requisitos con evidencia = 1.00 (≥ 0.95).**
