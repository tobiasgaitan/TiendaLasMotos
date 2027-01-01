# STATE.md - Tienda Las Motos
**Versión Actual:** v8.9.52
**Fecha:** 2027-01-01
**Rama Activa:** beta
**Última actividad:** 2026-12-30 — WEB-INV-053-RENAME-FUTURO-001 CERRADO EN CÓDIGO + TESTS + GATES LOCALES: rename atómico de categorías con umbral 490, botón Renombrar + modal, 576 unit + 113 render; UAT runtime beta pendiente de Director (PSD v8.9.51 §34.75).
2026-12-28 — WEB-UX-PRESUPUESTO-001/002/003 CERRADO END-TO-END (beta, PRs #120/#121/#122, CI beta #342/#343/#344, UAT runtime 6/8 casos certificados; PSD v8.9.48 §34.69).
**Última actividad anterior:** 2026-12-26 — WEB-REFACTOR-BOT-BRIDGE-001 CERRADO en código/tests (§34.62, v8.9.44): transporte server-only único (`src/lib/bot/server.ts`), helper puro `telefonoDeProspecto`, Faraday Cage conservado y wrapper guard→validación→red con schema telefónico unificado; 554 unit + 106 render; UAT runtime beta pendiente de recertificación.

_Última actividad anterior (2026-12-23): hotfix 500 en /presupuesto: regla granular financial_config validada en emulador; deploy de reglas pendiente de GO. (2026-12-21): Purga P3 aplicada y paridad certificada: 49/49/21257/21289; asiento ledger kzuPIjGuUQnAPO4l8Cwp._

## Estado de Módulos
- **WEB-038 (Inventario Repuestos):** COMPLETADO. 
  - Conteo asesor y aprobaciones: CERTIFICADO (v8.8.0).
  - Ruta de gestión de catálogo (`/admin/inventario-repuestos`): CERTIFICADO (v8.9.4).
  - Idempotencia y Ledger append-only: CERTIFICADO EN RUNTIME BETA (ciclo completo: asesor offline → IndexedDB → sync → Firestore → superadmin aprueba → ledger append-only con UID verificado → catálogo creado → no-op idempotente → purga selectiva).
  - Observaciones registradas: O-15 a O-38 (no bloqueantes). O-37 (borrador no purgado post-sync) y O-38 (revisado_por con email vs UID) descubiertas en E2E runtime 2026-11-09.

## Decisiones Clave Recientes

1. WEB-REFACTOR-BOT-BRIDGE-001 (2026-12-28): CERRADO END-TO-END (UAT runtime beta 6/6 §34.62.1, PSD v8.9.47). Consolidado el puente del bot (§34.62, v8.9.44): transporte server-only único (`src/lib/bot/server.ts`), helper puro `telefonoDeProspecto`, Faraday Cage intacto en `bot-bridge.ts` con wrapper guard→validación→red y schema telefónico unificado; watchdog/toasts de `CampaignControl` y contrato v3 de targets explícitos (§34.62.1).
1. WEB-ANTI-SLOP-001 (2026-12-26): herramientas de prevención de slop integradas (§34.61, v8.9.43). antislop v4.1.9 vendorizado desde tag fijado en `.opencode/skills` (core, code, human) con pointer en `AGENTS.md` y whitelist Chesterton; Thermos no tiene configuración nativa, así que la política vive en `.planning/tooling/thermos-policy.json` y se ejecuta con `scripts/slop_policy_gate.ts` (exención PSD, aviso de hotfix en cascada, gate de 1000 líneas con bypass por UAT); limpieza mínima de 78 separadores en `src/` sin cambios ejecutables; header PSD consolidado con histórico en §34.61.A.
1. WEB-A11Y-90 (2026-12-26): deuda a11y saldada (§34.60, v8.9.42). `viewport` de `layout.tsx` sin `maximumScale`/`userScalable` (permite zoom, WCAG 2.1 SC 1.4.4); copyright de `SmartFooter` con `text-blue-100` sobre `bg-brand-blue` #003893 (contraste ≈ 8.6:1, WCAG AA/AAA). Sin cambios en estructura, imports ni Providers.
1. WEB-SEC-BOT-KEY-EXPOSURE-001-HOTFIX-003 (2026-12-26): secreto `BOT_API_KEY` v1 era un placeholder de 26 chars; rotado a v2 con la `ADMIN_API_KEY` real (64 hex) del servicio `bot-tiendalasmotos-beta` vía pipe `gcloud→python3→gcloud` sin exponer el valor (§34.59.3, v8.9.41). UAT runtime beta 6/6 PASS (Tobias). `OBS-WEB-SEC-BOT-KEY-ROTATION-001` sigue ABIERTA: no se rotó físicamente la clave del bot; requiere ticket propio con claves beta/prod separadas.
1. WEB-SEC-BOT-KEY-EXPOSURE-001-HOTFIX-002 (2026-12-26): `celular`/`phone` ausentes en documentos legacy se resuelven en el borde cliente con el docId de `prospectos` (celular normalizado 57 + 10 dígitos del bulk import): `lead.celular ?? lead.id` y `prospect.celular ?? prospect.id` (§34.59.2, v8.9.40). `bot-bridge.ts` intacto: el schema sigue rechazando `undefined`. UAT runtime beta pendiente de Tobias.
1. WEB-SEC-BOT-KEY-EXPOSURE-001-HOTFIX-001 (2026-12-26): regresión Zod cerrada (§34.59.1, v8.9.39). `telefonoCorto` coerce `number` finito → `string` solo en campos telefónicos (`targets[].celular`, `phone`); el resto conserva `textoCorto` estricto. Sin tocar clientes, guard ni NAMING LOCK. UAT runtime beta pendiente de Tobias.
1. WEB-SEC-BOT-KEY-EXPOSURE-001 (2026-12-26): eliminada la exposición de la clave del bot en el bundle cliente (§34.59, v8.9.38). Server Actions `orchestrateCampaign`/`resetBotHandoff` con guard fail-closed admin/superadmin; flujos públicos vía `submitLead` + `after()`; `NEXT_PUBLIC_BOT_API_KEY` → `BOT_API_KEY` solo servidor; OBS abiertas: GITHUB-SECRETS, CLOUD-RUN, ROTATION, RENDER-COVERAGE.
1. WEB-CLOSE-UAT-PRODUCCION-001 (2026-12-26): UAT runtime producción 5/5 PASS (Tobias) — §34.56, PSD v8.9.37, pin atómico; cierre definitivo de WEB-REDESIGN-MOBILE-CONVERSION-001, WEB-DESIGN-DIRECTION-003, WEB-DOC-SYNC-PSD-REMEDIO-001 y WEB-PROMOTE-V8.9.36-BETA-TO-MAIN-001. OBS-CONFIG-GENERAL-INFO-PHONE-EMPTY-001 abierta (no bloqueante).
1. WEB-DESIGN-DIRECTION-003 (2026-12-26): Home mobile-first con dirección "Concesionario costero — tu moto a crédito". Paleta bandera de Colombia (amarillo acción, azul estructura, rojo <10% escasez). Tipografía Oswald (display) + Barlow (body). Banda diagonal tricolor como elemento firma. Hero con foto real del catálogo (imagen_url). Subcopy "7 de cada 10 motos se entregan a crédito". Copy conversacional ("Hablemos por WhatsApp", "Simular mi crédito"). Esqueleto de conversión 052 preservado (sticky táctil, fail-closed, éxito desacoplado, Lighthouse 100, NAMING LOCK).
1. Separación estricta de `/admin/inventory` (motos legacy) y `/admin/inventario-repuestos` (repuestos).
2. Guard de rol fail-closed: solo `admin` y `superadmin` pueden acceder y editar el catálogo de repuestos.
3. Edición transaccional con comparación server-side para evitar asientos de ledger innecesarios (no-op).

### Decisiones clave quick-048

1. QR TVS verificación autenticidad es URL http/https one-time; no se abre, no se consulta, no se envía a `referenciaSchema`; `iRcode` numérico no es código de producto; real `iRcode=240330727975` no matchea `N\d{7}` ni `\d{6,8}`; producto printed `N9030250`; barcode EAN-13/CODE_128 alternativa.
2. URL sin query producto → `MENSAJE_QR_URL_UN_SOLO_USO`, confianza `0.0`, `candidatos=[]`, no `CANDIDATO_REGEX`, no `onDetected`, no `onClose`. URL query param sólo con `referenciaSchema.safeParse` + patrón producto; no confundir query casing.
3. Cámara `getUserMedia`/ZXing `facingMode='environment'`, width/height `ideal` 1920×1080, no `exact/min`; fallback `video:true` sólo `OverconstrainedError`/`ConstraintNotSatisfiedError`; no retry `NotAllowedError`, `NotFoundError`, `NotReadableError`, `NotSupportedError`. Hints exactly QR_CODE, EAN_13, CODE_128, EAN_8, CODE_39, DATA_MATRIX.
4. Fase2 OCR printed product only + `SIN_CODIGO`; `N\d{7}` TVS; `\d{6,8}` auteco/SAP; alfanumérico; reject URLs, iRcode, precios, names; original contract preserved. Timeouts, Faraday, storage URL/prefix, roles, permissions intact.
5. No schema/Firestore inventory/package changes; no server filtering; no bot/offline; `referencia_alternativa`, `referencias_alternativas`, `referenciaSchema`, `textoCatalogoSchema`; max50; case-insensitive; master repeat. `filtro-referencia`, `filtro`, `creacion`, `edicion`; §34.34 reused.
6. OBS `OBS-INV-ESCANEADOR-QR-URL-UNSOLOUSO-001`, `OBS-INV-ESCANEADOR-WEBCAM-BAJA-RESOLUCION-001`; still `OBS-INV-ESCANEADOR-LIGHTHOUSE-001`, `OBS-INV-ESCANEADOR-BLOB-ORFANO-001`, `OBS-INV-ESCANEADOR-ASESOR-FILTRO-001`.
7. PSD v8.9.21 + §34.35; quick-048 PR #72 `--merge`, no squash; commits `2a9b4a4`, `62cd6b7`, `0d34546`, merge `32abd19`; CI beta `47928308558`, main `47929326625`; `2a9b4a4` ancestor of main; prohibited diff check clean. Preexisting local `read-financieras.mjs` remains untracked, accidental tracking removed in corrective commit without history rewrite.

### Decisiones clave quick-049

1. Copy `EscanerCodigo.tsx` era hardcodeado + `textoDestinoCodigo`; no componente separado/i18n. Reemplazado por `textoPorOrigen: Record<OrigenEscaneoCodigo,string>`.
2. `filtro` → filtro Referencia Alternativa; `filtro-referencia` → filtro Referencia; `creacion` → agregar referencias alternativas; `edicion` → agregar o reemplazar. No scanner logic.
3. Copy exacto por origen del ticket; `title`, `className`, `origen`, `referencia`, `referencia_alternativa`, `referencias_alternativas`, enum inmutables.
4. Tests `it.each` 4 orígenes; 17→21 render; no test removed; test count full render 82→86.
5. §34.34.E.2 levantada sólo para `UX-ESCANEADOR-COPY-001`, copy-only `EscanerCodigo.tsx`; no schema/Firestore/package/Server Action/offline/bot.
6. Fix commit `3a6eaf0373bbc4784ad91ecbab598733e689f5c4`; docs `fac81ee`, `03d61ce`; GSD quick-049; PR #75 merge `2341422`, no squash; v8.9.21 sin bump; PSD §34.36 + ROADMAP.

### Quick Tasks Completed

| # | Description | Date | Commit | Directory |
|---|-------------|------|--------|-----------|
| WEB-040 | Hardening del destino post-login: open-redirect cerrado + `/admin/simulator` canonicalizado, con test de 21 checks + UAT 3 roles en beta | 2026-11-09 | `d131f77` + `bb5b206` + `0dd55de` | `.planning/quick/WEB-040/` + run #171 42418219718 success |
| 034 | Resolver params SMTP en runtime en `mailer.ts`; build Functions + deploy de `sendUserInvitation`/`updateUsuryRates` y ejecución manual de `updateUsuryRates` | 2026-11-09 | `25388fc` | `.planning/quick/034-legacy-config-mailer-params/` |
| 035 | MT-00: puerta de evidencia física; SSOT raíz y separación de evidencia de repo/sesión | 2026-11-09 | `—` | `.planning/quick/035-web044-mt00-evidence/` |
| 036 | MT-01: `revisado_por` UID forward-only + contract tests | 2026-11-09 | `c02e5e3` | `.planning/quick/036-web044-mt01-revisado-uid/` |
| 037 | MT-02: plantilla forense O-37; evidencia runtime pendiente | 2026-11-09 | `—` | `.planning/quick/037-web044-mt02-o37-forensics/` |
| 038 | MT-04.A: baseline estático PWA/SW | 2026-11-09 | `—` | `.planning/quick/038-web044-mt04a-pwa-baseline/` |
| 039 | MT-04.C: autocura PWA no destructiva | 2026-11-09 | `1cf14b6` | `.planning/quick/039-web044-mt04c-pwa-update/` |
| 040 | MT-06: suite pura de matching ampliada | 2026-11-09 | `1dc538e` | `.planning/quick/040-web044-mt06-matching/` |
| 041 | MT-10.A: registro documental de deudas sin version/sección 8 | 2026-11-09 | `—` | `.planning/quick/041-web044-mt10a-docs/` |
| 042 | Tier B E: outbox owner-scoped fail-closed sin fallback global | 2026-11-09 | `b4383ac` | `.planning/quick/042-web044-tierb-e-outbox/` |
| 043 | Tier B F: Service Worker `tlm-shell-v3` sin unregister | 2026-11-09 | `5a59b16` | `.planning/quick/043-web044-tierb-f-sw-v3/` |
| 044 | Tier B G: Vitest/fake-indexeddb/tsx + gate CI fail-closed | 2026-11-09 | `5a25664` | `.planning/quick/044-web044-tierb-g-tests-ci/` |
| 045 | Tier B A+I: v8.9.5 + consolidación no semántica sección 8 | 2026-11-09 | `—` | `.planning/quick/045-web044-tierb-ai-docs/` |
| 046 | WEB-048: reload de AuthContext eliminado; navegación post-login tras rol y flag | 2026-11-10 | `2e4e20b` | `.planning/quick/046-web048-auth-reload/` |
| 047 | WEB-INV-ESCANEADOR-002: captura dual QR/barras con ZXing dinámico + fallback IA stateless en referencias alternativas | 2026-12-03 | `43442e5` + `feb81f2` + `9cae466` | `.planning/quick/047-web-inv-escaneador-002/` |
| 048 | WEB-INV-ESCANEADOR-003 CERRADO end-to-end: QR verification TVS rechazo URL + resolución 1920x1080 + hints + retry + OCR printed N\d{7}; PSD v8.9.21 §34.35; PR #72 merge normal no squash; CI beta+main success; OBS QR URL + webcam baja resolución; Lighthouse `OBS-INV-ESCANEADOR-LIGHTHOUSE-001`; agent-eval E401 not hidden | 2026-12-08 | `2a9b4a4` + `62cd6b7` + `0d34546` + merge `32abd19` | `.planning/quick/048-web-inv-escaneador-003/` |
| 049 | UX-ESCANEADOR-COPY-001 CERRADO end-to-end: copy dinámico `textoPorOrigen` por `origen` (`filtro`, `filtro-referencia`, `creacion`, `edicion`); 4 tests render; 21 render + 28 scanner + 100 actions + inventory; test:ci 384 + 86; build/tsc/lint/diff EXIT 0; sólo copy + test; no schema/logic; §34.34.E.2 levantada sólo copy; PSD §34.36; v8.9.21 sin bump; PR #75 `--merge`, no squash; CI beta/main success | 2026-12-08 | fix `3a6eaf0373bbc4784ad91ecbab598733e689f5c4` + docs `fac81ee`, `03d61ce`; merge `2341422` | `.planning/quick/049-ux-escaner-copy-001/` |
| WEB-SEC-FIREBASE-FUNCTIONS-V2-MIGRATION-001 | Migración de Cloud Functions triggers a v2 API (scheduledSync, manualSyncBot, updateUsuryRates); cutover gen1→gen2 con delete+deploy; runtime 3/3 v2; smoke 403 | 2026-12-24 | `f9fb865` + `e4a1a49` | `functions/src/` |
| WEB-SEC-CONFIG-PRECEDENCE-001 | Escritura de configuracion/general_info y configuracion/general/sedes/** endurecida a esAdminActivo(); emulador 14/14 PASS; deploy reglas al proyecto compartido + UAT runtime beta (asesor denegado, admin activo escribe); lint y diff --check EXIT 0; tsc con 34 errores preexistentes de entorno idénticos antes/después; Coherence 0.96 | 2026-12-24 | `396f55f` + `c4f61e3` | `.planning/quick/WEB-SEC-CONFIG-PRECEDENCE-001.md` |
| WEB-CAMPAIGN-CONTROL-NO-DISPARA-001 | Watchdog 45 s + toasts en CampaignControl; autopsia sin handler roto; gates locales PASS; UAT runtime beta pendiente | 2026-12-27 | `73cdfa5` | `.planning/quick/WEB-CAMPAIGN-CONTROL-NO-DISPARA-001/` |
| 050 | WEB-INV-053-PERMISO-REUTILIZADO-001-COMPLEMENTO-001 + UAT-001 CERRADO: ceremonia documental (PLAN/SUMMARY) + smoke HTTP/bundle/matriz read-only PASS + UAT autenticado de roles 4/4 PASS (admin/superadmin CRUD; auditor/asesor bloqueados en servidor con success:false y sin escrituras; cuenta UAT restaurada a admin) | 2026-12-29 | `e2f8a1b` + `cce3ef2` + `d0fe4dc` + `d944ab5`; PR #123 merge `4738f55`, PR #124 merge `65dc557` | `.planning/quick/050-web-inv-053-permiso-reutilizado-001/` |

- **WEB-LEGACY-CONFIG-001 (Migración params mailer):** COMPLETADO. Resolver .value() en runtime dentro de sendErrorEmail, cero functions.config(), deploy beta exitoso (commits 25388fc, dedbabf).
- **WEB-044-P1 Tier A (CERTIFICADO):** O-38 forward-only certificado en runtime beta (`revisado_por` UID; ledger UID+email; sin backfill). MT-02 cerrado como `NO_GHOST_OBSERVADO`; MT-03 sin trigger; O-37 reconvertido a `OBS-O37-NO-REPRODUCIBLE-PERFIL-NORMAL`. MT-04.C estático OK; runtime no curable en Tier A por `sw.js` byte-idéntico y prohibición de bump/unregister; derivado a Tier B. MT-06 ALL PASSED. Commits `c02e5e3`/`1cf14b6`/`1dc538e`/`5707b9e`; CI #183 success.
- **Observaciones no bloqueantes Tier A:** `OBS-PWA-RANCIO-NO-CURABLE-TIER-A`, `OBS-O37-NO-REPRODUCIBLE-PERFIL-NORMAL`, `OBS-CACHE-STORAGE-NO-VISIBLE-DEVTOOLS-NORMAL`, `OBS-FIRESTORE-ENABLEINDEXEDDBPERSISTENCE-DEPRECATED`.
- **Tier B CERTIFICADO (E/F/G/A+I + Runtime J):** E: `limpiarOutbox(uid)` ya no cae a `clear()` global; conserva borradores, marca error y registra UID/conteo_id. F: `CACHE_SHELL = 'tlm-shell-v3'` sin unregister ni tocar IndexedDB. G: `tsx`/Vitest/fake-indexeddb, scripts `test`/`test:unit`/`test:ci`, 66 tests unitarios y gate CI previo a build/deploy. A+I: STATE/ROADMAP en v8.9.5 y sección 8 consolidada tras diff no semántico (solo línea en blanco). J: worker #1422 activado 2026-11-09 19:46:04 COT, `sw.js` v3 desplegado, `tlm_offline` v2 con 2 stores, 0 borradores, 0 fotos, sin ghost O-37, consola PWA limpia; warnings `enableIndexedDbPersistence` deprecated no bloqueantes. O-38 no se revalidó porque las acciones no cambiaron en Tier B. Coherence Score 0.95 por autopsia de diff canónico. Tier B no incluye backfill, SA de reconciliación, render de componentes ni producción.
- **OBS-AGENT-EVAL-401-NO-UI-NEW:** `npm run agent-eval` falló con `401 Unauthorized` en `npm.pkg.github.com/@tobiasgaitan/agent-cli`; Tier B no introdujo UI nueva. Coherence 0.95 se calculó por autopsia de diff canónico, no por agent-cli eval.

## Cierre WEB-045-P1 (2026-11-10)
- **WEB-045-P1 CERTIFICADO (estático + runtime beta):** `limpiarOutbox` endurecido; UID vacío/undefined ya no cae a `clear()` global (`NO_OWNER_PURGE_BLOCKED`); purga global solo con `forzarPurgaGlobal:true` (`GLOBAL_PURGE_EXPLICIT`); owner-scoped fail-closed Tier B E intacto. Commit `08abcf1`, CI #188 success. 72 tests. `tlm_offline` v2 intacto en runtime. Deudas derivadas: OBS-LOGOUT-NEXT-REDIRECT-CONSOLE-ERROR, OBS-MIGRATION-V2-INFO-AS-ERROR. Sin UI, sin bot, sin producción. Versión canónica v8.9.6.

## Cierre WEB-046-P1 (2026-11-10)
- **WEB-046-P1 CERTIFICADO (estático + runtime beta):** Migración de `enableIndexedDbPersistence` a `FirestoreSettings.cache` (Firebase v11.1.x). `tlm_offline` sobrevive al logout. Sin warnings de deprecación. Commit `d9f4b03`. 72 tests. Deuda derivada: OBS-WEB046-REDIRECT-ASESOR-SIMULADOR (configuración WEB-040). Versión canónica v8.9.7.

## Cierre ventana PRIORIDAD 1–4 (2026-11-10)
- **WEB-LOG-HIGIENE-001 CERTIFICADO (estático+runtime):** `9c87392`; `NEXT_REDIRECT` degradado; migración v2 con debug/info; errores reales intactos.
- **WEB-HARNESS-EXENCION-001 — Ruta B (Riesgo Aceptado):** no existe harness de render (Testing Library/jsdom); Vitest 86 tests cubre lógica pura/Zod/helpers/transacciones mockeadas y NO render; única cobertura de render = UAT runtime beta (LoginForm/RoleBasedRedirect; extensión O-1/O-16/O-29).
- **WEB-043-O1-obs-001 RESUELTA:** `2c63887`; schema conserva `''/null`; `crearRepuesto.ts` normaliza a `''`; runtime Firestore `imagen_url:''`.
- **WEB-HIGIENE-RESILIENCIA-001 CERRADA:** O-1 runtime; O-16 `56de9de`; O-29 `472a6ba`+`0527fed`.
- **WEB-O29-DIAG-001 ERRADICADA:** `c5b0171`→`dea6dcb`; `git diff 0527fed HEAD` vacío; run #196 verde.

## Cierre WEB-HARNESS-RENDER-001 (2026-11-11)
- **WEB-HARNESS-RENDER-001 CERTIFICADO (estático):** Ruta A implementada; Ruta B revocada/superada. Harness de render con Testing Library + jsdom; 3 archivos/10 tests (`harness.smoke`, `LoginForm.render`, `RoleBasedRedirect.render`); `npm run test:render` integrado en `test:ci`; 86 unit intactos; gates npm test, tsc, lint y build EXIT 0.
- **Punto ciego conservado:** el render no sustituye la UAT runtime beta; Firebase Auth real, cookies `__session`, `proxy.ts`, router real, SSR/hidratación, navegación hard y polling real de `EsperandoActivacion` siguen fuera del harness mockeado.

## Cierre WEB-INV-VENTANA-001 (2026-11-12)
- **CERTIFICADO (estático + runtime beta):** `76f88e5`/`e71227f`/`1b19f3a`; CI #202/#203/#204 success. Inventario auto-ID + `referencias_alternativas` + `sede_id`/`inventario_documento_id` en conteos + UX de errores atribuidos + editor inline de alternativas + idempotencia. 101 unit + 10 render. Versión canónica v8.9.11.
- **Infra Vision producción VERIFICADA:** proyecto `tiendalasmotos`; secreto v2 ENABLED; secretAccessor en compute+bot-admin. P5-a CERRADO.
- **Diferidos:** `OBS-APROBACIONES-SEDE-NO-VISIBLE` → RESUELTA → §27.
- **Invariantes:** NAMING LOCK, ledger append-only, bot/docs/§8/O-37/O-38 intactos; sin colecciones nuevas; sin migración.

## Cierre OBS-SEDE-DOCID-CRUDO (2026-11-12)
- **CERTIFICADO:** commit `a85060a`; CI #206 (43348085966) success. `sede_nombre` derivado de lectura, no persistido; `sede_id` intacto; lectura única de `configuracion/general/sedes` sin filtro `isActive`.
- **Fallbacks:** `Sin sede` / `Sede no disponible` + `console.warn` forense con `sede_id` + `documento_id`; fallo de lectura de sedes no aborta el listado.
- **Runtime beta:** 7/7 filas (Santa Marta ×1, `Sin sede` ×6); consola `warn/error` vacía.
- **Tests:** 102 unit + 10 render + smoke; `tsc`, lint y build EXIT 0. Residual inactiva/no-resuelta cubierto por unit tests.
- **Deudas:** OBS-APROBACIONES-COPY-STOCK-FALSO → RESUELTA → §27; OBS-DOCTRINA-NO-VERSIONADA permanece abierta; OBS-SSOT-CI-PLACEHOLDER-XXX → RESUELTA → §18.

## Observaciones no bloqueantes (2026-11-12)
- **OBS-INVENTORY-NAMESPACE-LEGACY:** `listarPendientes` vive en `src/app/admin/inventory/actions/` (legacy) mientras la UI vive en `src/app/admin/inventario-aprobaciones/`; refactor de namespace fuera del perímetro de este ticket. **CERRADA (2026-11-21, §34.14):** B1/B2 movieron las 6 acciones a `src/app/admin/inventario-asesor/actions/` y `src/app/admin/inventario-aprobaciones/actions/`; B3 desplegado (PR #22); certificación runtime y residual declarados en §34.14 / `OBS-PROD-UAT-T03-RESIDUALES`.

## Cierre OBS-APROBACIONES-SEDE-NO-VISIBLE + OBS-APROBACIONES-COPY-STOCK-FALSO (2026-11-12)
- **CERTIFICADO:** commit `d25bda4`; CI #208 (43364257700) success. `sede_nombre` derivado en `PendienteDTO`, no persistido; `sede_id` e `inventario_documento_id` intactos.
- **Fallbacks:** `Sin sede` / `Sede no disponible` + `console.warn` forense con `sede_id` + `inventario_documento_id`; fallo de lectura de sedes no aborta el listado.
- **UI:** columna SEDE en tabla desktop, campo Sede en card móvil 400×625, anchors `doc-{documento_id}` + scroll al hash, enlace “Ver catálogo” y fallback “Sin vínculo”.
- **Copy corregido:** “Al aprobar, el conteo se registra en el ledger de auditoría; el stock del catálogo permanece sin cambios (arqueo independiente).”
- **Tests:** 105 unit + 10 render + smoke; `tsc`, lint y build EXIT 0. Residual V6 “Sin vínculo” cubierto por unit/static.
- **Cleanup:** eliminación del bloque duplicado de invariantes en este archivo.
- **Deuda:** OBS-INVENTORY-NAMESPACE-LEGACY registrada como no bloqueante.

## Promoción v8.9.13 beta→main (2026-11-13)
- **CERTIFICADA:** merge `ad3b497` (padres `24d1d0a` + `1a7350d`); deploy main #65 (`43468414966`) success; headSha `ad3b497`.
- **Paridad:** `main^{tree}` = `beta^{tree}` = `e89726fb78d9c4238385b4f93b67e02549985ab9`; `git diff --quiet beta` exit 0.
- **Conflictos:** `--theirs` solo en `Documento_Maestro_Pagina.md`, `.planning/STATE.md` y `.planning/ROADMAP.md`; cero conflictos de código.
- **Descarte:** `DISCARDED` vacío; sin `read-tree`; ningún archivo de código descartado.
- **Evidencia beta:** CI #209 (`43369523137`) success en `1a7350d`.
- **OBS no bloqueantes:** `OBS-PROD-DATOS-PRUEBA-RESIDUALES` y `OBS-PROMOTE-DIRECT-PUSH-BYPASS-PR` (abiertas, sin impacto en la promoción).
- **Sin cambios de código:** NAMING LOCK, bot, colecciones, migraciones y `feature/production-promotion` intactos.
- **Versión:** v8.9.13 sin bump.

## Cierre OBS-SSOT-CI-PLACEHOLDER-XXX + C4/B (2026-11-14)
- **CERTIFICADO:** `OBS-SSOT-CI-PLACEHOLDER-XXX` → RESUELTA → §18; `OBS-SSOT-C4B-STALE-POST-PROMOCION` → RESUELTA → §28.
- **§18:** placeholder `CI beta run #XXX` sustituido por `CI beta run #190 (42755251313) success`, headSha `d9f4b03021dbeac206cbe5e7568d2c281c3360d7`.
- **§28:** nota de supersesión C4/B añadida; L347 conservada byte-idéntica; C4/B cerrado.
- **No regresión:** NAMING LOCK, bot, colecciones, migraciones y `feature/production-promotion` intactos; sin cambios de código; SSOT en raíz.
- **Versión:** v8.9.13 sin bump.

## Cierre PSD v8.9.16 (2026-11-16)
- **P6:** 17 docIds + 5 blobs; commit `2efb9a6`; `0/0/0`; ledger `14 / a83fcb61…`; sedes `e449e9af…`.
- **Ledgers:** 32 asientos (14+18); commit `f38a080`; `0/0`; hash `e3b0c442…`; §28 vigente.
- **Revocación:** `OBS-P6-CRE-2026-0001-INEXISTENTE` → REVOCADA; contrato `ltezdKf6P3nG4tBZRTx3` con `numero_credito: "CRE-2026-0001"`; el forense P6 buscó por docId, no por campo; no fue eliminado.
- **Nuevas OBS:** `OBS-P6-FORENSE-CREDIT-LOOKUP-DEFECT`, `OBS-ASESOR-EMPTY-CATALOG-MISATTRIBUTION`, `OBS-OFFLINE-MIGRATION-LOG-DUPLICADO` (abiertas, no bloqueantes). **CERRADA (2026-11-23):** `OBS-P6-FORENSE-CREDIT-LOOKUP-DEFECT`; fix `3dd11d5` (PR #46); merge a beta `a317294`; CI run #237 verde (`45231957019`). **CERRADA (2026-11-23):** `OBS-ASESOR-EMPTY-CATALOG-MISATTRIBUTION`; fix `1407b9b` (PR #53); merge a beta `6170fc9`; PR #54 merge a main `46cbd52`; deploy run #100 verde (`45304182877`).
- **Auth race:** backport `be81542`; hook `hosting.predeploy`; C4 beta cold/idle `8/8` 200, `0/0/0`; cerrada en beta; producción pendiente Ruta 1.
- **Stack:** 7 commits + este 8º; Ruta 1 push beta → CI → ff main → push main → paridad; `OBS-LOCAL-COMMITS-UNPUSHED-STACK` se cierra con la paridad.
- **Versión:** v8.9.16; NAMING LOCK intacto; sin cambios de código; SSOT en raíz.
- **Abiertas:** `OBS-PROD-DATOS-PRUEBA-RESIDUALES`, `OBS-PROMOTE-DIRECT-PUSH-BYPASS-PR`, `OBS-INVENTORY-NAMESPACE-LEGACY`, `OBS-DOCTRINA-NO-VERSIONADA`.

## Corrección v8.9.16 — Secuenciación PR #689 (2026-11-16)
- **Causa raíz:** `prepareFunctionsUpload` ignora `node_modules`; el parche local no se subía. Cloud Build instalaba `firebase-frameworks@0.11.8` desde npm.
- **Fix:** hook `hosting.predeploy` genera `vendor/firebase-frameworks-0.11.8-pr689.tgz` desde 0.11.8 + PR #689; reescribe `package.json`/`package-lock.json` generados a `file:...`; inyecta marcador `FIREBASE_FRAMEWORKS_PR689_PATCH_ACTIVE=1`; retira el parche de `node_modules`.
- **Evidencia beta:** commit `faeb3c9`; hook `FIREBASE_FRAMEWORKS_TARBALL_PREPARED`; tarball SHA `b5aca54…`; `firebase-aware.js` SHA `973a…`; marcador runtime presente; C4 cold/idle `8/8` 200, `0/0/0`; usuario Auth temporal eliminado.
- **Observaciones:** `OBS-PROD-ASESOR-AUTH-RACE-CONDITION` reabierta respecto de v8.9.16 y cerrada en beta v8.9.16; producción pendiente Ruta 1. Nuevas `OBS-PR689-PATCH-NOT-UPLOADED` y `OBS-PR689-C4-WITHOUT-ARTIFACT-MARKER`, cerradas en beta y pendientes de producción.
- **Versión:** v8.9.16; NAMING LOCK intacto; sin cambios de código de app; SSOT en raíz.
- **Abiertas:** `OBS-PROD-DATOS-PRUEBA-RESIDUALES`, `OBS-PROMOTE-DIRECT-PUSH-BYPASS-PR`, `OBS-INVENTORY-NAMESPACE-LEGACY`, `OBS-DOCTRINA-NO-VERSIONADA`, `OBS-OFFLINE-MIGRATION-LOG-DUPLICADO`.

## Cierre WEB-INV-COMPANIONS-ABC-001 + WEB-INV-INGESTA-002-F2 (2026-11-19)
- **Versión:** v8.9.17 (bump documental de cabecera; §29–§31 conservan v8.9.16 histórico).
- **Companions A/B/C:** commits `b64219e`/`2ad70a2`/`30098aa`; PR #6 → beta `3f251ac`; deploy #218; UAT runtime A/B/C PASS (unidad_medida + ledger, borrado con guardia FK, paginación/conteo/filtros).
- **F2:** rama `feature/web-inv-ingesta-002` en `d2d5acd`; apply real en beta: 21.256 CREATE en `inventario_repuestos` + 21.256 CREATE en `historial_auditoria_inventario`; 213 batches; 42.512 writes; actor `t05KiQCGQgUWFARvczn3nuXp9Qz2`.
- **Evidencia:** `Desktop/WEB-INV-INGESTA-002-F2-evidence/run-001/`; `FINAL_MANIFEST_SHA256=86e788ecf1e6079db66b5df1985f64a9837999ca8bd6f54bc48650f55fe8a916`.
- **Rollback:** por manifiesto, batches de 100, verificación de `import_key`; sin borrado del ledger append-only.
- **Supersesión única:** purga manual pre-apply de 7 asientos UAT + conteo `N5hKkfXcHa0ufOH973GU`, autorizada por Dirección; gap forense declarado (sin export write-once de los 7 docIds).
- **OBS:** `OBS-INV-BUSQUEDA-CASE-PARTIAL-001` abierta/no bloqueante; `OBS-INV-FILTRO-ADMIN-SIN-ALTERNATIVAS-001` **CERRADA (2026-11-23; T-01 `cfe7af1`)**; `OBS-INV-INDEX-REDUNDANTE-REPO-DRIFT-001` cerrada por este commit.
- **Topología:** prod `tiendalasmotos.com` + `tiendalasmotos.web.app` (sitio `tiendalasmotos`); beta `tiendalasmotos-beta.web.app` (sitio `tiendalasmotos-beta`); Firestore compartido en proyecto `tiendalasmotos`.
- **Posición:** F2 aplicado en beta; commit/push/PR `feature/web-inv-ingesta-002 → beta` pendientes de certificación del diff; merge `beta → main` por PR estricto. Sin push directo a main.

## Cierre WEB-INV-CASE-NORMALIZATION-001 (v8.9.18, 2026-11-19)
- **Versión:** v8.9.18 (bump documental de cabecera; §29–§33 conservan v8.9.16/v8.9.17 histórico).
- **Estado:** **CERTIFICADO EN BETA**; promoción `beta → main` pendiente por PR estricto.
- **Commit único:** `7f635f3` en `feature/web-inv-case-normalization-001`, base `origin/feature/web-inv-ingesta-002` @ `147286e`; push a origin de la rama, sin push a `main`.
- **Causa raíz:** filtros `categoria`/`fabricante` case-sensitive por ausencia de canonicalización en `filtrosRepuestosShape` y `crearRepuestoSchema`.
- **Solución:** `textoCatalogoSchema` compartido (`trim` → mayúsculas → max 100 sobre valor canónico) aplicado con `.optional()` en alta y `.default('')` en filtros; cubre `listarRepuestosSchema` y `contarRepuestosSchema`.
- **Gates:** `tsc`/`lint`/`diff --check` EXIT 0; utils ALL PASSED; `actions.test.ts` 52/52; naming-lock + matching-ast 52/52 con SHA exigido; `test:ci` EXIT 0.
- **UAT beta read-only:** 21.256 sin filtro; 18.856 `repuestos`/`REPUESTOS`; 1.507 `los originales`/`LOS ORIGINALES`; paridad conteo/listado en los 4 casos; suma por categoría 21.256; `fabricante bosch`/`BOSCH` 0/0 idénticos; cero errores de índice y `FIRESTORE_WRITES=0`.
- **OBS:** `OBS-INV-BUSQUEDA-CASE-PARTIAL-001` **CERRADA** (porción case-normalization); nuevas no bloqueantes `OBS-INV-ADMIN-EMPTY-COPY-MISLEADING` y `OBS-FRAMEWORKS-FUNCTIONS-VERSION-ADVISORY`; `OBS-INV-FILTRO-ADMIN-SIN-ALTERNATIVAS-001` **CERRADA (2026-11-23; T-01 `cfe7af1`)**.
- **Desviaciones:** D1 UAT de fabricante sin escritura (corpus F2 vacío, cobertura por tests); D2 espacios internos no colapsados (residuo declarado fuera de alcance).
- **Invariantes:** §25–§33 byte-idénticas; NAMING LOCK y ledger append-only intactos; sin backfill/migración; sin cambios de código en este commit documental.

## Promoción WEB-INV-CASE-NORMALIZATION-001 a producción (v8.9.18, 2026-11-20)
- **Estado:** **CERTIFICADO EN PRODUCCIÓN — CERRADO END-TO-END.**
- **PR #11:** merge `5947d69` (`feature/web-inv-case-normalization-001 → beta`); CI beta run `44674219295` success.
- **PR #12:** merge `a07dc36` (`beta → main`) vía bypass de admin; nueva observación no bloqueante `OBS-MAIN-REVIEW-REQUIREMENT-ADMIN-BYPASS`.
- **CI producción:** run `44676885590` (#77) success, headSha `a07dc36`.
- **Paridad:** `PARITY=PASS` entre `origin/main` y `origin/beta`.
- **UAT producción 7/7:** 21.256 sin filtro; 18.856 `repuestos`/`REPUESTOS`; 1.507 `los originales`/`LOS ORIGINALES`; `bosch`/`BOSCH` 0/0 mismo vacío.
- **Residuo conocido:** 3 Chrome Issues de accesibilidad/autofill, no bloqueantes.
- **Versión:** v8.9.18 sin bump (precedente §28); sin cambios de código en este addendum documental.

## Cierre WEB-AUTH-SCHEMA-HOMOGENIZATION-001 (2026-11-22)
- **Estado:** **CERRADO SIN CÓDIGO (datos auditados)**; A-1 y A-2 cerrados en datos y runtime por certificación del Auditor.
- **A-1:** `zlorenamartinez1608@gmail.com` pasa de rol ausente (`guest`) a `rol: "admin"` + `name: "Lorena Martinez"` vía `/admin/users` (`updateUser`); `createdAt` legacy preservado; sin `created_at`; sin `role`.
- **A-2:** `tobiasgaitan@gmail.com` recibe `name: "Tobias Gaitan"`; `nombre: "Tobias"` se preserva como legado; `rol: "superadmin"` y `active` intactos. Cierre forward-only sin migración: cero renombres, borrados o backfill.
- **Ledger:** `historial_auditoria` 3/3 append-only (3 `add()`, 0 update/delete): `t6qylAqk6oVG7Boz2uO8` (conexion, histórico), `uIr3DJjtvLVxL7FoVMPh` (Lorena), `90FAPW2bgPBanOfiVOx4` (tobias); `registrado_por: t05Ki…`.
- **Runtime beta:** 4/4 filas con nombre visible; «Sin Nombre» del superadmin resuelto.
- **OBS nuevas:** `OBS-CONEXION-ROL-CHANGE-SIN-TRAZA-DOCUMENTAL`, `OBS-USERS-DUAL-WRITE-TIMESTAMPS`, `OBS-USERS-MODAL-DEFAULT-ROL-ADMIN` (abiertas, no bloqueantes).
- **Invariantes:** cero cambios en `src/`, tests, índices, reglas, `functions/`, bot y `package*.json`; NAMING LOCK intacto; sin purgas/backfills; §34.16 aditiva; v8.9.18 sin bump.

## Cierre WEB-TEST-CI-COVERAGE-001 (2026-11-22)
- **Estado:** **CERRADO SIN CÓDIGO (CI/Config)**; 11 de los 12 scripts huérfanos de `src/test/utils/` quedan incorporados a la pipeline de CI; `inventario-schemas` queda excluido con OBS.
- **Cambio:** `package.json` solo en `scripts.test:utils` (11 scripts con `tsx`) y `scripts.test:ci` (`test:smoke && test:utils && test:unit && test:render`).
- **Gates:** `test:smoke` 4/4 intacto; `test:utils` 11/11; `test:unit` 154; `test:render` 10; `tsc`/`lint`/`build` EXIT 0.
- **OBS CERRADA (2026-11-23):** `OBS-TEST-UTILS-INVENTARIO-SCHEMAS-STALE-001`: fixture `BASE` de WEB-038 (`c119864`) corregido en `47dea28` (`inventario_documento_id` + `sede_id`); reincorporado a `test:utils` en `7549833` (12/12); CI run #235 verde sobre `971e1d7`.
- **Invariantes:** `vitest.config.mts` y `vitest.render.config.mts` byte-idénticos; `package-lock.json` intacto; cero cambios en `src/`, `functions/`, `bot-*` y `firestore.rules`; NAMING LOCK intacto; v8.9.18 sin bump.
- **Documentación:** §34.17 aditivo al SSOT; header L4 actualizado; §1–§34.16 byte-idénticas.

## Cierre WEB-A11Y-FILTER-INPUTS-IDS-001 (2026-11-22)
- **Estado:** **CERRADO CON CÓDIGO (a11y)**.
- **Cambios:** Atributos `id` y `name` añadidos a 4 inputs de filtros en `InventarioRepuestosClient.tsx`.
- **UAT:** 4 Chrome Issues → 0 Chrome Issues en DevTools.
- **Gates:** `test:ci`, `tsc`, `lint`, `build` EXIT 0; diff limitado a 4 archivos.
- **Invariantes:** cero cambios en lógica, schemas, actions; v8.9.18 sin bump.

## Cierre WEB-USERS-TIMESTAMP-DUAL-WRITE-001 (2026-11-22)
- **Estado:** **CERRADO SIN CÓDIGO (normalización)**.
- **Cambios:** Eliminada escritura redundante de `createdAt` en `createUser`; tipo `AdminUser` actualizado para tolerar legacy.
- **Gates:** `tsc`, `lint`, `build` EXIT 0; `git diff --numstat` = `0 1` (actions) + `2 1` (page); cero regresión en tests.
- **Invariantes:** forward-only sin migración; NAMING LOCK intacto; v8.9.18 sin bump.

## Cierre OBS-AUDIT-LEDGERS-UNIFICATION-001 (2026-11-23)
- **Estado:** **CERRADA (no proceder)**.
- **Decisión:** Unificación física de `historial_auditoria` y `historial_auditoria_inventario` rechazada por divergencia de esquemas (`created_at` vs `creado_en`), campos específicos y mecanismos de escritura distintos.
- **Invariantes:** cero cambios en código o Firestore; v8.9.18 sin bump.

## Registro de Gobernanza y Residuales Operativos (2026-11-23)
- **OBS registradas:** `OBS-PROMOTE-PR45-ADMIN-BYPASS-001`, `OBS-PROMOTE-PR48-ADMIN-BYPASS-001`, `OBS-PROMOTE-PR50-ADMIN-BYPASS-001`, `OBS-PROMOTE-PR37-38-ORPHAN-CLOSED-001`, `OBS-INV-APROBACION-FALLBACK-SIN-ALTERNATIVAS-001`, `OBS-PSD-HEADER-A11Y-DUPLICADO-001` (5 abiertas/no bloqueantes + 1 cierre de PRs huérfanos).
- **SSOT:** §34.21 aditiva; header L5 con los 6 tokens; §1–§34.20 (cuerpo) byte-idénticas.
- **Invariantes:** cero cambios en código, reglas, índices, `package*.json` ni God Nodes; NAMING LOCK intacto; v8.9.18 sin bump.

## Cierre OBS-ASESOR-EMPTY-CATALOG-MISATTRIBUTION (2026-11-23)
- **Estado:** **CERRADA (2026-11-23)**.
- **Fix:** `1407b9b` en `SelectorReferenciaRepuesto.tsx`; `catalogoVacio` (`cacheActualizadoEn !== null && cacheTotal === 0`) y `filtroActivo`; copy de catálogo vacío vs búsqueda sin resultados.
- **Integración:** PR #53 fusionado a beta en `6170fc9`; PR #54 fusionado a main en `46cbd52`; deploy run #100 verde (`45304182877`).
- **Documentación:** §29.D.2, header L5, STATE y ROADMAP reconciliados a CERRADA.
- **Invariantes:** solo documentación; cero cambios en código, God Nodes, `package*.json`, reglas o índices; NAMING LOCK intacto; v8.9.18 sin bump.

## Registro de Gobernanza — Bypass de Promoción PR #54/#56 (2026-11-23)
- **OBS registradas:** `OBS-PROMOTE-PR54-ADMIN-BYPASS-001`, `OBS-PROMOTE-PR56-ADMIN-BYPASS-001` (abiertas/no bloqueantes).
- **Evidencia:** PR #54 `REVIEW_REQUIRED`, 0 revisiones, merge `46cbd52`, run #100 verde (`45304182877`); PR #56 `REVIEW_REQUIRED`, 0 revisiones, merge `81e0e03`, run #101 verde (`45308522748`).
- **SSOT:** §34.22 aditiva; header L5 con los 2 tokens; §1–§34.21 (cuerpo) byte-idénticas.
- **Invariantes:** solo documentación; cero cambios en código, God Nodes, `package*.json`, reglas o índices; NAMING LOCK intacto; v8.9.18 sin bump.

## Convergencia de Gobernanza — Bypass Admin Mono-usuario (2026-11-23)
- **OBS genérica:** `OBS-PROMOTE-ADMIN-BYPASS-MONO-USUARIO` **ACEPTADA (DISEÑO)**.
- **OBS absorbidas:** `OBS-PROMOTE-PR45-ADMIN-BYPASS-001`, `OBS-PROMOTE-PR48-ADMIN-BYPASS-001`, `OBS-PROMOTE-PR50-ADMIN-BYPASS-001`, `OBS-PROMOTE-PR54-ADMIN-BYPASS-001`, `OBS-PROMOTE-PR56-ADMIN-BYPASS-001`; PR #58 sin token individual.
- **Evidencia:** PR #45 `62d1ce3`, PR #48 `109fe26`, PR #50 `1d4ff47`, PR #54 `46cbd52` (run #100, `45304182877`), PR #56 `81e0e03` (run #101, `45308522748`), PR #58 `35f2524` (run #102, `45313381173`); todos `REVIEW_REQUIRED`, 0 revisiones.
- **Regla:** futuras promociones `beta → main` con `--admin` se registran solo contra la OBS genérica; no se crean OBS individuales, incluida la promoción de este ticket.
- **SSOT:** §34.23 aditiva; header L5 con 1 token genérico; §1–§34.22 (cuerpo) byte-idénticas.
- **Invariantes:** solo documentación; cero cambios en código, God Nodes, `package*.json`, reglas o índices; NAMING LOCK intacto; v8.9.18 sin bump.

## Cierre OBS-DOCTRINA-NO-VERSIONADA (2026-11-23)
- **Estado:** **CERRADA**; `DOCTRINA_QWEN_WEB.md` versionado en raíz.
- **Evidencia:** 104 líneas / 14 909 bytes; SHA-256 `bf3520da92de598c120edc3f86bd739c313603e392db239a6e9e27d6d3bcb392`; EOF `0a`; copia local `~/qwen-prompts/DOCTRINA_QWEN_WEB.md`; ausente en `origin/main`, `origin/beta` e historial antes del cierre.
- **SSOT:** §34.24 aditiva; header L5 con token de cierre; §29.H y §29.D byte-idénticas.
- **Invariantes:** solo documentación; cero cambios en código, God Nodes, `package*.json`, reglas o índices; NAMING LOCK intacto; v8.9.18 sin bump.

## Cierre OBS-OFFLINE-MIGRATION-LOG-DUPLICADO (2026-11-23)
- **Estado:** **CERRADA**; residual documental, sin defecto de código.
- **Diagnóstico:** no hay log duplicado; el comportamiento previo a `9c87392` usaba `console.error` para el descarte y la finalización esperados. `9c87392` los reclasificó a `console.debug`/`console.info`; `console.error` queda solo para fallos reales.
- **Evidencia:** `src/lib/offline/outbox/db.ts` L30–L123; `console.debug` L98, `console.info` L119, `console.error` L36 y L110; `bf3ed41` preservó la clasificación tras dividir `outbox.ts`.
- **SSOT:** §29.D.3 L629 con cierre en línea; header L5 con token; §29.H L637 intacta.
- **Invariantes:** sin cambios de código, `package*.json`, God Nodes, reglas o índices; NAMING LOCK intacto; v8.9.18 sin bump.

## Cierre OBS-WEB046-REDIRECT-ASESOR-SIMULADOR (2026-11-23)
- **Estado:** **CERRADA**; residual documental, sin defecto de código.
- **Diagnóstico:** WEB-048 (`2e4e20b`) consolida `CLAVE_FLAG_ASESOR` antes de `window.location.href`; `firebase.ts` lee el flag al inicializar el módulo en la carga destino y activa `initializeFirestore` + `persistentLocalCache` + `persistentMultipleTabManager`.
- **Evidencia:** `LoginForm.tsx` L38–L82; `AuthContext.tsx` L143–L189 y L236–L260; `firebase.ts` L15, L21–L29 y L67–L87; `post-login.ts` L36–L69; `landing.ts` L9–L14; `RoleBasedRedirect.tsx` L37–L45.
- **SSOT:** §34.25 aditiva; header L5 con token; §18 L493 y §20 L513 intactas.
- **Invariantes:** sin cambios de código, `package*.json`, God Nodes, reglas o índices; NAMING LOCK intacto; v8.9.18 sin bump.
## Cierre WEB-INV-044 — Conteo multimodal con OpenRouter (v8.9.18, 2026-11-26)
- **Estado:** CERRADO CON CÓDIGO + OBSERVACIÓN DOCUMENTAL.
- **Alcance:** Cliente OpenRouter puro, Server Action stateless, persistencia aditiva en `fotos_inventario` (3 campos), UI paralela con Google Vision.
- **Limitación documentada:** `OBS-WEB-INV-044-EXACTITUD-LIMITADA-001` en §10.G del Documento Maestro (54% exactitud, 88% dentro de ±1, 0 autocompletados inseguros).
- **SSOT:** §10.G aditiva; header actualizado con token de cierre.
- **Invariantes:** NAMING LOCK intacto; `conteos_pendientes_repuestos` sin cambios; `cantidad_contada` humana; sin cambios en bot, reglas o índices.

## Cierre WEB-INV-047 — Evaluación de modelos alternativos para conteo multimodal (v8.9.18, 2026-11-26)
- **Estado:** CERRADO SIN CÓDIGO (no viable).
- **Alcance:** Benchmark de 4 modelos de visión en OpenRouter sobre el manifiesto de 27 fotos.
- **Resultado:** Los 3 modelos alternativos (`deepseek-v4.1-flash`, `qwen2.5-vl-72b`, `hy4-flash`) presentan problemas de infraestructura (timeouts/rate limiting) que los hacen inviables. Se mantiene el baseline `glm-5.3-flash` con 54% de exactitud.
- **Observación:** `OBS-WEB-INV-047-MODELO-ALTERNATIVO-NO-VIABLE-001` registrada en §10.G del Documento Maestro.
- **Invariantes:** NAMING LOCK intacto; cero cambios en código, reglas, índices ni datos.

## Cierre WEB-INV-048 — Mejora de copy en alertas de confianza multimodal (v8.9.18, 2026-11-26)
- **Estado:** CERRADO CON CÓDIGO (UI).
- **Alcance:** Personalización de alertas en `SugerenciasVision.tsx` según `motivo_no_conteo`. Tabla tipada `GUIA_MOTIVO` con 8 motivos, causa, acción y recuperabilidad. Justificación colapsable en `<details>`.
- **Gates:** `test:ci` EXIT 0 (33 render), `build` EXIT 0, `git diff --name-only` = 2 archivos, CI beta run `45851163015` success.
- **Observación:** `OBS-WEB-INV-048-UAT-RUNTIME-BLOQUEADA-001` registrada en §10.G del Documento Maestro. UAT runtime no ejecutada por falta de configuración de OpenRouter en beta; mitigada por 20 tests de render nuevos.
- **Invariantes:** NAMING LOCK intacto; cero cambios en tipos, normalización, umbral ni Server Actions.


## Cierre WEB-INV-049 — Campo aditivo e imágenes de referencia (2026-11-27)
- **Estado:** CERRADO CON CÓDIGO.
- **Alcance:** Campo aditivo `imagenes_referencia: string[]` en `inventario_repuestos`, UI de curaduría admin-only (`ImagenesReferenciaModal`), persistencia en ledger append-only.
- **Gates:** `test:ci` EXIT 0 (186 unit, 38 render), `tsc`/`lint`/`build` EXIT 0, CI beta run `46048541754` success.
- **Observaciones:** `OBS-WEB-INV-049-BLOBS-HUERFANOS-001` y `OBS-WEB-INV-049-CAMPO-LEGIBLE-ASESOR-001` registradas.
- **Invariantes:** NAMING LOCK intacto (`imagen_url` sin tocar); flujo del Asesor intacto; sin reglas/índices/dependencias nuevas.

## Cierre WEB-INV-049 — Campo aditivo e imágenes de referencia (2026-11-27)
- **Estado:** CERRADO END-TO-END (beta + producción).
- **Alcance:** Campo aditivo `imagenes_referencia: string[]` en `inventario_repuestos`, UI de curaduría admin-only (`ImagenesReferenciaModal`), persistencia en ledger append-only.
- **Gates:** `test:ci` EXIT 0 (186 unit, 38 render), `tsc`/`lint`/`build` EXIT 0, CI beta run `46048541754` success, CI producción run #110 success.
- **Observaciones:** `OBS-WEB-INV-049-BLOBS-HUERFANOS-001`, `OBS-WEB-INV-049-CAMPO-LEGIBLE-ASESOR-001`, `OBS-INFRA-PROD-SETSECRETS-CLOBBER-001`, `OBS-INFRA-FRAMEWORKS-DROPS-CUSTOM-ENV-001` registradas.
- **Invariantes:** NAMING LOCK intacto (`imagen_url` sin tocar); flujo del Asesor intacto; sin reglas/índices/dependencias nuevas.

## Registro de Gobernanza — Linealidad de promoción (2026-11-27)
- **OBS-INFRA-PROMOTE-SQUASH-BREAKS-LINEARITY-001:** el squash en promociones beta→main rompe la linealidad (commit sintético no ancestro de beta) y genera conflictos en promociones documentales subsiguientes (PR #68). Regla futura: --merge o realinear beta a main tras squash.
- **Sincronización de contenido:** PR docs/sync-049-final toma el contenido exacto de los 3 documentales desde beta (sin merge, sin conflicto) para alinear el SSOT con el PSD final §34.28 + §34.29.

## Implementación WEB-INV-050/051 + D-2 — Matching visual y auditoría (2026-11-27)
- **Estado:** IMPLEMENTADO EN BETA; UAT runtime pendiente (opción 3, Director).
- **D-2:** `VISION_MODEL_SLUG` versionada en `.env.tiendalasmotos`; `firebase.json` intacto por ausencia de soporte de env plano en `FrameworksBackendOptions`.
- **WEB-INV-050:** módulo puro `matching-visual.ts`, Server Action `verificarMatchingVisual.ts`, UI on-demand no vinculante, timeout 2.8 s/3.5 s.
- **WEB-INV-051:** `auditoria_matching_visual` admin-only read; script `auditoria-matching-semanal.ts` read-only.
- **Gates locales:** `test:ci` EXIT 0 (198 unit, 43 render), `tsc`/`lint`/`build`/`git diff --check` EXIT 0; script EXIT 0 con 0 registros.
- **Pendiente:** UAT beta (10 fotos vs 3 fichas, ≥70% Precision@1, mediana ≤3 s, 0 autocompletados inseguros) y verificación de `VISION_MODEL_SLUG` en producción tras promoción.
- **Beta:** CI run `46072218462` success; `VISION_MODEL_SLUG` presente en `ssrtiendalasmotosbeta`; reglas de Firestore desplegadas.
- **Invariantes:** vision-client, matching.ts, package*.json, firebase.json y bot intactos; NAMING LOCK intacto.

## Implementación WEB-INV-053 — Categorías canónicas de repuestos (2026-11-27)
- **Estado:** IMPLEMENTADO LOCALMENTE; seed, UAT beta y promoción pendientes de autorización del Director.
- **Taxonomía (D-0=A):** seis valores existentes canónicos; mapeo identidad; 0 updates de inventario; gate ≥70% = 100% (21.256/21.256).
- **Código:** `src/types/categorias-repuestos.ts`, `src/lib/inventario/categorias.ts`, `categorias-canonicas.ts`, `src/lib/actions/categorias-repuestos-schemas.ts`, cuatro Server Actions, página `/admin/inventario-categorias`, hook `useCategoriasRepuestos`, `SelectorCategoriaRepuesto`.
- **Datos:** `crearRepuesto` valida categoría existente/activa/nombre exacto; `editarRepuesto` valida solo si cambia; `categoria` sigue siendo el nombre canónico (NAMING LOCK).
- **Reglas:** `categorias_repuestos` lectura admin/superadmin/auditor, escritura cliente `false`; ledger append-only con `coleccion_afectada: 'categorias_repuestos'`.
- **Gates locales:** `npx tsc --noEmit`, `npm run lint`, `npm run test:ci` EXIT 0 (234 unit, 43 render).
- **Script:** `scripts/inv-053-categorias.ts` dry-run por defecto; `--apply` exige `--authorized-by` + confirmación; `--verify` exige 0 huérfanos.
- **Dry-run:** 21.256 documentos, 6 valores, 0 vacíos, 0 desconocidos, 6 categorías a sembrar, 0 updates; evidencia externa con hashes. `--apply` no ejecutado (requiere TTY + autorización del Director).
- **OBS:** `OBS-WEB-INV-053-CAMPO-MUERTO-APROBAR-CONTEO-001`, `OBS-WEB-INV-053-PERMISO-REUTILIZADO-001`, `OBS-WEB-INV-053-RENAME-FUTURO-001`.
- **Invariantes:** sin dependencias nuevas, sin bump de versión, `sys_permissions_matrix` intacto, `vision-client`/`matching.ts`/`package*.json`/`firebase.json`/`firestore.indexes.json`/`bot-tiendalasmotos/**` intactos.

## Implementación WEB-INV-052 — Sugerencia proactiva de referencias por foto (2026-11-28)
- **Estado:** IMPLEMENTADO LOCALMENTE; UAT beta y promoción bloqueadas por gobernanza (UAT WEB-INV-050/051 abierta). Builder certifica solo beta y se detiene para QWEN.
- **Flujo:** foto válida del Asesor → etiquetas reutilizadas de `analizarImagenRepuesto` → categoría canónica resuelta server-side → ventana acotada de catálogo → hasta 10 comparaciones visuales en paralelo → hasta 3 referencias sugeridas con confirmación humana.
- **Categoría:** `categoria-vision.json` versionado (umbral 0.60, denominador 3, penalización 0.50); `REPUESTOS` consulta familia `REPUESTOS + LOS ORIGINALES + GENERICOS`; `LOS ORIGINALES`/`GENERICOS` no son categoría primaria.
- **Action:** `sugerirReferenciasPorFoto.ts` con Faraday Cage completo, `success:false` solo para actor/input inválido, `disponible:false + motivo` para caídas de negocio, sin escrituras transaccionales y sin setear `referencia_confirmada`.
- **Costo/latencia:** 120 docs/categoría, top-10, 4.5 s servidor / 5 s cliente; guardas pre-LLM para categoría baja, sin documentos, sin referencias válidas y sin configuración de OpenRouter.
- **Auditoría:** batch `origen:'proactivo'` best-effort 500 ms en `auditoria_matching_visual`; el script semanal permanece intacto y el campo `origen` permite separar `on_demand` y `proactivo` en el futuro.
- **UI:** bloque aditivo en `SugerenciasVision.tsx`; `ConteoAsesorForm.tsx` dispara con `void`, ignora resultados tardíos por `analisisSeqRef`, resetea en cambio/quitar foto y limpiar, y solo `aplicarCandidatoSeleccionado` asigna `referenciaConfirmada`; fallback offline sin llamar a la acción.
- **Gates locales:** `npx tsc --noEmit`, `npm run lint`, `npm run test:ci` (312 unit, 57 render), `npm run build` y `git diff --check` EXIT 0; AST freeze y offline-isolation PASS.
- **Pendiente:** UAT beta con ≥10 fichas por categoría/familia con `imagenes_referencia` válidas y seed WEB-INV-053 autorizado; precisión familiar ≥70%, exacta ≥70% en `ACCESORIOS`/`LUBRICANTES`/`LINEA DE CUIDADO`, Precision@1 ≥70%, recall@10 ≥70%, p50 ≤5 s y 0 autocompletados inseguros.
- **Invariantes:** `vision-client`, `matching.ts`, `matching-visual.ts`, `package*.json`, `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `bot-tiendalasmotos/**`, inventario-aprobaciones e inventario-categorias intactos; sin dependencias nuevas ni bump de versión.

## Implementación WEB-INV-052-HOTFIX-002 — Recall por prefijo y escape de categoría (2026-11-29)
- **Estado:** IMPLEMENTADO LOCALMENTE; deploy beta y UAT pendientes.
- **Recall:** recuperación por stems de términos (máx. 4) y 3 variantes de caja sobre `descripcion`, con `limit(40)` por variante; dedupe, filtro por familia, validación de imágenes, ranking con `rankearCandidatos` y corte a 10 después del ranking. Fallback de 120/categoría si quedan <10 candidatos válidos. La ficha `11039126` se recupera por `BOMBI`.
- **Costo:** peor caso 4 × 3 × 40 = 480 lecturas de términos + 360 de fallback = 840/foto. `SUGERENCIA_MAX_TERMINOS_BUSQUEDA=4` y `SUGERENCIA_VENTANA_POR_TERMINO=40` configurables post-UAT (C-1).
- **Override:** `categoria_override` opcional validado contra `NOMBRES_CANONICOS_V1`; omite el guard de baja confianza y se audita por separado de `categoria_sugerida`.
- **Categorías activas:** la action lee `categorias_repuestos` con Admin SDK, filtra `activo !== false` y devuelve `categorias_disponibles` para el selector (C-2).
- **UI:** selector nativo “Corregir categoría” en `SugerenciasVision`, visible también en fallback `categoria_baja_confianza`, deshabilitado al analizar/guardar/offline/multimodal; `ConteoAsesorForm` re-dispara con secuencia incrementada y matching completo, sin autocompletar el formulario.
- **Gates locales:** `npx tsc --noEmit`, `npm run lint`, `npm run test:ci` (345 unit, 62 render), `npm run build` y `git diff --check` EXIT 0; AST freeze y offline-isolation PASS; `grep -c '?\.'` = 0.
- **OBS:** `OBS-WEB-INV-052-VENTANA-ALFABETICA-RECALL-001`, `OBS-WEB-INV-052-SIN-ESCAPE-CATEGORIA-001` y `OBS-WEB-INV-052-HOTFIX-FALLBACK-SIN-SELECTOR-001` mitigadas.
- **Pendiente UAT:** foto H11/H8 con `11039126` entre los 10 evaluados; selector y re-disparo ACCESORIOS→REPUESTOS; latencia ≤5 s; 0 autocompletados.
- **Invariantes:** sin dependencias nuevas, sin bump de versión, `matching.ts`/`matching-visual.ts`/`vision-client.ts`/`package*.json`/`firestore.*`/bot intactos.

## Implementación WEB-INV-052-HOTFIX-003 — Recall con variante única mayúscula (2026-11-29)
- **Estado:** IMPLEMENTADO LOCALMENTE; deploy beta y UAT pendientes.
- **Causa raíz H-A:** 104 descripciones `BOMBI...`; `limit(40)` tomaba las 40 primeras y dejaba fuera `11039126` (`BOMBILLO FAROLA 12V - 35W`).
- **Fix:** `variantesCaja` retorna solo `[stem.toUpperCase()]`; `SUGERENCIA_VENTANA_POR_TERMINO` sube de 40 a 120.
- **Presupuesto:** 4 stems × 1 variante × 120 = 480 lecturas en caso feliz; +360 fallback = 840 máximo. Sin aumento de costo.
- **Evidencia TDD:** pre-flight C-1 FAIL (`matchingCalls` = BOMBI-001..010, sin target); post-flight C-2 PASS (target en `matchingCalls` y `sugerencias`).
- **Test de recall:** 200 distractores + 119 competidores `BOMBILLA REF-xxx` + target; 4 consultas de descripción, `limit=120`, `orderBy=descripcion`, valores MAYÚSCULAS, sin fallback de categoría.
- **Gates locales:** `npx tsc --noEmit`, `npm run lint`, `npm run test:ci` (345 unit, 62 render), `npm run build` y `git diff --check` EXIT 0; AST freeze y offline-isolation PASS; `grep -c '?\.'` = 0.
- **OBS:** `OBS-WEB-INV-052-VENTANA-ALFABETICA-RECALL-001` mitigada; `OBS-WEB-INV-052-DESCRIPCION-CASE-001` nueva (schema no normaliza `descripcion`).
- **Pendiente UAT:** foto H11/H8 con `11039126` entre los 10 evaluados; 0 autocompletados.
- **Invariantes:** sin dependencias nuevas, sin bump de versión, `matching.ts`/`matching-visual.ts`/`vision-client.ts`/`package*.json`/`firestore.*`/bot intactos.

## Implementación WEB-INV-ESCANEADOR-002 — Captura dual QR/barras (2026-12-03)
- **Estado:** IMPLEMENTADO LOCALMENTE; deploy beta y UAT de cámara pendientes.
- **Dependencias:** `@zxing/browser@0.2.1` + `@zxing/library@0.23.0` exactas, autorizadas por el ticket. CDN descartado por SSOT §10.E (PWA): el chunk debe cachearse y no depender de red en runtime.
- **Fase 1:** `EscanerCodigo` cargado con `next/dynamic(..., { ssr:false })`; `@zxing/browser` se importa dentro del efecto; timeout 20 s; cámara trasera ideal; limpieza de tracks y object URLs.
- **Fase 2:** foto cruda → `inventario_repuestos/{email}/escaneo-{timestamp}.jpg` → Server Action stateless → OpenRouter con prompt literal; timeout cliente 30 s (sub-timeouts 7 s + 18 s); confianza determinista ≥0.65; `SIN_CODIGO` rechazado.
- **Faraday Cage:** `verifyIdToken` + `requirePermiso`; `origen=filtro` ⇒ `read` (admin/superadmin/asesor), `origen=creacion` ⇒ `create` y `origen=edicion` ⇒ `update` (admin/superadmin); URL HTTPS canónica con prefijo del actor; cero escrituras Firestore/Storage desde la action.
- **Alternativas:** normalización `trim().toUpperCase()` antes de `referenciaSchema`; append idempotente case-insensitive; exclusión de la maestra; máximo 50. Cero cambios en schemas, rules o indexes.
- **UI:** iconos de cámara en filtro “Referencia Alternativa”, alta y edición inline; toasts para duplicado/maestra/inválido/límite.
- **Gates locales:** `npx vitest run src/test/vitest/escaneo-codigo.test.ts` 19/19; `actions.test.ts` 97/97; render escáner 6/6; render alta 3/3; static utils ALL PASSED; `npm run test:ci` 372 unit + 71 render; `npx tsc --noEmit`, `npm run lint`, `npm run build` y `git diff --check` EXIT 0.
- **Lighthouse:** no ejecutado sobre la ruta admin por exigir sesión autenticada y no haber credenciales de prueba en esta sesión (`OBS-INV-ESCANEADOR-LIGHTHOUSE-001`). Verificación arquitectónica: el manifest de la ruta lista 12 chunks y ninguno contiene ZXing; el chunk de 479 KB con los lectores permanece diferido y solo se descarga al abrir el escáner.
- **Coherence:** 0.98 por autopsia de diff canónico; `npm run agent-eval` no disponible (401 Unauthorized en `npm.pkg.github.com/@tobiasgaitan/agent-cli`).
- **OBS:** `OBS-INV-ESCANEADOR-BLOB-ORFANO-001` (storage.rules sin delete), `OBS-INV-ESCANEADOR-ASESOR-FILTRO-001` (action permite asesor en filtro pero la página sigue admin-only), `OBS-INV-ESCANEADOR-LIGHTHOUSE-001` (Lighthouse autenticado pendiente).
- **Invariantes:** `firestore.rules`, `firestore.indexes.json`, `inventario-repuestos-schemas.ts`, `crearRepuesto.ts`, `editarRepuesto.ts`, `bot-tiendalasmotos/**` y `src/lib/offline/**` intactos; NAMING LOCK y `referenciaSchema` sin cambios.

- QWEN-WEB-20261220-001: Campos aditivos en formulario Nuevo contrato (chasis, motor, fechas entrega/cobro). CERTIFICADO EN BETA 2026-12-20. PR #77 mergeado a beta (18c50ce). Promoción beta→main pendiente.

## Implementación WEB-CREDITOS-INFORMES-DASHBOARD-001 — Dashboard self-service (2026-12-20)
- **Estado:** IMPLEMENTADO LOCALMENTE en `feature/web-creditos-informes-dashboard-001` (c18098e baseline 001 + 291227f dashboard); sin push. D6 y UAT pendientes del Director.
- **Catálogo D7:** 12 dimensiones, 10 medidas, 8 columnas de detalle, 6 filtros; rango de pagos obligatorio <=92 días; detalle agrupado con subtotales y total general.
- **Reglas intactas:** Regla A se lee; Regla B se deriva de `creditos-calc.ts`; `restante_semana` = cuota − pagos de la semana COT (solo renting, interpretación a validar).
- **Permisos:** C4 por colección fuente; scope de remisiones por `email_cobrador`; fail-closed.
- **Export:** XLSX con exceljs (server-only, import dinámico) + CSV; 0 coincidencias de exceljs en `.next/static`.
- **Gates:** `tsc`/`lint`/`test:ci` (444 unit + 86 render)/`build` EXIT 0; oráculo 001 DELTA=0; índices 35/35 sin drift.
- **D6:** export write-once `export-2026-12-20T17-57-46-825Z.json` SHA-256 `899b205f…`; 3 contratos + 1 cliente existentes (el segundo cliente no existe), 0 pagos huérfanos, ledger conservado. Borrado NO ejecutado.
- **Pendiente:** aprobación del hash D6, seed UAT por UI, sesiones reales, Lighthouse/Chrome Issues, push/PR/CI.

## Implementación WEB-DOC-SYNC-001 — Doble control documental del frontend (2026-12-20)
- **Estado:** INTEGRADO SOBRE origin/beta (829470e) Y CERTIFICADO LOCALMENTE (C1); verificación en `.planning/phases/050-web-doc-sync-001/VERIFICATION.md`.
- **Registro:** SSOT §34.39 · ROADMAP WEB-DOC-SYNC-001 · pin `.planning/web-doc-sync.pin.json` actualizado.
- **Resumen:** WEB-DOC-SYNC-001 certificado localmente: doble control documental (D1/D2/D3 + pin de 17 colecciones, solo lectura); test:ci 1113 (165+417+445+86); tsc/lint/build/diff EXIT 0; fase 050; WIP ajeno intacto.

## Implementación WEB-DOC-SYNC-001-P2 — Promoción a producción WEB-DOC-SYNC-001 (2026-12-20)
- **Estado:** IMPLEMENTADO LOCALMENTE; certificación final en `.planning/phases/050-web-doc-sync-001/VERIFICATION.md`.
- **Registro:** SSOT §34.40 · ROADMAP WEB-DOC-SYNC-001-P2 · pin `.planning/web-doc-sync.pin.json` actualizado.
- **Resumen:** WEB-DOC-SYNC-001-P2: promoción a producción registrada (merge 503f0d9, CI #121); §34.40; sin bump v8.9.22.

## Promoción a producción WEB-DOC-SYNC-001-P2 (2026-12-21)
- **Estado:** CERTIFICADO EN PRODUCCIÓN (main 503f0d9; CI prod run 50715816155 = Actions #121 success).
- **Registro:** SSOT §34.40 · ROADMAP WEB-DOC-SYNC-001-P2 · pin actualizado.
- **Sin bump:** v8.9.22 permanece.

## Implementación QWEN-WEB-20261222-001 — Purga de conteos aprobados/rechazados pre-2026-12-04 con ratificación §34.14.G (2026-12-21)
- **Estado:** IMPLEMENTADO LOCALMENTE; certificación final en `.planning/phases/050-web-doc-sync-001/VERIFICATION.md`.
- **Registro:** SSOT §34.41 · ROADMAP QWEN-WEB-20261222-001 · pin `.planning/web-doc-sync.pin.json` actualizado.
- **Resumen:** Purga P3 aplicada y paridad certificada: 49/49/21257/21289; asiento ledger kzuPIjGuUQnAPO4l8Cwp.
- **OBS de gobernanza (§34.41.1):** OBS-AUDITOR-COMMAND-PLACEHOLDER-001 CERRADA (protocolo: comandos sin placeholders, variables derivadas del output); OBS-PROMOTE-TLS-HANDSHAKE-001 CERRADA (ambiental: timeout TLS no reproducido; diagnóstico curl + env proxy como primer paso); OBS-CI-NODE-20-DEPRECATION-001 ABIERTA (no bloqueante: actions Node 20 en runners Node 24; ticket propio futuro).

## Implementación WEB-SEC-SAVEFINANCIALPARAMS-GUARD-001 — Guard de rol en saveFinancialParams (2026-12-22)
- **Estado:** IMPLEMENTADO LOCALMENTE; certificación final en `.planning/phases/050-web-doc-sync-001/VERIFICATION.md`.
- **Registro:** SSOT §34.43 · ROADMAP WEB-SEC-SAVEFINANCIALPARAMS-GUARD-001 · pin `.planning/web-doc-sync.pin.json` actualizado.
- **Resumen:** WEB-SEC-SAVEFINANCIALPARAMS-GUARD-001 implementado localmente: guard admin/superadmin activo en saveFinancialParams; test:ci EXIT 0 (483 unit + 89 render); UAT runtime beta pendiente.

## Certificación UAT WEB-SEC-SAVEFINANCIALPARAMS-GUARD-001 — Guard de rol en saveFinancialParams (2026-12-22)
- **Estado:** UAT RUNTIME BETA CERTIFICADO por el Director (orden QWEN-WEB-20261222-SEC-002); promoción a main pendiente de autorización.
- **Registro:** SSOT §34.44 · ROADMAP WEB-SEC-SAVEFINANCIALPARAMS-GUARD-001 · pin `.planning/web-doc-sync.pin.json` actualizado (v8.9.25).
- **Resumen:** asesor rechazado con toast "Permiso denegado: se requiere rol admin o superadmin activo"; admin activo persiste correctamente. Gates locales: test:ci EXIT 0, tsc/lint/build EXIT 0, web_doc_sync check PASS, web-ledger-pin PASS.

## Implementación WEB-SEC-AUDIT-INTEGRAL-001 — Auditoría integral de seguridad web (SAST/SCA/secrets/reglas/DAST/STRIDE/compliance/IRP/gates) (2026-12-22)
- **Estado:** IMPLEMENTADO LOCALMENTE; certificación final en `.planning/phases/050-web-doc-sync-001/VERIFICATION.md`.
- **Registro:** SSOT §34.45 · ROADMAP WEB-SEC-AUDIT-INTEGRAL-001 · pin `.planning/web-doc-sync.pin.json` actualizado.
- **Resumen:** WEB-SEC-AUDIT-INTEGRAL-001: auditoría integral completada (Semgrep 41, Trivy 190, gitleaks, reglas 32/32 harness, STRIDE, compliance, IRP, gates); PSD v8.9.26 §34.45; UAT/promoción pendientes.

## Implementación WEB-SEC-DEPENDENCIES-UPGRADE-001 — Actualización de dependencias con CVEs CRITICAL/HIGH (2026-12-23)
- **Estado:** IMPLEMENTADO LOCALMENTE; certificación final en `.planning/phases/050-web-doc-sync-001/VERIFICATION.md`.
- **Registro:** SSOT §34.46 · ROADMAP WEB-SEC-DEPENDENCIES-UPGRADE-001 · pin `.planning/web-doc-sync.pin.json` actualizado.
- **Resumen:** actualización SCA con Trivy 0C/2H y gates locales verdes.

## Implementación WEB-SEC-PRESUPUESTO-500-HOTFIX-001 — Hotfix 500 en /presupuesto por regla financial_config (2026-12-23)
- **Estado:** IMPLEMENTADO LOCALMENTE; certificación final en `.planning/phases/050-web-doc-sync-001/VERIFICATION.md`.
- **Registro:** SSOT §34.47 · ROADMAP WEB-SEC-PRESUPUESTO-500-HOTFIX-001 · pin `.planning/web-doc-sync.pin.json` actualizado.
- **Resumen:** hotfix 500 en /presupuesto: regla granular financial_config validada en emulador; deploy de reglas pendiente de GO.

## Tickets de Seguridad Pendientes (2026-12-23)

Tras el cierre de WEB-SEC-AUDIT-INTEGRAL-001 (v8.9.26) y WEB-SEC-PRESUPUESTO-500-HOTFIX-001 (v8.9.28), quedan 10 tickets pendientes registrados en .planning/quick/ y .planning/ROADMAP.md.

Ver .planning/ROADMAP.md sección "Backlog de Seguridad (2026-12-23)" para detalles.

## Cierre PSD-OBS-PIN-STALE-POST-34.53-001 — Pin SSOT v8.9.36 §34.54 (2026-12-24)
- **Estado:** CERRADO DOCUMENTAL; sin cambios de código; D1/D2 (`wc -c`/`shasum`) y pin PASS; `check --live` ejecutado (drift exclusivo de los 2 ledgers conocidos se registra como evidencia de OBS, no bloquea); web-ledger-pin.test PASS.
- **Registro:** SSOT §34.54 · ROADMAP PSD-OBS-PIN-STALE-POST-34.53-001 · pin `.planning/web-doc-sync.pin.json` actualizado atómicamente (v8.9.36, 274063 bytes, SHA-256 `cd7a0272638b30f94aceb6fd27e4f45b92e71e0e38cc6e7996a65d09f0495c95`, last_addendum `§34.54`).
- **OBS:** `OBS-PSD-PIN-LEDGERS-STALE-001` abierta (seguimiento dedicado de contadores de ledgers/colecciones fuera de este cierre; no se tocan collections); `OBS-PSD-PIN-MILESTONE-PHANTOM-34.54-001` cerrada por §34.54 y corrección del milestone CHEERIO a §34.53. CERRADA (2026-12-26; §34.57).
- **Invariantes:** 4 archivos en un único commit atómico; NAMING LOCK y ledger append-only intactos; cero purgas/backfills; src/**, functions/**, reglas, índices, storage.rules, package*.json y bot-tiendalasmotos/** sin tocar.

## Cierre OBS-PSD-PIN-LEDGERS-STALE-001 — Reconciliación documental del pin SSOT v8.9.37 (§34.57, 2026-12-26)
- **Estado:** CERRADO DOCUMENTAL; sin cambios de código; contadores live reconciliados con evidencia.
- **Contadores:** `historial_auditoria_inventario` 21289 → 21337 (altas_gobernadas 48, exclusiones 0); `historial_auditoria` 21 → 28 (altas_gobernadas 7, exclusiones 0); 17/17 colecciones live == pin.
- **Origen:** operaciones legítimas append-only entre 2026-12-21 y 2026-12-26 (altas de repuestos, aprobaciones/rechazos de conteos, ediciones de `sys_admin_users`, operaciones de créditos); sin purga, corrupción ni defecto de código.
- **Registro:** SSOT §34.57 · ROADMAP OBS-PSD-PIN-LEDGERS-STALE-001 · pin `.planning/web-doc-sync.pin.json` actualizado atómicamente (v8.9.37, `last_addendum` §34.57, `ssot.bytes`/`sha256` físicos, milestone indexado).
- **Validación:** `web_doc_sync check --live` EXIT 0 (D1/D2/D3/LIVE PASS); `web-ledger-pin.test.ts` PASS; `git diff --name-only` = 4 archivos.
- **Invariantes:** NAMING LOCK y ledger append-only intactos; cero purgas/backfills/migraciones; sin bump (v8.9.37); `src/**`, `functions/**`, `bot-tiendalasmotos/**`, reglas, índices y `package*.json` sin tocar.

## Cierre WEB-SEC-BOT-KEY-EXPOSURE-001-HOTFIX-001 — Coerción legacy number→string en bot-bridge (§34.59.1, 2026-12-26)
- **Estado:** CERRADO EN CÓDIGO/TESTS/DOCUMENTACIÓN; gates locales PASS; UAT runtime beta (toggle + WhatsApp) pendiente de evidencia de DevTools de Tobias.
- **Causa raíz:** `prospectos.celular` numérico en documentos legacy BULK_IMPORT; `textoCorto` (`z.string()`) rechazaba `number` en `bot-bridge.ts` antes de llamar al bot.
- **Fix:** `telefonoCorto(max)` con `z.preprocess` (number finito → `String`) aplicado solo a `targets[].celular` y `phone`; tipos de entrada `string | number`; salida validada string; resto de campos con `textoCorto` estricto.
- **Tests:** 3 tests de regresión en `actions.test.ts` (rojo primero: 2 fallos; verde después): 543 unit + 106 render.
- **Gates:** `test:ci`, `tsc --noEmit`, `build` y `diff --check` EXIT 0; `grep NEXT_PUBLIC_BOT_API_KEY src/` vacío; `web_doc_sync check` PASS v8.9.39; `web-ledger-pin.test.ts` PASS.
- **Registro:** SSOT §34.59.1 · ROADMAP WEB-SEC-BOT-KEY-EXPOSURE-001-HOTFIX-001 · pin atómico (v8.9.39, 292427 bytes, SHA-256 `0df98349…`, `last_addendum` §34.59.1, milestone indexado).
- **Invariantes:** NAMING LOCK intacto (`X-Admin-API-Key`, `BOT_API_KEY` server-only); sin cambios en archivos prohibidos; ledgers append-only intactos; cero purgas/backfills/migraciones.

## Cierre WEB-SEC-BOT-KEY-EXPOSURE-001-HOTFIX-002 — Fallback al docId cuando celular es undefined (§34.59.2, 2026-12-26)
- **Estado:** CERRADO EN CÓDIGO/TESTS/DOCUMENTACIÓN; gates locales PASS; UAT runtime beta (toggle + WhatsApp) pendiente de evidencia de DevTools de Tobias.
- **Causa raíz real:** `prospectos.celular` ausente en documentos legacy (`undefined`); el docId ES el celular normalizado (57 + 10 dígitos) del bulk import; `textoCorto` rechaza `undefined` (la coerción number→string de §34.59.1 no aplica).
- **Fix:** `lead.celular ?? lead.id` en `handleOrchestrate`/`handleBotToggle` (`prospectos/page.tsx`) y `prospect.celular ?? prospect.id` en `handleBotReactivation` (`ProspectModal.tsx`); `bot-bridge.ts` intacto, el schema sigue rechazando `undefined`.
- **Tests:** 3 tests de regresión en `actions.test.ts` (rojo primero: 2 fallos de contrato de fuente; verde después): 132 PASS (18 del bloque bot), 546 unit + 106 render.
- **Gates:** `test:ci`, `tsc --noEmit`, `build` y `diff --check` EXIT 0; `grep NEXT_PUBLIC_BOT_API_KEY src/` vacío; `web_doc_sync check` PASS v8.9.40; `web-ledger-pin.test.ts` PASS.
- **Registro:** SSOT §34.59.2 · ROADMAP WEB-SEC-BOT-KEY-EXPOSURE-001-HOTFIX-002 · pin atómico (v8.9.40, 296237 bytes, SHA-256 `55ed53e1…`, `last_addendum` §34.59.2, milestone indexado).
- **Invariantes:** NAMING LOCK intacto (`X-Admin-API-Key`, `BOT_API_KEY` server-only); `bot-bridge.ts` y resto de archivos prohibidos sin tocar; ledgers append-only intactos; cero purgas/backfills/migraciones.

## Cierre WEB-A11Y-90 — Viewport sin restricción de zoom y contraste AA del copyright (§34.60, 2026-12-26)
- **Estado:** CERRADO EN CÓDIGO/DOCUMENTACIÓN; gates locales PASS.
- **Fix viewport:** `src/app/layout.tsx` sin `maximumScale` ni `userScalable` en el objeto `viewport` (WCAG 2.1 SC 1.4.4); `width`, `initialScale` y `themeColor` intactos; sin cambios en imports, Providers, hidratación ni JSX de `RootLayout`.
- **Fix contraste:** `src/components/SmartFooter.tsx` copyright de `text-xs text-blue-400` a `text-xs text-blue-100` sobre `bg-brand-blue` #003893 (≈ 8.6:1, WCAG AA/AAA); resto del pie intacto.
- **Gates:** `npx eslint src/app/layout.tsx src/components/SmartFooter.tsx` EXIT 0; `npm run build` EXIT 0; `git diff --check` EXIT 0; `web_doc_sync check` PASS; `web-ledger-pin.test.ts` PASS.
- **Registro:** SSOT §34.60 · ROADMAP WEB-A11Y-90 · pin atómico (v8.9.42, 301846 bytes, SHA-256 `4712974f…`, `last_addendum` §34.60, milestone indexado).
- **Invariantes:** cero cambios en `bot-tiendalasmotos/**`, `src/context/**`, Providers, reglas/índices/storage/firebase.json, `package*.json`, `next.config.ts`, `tsconfig.json`, `tailwind.config.ts`; ledgers append-only intactos.

## Cierre WEB-ANTI-SLOP-001 — Anti-slop OpenCode, política Thermos y consolidación PSD (§34.61, 2026-12-26)
- **Estado:** CERRADO; gates locales PASS.
- **/antislop:** antislop v4.1.9 vendorizado verbatim desde el tag `v4.1.9` (commit `bf84720b…`) en `.opencode/skills/` (`antislop`, `antislop-code`, `antislop-human`), pointer en `AGENTS.md` y whitelist Chesterton. El instalador no se usó (exige TTY).
- **Thermos:** plugin de Cursor sin configuración nativa; política ejecutable en `.planning/tooling/thermos-policy.json` + `scripts/slop_policy_gate.ts` (`check`, `scan-hotfix`, `gate`) y documentación en `.planning/tooling/THERMOS_POLICY.md`.
- **src/:** 78 separadores decorativos eliminados en 9 archivos (solo comentarios; cero cambios ejecutables). `src/app/sitemap.xml/route.ts` intacto por C2: `OBS-ANTI-SLOP-SITEMAP-TODO-001` registrada.
- **PSD:** header L4–L5 conciso con histórico íntegro en §34.61.A; índice OBS consolidado en §34.61.B; `§1–§34.60` byte-idénticos.
- **Gates:** `test:ci` EXIT 0 (551 unit + 106 render); `tsc --noEmit` EXIT 0; `lint` EXIT 0 (4 warnings preexistentes); `build` EXIT 0; `web_doc_sync check --live` PASS; `web-ledger-pin.test.ts` + `slop-policy.test.ts` PASS; `slop_policy_gate check` PASS; `scan-hotfix` 9 avisos no bloqueantes; `gate` PASS.
- **Registro:** SSOT §34.61 · ROADMAP WEB-ANTI-SLOP-001 · pin atómico (v8.9.43, `last_addendum` §34.61, milestone indexado).
- **Invariantes:** cero cambios en `bot-tiendalasmotos/**`, `functions/src/**`, reglas/índices/storage/firebase.json, `package*.json`, God Nodes, `next.config.ts`, `tsconfig.json`, `tailwind.config.ts`; NAMING LOCK intacto.

## Cierre WEB-REFACTOR-BOT-BRIDGE-001 — Consolidación del puente del bot (§34.62, 2026-12-26)
- **Estado:** CERRADO END-TO-END (código §34.62 + UAT runtime beta 6/6 §34.62.1); gates locales PASS.
- **Diseño:** transporte server-only en `src/lib/bot/server.ts` (única lectura de `BOT_API_KEY`, header `X-Admin-API-Key`), helper puro `telefonoDeProspecto` en `src/lib/bot/prospecto.ts`, Faraday Cage conservado en `bot-bridge.ts` con wrapper `ejecutarAccionAdmin` y schema telefónico único.
- **Sin cambio de comportamiento:** payloads exactos, coerción number→string y fallback docId preservados; `CampaignControl.tsx` sin tocar.
- **Tests:** 554 unit + 106 render (+3 nuevos, sin regresión).
- **Gates:** `test:ci` EXIT 0; `tsc --noEmit` EXIT 0; `lint` EXIT 0 (4 warnings preexistentes); `build` EXIT 0; `web_doc_sync check --live` PASS; `web-ledger-pin.test.ts` + `slop-policy.test.ts` PASS; `slop_policy_gate check` PASS; `git diff --check` EXIT 0.
- **Seguridad:** `NEXT_PUBLIC_BOT_API_KEY` ausente de `src/`; `process.env.BOT_API_KEY` solo en `src/lib/bot/server.ts`; `BOT_API_KEY` ausente de `.next/static/chunks/`.
- **UAT runtime beta 6/6 PASS (§34.62.1):** individual, toggle bot, campaña masiva (targets explícitos y entrega real), ProspectModal y cotizador; flujo 5 LeadForm NO APLICA (`OBS-WEB-REDESIGN-LEADFORM-NOT-MOUNTED-001`).
- **Registro:** SSOT §34.62.1 · ROADMAP WEB-REFACTOR-BOT-BRIDGE-001 · pin atómico (v8.9.47, `last_addendum` §34.62.1, milestone indexado).

## Cierre WEB-CAMPAIGN-TOAST-REFLEJA-RESPUESTA-001 — Cierre OBSOLETO (§34.64, 2026-12-28)
- **Estado:** CERRADO OBSOLETO; autopsia física certificada; cero cambios de código.
- **Veredicto:** el toast verde con `success:false` en HTTP 200 ocurrió antes de §34.62 (commit `5f0cb84`) y del guard `if (!result.success)` de `73cdfa5`; el código actual inspecciona `result.success` (L336 de `CampaignControl.tsx`).
- **Docs:** §34.64 en SSOT (instancia única tras eliminar la copia duplicada por reintentos); pin atómico v8.9.47 (`last_addendum` §34.64, milestone indexado); STATE y ROADMAP sincronizados en el mismo commit.
- **Gates:** `web_doc_sync check --live` PASS; `web-ledger-pin.test.ts` PASS; `git diff --check` EXIT 0.
- **Invariantes:** NAMING LOCK, Faraday Cage y ledgers append-only intactos; cero cambios de código, reglas, índices, `package*.json` ni God Nodes.

## Cierre OBS-WEB-GOBERNANZA-PR119-SIN-CERT-QWEN-001 — CERRADA CONCILIADA (§34.65, 2026-12-28)
- **Estado:** CERRADA CONCILIADA; registro histórico de desviación de gobernanza; regla operativa establecida; cero cambios de código.
- **Veredicto:** PR #119 (contrato v3.0.0, commit `d0cf3ac`) entró a beta fuera del flujo canónico Planner→QWEN→Builder; la observación ya fue conciliada en §34.62.1; el merge y el contrato v3.0.0 permanecen vigentes.
- **Regla operativa:** futuros PRs directos a beta requieren ticket QWEN previo con certificación de Fase 0 y plan atómico del Planner; excepciones solo con autorización explícita del Director y registro de OBS de gobernanza.
- **Docs:** SSOT §34.65 (instancia única tras eliminar duplicados); pin atómico v8.9.47 (`last_addendum` §34.65, milestone indexado); STATE y ROADMAP sincronizados en el mismo commit.
- **Gates:** `web_doc_sync check --live` PASS; `web-ledger-pin.test.ts` PASS; `git diff --check` EXIT 0.
- **Invariantes:** NAMING LOCK, Faraday Cage y ledgers append-only intactos; cero cambios de código, reglas, índices, `package*.json` ni God Nodes.

## Cierre BACKLOG-3-OBS-CLOSURE-001 — 3 OBS del backlog cerradas (§34.66, §34.67, §34.68; 2026-12-28)
- **Estado:** 3 OBS del backlog cerradas documentalmente; cero cambios de código.
- **OBS-WEB-REDESIGN-LEADFORM-NOT-MOUNTED-001 → CERRADA OBSOLETA (§34.66):** hipótesis incorrecta; LeadForm es un modal condicional (`if (!isOpen) return null` en `src/components/LeadForm.tsx` L184) montado globalmente en `src/app/layout.tsx` L76 y consumido por `LeadModalContext`.
- **OBS-WEB-SEC-CSP-LH3-IMG-001 → CERRADA OBSOLETA (§34.67):** sin componente que consuma `lh3.googleusercontent.com` en `src/`; el CSP de `firebase.json` (L51 y L135) no incluye lh3.
- **OBS-PSD-SECTION-34.61-COLLISION-001 → CERRADA CONCILIADA (§34.68):** colisión cosmética de formato aditivo heredado (L2447 vs L2525); el parser tolera ambos encabezados; append-only prohíbe renumerar.
- **Docs/pin:** addenda §34.66, §34.67 y §34.68 en SSOT (una instancia cada uno); pin atómico v8.9.47 (`last_addendum` §34.68, milestones indexados); STATE y ROADMAP sincronizados en el mismo commit.
- **Gates:** `web_doc_sync check --live` PASS; `web-ledger-pin.test.ts` PASS; `git diff --check` EXIT 0.

## Hito v8.9.49 (2026-12-29)
- Cierre documental de OBS-INFRA-PROMOTE-SQUASH-BREAKS-LINEARITY-001 y OBS-PROMOTE-PR14-SKIP-BETA-001.
- Pipeline canónico feature → beta → main restaurado y verificado en 15+ promociones.
- Merge normal (--merge) adoptado como regla operativa para preservar linealidad del historial.

## Hito WEB-INV-053-PERMISO-REUTILIZADO-001 (2026-12-29)
- Separación semántica de categorias_repuestos de inventario_repuestos en la matriz de permisos.
- 4 Server Actions migradas; gating cliente (page.tsx + sidebar-visibility.ts) migrado.
- Script de semilla aditiva creado (scripts/seed-permissions-categorias.ts); pendiente ejecución manual del Director antes de promover a main.
- Tests: 562 unit + 113 render; gates locales PASS.

## Cierre operativo WEB-INV-053-PERMISO-REUTILIZADO-001 (2026-12-29)
- Seed ejecutado: GCLOUD_PROJECT=tiendalasmotos npx tsx scripts/seed-permissions-categorias.ts
- Estado físico verificado: superadmin/admin CRUD, auditor read, resto AUSENTE.
- DOCS: 7 (sin documentos nuevos; D3 intacto).
- Error tiendalasmotos-beta: no-op (proyecto GCP inexistente; beta/prod comparten Firestore tiendalasmotos).

## Complemento UAT/smoke WEB-INV-053-PERMISO-REUTILIZADO-001 — quick-050 + UAT-001 (2026-12-29)
- **Estado:** **CERRADO documentalmente.** Smoke desplegado + matriz viva read-only PASS; **UAT autenticado de roles 4/4 PASS** en `WEB-INV-053-PERMISO-REUTILIZADO-001-UAT-001` con cuenta `conexion@tiendalasmotos.com` (Tobias cambió el rol por etapas; el Builder no modificó `sys_admin_users`). Restauración final verificada: `rol=admin, activo=true` (Firestore + login UI).
- **Smoke desplegado:** `GET /admin/inventario-categorias` sin sesión → `307` a `/admin/login?callbackUrl=%2Fadmin%2Finventario-categorias` en beta (`https://tiendalasmotos-beta.web.app`) y prod (`https://tiendalasmotos.com`); `/admin/login` `200`; chunks beta `2ys3t359bq1s0.js` y prod `3hf6wagcyu-g9.js` contienen `categorias_repuestos` e `inventario-categorias`.
- **Deploy:** beta run `52652157515` success (`a35448a`); prod run `52639292473` success (`51b061e`); `cce3ef2` ancestro de `origin/beta` y `origin/main`.
- **Matriz viva (read-only, Firestore `tiendalasmotos`):** superadmin/admin CRUD; auditor read; asesor/cobrador/inversor/admin_creditos AUSENTE/`null`.
- **Etapa 1 admin (02:35:51–02:36:07 UTC):** login ADMIN; lista 16 filas + Nueva Categoría; crea `UAT-050-1798598151665` (orden 950); edita orden 951/descripción/activo=false → Archivada; reactiva → Activa; elimina; 0 restantes.
- **Etapa 2 superadmin (02:37:58–02:38:12 UTC):** login SUPERADMIN; crea `UAT-050-SUPER-1798598278999` (literal `1:{"success":true,"id":"UAT_050_SUPER_1798598278999","idempotente":false}`); edita orden 961/descripción/activo; elimina; 0 restantes.
- **Etapa 3 auditor (02:41:49–02:42:01 UTC):** matriz `auditor.categorias_repuestos=["read"]`; `/admin/inventario-categorias` Acceso Denegado (tabla=0); literales: listar `1:{"success":false,"message":"Solo un administrador puede consultar categorías.","categorias":[]}`; crear/editar/eliminar `success:false` con `No autorizado: permiso insuficiente.`; `categorias_repuestos` hash `ca7f08b8600b1b35…` sin cambios; sin escrituras. Observación: solo listar contiene `administrador` (hard-check); las escrituras son rechazadas antes por `requirePermiso` (matriz read-only) con `success:false`; hard-check admin/superadmin intacto en código/test C-A.2.
- **Etapa 4 asesor (02:43:16–02:43:29 UTC):** matriz `asesor.categorias_repuestos=null`; login ASESOR → `/admin/inventario-asesor`; `/admin/inventario-categorias` Acceso Denegado (tabla=0); literales: listar `1:{"success":false,"message":"No se pudieron cargar las categorías.","categorias":[]}`; crear/editar/eliminar `success:false` con `No autorizado: permiso insuficiente.`; hash `ca7f08b8600b1b35…` sin cambios; sin escrituras.
- **Limpieza:** `prospectos/573154625477` y `prospectos/+573154625477` no existen (read-only; no repetir borrado); `categorias_repuestos` 16 docs, UAT-050 restantes `[]`.
- **Docs:** quick/050 `PLAN.md`+`SUMMARY.md`; SSOT §34.74 + §34.74.1; pin `ssot.bytes`/`sha256` actualizado; v8.9.50 sin bump.

## Cierre WEB-INV-EXPORT-WORLD-OFFICE-001 (2026-12-30)
- **Estado:** CERRADO END-TO-END (código + tests de integración + gates locales PASS; UAT beta 3/3 PASS en §34.73.1).
- **Alcance:** export XLSX formato World Office (21 columnas), estáticos y dinámicos, filtro en memoria `revisado_en >= fecha_inicial` desde input date, fallback legacy por `referencia_confirmada` y fallbacks forenses `GAIRA`/`Und.`, lectura de `inventario_repuestos` en lotes `CHUNK_IN = 10`.
- **Antislop AFTER:** 4 fixes aplicados (text-base móvil, borde 3.67:1, headers sin IDs de ticket, JSDoc redundante eliminado).
- **Docs:** SSOT §34.73, pin v8.9.50, STATE y ROADMAP sincronizados en el mismo commit.
- **Invariantes:** NAMING LOCK intacto; cero escrituras Firestore; ledger append-only intacto; God Nodes sin tocar.

## Cierre WEB-INV-EXPORT-WORLD-OFFICE-001-HOTFIX-DEPLOY-BETA-001 (2026-12-30)
- **Estado:** CERRADO END-TO-END; beta realineado por ff-merge 4738f55→51b061e sin force push ni squash; deploy BETA run 52650844456 (`headSha 51b061e`) success; cero commits nuevos en main y cero cambios de código.
- **OBS:** OBS-WEB-GOBERNANZA-PUSH-DIRECTO-MAIN-SKIP-BETA-001 abierta por push directo 51b061e a main y cerrada por este remedio.
- **UAT beta 3/3 PASS:** Gate A input `Exportar aprobados desde` visible; Gate B sin filtro 21 columnas WO, 48 filas, estáticos/Nota/Vencimiento correctos y orden descendente; Gate C `fecha_inicial=2026-12-19` 48 filas (esperado por `revisado_en` 2026-12-21T22:50:12Z–23:00:04Z) y control `2026-12-22` 0 filas.
- **Docs:** SSOT §34.73.1 (v8.9.50 sin bump), pin atómico con `last_addendum §34.73.1` y milestone; STATE/ROADMAP sincronizados.

## Cierre WEB-INV-053-RENAME-FUTURO-001 (2026-12-30)
- **Estado:** CERRADO EN CÓDIGO + TESTS + GATES LOCALES; UAT runtime beta pendiente de Director.
- **Alcance:** Server Action `renombrarCategoriaRepuesto` (Faraday Cage + transacción única con AggregateQuery y tope `RENOMBRE_LIMITE_REFERENCIAS = 490`: 500 − 3 fijas − 7 margen) con migración de `categoria` en `inventario_repuestos`, `nombre` en `categorias_repuestos/{clave}` (docId inmutable) y 2 asientos append-only (categorías + `BATCH_RENAME:<clave>`); schema `renombrarCategoriaRepuestoSchema`; UI Renombrar + `CategoriaRenameModal`.
- **Tests:** 576 unit + 113 render (baseline 562 + 113; Δ +14 unit); ancla de 6 valores bootstrap en `NOMBRES_CANONICOS_V1` y 7 valores físicos de categoría en `inventario_repuestos`.
- **Docs:** SSOT §34.75, pin v8.9.51 (`last_addendum §34.75`, `ssot.bytes`/`sha256` físicos, milestone); STATE y ROADMAP sincronizados en el mismo commit.
- **Invariantes:** NAMING LOCK intacto; `categorias-canonicas.ts` intocado (C-3.1); ledger append-only intacto; cero cambios en reglas, God Nodes y archivos prohibidos.

## WEB-INV-053-RENAME-FUTURO-001 (2026-12-31)
- Rename atómico de categorías con umbral 490 (derivación física: 500 − 3 ops fijas − 7 margen).
- UAT runtime beta certificado: BOMBILLERIA → BOMBILLERÍA (1 doc migrado, clave inmutable, 2 asientos ledger); REPUESTOS rechazado (18.855 > 490).
- Bump documental v8.9.51 anclado a línea 2 + pin atómico.

## OBS-WEB-INV-052-DESCRIPCION-CASE-001 — Cierre PSD (2027-01-01)
- **Estado:** CERRADO END-TO-END (v8.9.52, §34.76).
- **Alcance:** `crearRepuestoSchema.descripcion` (L111) y `cambiosRepuestoSchema.descripcion` (L70) normalizan trim→upper (espejo de `textoCatalogoSchema`); recall proactivo HOTFIX-003 preservado; 4 archivos (1 lógica + 3 tests).
- **Deploy/UAT:** commit `8f30395` (merge normal PR #127, NO squash), deploy beta run `53070561140` SUCCESS; UAT runtime 2/2 PASS (`KCJQ6Iw4moB19SMr3RrT` → `KIT CILINDRO TVS RAIDER COMPLETO`; `N2lHFaEd1Cj835BuCGOx` purgado).
- **Docs:** SSOT §34.76, bump v8.9.52 anclado a L2, reconciliación D3 (`inventario_repuestos` −1; `historial_auditoria_inventario` +12; `historial_auditoria` +4; `prospectos` +2/−1) y pin atómico; STATE y ROADMAP sincronizados en el mismo commit.
