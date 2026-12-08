# Quick Task 049 — UX-ESCANEADOR-COPY-001 — Summary

**Date:** 2026-12-08
**Fix commit:** `3a6eaf0373bbc4784ad91ecbab598733e689f5c4` (`3a6eaf0`)
**Scope:** `src/components/inventario/EscanerCodigo.tsx` copy + `src/test/vitest/render/EscanerCodigo.render.test.tsx` + GSD docs.
**Baseline:** quick-048 `d66a020`, current `main`.
**Local atomic commits** on `feature/ux-escaner-copy-001`; no push / PR in this task unless separately requested. Fix + docs commits recorded.

## What was done

- Replaced `textoDestinoCodigo` + hardcoded common copy with `textoPorOrigen: Record<OrigenEscaneoCodigo, string>`.
- Render `{textoPorOrigen[origen]}` in existing `<p>`; title, className, structure, `ModalWrapper`, `isOpen`, `onClose`, `onDetected`, `origen`, props, imports unchanged.
- Exact copy:
  - `filtro` — `Apunta la cámara al código QR o de barras. El código se aplicará al filtro de Referencia Alternativa.`
  - `filtro-referencia` — `Apunta la cámara al código QR o de barras. El código se aplicará al filtro de Referencia.`
  - `creacion` — `Apunta la cámara al código QR o de barras. El código se normaliza y valida antes de agregarse a las referencias alternativas.`
  - `edicion` — `Apunta la cámara al código QR o de barras. El código se normaliza y valida antes de agregarse o reemplazarse en las referencias alternativas.`
- Added 4 `it.each` render tests; preserved all 17 existing tests. Original `UX-ESCANEADOR-COPY-001` partial commit `99e1598` remains in history; this quick completes all four origins.
- Restriction §34.34.E.2 lifted only for `UX-ESCANEADOR-COPY-001`, copy-only changes to `EscanerCodigo.tsx`; no other restriction removed.

## Verification output

### Test autopsy before changes

```text
EscanerCodigo.render.test.tsx: 17 passed (17); original quick-048 17, quick-047 original 6 + 11
EscanerCodigo pure: 28 passed (28); original quick-047 19 + quick-048 9
npm run test:ci baseline: EXIT 0; 384 unit + 82 render + smoke + utils
```

### Targeted tests after change

```text
npx vitest run --config vitest.render.config.mts \
  src/test/vitest/render/EscanerCodigo.render.test.tsx

Test Files  1 passed (1)
Tests      21 passed (21)
```

```text
npx vitest run src/test/vitest/escaneo-codigo.test.ts

Test Files  1 passed (1)
Tests      28 passed (28)
```

```text
npx vitest run src/test/vitest/actions.test.ts

Test Files  1 passed (1)
Tests     100 passed (100)
```

```text
npx tsx src/test/utils/inventario-repuestos.test.ts
inventario-repuestos.test.ts: ALL PASSED
```

### Full gates

```text
npm run test:ci

test:smoke ALL PASSED
test:utils  ALL PASSED
test:unit   384 passed (384); 17 files
test:render  86 passed (86); 7 files; +4 render
EXIT 0
```

```text
npx tsc --noEmit   EXIT 0
npm run lint       EXIT 0
npm run build      EXIT 0; 34 pages
git diff --check   EXIT 0
```

Full test output emitted in session. Intentionally printed negative-case logs (`[creditos]`, `[offline]`, `[createUser]`, `[vision-multimodal]`, `[vision]`, `[Firebase Admin]`, etc.) are not command failure; all `ALL PASSED`, all test files passed, EXIT 0.

## Canonical diff autopsia

`git diff HEAD^ HEAD` for fix commit shows only:

```text
src/components/inventario/EscanerCodigo.tsx
src/test/vitest/render/EscanerCodigo.render.test.tsx
```

Within source diff:
- removed `textoDestinoCodigo` + common hardcoded copy;
- added `textoPorOrigen`;
- render `{textoPorOrigen[origen]}`;
- no scanning logic, validation, ZXing, IA, timeout, camera constraints, Faraday, schema, `origen`, props, `title`, `className`, `ModalWrapper`, `isOpen`, `onClose`, `onDetected`, import changes.
- no `referencia`, `referencia_alternativa`, `referencias_alternativas` rename.

**Coherence:** 0.99 local autopsy vs PLANNER + ticket; no hidden discrepancies; physical UAT pending. Requirement threshold ≥0.97. No `agent-eval` run for this copy-only quick; earlier repo `agent-eval` E401 remains honestly registered in quick-048, not hidden.

## Prohibited files

No diff in `src/lib/inventario/codigos-escaneados.ts`, `extraerCodigoDeImagen`, `crearRepuesto`, `editarRepuesto`, `inventario-schemas`, `inventario-repuestos-schemas`, `InventarioRepuestosClient`, `CrearRepuestoModal`, `firestore.rules`, `firestore.indexes.json`, `package.json`, `package-lock.json`, `bot-tiendalasmotos`, `src/lib/offline`. Preexisting untracked `read-financieras.mjs` untouched and not committed.

## UAT runtime beta pending

1. admin/superadmin `/admin/inventario-repuestos`.
2. `filtro` Referencia Alternativa → exact `filtro` copy.
3. `filtro-referencia` Referencia → exact `filtro-referencia` copy.
4. `creacion` Nuevo Repuesto → exact `creacion` copy.
5. `edicion` alternativa existing → exact `edicion` copy.
6. Confirm scanning still works all 4 origins; no hydration; ZXing only on camera click.
