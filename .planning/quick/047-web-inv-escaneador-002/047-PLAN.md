---
task: 047
name: WEB-INV-ESCANEADOR-002 — Captura dual QR/barras en referencias alternativas
description: Escaneo local con @zxing/browser + fallback IA OpenRouter sobre foto cruda, mapeado a referencias_alternativas sin cambios de schema.
---

# Quick Task 047: WEB-INV-ESCANEADOR-002

## Objective

Implementar captura dual de códigos QR/barras en `/admin/inventario-repuestos`:

1. **Fase 1:** escaneo local determinista con `@zxing/browser` cargado dinámicamente.
2. **Fase 2:** si la cámara falla o expira (20 s), foto cruda → Firebase Storage → Server Action stateless → OpenRouter → código validado.

Todo se mapea al array existente `referencias_alternativas`. Cero campos nuevos, cero cambios de schema, rules o indexes.

## Decisiones vinculantes

- Librería: `@zxing/browser@0.2.1` + `@zxing/library@0.23.0` exactas.
  - **Autorización explícita del ticket** para modificar `package.json` y `package-lock.json`.
  - La alternativa CDN fue descartada por **SSOT §10.E (PWA/Service Worker)**: el escáner debe funcionar con el chunk cacheado y no depender de red en runtime; además evita riesgo CSP/SRI y permite importación dinámica bundleada.
- Confianza IA determinista: exacto `0.99`, fence `0.90`, comillas `0.80`, prosa/múltiples `< 0.65` → rechazo.
- Acceso: `/admin/inventario-repuestos` permanece solo admin/superadmin. La action permite asesor en `origen=filtro`; se documenta que hoy no existe ruta de asesor a esa página.
- Ruta Storage IA: `inventario_repuestos/{email}/escaneo-{timestamp}.jpg` (prefijo canónico ya validado por `storage.rules`). No se crea prefijo temporal.
- Prompt OpenRouter literal, sin modificaciones.
- Timeouts: cliente 30 s (O-29 / §10.G.10); servidor 7 s descarga + 18 s OpenRouter = 25 s < 30 s.
- Límite de 50 alternativas por repuesto (mismo límite del schema).

## Invariantes

- NAMING LOCK: `referencias_alternativas` (Firestore) y `referencia_alternativa` (TS) inmutables.
- No tocar `firestore.rules`, `firestore.indexes.json`, `inventario-repuestos-schemas.ts`, `crearRepuesto.ts`, `editarRepuesto.ts`, `bot-tiendalasmotos/**`, `src/lib/offline/**`.
- `textoCatalogoSchema` y `referenciaSchema` inmutables. La normalización ocurre antes de validar, no dentro del schema.
- Server Action IA: stateless, solo lectura de URL + OpenRouter. Cero escrituras Firestore/Storage.
- Faraday Cage: `verifyIdToken` + `requirePermiso` + HTTPS canónico `firebasestorage.googleapis.com` + prefijo `inventario_repuestos/{email}/`.
- Escaneo solo por acción explícita del usuario (clic en cámara), nunca automático.

## Archivos

**Nuevos**

- `src/lib/inventario/codigos-escaneados.ts`
- `src/components/inventario/EscanerCodigo.tsx`
- `src/app/admin/inventario-repuestos/actions/extraerCodigoDeImagen.ts`
- `src/test/vitest/escaneo-codigo.test.ts`
- `src/test/vitest/render/EscanerCodigo.render.test.tsx`
- `src/test/vitest/render/CrearRepuestoModal.render.test.tsx`

**Modificados**

- `package.json`, `package-lock.json`
- `src/app/admin/inventario-repuestos/InventarioRepuestosClient.tsx`
- `src/components/inventario/CrearRepuestoModal.tsx`
- `src/test/utils/inventario-repuestos.test.ts`
- `src/test/vitest/actions.test.ts`
- `.planning/STATE.md`
- `Documento_Maestro_Pagina.md` (addendum mínimo §34.33)

## Tasks

