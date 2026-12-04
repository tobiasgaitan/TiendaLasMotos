# Quick Task 047 — SUMMARY

**Ticket:** WEB-INV-ESCANEADOR-002 — Captura dual QR/códigos de barras
**Fecha:** 2026-12-03
**Estado:** IMPLEMENTADO LOCALMENTE; deploy beta y UAT de cámara pendientes.
**Commits:** `43442e5` (helpers + deps), `feb81f2` (action + escáner), `9cae466` (UI + tests + docs).

## Alcance entregado

- Escaneo local con `@zxing/browser@0.2.1` + `@zxing/library@0.23.0` exactas, cargado con `next/dynamic(..., { ssr:false })` y `await import()` dentro del efecto. Cero peso en el bundle inicial.
- Fallback “Usar foto (IA)”: foto cruda normalizada a JPG → `inventario_repuestos/{email}/escaneo-{timestamp}.jpg` → Server Action stateless → OpenRouter con el prompt literal del ticket.
- Normalización `trim().toUpperCase()` antes de `referenciaSchema`; append idempotente case-insensitive; exclusión de la maestra; máximo 50 alternativas; toasts para duplicado/maestra/inválido/límite.
- Iconos de cámara en filtro “Referencia Alternativa”, modal de alta y edición inline (por fila y para nueva alternativa).
- Timeouts: 20 s de cámara, 30 s de cliente, 7 s de descarga + 18 s de OpenRouter en servidor.
- Confianza IA determinista: exacto 0.99, fence 0.90, comillas 0.80; prosa/múltiples <0.65 y `SIN_CODIGO` se rechazan con alerta.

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
- `Documento_Maestro_Pagina.md` (§34.33)

## Seguridad

- Faraday Cage: `verifyIdToken` + `requirePermiso`; `origen=filtro` ⇒ `read` (admin/superadmin/asesor), `origen=creacion` ⇒ `create`, `origen=edicion` ⇒ `update`.
- URL solo `https://firebasestorage.googleapis.com` con prefijo `inventario_repuestos/{email}/`.
- Action IA sin `getDb`, sin SDKs de escritura, sin `uploadBytes`: cero escrituras Firestore/Storage.
- `firestore.rules`, `firestore.indexes.json`, schemas, acciones CRUD, bot y offline intactos.

## Gates

| Gate | Resultado |
|---|---|
| `npx vitest run src/test/vitest/escaneo-codigo.test.ts` | 19/19 |
| `npx vitest run src/test/vitest/actions.test.ts` | 97/97 |
| Render escáner | 6/6 |
| Render alta | 3/3 |
| `npx tsx src/test/utils/inventario-repuestos.test.ts` | ALL PASSED |
| `npm run test:ci` | 372 unit + 71 render |
| `npx tsc --noEmit` | EXIT 0 |
| `npm run lint` | EXIT 0 |
| `npm run build` | EXIT 0 |
| `git diff --check` | EXIT 0 |

**Coherence:** 0.98 por autopsia de diff canónico. `npm run agent-eval` falló con 401 Unauthorized (paquete privado de GitHub).

**Lighthouse:** no ejecutado sobre la ruta admin por requerir sesión autenticada y no contar con credenciales de prueba en esta sesión. Verificación sustituta: el manifest de la ruta lista 12 chunks y ninguno contiene ZXing; el chunk de 479 KB con los lectores permanece diferido.

## Observaciones

- `OBS-INV-ESCANEADOR-BLOB-ORFANO-001`: `storage.rules` no permite delete; cada foto IA deja un blob (<5 MB, esporádico). Limpieza en ticket futuro.
- `OBS-INV-ESCANEADOR-ASESOR-FILTRO-001`: la action permite asesor en `origen=filtro`, pero la página sigue siendo admin-only. No bloqueante.
- `OBS-INV-ESCANEADOR-LIGHTHOUSE-001`: Performance autenticado pendiente en UAT beta.

## UAT pendiente

1. Escanear caja física (QR y barras) en filtro, alta y edición inline.
2. Verificar persistencia en `referencias_alternativas` sin duplicados ni maestra repetida.
3. Filtrar por el código escaneado y obtener el repuesto exacto.
4. Simular fallo/timeout de cámara y completar el fallback de foto IA.
5. Confirmar alerta e input vacío con `SIN_CODIGO` o confianza <0.65.
6. Consola sin errores de hidratación.
