# UAT runtime beta — WEB-SEC-SAVEFINANCIALPARAMS-GUARD-001

**Certificación:** QWEN-WEB-20261222-SEC-002 · **Prioridad:** CRITICAL · **Base:** origin/beta 9be3f39 (v8.9.23)

## Estado

- Evidencia local: COMPLETA (tests, tsc, lint, build).
- UAT runtime beta: CERTIFICADO por el Director (orden QWEN-WEB-20261222-SEC-002, 2026-12-22) para los escenarios 1 y 2. El escenario 3 no fue reportado en la certificación.

## Matriz

| # | Rol | Flujo | Resultado esperado | Resultado | Evidencia |
|---|-----|-------|--------------------|-----------|-----------|
| 1 | asesor activo (conexion@tiendalasmotos.com) | /admin/financial-parameters → editar → Guardar | toast de error "Permiso denegado: se requiere rol admin o superadmin activo"; sin persistencia al recargar | PASS | Certificación del Director (QWEN-WEB-20261222-SEC-002) |
| 2 | admin activo | mismo flujo | toast "Cambios guardados exitosamente"; persistencia al recargar | PASS | Certificación del Director (QWEN-WEB-20261222-SEC-002) |
| 3 | admin inactivo | mismo flujo | rechazo con mensaje de permiso; sin persistencia | PENDIENTE | Cubierto por test unitario; sin UAT reportado |

## Evidencia local (worktree ../TiendaLasMotos-savefinancial-001)

- Commit de código: ae990ff (PR #94, merge beta 2ebf800).
- `npx vitest run src/test/vitest/actions.test.ts`: 114 PASS (10 nuevos casos de guard).
- `npm run test:ci`: EXIT 0 (smoke + utils + 483 unit + 89 render).
- `npx tsc --noEmit`, `npm run lint`, `npm run build`, `git diff --check`: EXIT 0.

## Notas de ejecución

- Registrar los valores originales de la matriz antes de editar y restaurarlos después de la prueba del admin.
- Capturar el toast y una recarga posterior para certificar ausencia/presencia de persistencia.

## Promoción a producción (QWEN-WEB-20261222-SEC-002)

- Autorización: Director, orden de promoción `beta→main` (2026-12-22/23).
- Beta: PR #95 mergeado (merge `410b52c`); CI beta run `51199917835` success.
- Promoción: PR #96 `beta→main`, merge normal (NO squash) con bypass admin autorizado; merge commit `1928ccc`; mergedAt `2026-12-23T00:24:14Z`.
- CI producción: run `51207743717` (Deploy to Firebase Hosting) success.
- Headers verificados en `https://tiendalasmotos.com` (curl -I): `content-security-policy` (default-src 'self', object-src 'none', frame-ancestors 'none'), `cross-origin-opener-policy: same-origin`, `x-frame-options: DENY`, `x-content-type-options: nosniff`.
- PSD vigente: v8.9.25 con §34.44.
