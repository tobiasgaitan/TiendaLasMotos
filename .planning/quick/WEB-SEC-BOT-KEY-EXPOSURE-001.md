# WEB-SEC-BOT-KEY-EXPOSURE-001

**Estado:** IMPLEMENTADO — UAT runtime beta pendiente de certificación del Director (Tobias)
**Prioridad:** CRITICAL (ARCHITECTURE)
**Origen:** OBS-WEB-SEC-ENV-PROD-SHARED-BOT-KEY-001 / §34.42 Fase 5
**Causa raíz:** 6 call sites en 5 componentes `'use client'` consumían la variable pública del bot y la enviaban en `X-Admin-API-Key` al Cloud Run; al ser `NEXT_PUBLIC_*`, quedaba embebida en el bundle JS visible en DevTools.
**Alcance:** Puente server-side con Server Actions para flujos admin, disparo server-side dentro de `submitLead` (`after()`) para flujos públicos, renombre a `BOT_API_KEY` server-only, actualización de workflow/env/tests/docs/pin.
**Restricciones:** NAMING LOCK, perímetro del bot, ledgers append-only y archivos prohibidos intactos; sin rotación física de clave; sin purgas/backfills.

## Autopsia previa (baseline)

- `npm run test:ci` → EXIT 0: smoke/utils PASS, unit 528/528 (29 archivos), render 106/106 (12 archivos).
- `grep -rn 'NEXT_PUBLIC_BOT_API_KEY' src/` → 9 coincidencias (6 call sites + comentario de test + test stub/assertions).
  - `src/app/admin/prospectos/page.tsx` (L201 handleOrchestrate, L266 handleBotToggle)
  - `src/components/LeadForm.tsx` (L62 notificarBotEnSegundoPlano)
  - `src/components/admin/CampaignControl.tsx` (L53 ADMIN_API_KEY)
  - `src/components/admin/ProspectModal.tsx` (L237 handleBotReactivation)
  - `src/components/SmartQuotaSlider.tsx` (L274 handleWhatsapp)
- Cobertura existente: solo `LeadForm.render.test.tsx` cubría un componente afectado; sin render tests para Prospectos, CampaignControl, ProspectModal ni SmartQuotaSlider.
- Entorno: `.env.local` (ignorado) contenía la clave antigua; `.env.production` ausente por diseño (retirado en `464a8ae`, gitignored); `.env.example` ausente; `.github/workflows/deploy-beta.yml` mapeaba la variable pública en Build (L103) y Deploy (L129).

## Cambios

- `src/app/actions/bot-bridge.ts` (nuevo, `'use server'`): `orchestrateCampaign` y `resetBotHandoff`.
  - Guard fail-closed: cookie `__session` → `verifySessionCookie` → email canónico → `sys_admin_users/{email}` por docId con `active === true` y `resolverRol` en `admin`/`superadmin` → `requirePermiso(actor, 'sys_admin_users', 'read')` con rol resultante admin/superadmin.
  - Input validado con Zod estricto; bodies preservados: individual `{targets,template_a,template_b,phone_id,language}`, masivo `{limit,template_a,template_b,language,phone_id}`, handoff `{phone,status}`.
  - `BOT_API_KEY` leído solo en servidor e inyectado en header canónico `X-Admin-API-Key`; errores y respuestas no filtran la clave.
