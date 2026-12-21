# 051-02 — P2: Censo read-only con manifiesto write-once (Summary)

**Executed:** 2026-12-21
**Status:** Complete (dry único; censo live ejecutado read-only)
**Ticket:** QWEN-WEB-20261222-001
**Commit:** `f86ced1`

## What Was Done

- `scripts/lib/inv-purga-aprobados.ts`: lógica pura compartida P2/P3 — constantes (`TICKET`, `CUTOFF_ISO=2026-12-04T05:00:00.000Z`, `ORPHAN_BLOB_DOCID`, `LOTE_ID`, `APPLY_PHRASE`, `BASELINE_ESPERADO` 51/51/21257/21288), tipos del manifiesto, `construirCenso`, `generarReporteCenso`, `escribirEvidenciaCenso` (write-once `wx` + `0444`, fuera del repo), `leerManifiesto`, `validarManifiestoApply`, planificación de batches, asiento D2, paridad esperada y verificada, validación de actor, parsers y validadores de CLI.
- `scripts/inv-purga-aprobados-censo.ts`: dry único, rechaza `--apply`, lectura read-only de Firestore/Storage (prefijo `inventario_repuestos/`), emite `manifest.json` + `manifest.sha256` + `report.md`, reporta `FIRESTORE_WRITES=0`, `STORAGE_WRITES=0`, `DELETIONS=0`.
- `src/test/vitest/inv-purga-aprobados.test.ts`: tests puros de P2/P3 (23 iniciales; 24 tras añadir el caso de destino de evidencia preexistente).

## Reglas del censo

- Whitelist cerrada: `estado ∈ {aprobado, rechazado}` AND `creado_en < 2026-12-04T05:00:00.000Z`.
- Fotos por `conteo_id`; blobs por `storage_path` exacto + huérfanos bajo `inventario_repuestos/` por igualdad exacta de nombre con docId purgado + `ae4b9d81-fe11-4817-93e7-8f0daa494b82.png`.
- Se EXCLUYEN `escaneo-*.jpg` y blobs de `imagenes_referencia`, reportados como CONSERVADOS.
- Fichas `INGESTA_F2` (con `import_key`) PROTEGIDAS vs `ALTA_APROBACION` (sin `import_key`, solo referenciada por la whitelist y FK libre) purgables.
- Fronterizas del día 2026-12-04 America/Bogota en `FRONTERIZAS_CONSERVADAS`.

## Verification

| Check | Result |
|-------|--------|
| `npx tsc --noEmit` | EXIT 0 |
| `npm run lint` | EXIT 0 |
| `inv-purga-aprobados.test.ts` | PASS |
| Censo live (ADC, read-only) | EXIT 0; flags 0 |

## Evidencia del censo live

`/Users/tobiasgaitangallego/opencode-evidence/qwen-web-20261222-001/p2-censo-20261221T190409Z/` (write-once 0444):

- `manifest_sha256=8c72e8ced523363d24a4802d1ff46a0f72b1695078989477643cbedfb633b97f`
- Baseline: `conteos=51`, `fotos=51`, `inventario_repuestos=21257`, `historial_auditoria_inventario=21288`.
- Whitelist: 2 conteos (`d29af48f…` rechazado y `f01eb5c8…` aprobado), 2 fotos espejo, 3 blobs objetivo (2 espejo + huérfano `ae4b9d81…`), 1 ficha `INGESTA_F2` protegida, 0 fichas `ALTA_APROBACION`, 115 blobs conservados, 8 fronterizas conservadas.
- Post-paridad esperada: `conteos=49`, `fotos=49`, `inventario_repuestos=21257`, `historial_auditoria_inventario=21289`.
