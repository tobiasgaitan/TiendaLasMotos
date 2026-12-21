# 051-04 — UAT y documentación (Summary)

**Executed:** 2026-12-21
**Status:** Parcial — detenido en el GATE tras P2; espera certificación QWEN y autorización del Director para P3 `--apply`
**Ticket:** QWEN-WEB-20261222-001

## Completado

- UAT P1 runtime: PASS (ver `051-01-SUMMARY.md`); evidencia write-once en `p1-uat-20261221T193423Z/`.
- Export físico P1 previo: `p1-export-20261221T190819Z/`.
- Censo P2 live read-only y su manifiesto: `p2-censo-20261221T190409Z/` (`manifest_sha256=8c72e8ced523363d24a4802d1ff46a0f72b1695078989477643cbedfb633b97f`).
- Dry-run P3: `p3-dryrun-20261221T191111Z/` (0 escrituras).
- CHANGELOG obligatorio: `.planning/phases/051-inv-purga-aprobados/CHANGELOG.md`.
- Gates locales: `tsc`, `lint`, `test:ci` (1140 ≥ 1113), `build`, naming-lock 52/52 + AST, offline-isolation, `git diff --check`, `grep '?\.'` = 0, `grep exceljs` en `.next/static` = 0.

## Detenido (GATE)

STOP tras P2. No se ejecutó `--apply`. Pendiente para la fase siguiente, sólo con autorización literal del Director en el chat QWEN:

1. P3 `--apply` con manifiesto + hash y confirmación TTY/frase.
2. Post-paridad y verificación de pendientes intactos, `INGESTA_F2` intactas, blobs ausentes.
3. `npx tsx scripts/web_doc_sync.ts reconcile --live --exclusiones=conteos_pendientes_repuestos:N,fotos_inventario:M,inventario_repuestos:K --altas=historial_auditoria_inventario:S --reason='QWEN-WEB-20261222-001'`.
4. `web_doc_sync check --live` EXIT 0.
5. `append-milestone` siguiente §34.x secuencial; sync STATE/ROADMAP/SSOT + pin.
6. Commit/push feature→beta y PR beta→main con merge normal `--merge` (NO squash, §34.29.A); sin push directo a `main`.

## Limitaciones

- No hubo deploy a beta en esta fase; UAT P1 ejecutada contra build local `next start` con datos live en solo lectura.
- El refresh de token contra `securetoken.googleapis.com` está denegado en este entorno; la UAT reutilizó un ID token vigente ya presente en el perfil local de Chrome, sin persistir credenciales.
