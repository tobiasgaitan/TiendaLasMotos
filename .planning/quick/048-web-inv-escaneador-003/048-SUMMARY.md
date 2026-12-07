# Quick Task 048 — WEB-INV-ESCANEADOR-003 — Summary

**Executed:** 2026-12-07
**Status:** Implementado localmente; gates locales verdes; UAT runtime beta física + Lighthouse + agent-eval pendientes/fallido no oculto.
**Scope:** extensión quick-047; no módulo nuevo; no commit.

## What Was Done

### 1. Capa pura `src/lib/inventario/codigos-escaneados.ts`

- `esUrlDeVerificacion()` detecta `/^https?:\/\//i`, trim, http/https; cualquier host.
- `MENSAJE_QR_URL_UN_SOLO_USO`:
  “Este QR es un enlace de verificación de autenticidad de TVS (de un solo uso), no un código de repuesto. Apuntá la cámara al código de barras o usá el código impreso (ej. N9030250).”
- `CODIGO_TVS_REGEX = /^N\d{7}$/i`.
- `extraerCodigoDeUrl()` revisa `URL.searchParams.values()`, sin romper casing de query param names.
- Query param sólo extrae si `referenciaSchema.safeParse(candidato).success` **and** patrón de producto:
  - `N\d{7}`;
  - `\d{6,8}`;
  - auteco/SAP alfanumérico.
- URL check precede `referenciaSchema`, `CANDIDATO_REGEX`, `SIN_CODIGO`, `CANDIDATO` false positives.
- URL rechazada: `ok=false`, `codigo=''`, `mensaje=MENSAJE_QR_URL_UN_SOLO_USO`.
- `interpretarCodigoIA` URL rechazada: `tipo='baja_confianza'`, `confianza=0.0`, `codigo=null`, `candidatos=[]`.
- URL query producto válido: `tipo='codigo'`, referencia normalizada, nunca URL.
- Real TVS QR `https://www.advantagetvs.com/Client/SP/frmValidtPart.aspx?iRcode=240330727975` rechazado; `iRcode=240330727975` **no** se confunde con `N\d{7}` ni `\d{6,8}`. Real printed `N9030250`. `iRcode` no es producto.
- No nuevo `CodigoValidado`, `ResultadoCodigoIA`, `tipo`, `motivo`, schema ni campo inventario. Añadidos `MENSAJE_QR_URL_UN_SOLO_USO`, `CODIGO_TVS_REGEX`, `esUrlDeVerificacion`, `extraerCodigoDeUrl`.
- Original `.99 / .90 / .80 / <.65`, `SIN_CODIGO`, `SIN_CODIGO_REGEX`, normalización `trim().toUpperCase()`, referenciaSchema, append, max 50, duplicado case-insensitive, maestra preservados.

### 2. Escáner `src/components/inventario/EscanerCodigo.tsx`

- `RESTRICCIONES_CAMARA_ALTA_RESOLUCION`:
  ```ts
  { video: { facingMode:'environment', width:{ ideal:1920 }, height:{ ideal:1080 } } }
  ```
- No `exact`, no `min`; `ideal`; baja resolución permitida.
- `RESTRICCIONES_CAMARA_POR_DEFECTO = { video:true }`.
- Retry **only** `OverconstrainedError`, `ConstraintNotSatisfiedError`.
- No retry `NotAllowedError`, `NotFoundError`, `NotReadableError`, `NotSupportedError`, `NotSupportedError`, error genérico.
- `@zxing/library` + `@zxing/browser` cargados dinámicamente; no package change; no CDN.
- `BrowserMultiFormatReader(hints)`.
- `POSSIBLE_FORMATS`, exactly:
  - `QR_CODE`
  - `EAN_13`
  - `CODE_128`
  - `EAN_8`
  - `CODE_39`
  - `DATA_MATRIX`
- No `TRY_HARDER`, no UPC/PDF417/AZTEC, no BrowserQRCodeReader.
- Callback usa `validarCodigoEscaneado`; QR URL no `onDetected`, no `onClose`, no `referenciaSchema`, no URL output; no se abre URL; `procesandoRef` sólo tras código válido; query producto válido permitido.
- `EAN_13` `11029238`.
- `filtro-referencia`, `filtro`, `creacion`, `edicion`, `referencia`, `referencia_alternativa`, `referencias_alternativas` no renombrados. Selector §34.34 reutilizado.
- `detenerCamara`, `controls.stop`, tracks `stop`, object URLs, `cancelado`, `procesandoRef` preservados; timeout 20 s no tocado. No auto-scan.
- No tocar `InventarioRepuestosClient`, `CrearRepuestoModal`.

### 3. Fase 2 `src/app/admin/inventario-repuestos/actions/extraerCodigoDeImagen.ts`