<task type="auto">
  <name>Tarea 1 — Dependencias + helpers puros</name>
  <files>package.json, package-lock.json, src/lib/inventario/codigos-escaneados.ts, src/test/vitest/escaneo-codigo.test.ts</files>
  <action>
    Instalar `@zxing/browser@0.2.1` y `@zxing/library@0.23.0` con versiones exactas.
    Crear helpers puros: normalización trim/uppercase, validación con `referenciaSchema`, append idempotente (duplicados case-insensitive, exclusión de maestra, límite 50), parser determinista de respuesta IA (`SIN_CODIGO`, fence, comillas, prosa, múltiples candidatos) y umbral 0.65.
    Cubrir los cuatro códigos físicos: `N5040900`, `11029238`, `PGZ31210A7A00`, `47033776`.
  </action>
  <verify>npx vitest run src/test/vitest/escaneo-codigo.test.ts</verify>
  <done>Todos los tests puros pasan; package.json/package-lock reflejan las versiones exactas.</done>
</task>

<task type="auto">
  <name>Tarea 2 — Server Action IA + componente escáner</name>
  <files>src/app/admin/inventario-repuestos/actions/extraerCodigoDeImagen.ts, src/components/inventario/EscanerCodigo.tsx, src/test/vitest/actions.test.ts, src/test/vitest/render/EscanerCodigo.render.test.tsx</files>
  <action>
    Crear la Server Action stateless con Faraday Cage completo, validación de URL/prefijo, descarga con límites, prompt literal, OpenRouter y parser determinista. Cero escrituras.
    Crear `EscanerCodigo` con cámara (`@zxing/browser` importado dentro del efecto), timeout local de 20 s, fallback foto IA, subida canónica a Storage, timeout cliente de 30 s, limpieza de tracks/URLs y accesibilidad.
    Ampliar `actions.test.ts` y añadir el render test del escáner.
  </action>
  <verify>npx vitest run src/test/vitest/actions.test.ts && npx vitest run --config vitest.render.config.mts src/test/vitest/render/EscanerCodigo.render.test.tsx</verify>
  <done>Action y escáner cubiertos; sin escrituras Firestore/Storage en la action.</done>
</task>

<task type="auto">
  <name>Tarea 3 — Wiring UI + integración + docs</name>
  <files>src/app/admin/inventario-repuestos/InventarioRepuestosClient.tsx, src/components/inventario/CrearRepuestoModal.tsx, src/test/utils/inventario-repuestos.test.ts, src/test/vitest/render/CrearRepuestoModal.render.test.tsx, .planning/STATE.md, Documento_Maestro_Pagina.md</files>
  <action>
    Integrar iconos de cámara en filtro, alta y edición inline con `next/dynamic(..., { ssr:false })`.
    Aplicar append idempotente y exclusión de maestra en la UI; toasts para duplicado/inválido/límite.
    Añadir tests estáticos y render de append idempotente.
    Actualizar STATE, SUMMARY y addendum §34.33 con OBS y UAT.
  </action>
  <verify>npx tsx src/test/utils/inventario-repuestos.test.ts && npm run test:ci && npm run build && npx tsc --noEmit && npm run lint</verify>
  <done>Gates completos en EXIT 0; documentación y OBS registradas.</done>
</task>

## Observaciones registradas

- `OBS-INV-ESCANEADOR-BLOB-ORFANO-001`: `storage.rules` no permite delete. Cada foto IA deja un blob. Impacto mínimo (<5 MB, uso esporádico). Ticket futuro de limpieza.
- `OBS-INV-ESCANEADOR-ASESOR-FILTRO-001`: la action permite asesor en `origen=filtro`, pero la página bloquea con `esAdmin`. No bloqueante.
- `OBS-INV-ESCANEADOR-LIGHTHOUSE-001`: Lighthouse admin requiere sesión autenticada. Si no hay credenciales de prueba, se documenta la limitación y se mide chunk diferido + página pública.

## UAT runtime beta

1. Icono cámara visible en filtro “Referencia Alternativa”.
2. Icono cámara visible en “Nuevo Repuesto” junto a “+ Agregar referencia”.
3. Icono cámara por fila y junto a “+ Alternativa” en edición inline.
4. Escanear caja física (QR o barras) → string en input.
5. Guardar → persiste en `referencias_alternativas` sin duplicados.
6. Filtrar por código escaneado → repuesto exacto (paridad T-01 / §34.11).
7. Si Fase 1 falla o expira 20 s → aparece “Usar foto (IA)”.
8. Foto cruda → OpenRouter → código inyectado.
9. `SIN_CODIGO` o confianza < 0.65 → alerta + input vacío.
10. Cero errores de hidratación en consola.

---
*Created: 2026-12-03*