- `src/app/actions.ts`: `submitLead` agenda con `after()` de `next/server` el aviso al bot tras persistir, solo para `origen` `WEB_COTIZADOR_MODAL` (payload `{phone,name,moto,template_name:'contactos_impulsa'}`) y `WEB_COTIZADOR_PRO` (payload `{campaign_id:'contactos_impulsa',phones:[...]}`); fallos aislados sin alterar la confirmación.
- `src/components/LeadForm.tsx` y `src/components/SmartQuotaSlider.tsx`: eliminados los fetches cliente y toda referencia a la clave.
- `src/app/admin/prospectos/page.tsx` (handleOrchestrate, handleBotToggle), `src/components/admin/CampaignControl.tsx`, `src/components/admin/ProspectModal.tsx`: migrados a las Server Actions; sin clave/header en cliente.
- `src/test/vitest/render/LeadForm.render.test.tsx`: eliminado stub público y aserciones de fetch cliente; conserva contrato FormData y éxito inmediato.
- `src/test/vitest/actions.test.ts`: consolidados 12 tests nuevos (submitLead + after/payloads/fallos, guard admin/superadmin, denegaciones, fail-closed, header canónico, errores backend).
- `.env.local`: renombre operativo a `BOT_API_KEY` (valor no expuesto). `.env.example`: placeholder `BOT_API_KEY=` con nota server-only.
- `.github/workflows/deploy-beta.yml`: Build y Deploy usan `BOT_API_KEY: ${{ secrets.BOT_API_KEY }}`.
- `Documento_Maestro_Pagina.md`: §34.59 + bump línea 2 a v8.9.38. Pin atómico (`288918` bytes, SHA-256 `e045d31e…`), `last_addendum: §34.59`, milestone añadido; STATE/ROADMAP sincronizados.

## Gates ejecutados

- Baseline `npm run test:ci` → EXIT 0 (528 unit + 106 render).
- Post `npm run test:ci` → EXIT 0 (540 unit + 106 render; 29 archivos unit, 12 render).
- `npx tsc --noEmit` → EXIT 0.
- `npm run lint` → EXIT 0 (0 errores; 4 warnings preexistentes en archivos ajenos).
- `npm run build` → EXIT 0.
- `git diff --check` → EXIT 0.
- Aceptación:
  - `grep -rn 'NEXT_PUBLIC_BOT_API_KEY' src/` → vacío.
  - `grep -n 'BOT_API_KEY' src/app/actions/bot-bridge.ts src/app/actions.ts` → implementaciones server-side.
  - `grep -r 'BOT_API_KEY' .next/static/chunks/` → vacío.
  - Valor real de `BOT_API_KEY` en chunks cliente → ausente (verificación sin imprimir valor).
  - `X-Admin-API-Key` en chunks cliente → ausente.
- Docs: `web_doc_sync check --live` EXIT 0 (D1/D2/D3/LIVE PASS, 17 colecciones live == pin); `web-ledger-pin.test.ts` PASS.

## OBS registradas (no bloqueantes)

- `OBS-WEB-SEC-BOT-KEY-GITHUB-SECRETS-001`: renombrar operativamente el secreto repo-level a `BOT_API_KEY` (y retirar el antiguo); el environment `beta` no es consumido por `deploy-beta.yml`.
- `OBS-WEB-SEC-BOT-KEY-CLOUD-RUN-001`: verificar consumo/secretos en runtime Cloud Run/Frameworks fuera del build de GitHub.
- `OBS-WEB-SEC-BOT-KEY-ROTATION-001`: rotación bloqueada hasta separar claves beta/prod (§34.42 Fase 5 / `OBS-WEB-SEC-ENV-PROD-SHARED-BOT-KEY-001`).
- `OBS-WEB-SEC-BOT-KEY-RENDER-COVERAGE-001`: sin render tests para Prospectos/CampaignControl/ProspectModal/SmartQuotaSlider; cubierto por unit/actions tests.

## UAT runtime beta (PENDIENTE — Tobias)

Prerrequisito: crear secreto repo-level `BOT_API_KEY` con el valor existente (sin rotación), desplegar beta y ejecutar los 6 flujos:
1. Prospectos → orquestar individual.
2. Prospectos → toggle bot.
3. Prospectos → pestaña Envío Masivo → campaña con límite seguro.
4. ProspectModal → reactivar bot.
5. LeadForm público.
6. `/presupuesto` SmartQuotaSlider → WhatsApp.

Criterio común: operación funcional, clave/header ausentes en cliente (DevTools/Network), backend recibe header server-side.

## Coherence Score

**0.96** (estimado tras gates locales; sujeto a UAT 6/6): requisitos de código, tests, build, greps, docs/pin e invariantes cumplidos; quedan pendientes la UAT runtime beta y el renombre operativo del secreto GitHub (documentado como OBS bloqueante de certificación, no de código).
