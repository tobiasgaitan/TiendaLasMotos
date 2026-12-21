# CHANGELOG obligatorio — QWEN-WEB-20261222-001 (fase 051-inv-purga-aprobados)

## Qué se cambió

- `src/lib/inventario/export-aprobados-xlsx.ts` (nuevo): D1 congelado de 17 columnas, fechas America/Bogota, resolución de sede y normalización de filas.
- `src/app/admin/inventario-aprobaciones/xlsx.ts` (nuevo): generación XLSX solo-servidor con ExcelJS cargado por `eval("require('exceljs')")`.
- `src/app/admin/inventario-aprobaciones/actions/exportarAprobadosXlsx.ts` (nuevo): Server Action con Faraday Cage, query de aprobados sin limit y export base64.
- `src/app/admin/inventario-aprobaciones/AprobacionesClient.tsx`: botón accesible `Descargar aprobados (.xlsx)`, estado de exportación y descarga Blob.
- `src/test/vitest/actions.test.ts`: 4 casos P1 nuevos.
- `scripts/lib/inv-purga-aprobados.ts` (nuevo): censo, manifiesto write-once, whitelist cerrada, batches, asiento D2, paridad y validaciones CLI compartidas.
- `scripts/inv-purga-aprobados-censo.ts` (nuevo): CLI de censo read-only.
- `scripts/inv-purga-aprobados.ts` (nuevo): CLI de purga dry-run/`--apply` fail-closed.
- `src/test/vitest/inv-purga-aprobados.test.ts` (nuevo): tests puros P2/P3.
- `.planning/phases/051-inv-purga-aprobados/`: CONTEXT, planes 051-01..04, SUMMARY 051-01..04 y este CHANGELOG.

## Qué se reparó

- Ausencia de export XLSX de conteos aprobados en `/admin/inventario-aprobaciones`.
- Ausencia de un censo read-only reproducible con manifiesto hasheado y write-once para la purga.
- Ausencia de un ejecutor destructivo fail-closed con whitelist cerrada, preflight, ledger D2 append-only y post-paridad verificable.
- Validación de evidencia write-once antes de cualquier mutación destructiva (destino fuera del repo, sin archivos preexistentes).

## Qué se preservó intacto

- `firestore.rules`, `storage.rules`, `next.config.ts`, `package.json`, `package-lock.json`, `firestore.indexes.json`, `sw.js`, `src/lib/firebase-admin.ts`, `src/app/api/`, `src/lib/documentos/`, `src/lib/offline/**`, `functions/`, `bot-tiendalasmotos/**`, `src/app/admin/inventario-asesor/**`, `src/app/admin/prospectos`, `ProspectModal.tsx`.
- NAMING LOCK (52/52) y `REFERENCIA_SCHEMA_SHA256=1be94dea1ccee09e6f72f80be8f413333a6025e8588002547a70e092073ef7f5`.
- Colecciones intocables: `sys_admin_users` (solo lectura de validación), `creditos`, `prospectos`, `categorias_repuestos`, `auditoria_matching_visual`.
- Ledger append-only (`tx.create` únicamente); fichas `INGESTA_F2` protegidas; blobs `escaneo-*.jpg` y de `imagenes_referencia` fuera de toda purga.
- D1/D2 literales congelados; veredictos `INGESTA_F2`/`ALTA_APROBACION`; export write-once antes de `--apply`.
- Sin bump de versión en código (el bump documental corresponde al PSD final).

## Estado

`--apply` de P3 no ejecutado. Fase detenida tras P2 a la espera de certificación QWEN y autorización literal del Director.
