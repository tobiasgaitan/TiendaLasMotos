# WEB-SEC-CONFIG-PRECEDENCE-001
**Estado:** COMPLETADO (2026-12-23)
**Prioridad:** HIGH
**Origen:** OBS-WEB-SEC-CONFIG-GENERAL-INFO-WRITE-AUTH-001 (WEB-SEC-FIREBASE-HARDENING-001)
**Causa raíz:** Las reglas específicas de configuracion/general_info y configuracion/general/sedes/** preceden a la regla endurecida configuracion/{document=**}, permitiendo escritura a cualquier usuario autenticado (incluido admin inactivo).
**Alcance:** Modificar firestore.rules para que configuracion/general_info y configuracion/general/sedes/** requieran esAdminActivo() en escritura.
**Restricciones:** NAMING LOCK intacto, God Nodes blindados, deploy solo a beta primero.

## Plan atómico ejecutado

Diff de 2 líneas en `firestore.rules` (L84/L85): `allow write: if request.auth != null` → `allow write: if esAdminActivo()`. `allow read: if true`, helpers, comentarios y la regla padre L86 intactos.

```diff
-    match /configuracion/general/sedes/{document=**} { allow read: if true; allow write: if request.auth != null; }
-    match /configuracion/general_info { allow read: if true; allow write: if request.auth != null; }
+    match /configuracion/general/sedes/{document=**} { allow read: if true; allow write: if esAdminActivo(); }
+    match /configuracion/general_info { allow read: if true; allow write: if esAdminActivo(); }
```

## Autopsia previa

`grep -nE "match /configuracion/|write: if (request.auth != null|true)" firestore.rules`: dentro de `configuracion/` solo L84 y L85 eran laxas; ninguna regla con `write: if true`. La única otra coincidencia de `write: if request.auth != null` está en L48 (`pagina/catalogo/items`), fuera de alcance y sin tocar.

## Evidencia de emulador (14/14 PASS)

`firebase emulators:exec --only firestore --project demo-tiendalasmotos` con `@firebase/rules-unit-testing` (arnés temporal fuera del repo; `sys_admin_users` sembrado con reglas deshabilitadas):

| Caso | Esperado | Obtenido | Resultado |
|------|----------|----------|-----------|
| write configuracion/general_info [Anónimo] | denegado | denegado | PASS |
| write configuracion/general/sedes/sede-1 [Anónimo] | denegado | denegado | PASS |
| write configuracion/general_info [Autenticado sin perfil] | denegado | denegado | PASS |
| write configuracion/general/sedes/sede-1 [Autenticado sin perfil] | denegado | denegado | PASS |
| write configuracion/general_info [Asesor activo] | denegado | denegado | PASS |
| write configuracion/general/sedes/sede-1 [Asesor activo] | denegado | denegado | PASS |
| write configuracion/general_info [Admin inactivo] | denegado | denegado | PASS |
| write configuracion/general/sedes/sede-1 [Admin inactivo] | denegado | denegado | PASS |
| write configuracion/general_info [Admin activo] | permitido | permitido | PASS |
| write configuracion/general/sedes/sede-1 [Admin activo] | permitido | permitido | PASS |
| write configuracion/general_info [Superadmin activo] | permitido | permitido | PASS |
| write configuracion/general/sedes/sede-1 [Superadmin activo] | permitido | permitido | PASS |
| read configuracion/general_info [Anónimo] | permitido | permitido | PASS |
| read configuracion/general/sedes/sede-1 [Anónimo] | permitido | permitido | PASS |

## Gates

- `npm run lint` → EXIT 0.
- `git diff --check` → EXIT 0.
- `git diff firestore.rules` → exactamente 2 inserciones, 2 eliminaciones, un solo archivo.
- `npx tsc --noEmit` → EXIT ≠ 0 por 34 errores **preexistentes del entorno local** (zod 4.6.7 instalado frente a `^3.24.1`; `exceljs` ausente; firebase 13.5.1 frente a `^11.1.0`; firebase-admin 14.7.0). Evidencia: la salida es byte-idéntica con y sin el cambio (`diff` vacío sobre el árbol limpio) y `firestore.rules` no es consumido por tsc. No lo introduce este ticket.

## Coherence Score

**0.96**: criterios verificados = emulador 14/14, lint EXIT 0, `git diff --check` EXIT 0, diff exacto de 2 líneas en un archivo, invariantes intactos. Único criterio no verde: `tsc`, demostrado preexistente y ajeno al diff.

## Invariantes

Sin cambios en `src/**`, `functions/**`, `package.json`, `package-lock.json`, `firestore.indexes.json`, `storage.rules`, `bot-tiendalasmotos/**` ni workflows. Sin `firebase deploy`. Archivos untracked preexistentes no commiteados.

## Commits

- Código: `396f55f` (solo `firestore.rules`).
- Documentación GSD quick: commit separado (este archivo, `STATE.md`, `ROADMAP.md`).
