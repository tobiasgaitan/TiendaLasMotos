# 050-PLAN — WEB-DOC-SYNC-001 (plan atómico T0–T13)

Referencia: plan del PLANNER aprobado por QWEN (2026-12-21). Ejecución OPENCODE.

| Tarea | Entrega | Gate de verificación |
|-------|---------|----------------------|
| T0 | Preflight y hashes WIP | evidencia T0 en directorio externo |
| T1 | CONTEXT.md + 050-PLAN.md | solo archivos nuevos bajo `050-web-doc-sync-001/` |
| T2 | `core.ts`: registro, parseo, D1/D2/D3, manifiesto, live count | `npx tsc --noEmit` |
| T3 | `core.ts`: transacción atómica + recovery | journal/temp/bak probados |
| T4 | `hitos.ts`: numeración §34.NN, append, reconcile-hito, backfill | idempotencia |
| T5 | CLI `scripts/web_doc_sync.ts` (6 comandos) | `--help` y `--dry-run` |
| T6 | `web-ledger-pin.test.ts` (1 solo `it()`) | corre; verde desde T10 |
| T7 | `package.json` (`web:doc:sync`) + `.gitignore` (4 líneas) | `package-lock.json` sin diff |
| T8 | **Autopsia:** `check` → exit 1 por tri-header | output literal |
| T9 | `certify` → 3 cabeceras v8.9.22 | `check` D1 PASS |
| T10 | `reconcile --live --genesis` | `check` exit 0 + pin test verde |
| T11 | `test:ci`, `tsc`, `lint`, `build`, `git diff --check` | todo EXIT 0 |
| T12 | `append-milestone` → §34.38 + ROADMAP + STATE + pin | `check` exit 0 tras T12 |
| T13 | Autopsia de coherencia (hunk → tarea) + VERIFICATION.md | score ≥ 0.95 + hashes WIP iguales |

## Criterio de rollback

`git checkout -- Documento_Maestro_Pagina.md .planning/STATE.md .planning/ROADMAP.md`
y eliminación de los artefactos nuevos. Nunca tocar los archivos prohibidos ni el WIP ajeno.

## Reglas de implementación

- Sin `sed` global sobre los documentos: edición anclada por regex por archivo.
- Sin `top-level await` en scripts ejecutados por tsx (CJS): usar `main().catch(...)`.
- `firebase-admin` solo se importa dinámicamente en el camino live.
- `append-milestone` rechaza cuerpos con placeholders (`TBD`, `TODO`, `PENDING`, `<...>`).