- Prompt original literal quick-047 conservado **por adición**, no reemplazado.
- Extensión OCR:
  - Si no hay barcode/QR producto, OCR printed product code.
  - `N\d{7}` TVS.
  - `\d{6,8}` o alfanumérico auteco/SAP.
  - Salida sólo código o `SIN_CODIGO`.
  - `N9030250`, `N5040900`; auteco `11029238`, `PGZ31210A7A00`, `47033776`.
  - QR verificación ignorado si printed legible; QR verificación no se convierte en referencia.
  - No URLs, `iRcode`, `FRMVALIDTPART`, `CLIENT`, `GENUINE`, `GASKET CLUTCH COVER`, precio `$343.000`, nombre/descripciones.
  - QR/barras plano contrato original.
- JS source escaping `\\d`; tests verifican string RUNTIME contiene `N\d{7}` + `\d{6,8}`, no sólo source.
- `SIN_CODIGO`, `SIN_CODIGO.` etc no se debilitan. `.99`,`.90`,`.80`,`.65`,`.4`,`.6`, prosa/múltiples intactos.
- URL echo model → `baja_confianza`, `MENSAJE_QR_URL_UN_SOLO_USO`, no schema.
- Output final `validarCodigoEscaneado`, `referenciaSchema`.
- Faraday intacto: `validarActor`, `requireActorInventario`, `verifyIdToken`, `requirePermiso`, origen, roles, URL HTTPS Firebase canónica, `firebasestorage.googleapis.com`, `inventario_repuestos/{email}/`, photo validation, max, `redirect:error`, `AbortSignal`, no writes.
- Photo `inventario_repuestos/{email}/escaneo-{timestamp}.jpg`, JPG, max 5 MB; no OCR automático; Fase2 sólo `Usar foto (IA)`.
- Timeouts 20 s + 30 s + 7 s + 18 s; `OPENROUTER` server-only; no external `advantagetvs.com`; no iRcode.
- No server filtering change; no schema change; no new field.

## Tests Added / Extended

### `src/test/vitest/escaneo-codigo.test.ts`

Original 19 preserved + 9 added. Added URL http/https, real TVS QR, no accidental CANDIDATO, no schema on URL, query params, invalids, confidence0, no `FRMVALIDTPART`/`CLIENT`/`IRCODE`/`HTTP(S)`, `N\d{7}`, `N9030250`, `N5040900`, EAN-13, `agregarCodigoEscaneado`.

### `src/test/vitest/render/EscanerCodigo.render.test.tsx`

Original 6 preserved + 11 added. Added QR URL http/https message/no apply/no close/no URL, constraints, `POSSIBLE_FORMATS`, retry, no retry, EAN-13 Referencia maestra. Original camera rejection, photo, SIN_CODIGO, cleanup tests intact.

### `src/test/vitest/actions.test.ts`

Original `PROMPT_EXACTO` contract extended, not removed; +2. Original `SIN_CODIGO`, fence/quote/prosa/múltiples, `.99/.90/.80`, `.65`, `baja_confianza`, `SIN_CODIGO`, no writes etc preserved. Added printed N9030250 + QR URL Fase2 tests.

### `src/test/utils/inventario-repuestos.test.ts`

No change required; existing quick-047 source contract `PROMPT_EXACTO`, SIN_CODIGO, original prompt, dynamic ZXing, Faraday, 50 etc passed. No test requirement reduced.

## Verification Output

```bash
npx vitest run src/test/vitest/escaneo-codigo.test.ts
```
**28 passed.** Original 19 + 9. Final full `test:unit` also runs it.

```bash
npx vitest run --config vitest.render.config.mts \
  src/test/vitest/render/EscanerCodigo.render.test.tsx
```
**17 passed.** Original 6 + 11.

```bash
npx vitest run src/test/vitest/actions.test.ts
```
**100 passed.** Full `test:unit` also runs it.

```bash
npx tsx src/test/utils/inventario-repuestos.test.ts
```
**ALL PASSED.** Full `test:ci` includes it.

```bash
npm run test:ci
```
**EXIT 0.** `test:smoke` + `test:utils` + **384 unit** + **82 render** + all earlier unit splits; baseline before change **373 unit + 71 render**. Logged `[offline]`, `[creditos]`, `[createUser]`, etc in intentionally negative test cases do not make command fail. No skipped test. Count increased; no original test reduced.

```bash
npx tsc --noEmit
```
**EXIT 0.**

```bash
npm run build
```
**EXIT 0.** Next.js `npm run build`, 34 pages, no type check skipped by us; type check separately run.

```bash
npm run lint
```
**EXIT 0.**

```bash
git diff --check
```
**EXIT 0.**

### Prohibited diff check

No diff in `firestore.rules`, `firestore.indexes.json`, `src/lib/actions/inventario-schemas.ts`, `src/lib/actions/inventario-repuestos-schemas.ts`, `src/lib/actions/crearRepuesto.ts`, `src/lib/actions/editarRepuesto.ts`, `InventarioRepuestosClient.tsx`, `CrearRepuestoModal.tsx`, `package.json`, `package-lock.json`, `bot-tiendalasmotos/**`, `src/lib/offline/**`, schema sources, or Firestore sources. Preexisting untracked `read-financieras.mjs` untouched.

### Chunk diferido

