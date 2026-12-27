# UAT.md — WEB-CAMPAIGN-CONTROL-NO-DISPARA-001

**Ticket:** WEB-CAMPAIGN-CONTROL-NO-DISPARA-001 · **Tipo:** UI_HOTFIX · **Fecha:** 2026-12-27
**Build previo reportado:** v8.9.46, commit 5f0cb84 (base del puente server-side)
**Fix local:** commit `73cdfa5` sobre rama `beta`

## Estado

**UAT runtime beta PENDIENTE.** Requiere redeploy del beta con el fix y ejecución de DevTools por Tobias.

## Pasos de la UAT runtime beta

1. Redeploy del beta con el fix (`73cdfa5`).
2. Abrir `/admin/prospectos` → pestaña Envío Masivo con recarga dura (Ctrl+Shift+R).
3. Clic en "Iniciar Envío Masivo" → POST visible en Red con header `Next-Action`.
4. El log de ejecución muestra línea de éxito o de error (nunca congelado en "Conectando con el Bot...").
5. Toast de confirmación visible; botón re-habilitado.
6. Caso negativo (sin sesión / back-end caído) → log `❌ HTTP ...` o `Permiso denegado` + `toast.error`.
7. Caso watchdog (Server Action muda > 45 s) → log `⏱ Sin respuesta del servidor tras 45 s...`, `toast.error('Sin respuesta del servidor. Recarga la página.')`, botón re-habilitado.
8. Coherence Score >= 0.95.

## Evidencia local ya obtenida

| Gate | Resultado |
| --- | --- |
| `npx tsc --noEmit` | EXIT 0 |
| `npm run lint` | EXIT 0 (4 warnings preexistentes) |
| `npm run test:ci` | EXIT 0 (560 unit + 111 render) |
| `npm run build` | EXIT 0 (35/35) |
| `git diff --check` | EXIT 0 |
| `npx tsx scripts/slop_policy_gate.ts check` | PASS |
