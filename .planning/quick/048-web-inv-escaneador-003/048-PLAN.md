---
task: 048
name: WEB-INV-ESCANEADOR-003 — QR URL TVS, resolución, formatos y OCR impreso
description: Elevar resolución de cámara, restringir formatos ZXing, clasificar QRs http/https sin validar como referencia y extender OCR Fase 2 al código impreso. Corrección sobre quick-047; no módulo nuevo.
---

# Quick Task 048: WEB-INV-ESCANEADOR-003

## Objective

Corregir la decodificación local con `width/height ideal 1920x1080`, `facingMode:'environment'`, hints `QR_CODE/EAN_13/CODE_128/EAN_8/CODE_39/DATA_MATRIX`, fallback `video:true` sólo ante `OverconstrainedError`; clasificar URLs http/https antes de `referenciaSchema`; mantener QR de verificación TVS one-time sin abrirlo, usar EAN-13/CODE_128 o código impreso `N\d{7}`; extender OCR printed Fase 2 sin cambiar schemas ni contratos persistentes.

## Invariants

- `referencias_alternativas`, `referencia_alternativa`, `referenciaSchema`, `textoCatalogoSchema`, `inventario_repuestos` inmutables.
- No `firestore.rules`, `firestore.indexes.json`, `crearRepuesto`, `editarRepuesto`, `InventarioRepuestosClient`, `CrearRepuestoModal`, `bot-tiendalasmotos/**`, `src/lib/offline/**`, `package.json`, `package-lock.json`.
- `@zxing/browser@0.2.1` + `@zxing/library@0.23.0`, dynamic import, no CDN.
- Faraday Cage Fase 2 intacto; zero Firestore/Storage writes in server action; Storage upload cliente existente.
- Timeouts 20 s / 30 s / 7 s + 18 s; max 50; duplicates case-insensitive; no master repeat.
- Original scanner `.99/.90/.80/<.65`, `SIN_CODIGO`, `SIN_CODIGO_REGEX`; add URL confidence `0.0`, `candidatos=[]`, `codigo=null`.
- URL query product only if `referenciaSchema.safeParse(candidato).success` AND product pattern (`N\d{7}`; `\d{6,8}`; auteco/SAP alphanumeric). Real `iRcode=240330727975` not product; real printed `N9030250`. Never parse real iRcode as `N\d{7}` or `\d{6,8}`.
- URL `MENSAJE_QR_URL_UN_SOLO_USO`; no `CANDIDATO_REGEX` fallback for URL; no `onDetected` for QR verification URL unless query param contains actual valid product code.
- OBS `OBS-INV-ESCANEADOR-QR-URL-UNSOLOUSO-001`, `OBS-INV-ESCANEADOR-LIGHTHOUSE-001`, `OBS-INV-ESCANEADOR-BLOB-ORFANO-001`, `OBS-INV-ESCANEADOR-ASESOR-FILTRO-001`.
- `filtro-referencia` Referencia maestra; `filtro` Referencia alternativa; no duplicate selector.

## Tasks

<task type="auto">
  <name>Task 1 — Capa pura URL + patrón + confianza 0.0</name>
  <files>src/lib/inventario/codigos-escaneados.ts, src/test/vitest/escaneo-codigo.test.ts</files>
  <action>Add `esUrlDeVerificacion`, `extraerCodigoDeUrl`, `CODIGO_TVS_REGEX`, `MENSAJE_QR_URL_UN_SOLO_USO`. Check http/https `/^https?:\/\//i` before schema/CANDIDATO_REGEX. Preserve URL query param name casing. Scan query param values. Test actual TVS QR `https://www.advantagetvs.com/Client/SP/frmValidtPart.aspx?iRcode=240330727975`, `?code=240330727975` rejection, `?code=N9030250`, `?iRcode=N9030250`, `?code=11029238`, `?code=PGZ31210A7A00`, `?code=240330727975&code=N5040900`, invalids, `N\d{7}`, EAN-13, URL confidence 0.0 + `esConfianzaSuficiente(0)=false`, no falsos `FRMVALIDTPART`/`CLIENT`/`IRCODE`/`HTTP(S)`. Keep all 19 original tests.</action>
  <verify>npx vitest run src/test/vitest/escaneo-codigo.test.ts</verify>
</task>

<task type="auto">
  <name>Task 2 — ZXing alta resolución + hints + fallback + URL UX</name>
  <files>src/components/inventario/EscanerCodigo.tsx, src/test/vitest/render/EscanerCodigo.render.test.tsx</files>
  <action>Add `RESTRICCIONES_CAMARA_ALTA_RESOLUCION` `{video:{facingMode:'environment',width:{ideal:1920},height:{ideal:1080}}}`; `RESTRICCIONES_CAMARA_POR_DEFECTO` `{video:true}`. Retry only `OverconstrainedError`,`ConstraintNotSatisfiedError`. Constructor `BrowserMultiFormatReader` `POSSIBLE_FORMATS`. Reuse `validarCodigoEscaneado`. Keep lazy ZXing. Tests constraints, formats, URL http/https, no apply/close, no URL input, EAN-13 `11029238` on `filtro-referencia`, fallback, no retry `NotAllowedError`/`NotFoundError`/`NotReadableError`/`NotSupportedError`. Keep all 6 original tests.</action>
  <verify>npx vitest run --config vitest.render.config.mts src/test/vitest/render/EscanerCodigo.render.test.tsx</verify>
</task>

<task type="auto">
  <name>Task 3 — Fase 2 OCR impreso + contratos + gates + docs</name>
  <files>src/app/admin/inventario-repuestos/actions/extraerCodigoDeImagen.ts, src/test/vitest/actions.test.ts, src/test/utils/inventario-repuestos.test.ts, Documento_Maestro_Pagina.md, .planning/STATE.md</files>
  <action>Append OCR instruction to original literal prompt. `SIN_CODIGO` or only product code. `N\d{7}` TVS; `\d{6,8}` or alfanumérico auteco/SAP. Printed `N9030250`, `N5040900`; auteco `11029238`, `PGZ31210A7A00`, `47033776`. Prefer printed product over QR verification URL; QR plain contract unchanged. Reject URLs, iRcode, `FRMVALIDTPART`, precios `$343.000`, names/descriptions, `GASKET CLUTCH COVER`, `GENUINE`. JS source `\\d`; inspect RUNTIME prompt for `N\d{7}` + `\d{6,8}`. Server URL message uses `MENSAJE_QR_URL_UN_SOLO_USO`. No schema changes. `SIN_CODIGO`, `SIN_CODIGO.` etc original tests. Final docs quick-048 + §34.35 + OBS. Register no telemetry. UAT physical + Lighthouse pending honest.</action>
  <verify>npx vitest run src/test/vitest/actions.test.ts && npx tsx src/test/utils/inventario-repuestos.test.ts && npm run test:ci && npm run build && npx tsc --noEmit && git diff --check</verify>
</task>

---
*Created: 2026-12-07*