- ZXing still dynamic only; no ZXing in initial bundle.
- Separate ZXing chunk generated; current build size **457,462 bytes**; referenced inside dynamic `Promise.all(...).then(...)` loader for scanner.
- Baseline quick-048 pre-change separate ZXing chunk ~479 KB; actual current size recorded from `.next`, not inferred.
- Chunk loads only when scanner opens, not on `isOpen=false`; UAT DevTools must confirm first request after click.
- `next/dynamic ssr:false` call sites preserved; no Service Worker allowlist change.
- Lighthouse **not run**: `OBS-INV-ESCANEADOR-LIGHTHOUSE-001` vigente; no authenticated admin session; no fabricated score. Public fallback / no initial ZXing architecture checked in generated `.next`. Final UAT Lighthouse requires credentials.

### Agent eval / coherence

```bash
npm run agent-eval
```
Executed; **EXIT 1 E401 Unauthorized** fetching `@tobiasgaitan/agent-cli` from GitHub Packages; not hidden, not used as a green gate.

**Local Coherence 0.98:** canonical diff autopsy against quick-047, quick-048 approved plan, §34.33, §34.34, C1/C2/C3; no prohibited diffs; test counts increase; source/test match; no schema mismatch; safety + honesty preserved.
**Required final Coherence >= 0.97 pending** physical UAT + Lighthouse + agent-eval; no claim runtime certified.

## Observations

- `OBS-INV-ESCANEADOR-QR-URL-UNSOLOUSO-001` registered: TVS QR verification one-time URL; iRcode not product; no open; `iRcode=240330727975` not `N9030250`; printed `N9030250`; QR barcode/printed source; hint.
- `OBS-INV-ESCANEADOR-LIGHTHOUSE-001` remains.
- `OBS-INV-ESCANEADOR-BLOB-ORFANO-001` remains (storage delete false; Fase2 photo blob orphan; no relajación).
- `OBS-INV-ESCANEADOR-ASESOR-FILTRO-001` remains (action permits asesor filters; page admin-only).
- No telemetry/runtime logging added for OBS.

## UAT Runtime Beta Física (Pending; not claimed)

1. **Real auteco EAN-13 `11029238` / PLATO DE BOBINAS**
   - `filtro-referencia` Referencia maestra.
   - `onDetected('11029238')`.
   - `filtro` Referencia alternativa creación/edición.
   - `referencias_alternativas`.
   - no duplicate case-insensitive; no repetir maestra; max50; filter exact match.
   - **Not a screenshot.**
2. **Real TVS box N9030250 + QR verification + printed + iRcode + price + name**
   - printed `N9030250`.
   - QR `https://www.advantagetvs.com/Client/SP/frmValidtPart.aspx?iRcode=240330727975`.
   - QR hint; no open; no consume iRcode; no `referenciaSchema`; no `onDetected`.
   - no `240330727975`, no URL, no iRcode.
   - barcode/QR `N9030250` + printed `N9030250`.
   - `Usar foto (IA)`, not screenshot: output only `N9030250`, not QR URL / `240330727975` / `$343.000` / `GASKET CLUTCH COVER`.
   - if printed legible no `SIN_CODIGO`.
3. **Other physical** `N5040900`, `PGZ31210A7A00`, `47033776`, `CODE_128`, `EAN_8`, `CODE_39`, `DATA_MATRIX`, if box has them.
4. **Runtime session admin/superadmin** beta; console no hydration; DevTools Network no `advantagetvs.com`, no iRcode; Fase2 no TVS verification; Fase2 Firebase+OpenRouter only; no Firestore/Storage writes in action.
5. **Low-res / mobile / Overconstrained** high-res `ideal`, fallback `video:true`, no permission retry; no break.
6. **Lighthouse** `OBS-INV-ESCANEADOR-LIGHTHOUSE-001`, session admin; no score without output; chunk ZXing deferred ~457 KB; compare before/after initial route; document result.

## Files Modified

| File | Action | Description |
|---|---|---|
| `src/lib/inventario/codigos-escaneados.ts` | Modified | URL rejection, query product extraction, TVS regex, URL confidence0, message |
| `src/components/inventario/EscanerCodigo.tsx` | Modified | Hi-res, hints, retry, formats; no wiring changes |
| `src/app/admin/inventario-repuestos/actions/extraerCodigoDeImagen.ts` | Modified | Prompt OCR printed + URL rejection message; Faraday untouched |
| `src/test/vitest/escaneo-codigo.test.ts` | Extended | +9, preserve original 19 |
| `src/test/vitest/render/EscanerCodigo.render.test.tsx` | Extended | +11, preserve original 6 |
| `src/test/vitest/actions.test.ts` | Extended | prompt + OCR + QR URL + printed N9030250; original retained |
| `.planning/quick/048-web-inv-escaneador-003/048-PLAN.md` | Created | quick-048 atomic plan |
| `.planning/quick/048-web-inv-escaneador-003/048-SUMMARY.md` | Created | actual verified work + pending UAT |
| `.planning/STATE.md` | Modified | quick-048 row + last activity |
| `Documento_Maestro_Pagina.md` | Appended | §34.35, prior content unchanged |

---
*Completed local verification: 2026-12-07; physical UAT not run in this environment.*
