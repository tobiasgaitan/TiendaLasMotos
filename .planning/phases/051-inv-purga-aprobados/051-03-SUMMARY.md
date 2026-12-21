# 051-03 — P3: Purga fail-closed con ledger D2 (Summary)

**Executed:** 2026-12-21
**Status:** Implemented; `--apply` BLOCKED (no ejecutado) hasta autorización literal del Director
**Ticket:** QWEN-WEB-20261222-001
**Commit:** `bc55bf5`

## What Was Done

- `scripts/inv-purga-aprobados.ts`: dry-run por defecto (0 escrituras) y `--apply` fail-closed.
- `--apply` exige conjuntamente: TTY, frase literal `PURGAR APROBADOS PRE-2026-12-04 IRREVERSIBLE`, `--authorized-by=tobiasgaitan@gmail.com`, `--actor-uid=t05KiQCGQgUWFARvczn3nuXp9Qz2`, `--actor-email=tobiasgaitan@gmail.com`, `--manifest=<ruta>`, `--manifest-sha256=<hash>`, `--ratification=§34.14.G`.
- Actor validado en lectura contra `sys_admin_users` (rol `superadmin`, `active === true`, drift de uid/email rechazado). Cero escrituras en `sys_admin_users`.
- Whitelist cerrada SOLO del manifiesto; prohibido patrón/glob/regex; rechaza duplicados, solapamientos, paths fuera de `inventario_repuestos/` y targets no manifestados.
- Preflight fail-closed: hash, pre-conteos, estado/`creado_en`/`inventario_documento_id` por conteo, fotos exactas, blobs existentes, FK libre, `import_key` por ficha, elegibles no manifestados, drift de fronterizas, blob que sea foto no whitelist. Cualquier drift aborta con 0 escrituras.
- Batches ≤100: `runTransaction` con re-verificación (`tx.getAll`), delete de conteo + fotos + ficha `ALTA_APROBACION` y `tx.create` del asiento D2 en el mismo batch; luego delete de blobs exactos.
- Ledger append-only (`create` únicamente). Post-paridad: `conteos=51−|whitelist|`, `fotos=51−|espejos|`, `inventario_repuestos=21257−|ALTA_APROBACION|`, `ledger=21288+|asientos|`, pendientes intactos, `INGESTA_F2` intactas, blobs objetivo ausentes.
- Evidencia de apply write-once fuera del repo; el destino se valida antes de cualquier mutación (`validarDestinoEvidenciaWriteOnce`).

## Verification

| Check | Result |
|-------|--------|
| `npx tsc --noEmit` | EXIT 0 |
| `npm run lint` | EXIT 0 |
| Tests P2/P3 (`inv-purga-aprobados.test.ts` + `actions.test.ts`) | 128/128 PASS |
| Dry-run live contra manifiesto P2 | EXIT 0; preflight PASS; flags 0 |

## Evidencia del dry-run

`/Users/tobiasgaitangallego/opencode-evidence/qwen-web-20261222-001/p3-dryrun-20261221T191111Z/` (write-once 0444): `manifest_sha256=8c72e8ce…`, `whitelist_conteos=2`, `fotos_espejo=2`, `fichas_alta_aprobacion=0`, `fichas_ingesta_f2_protegidas=1`, `blobs_objetivo=3`, `batches_total=1`, post esperado `49/49/21257/21289`, `FIRESTORE_WRITES=0`, `STORAGE_WRITES=0`, `DELETIONS=0`.

## Gate pendiente

`--apply` real **NO** se ejecuta en esta fase. Requiere certificación QWEN del manifiesto P2 y autorización literal del Director en el chat QWEN. Tras ella: apply → paridad → `web_doc_sync reconcile/check --live` → milestone §34.x → sync STATE/ROADMAP/SSOT + pin → PR beta→main con merge normal (`--merge`, no squash).
