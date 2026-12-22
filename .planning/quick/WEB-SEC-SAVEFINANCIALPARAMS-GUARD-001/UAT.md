# UAT runtime beta — WEB-SEC-SAVEFINANCIALPARAMS-GUARD-001

**Certificación:** QWEN-WEB-20261222-SEC-002 · **Prioridad:** CRITICAL · **Base:** origin/beta 9be3f39 (v8.9.23)

## Estado

- Evidencia local: COMPLETA (tests, tsc, lint, build).
- UAT runtime beta: PENDIENTE de ejecución por el Director/operador autorizado. No se declara PASS sin salida real.

## Matriz

| # | Rol | Flujo | Resultado esperado | Resultado | Evidencia |
|---|-----|-------|--------------------|-----------|-----------|
| 1 | asesor activo (conexion@tiendalasmotos.com) | /admin/financial-parameters → editar → Guardar | toast de error "Permiso denegado: se requiere rol admin o superadmin activo"; sin persistencia al recargar | PENDIENTE | |
| 2 | admin activo | mismo flujo | toast "Cambios guardados exitosamente"; persistencia al recargar | PENDIENTE | |
| 3 | admin inactivo | mismo flujo | rechazo con mensaje de permiso; sin persistencia | PENDIENTE | |

## Evidencia local (worktree ../TiendaLasMotos-savefinancial-001)

- Commit de código: ae990ff
- `npx vitest run src/test/vitest/actions.test.ts`: 114 PASS (10 nuevos casos de guard).
- `npm run test:ci`: EXIT 0 (smoke + utils + 483 unit + 89 render).
- `npx tsc --noEmit`, `npm run lint`, `npm run build`, `git diff --check`: EXIT 0.

## Notas de ejecución

- Registrar los valores originales de la matriz antes de editar y restaurarlos después de la prueba del admin.
- Capturar el toast y una recarga posterior para certificar ausencia/presencia de persistencia.
