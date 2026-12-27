---
task: WEB-CAMPAIGN-CONTROL-NO-DISPARA-001
name: Watchdog de 45 s y toasts en CampaignControl
description: UI_HOTFIX en CampaignControl.tsx para eliminar el silent hang del botón Iniciar Envío Masivo con watchdog de 45 s, cleanup al desmontar y toasts de éxito/error.
---

# Quick Task WEB-CAMPAIGN-CONTROL-NO-DISPARA-001: Watchdog de 45 s y toasts en CampaignControl

## Objective

El botón "Iniciar Envío Masivo" queda congelado en "Conectando con el Bot..." sin POST de Server Action visible cuando la promesa de `orchestrateCampaign` nunca se resuelve ni rechaza. Añadir un watchdog de 45 s y toasts de éxito/error (sonner ya montado en el layout raíz) para que todos los caminos terminen con log, toast y botón re-habilitado.

## Autopsia previa (HEAD bb85aa3, archivo íntegro 436 líneas)

- Botón habilitado; único guard `disabled={isSending}` (L388); `onClick={handleLaunch}` cableado (L387).
- `handleLaunch` llama a `orchestrateCampaign(requestBody)` (Server Action real en `src/app/actions/bot-bridge.ts`); todos los caminos pintan log (éxito L277-278, error HTTP L265-275, catch L280-283); `finally` re-habilita.
- Sin watchdog: no existía timeout ni `Promise.race`; una promesa pendiente congela `isSending=true` y el log en "Conectando con el Bot...".
- `public/sw.js` L58 ignora POST (`method !== 'GET'` → return); `<Toaster>` de sonner montado en `src/app/layout.tsx`; `toast` usado en componentes admin con mock `vi.mock('sonner', ...)` en render tests.
- No existe render test de `CampaignControl`.

## Tasks

<task type="auto">
  <name>Watchdog 45 s + toasts + cleanup de montaje en CampaignControl</name>
  <files>src/components/admin/CampaignControl.tsx</files>
  <action>Agregar CAMPAIGN_RESPONSE_TIMEOUT_MS = 45_000 y CAMPAIGN_TIMEOUT_ERROR en scope de módulo (C1); Promise.race entre orchestrateCampaign(requestBody) y timeout con catch forense console.error('[CampaignControl] watchdog: promesa perdedora rechazada', err) (C2); AbortController con useEffect cleanup para cancelar timeout al desmontar (C3); requestBody {limit, template_a, template_b, language, phone_id} intacto (C4); toasts sonner de éxito/error y log final en timeout/error/éxito.</action>
  <verify>npx tsc --noEmit && npm run lint && npm run test:ci && npm run build && git diff --check && npx tsx scripts/slop_policy_gate.ts check</verify>
  <done>Todos los gates EXIT 0; diff acotado a CampaignControl.tsx; UAT runtime beta documentada como pendiente.</done>
</task>

## Invariants

Sin cambios en `src/app/actions/bot-bridge.ts`, `src/app/actions.ts`, `src/lib/bot/**`, `bot-tiendalasmotos/**`, `functions/**`, firestore/storage rules, índices, `firebase.json`, `package*.json`, `next.config.ts`, `tsconfig.json`, `tailwind.config.ts`, `src/context/**`, `src/lib/auth/**`, `src/lib/firebase-admin.ts`. Contrato del body y NAMING LOCK intactos. §34.62 byte-idéntica. `OBS-WEB-REFACTOR-UAT-PARTIAL-EVIDENCE-001` permanece abierta hasta certificación runtime 6/6.

---
*Created: 2026-12-27*
