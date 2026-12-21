# Fase 051 — QWEN-WEB-20261222-001: Purga de aprobados pre-2026-12-04

**Ticket:** QWEN-WEB-20261222-001 · **Prioridad:** CRITICAL · **Tipo:** BACKEND_LOGIC
**Base:** `origin/beta@728e5400591f49c0db890044da68e3e7684b461d` (worktree limpio)
**Ejecutor:** OPENCODE (BUILDER) · **Certificación:** QWEN · **Autorización `--apply`:** Director

## Objetivo

Entregar en tres piezas verificables y un UAT beta con parada obligatoria:

1. **P1 (051-01):** export XLSX de conteos `aprobado` en `/admin/inventario-aprobaciones`
   con 17 columnas D1 congeladas, autorización Faraday Cage y descarga en cliente.
2. **P2 (051-02):** censo read-only con manifiesto write-once fuera del repo
   (`manifest.json`, `manifest.sha256`, `report.md`) que fija la whitelist cerrada.
3. **P3 (051-03):** script destructivo dry-run por defecto; `--apply` solo con
   autorización compuesta, manifiesto exacto, preflight fail-closed, batches ≤100,
   ledger append-only D2 y paridad post-ejecución.
4. **051-04:** UAT beta P1 + export persistido + P2; **STOP** para certificación QWEN y
   autorización literal del Director antes de ejecutar P3 `--apply`.

## Decisiones congeladas

| ID | Decisión |
|----|----------|
| D1 | Columnas XLSX literales (17): ID conteo, Fecha creación, Estado, Sede, Asesor email, Asesor UID, Referencia sugerida, Referencia confirmada, Descripción, Cantidad contada, Precio etiqueta física, Ubicación, Anotaciones, Foto URL, Documento inventario, Revisado por, Fecha revisión. Fechas `YYYY-MM-DD HH:mm:ss` America/Bogota; `null` → celda vacía. |
| D2 | Asiento ledger `CREATE` por batch en `historial_auditoria_inventario`, auto-ID, `coleccion_afectada='conteos_pendientes_repuestos'`, `documento_id='LOTE-PURGA-APROBADOS-PRE-2026-12-04'`, `referencia=null`, `conteo_id=null`, `operacion='CREATE'`, `datos_anteriores=null`, `datos_nuevos` con `ticket`, `lote`, `batch`, `batches_total`, `manifiesto_sha256`, `autorizado_por`, `ratificacion='§34.14.G'`, `supersede`, `nota`, arrays `conteos`/`fotos`/`fichas_f2`/`blobs` y counts, `campos_modificados=[]`, `registrado_por` UID actor, `registrado_por_email`, `creado_en`, `version:1`. Solo `tx.create`, nunca update/delete. |
| D3 | Whitelist P2/P3: `estado ∈ {aprobado, rechazado}` AND `creado_en < 2026-12-04T00:00:00-05:00` (`2026-12-04T05:00:00.000Z`). Fronterizas del 4-dic se reportan en `FRONTERIZAS_CONSERVADAS`. |
| D4 | Veredictos de fichas `inventario_repuestos`: `INGESTA_F2` si tiene `import_key` (protegida); `ALTA_APROBACION` si no tiene `import_key`, solo la referencian conteos de la whitelist y la FK está libre (purgable). |
| D5 | Blobs: cascada por `storage_path` exacto de fotos de la whitelist + huérfanos bajo `inventario_repuestos/` por igualdad exacta de nombre con docId purgado + `ae4b9d81-fe11-4817-93e7-8f0daa494b82.png`. Se excluyen `escaneo-*.jpg` y blobs de `imagenes_referencia` (reportados CONSERVADOS). |
| D6 | Evidencia P2/P3 write-once fuera del repo (`assertOutDirOutsideRepo`), `0444`, sin sobrescritura; `manifest.sha256` archivo separado. |
| D7 | `§34.14.G` ratifica la supersesión acotada de `OBS-PROD-UAT-T03-RESIDUALES` solo para la whitelist certificada; el ledger previo permanece y prohíbe update/delete. |

## Límites duros

- Prohibidos: `firestore.rules`, `storage.rules`, `next.config.ts`,
  `src/app/admin/prospectos`, `ProspectModal.tsx`, `src/lib/firebase-admin.ts`,
  `src/app/api/`, `src/lib/documentos/`, `sw.js`, `src/lib/offline/**`, `functions/`,
  `bot-tiendalasmotos/**`, `src/app/admin/inventario-asesor/**`, `package.json`,
  `package-lock.json`, `firestore.indexes.json`.
- Cero escrituras en `sys_admin_users` (solo lectura para validar actor), `creditos`,
  `prospectos`, `categorias_repuestos`, `auditoria_matching_visual`.
- NAMING LOCK intacto; sin bump de versión en código (solo PSD final); sin dependencias.
- **P3 `--apply` NO se ejecuta en esta fase.** Parada tras P2.

## Base live (solo lectura, 2026-12-21)

`conteos_pendientes_repuestos=51`, `fotos_inventario=51`,
`historial_auditoria_inventario=21288`, `inventario_repuestos=21257`.
Whitelist real: 2 conteos (`d29af48f-20c9-419a-b245-f437a78bd749` rechazado,
`f01eb5c8-b594-4efa-8e31-a06e720ca516` aprobado), 2 fotos espejo, 2 blobs espejo
+ 1 huérfano `ae4b9d81-fe11-4817-93e7-8f0daa494b82.png`. Ficha referenciada
`55eEUwbqwghfvRuz6HHI` con `import_key` → `INGESTA_F2`; `ALTA_APROBACION=0`.

## Gates de cierre

`npx tsc --noEmit`, `npm run lint`, `npm run test:ci ≥1113`, `npm run build`,
`git diff --check`, naming-lock 52/52, `inventario-matching-ast` PASS,
`offline-isolation` PASS, `grep -c '?\.'` en archivos nuevos = 0, `grep exceljs`
en `.next/static` = 0, `web_doc_sync check --live` EXIT 0, Coherence ≥0.90.
