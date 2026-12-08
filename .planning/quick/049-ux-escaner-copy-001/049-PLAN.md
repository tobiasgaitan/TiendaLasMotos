---
task: 049
name: UX-ESCANEADOR-COPY-001 — Copy contextual por origen en EscanerCodigo
description: Corregir copy del modal 'Escanear código' para filtro, filtro-referencia, creacion, edicion. Cambio aislado de texto + tests render. No lógica, schemas, Server Actions, paquetes.
---

# Quick Task 049

## Objective

`EscanerCodigo.tsx`, copy actualmente hardcoded + `textoDestinoCodigo`, sólo distingue `filtro-referencia`. Reemplazar por `textoPorOrigen: Record<OrigenEscaneoCodigo,string>` + `{textoPorOrigen[origen]}`. Textos exactos:

- `filtro`: Apunta la cámara al código QR o de barras. El código se aplicará al filtro de Referencia Alternativa.
- `filtro-referencia`: Apunta la cámara al código QR o de barras. El código se aplicará al filtro de Referencia.
- `creacion`: Apunta la cámara al código QR o de barras. El código se normaliza y valida antes de agregarse a las referencias alternativas.
- `edicion`: Apunta la cámara al código QR o de barras. El código se normaliza y valida antes de agregarse o reemplazarse en las referencias alternativas.

## Task atómica

<task type="auto">
  <name>Copy dinámico por origen + tests render 4 orígenes</name>
  <files>src/components/inventario/EscanerCodigo.tsx, src/test/vitest/render/EscanerCodigo.render.test.tsx</files>
  <action>Replace only copy block lines 488-504. Add `it.each` 4 tests exact strings. Preserve title, className, structure, props, logic, imports, scanning, IA, schemas, Server Actions, `origen`, `referencia`, `referencia_alternativa`, `referencias_alternativas`, `filtro-referencia`, `filtro`, `creacion`, `edicion`. Lift §34.34.E.2 only for copy-only changes in this ticket.</action>
  <verify>npx vitest run --config vitest.render.config.mts src/test/vitest/render/EscanerCodigo.render.test.tsx && npx vitest run src/test/vitest/escaneo-codigo.test.ts && npx vitest run src/test/vitest/actions.test.ts && npx tsx src/test/utils/inventario-repuestos.test.ts && npm run test:ci && npx tsc --noEmit && npm run lint && npm run build && git diff --check</verify>
</task>

## Invariants

No `firestore.rules`, `firestore.indexes.json`, `package.json`, `package-lock.json`, `inventario-schemas`, `inventario-repuestos-schemas`, `codigos-escaneados`, `extraerCodigoDeImagen`, `crearRepuesto`, `editarRepuesto`, `InventarioRepuestosClient`, `CrearRepuestoModal`, `bot-tiendalasmotos`, `src/lib/offline`. No new field, type, prop, module, i18n, logic, test weakening, snapshot self-check. No commit of preexisting `read-financieras.mjs`.
