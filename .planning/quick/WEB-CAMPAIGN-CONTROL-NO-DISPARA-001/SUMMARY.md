# Quick Task WEB-CAMPAIGN-CONTROL-NO-DISPARA-001: Watchdog de 45 s y toasts en CampaignControl — Summary

**Executed:** 2026-12-27
**Status:** Complete (código/tests); UAT runtime beta pendiente de Tobias

## What Was Done

- **C1:** `const CAMPAIGN_RESPONSE_TIMEOUT_MS = 45_000` y `const CAMPAIGN_TIMEOUT_ERROR = new Error('CAMPAIGN_RESPONSE_TIMEOUT')` en scope de módulo.
- **C2:** `Promise.race([orchestrateCampaign(requestBody), timeoutPromise])`; el `.catch` de la promesa perdedora registra `console.error('[CampaignControl] watchdog: promesa perdedora rechazada', err)` cuando el watchdog ganó o la acción fue abortada por desmontaje. El toast de timeout es corto: «Sin respuesta del servidor. Recarga la página.».
- **C3:** `AbortController` por disparo en `watchdogRef`, cleanup en `useEffect` que aborta al desmontar y cancela el `setTimeout` mediante listener `abort`; el `finally` no hace `setIsSending(false)` si el componente fue abortado.
- **C4:** `requestBody` quedó byte-idéntico: `{ limit, template_a, template_b, language, phone_id }`; la llamada sigue siendo `orchestrateCampaign(requestBody)`.
- **Toasts sonner:** éxito `toast.success('Campaña masiva disparada.')`; error HTTP `toast.error('Error HTTP <status>. Revisa el log.')`; error sin status `toast.error(result.message ?? 'No se pudo disparar la campaña.')`; excepción de red `toast.error('Error de red: <message>')`; validación de límite `toast.error('El límite debe estar entre 1 y 500.')`.
- **Log final en todos los caminos:** éxito (respuesta del servidor), error HTTP (status + body crudo), timeout (`⏱ Sin respuesta del servidor tras 45 s...`), excepción de red (`❌ Error de red: ...`).
- **Botón:** `finally` re-habilita `isSending` en éxito, error HTTP, error de red y timeout; solo se omite si el componente fue desmontado.

## Files Modified

| File | Action | Description |
|------|--------|-------------|
| `src/components/admin/CampaignControl.tsx` | Modified | Watchdog 45 s, cleanup de montaje, toasts sonner y logs finales |

## Verification

- `npx tsc --noEmit` → EXIT 0.
- `npm run lint` → EXIT 0 (4 warnings preexistentes, 0 errores).
- `npm run test:ci` → EXIT 0 (560 unit + 111 render, 0 regresiones; no existe render test de CampaignControl).
- `npm run build` → EXIT 0 (Next 35/35).
- `git diff --check` → EXIT 0.
- `npx tsx scripts/slop_policy_gate.ts check` → PASS.
- No se añadieron tests nuevos: no existía render test de CampaignControl y `files_to_touch` acota el cambio a `CampaignControl.tsx`.

## Commits

- Fix: `73cdfa5` — `fix(campaign): watchdog de 45 s y toasts en CampaignControl (WEB-CAMPAIGN-CONTROL-NO-DISPARA-001)`
- Docs: `docs(quick): cierre WEB-CAMPAIGN-CONTROL-NO-DISPARA-001` (planning quick + STATE.md).

---
*Completed: 2026-12-27*
