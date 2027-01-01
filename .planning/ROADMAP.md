# ROADMAP: Centralización de Captura de Leads (Contrato v8.3.2)

**Versión Canónica Vigente:** v8.9.52

## Hito de seguridad: WEB-SEC-FIREBASE-HARDENING-001 [EN CURSO]
- Hardening de headers en ambos targets de Hosting desplegado y verificado en beta; reglas Firestore validadas en emulador (19/19) con deploy project-wide pendiente de go/no-go del Director; XSS de `FlipCard` mitigado con DOMPurify; workflows CI pineados a SHA; `.env.production` retirado del índice; rotación de clave beta bloqueada por falta de separación de secretos beta/prod. Evidencia en `.planning/quick/WEB-SEC-FIREBASE-HARDENING-001/`.

## Fase 1: Migración de Calculadoras y Verificación Final [COMPLETADO]
- **Objetivo**: Eliminar la persistencia descentralizada en `QuoteGenerator.tsx` y centralizar todo el tráfico en la Server Action `submitLead`.
- **Tareas**:
  - [x] Refactorizar `LeadForm.tsx` (Completado)
  - [x] Refactorizar `SmartQuotaSlider.tsx` (Completado)
  - [x] Refactorizar `QuoteGenerator.tsx` (Completado - WEB-831)
  - [x] Verificación de integridad con `agent-cli eval`
  - [x] Despliegue y validación manual en Beta

## Fase 2: Auditoría y Cierre de Deuda Técnica [COMPLETADO]
- **Objetivo**: Asegurar que no existan llamadas residuales a `addDoc` en la colección `prospectos` en todo el repositorio.
- **Tareas**:
  - [x] Grep exhaustivo de `addDoc(collection(db, "prospectos")`
  - [x] Verificación de normalización de 12 dígitos en Firestore real.

## Fase 3: Reactividad y Depuración Estructural [COMPLETADO]
- **Objetivo**: Implementar reactividad en tiempo real en el Dashboard y eliminar código legacy redundante.
- **Tareas**:
  - [x] Tarea 3.2: Implementación de reactividad `onSnapshot` en el Dashboard de Prospectos (Confirmada).
  - [x] Tarea 3.3: Purga de código legacy - Eliminación del nodo huérfano `src/app/admin/leads` (WEB-833).

---

# MILESTONE 2: Migración Estructural de Contratos de Datos (WEB-835)

## Progreso

| Fase | Nombre | Estado | Plan | Fecha |
|------|--------|--------|------|-------|
| 4 | Planificación y Diseño Técnico | Completado | XML Plan | 2026-05-17 |
| 5 | Migración de Servicios y Componentes de Consulta | Completado | 01-migrate-config-references-PLAN.md | 2026-05-17 |
| 6 | Migración de Formularios de Administración y Simulador | Completado | 01-migrate-config-references-PLAN.md | 2026-05-17 |
| 7 | Verificación E2E y Despliegue en Beta | Completado | 006-UAT.md | 2026-05-18 |

## Fases

### Fase 4: Planificación y Diseño Técnico
**Meta:** Establecer los planos y el Documento Técnico de Planificación en español con paridad JSON Voorhees.
**Requisitos:** R1-R8
- [x] Documento Técnico de Planificación con paridad 1:1 de llaves de Firestore
- [x] Planes atómicos XML de la migración estructural

### Fase 5: Migración de Servicios y Componentes de Consulta
**Meta:** Actualizar las consultas públicas y generación de transacciones atómicas.
**Requisitos:** R1, R2, R3, R4
- [x] Modificar `actions/quotation.ts` (counters -> configuracion)
- [x] Modificar `components/TopBar.tsx` (general_info -> configuracion)
- [x] Modificar `components/SmartFooter.tsx` (general_info, sedes -> configuracion)
- [x] Modificar `app/sedes/page.tsx` (sedes -> configuracion)

### Fase 6: Migración de Formularios de Administración y Simulador
**Meta:** Actualizar la lectura y escritura de administración y la carga del simulador.
**Requisitos:** R5, R6, R7
- [x] Modificar `admin/general/page.tsx` (general_info -> configuracion)
- [x] Modificar `admin/sedes/page.tsx` (sedes -> configuracion)
- [x] Modificar `admin/simulador/page.tsx` (sedes -> configuracion)

### Fase 7: Verificación E2E y Despliegue en Beta
**Meta:** Validar de extremo a extremo que no haya fallos silenciosos y desplegar en Beta.
**Requisitos:** R8
- [x] Ejecutar `npx agent-cli eval`
- [x] Subir cambios a rama `beta` e iniciar despliegue en Google Cloud Run / Firebase Hosting
- [x] Validar físicamente sobre `https://tiendalasmotos-beta.web.app`

---

## Tareas Rápidas y Hotfixes (Quick Tasks)
- [x] **Quick-006 (WEB-836):** Simulator Price Fix. Uso de `price` canónico en lugar de `precio` en `handleMotoChange`. Completado, UAT Verificado (2026-05-18) con Coherence Score 1.000.
- [x] **Quick-007 (WEB-836):** Corrección de integración Socrata API (TIBC) y blindaje de actualización en batch (syncedWithUsura) en Cloud Functions. Completado (2026-06-05).
- [x] **Quick-009 (BOT-TECH-DEBT-837):** Migración SMTP a params (v2) en mailer.ts y sendUserInvitation.ts con pruebas en mailer.spec.ts. Completado (2026-06-05).
- [x] **Quick-010 (BOT-TECH-DEBT-838):** Migración de sendUserInvitation.ts a Cloud Functions v2 onCall, con tests unitarios correspondientes. Completado (2026-06-05).
- [x] **Quick-011 (BOT-TECH-DEBT-839):** Refactor global Fail-Safe mailer para desacoplar `sendErrorEmail` y parametrizar correos vía `ADMIN_ALERT_EMAILS`. Completado (2026-06-05) con Coherence Score 1.000.
- [x] **Quick-015 (WEB-DOC-INIT-843):** Inicializar Documento_Maestro_Pagina.md con el histórico consolidado v8.4.1. Completado (2026-06-29).
- [x] **Quick-018 (WEB-837):** Unificación reactiva de sys_alerts y anomalias en novedades y prospectos. Completado (2026-07-06) con Coherence Score 1.000.
- [x] **Quick-019 (WEB-837-REVISED-FINAL):** Normalización de parámetros en hooks `useMemo` y fijación del plazo a 36 meses en buscador público y administrativo. Completado (2026-07-13) con Coherence Score 1.000.
- [x] **Quick-020 (WEB-838):** Barrera de sincronía isMounted en buscador público y administrativo. Completado (2026-07-13) con Coherence Score 1.000.
- [x] **Quick-021 (WEB-838):** Normalización de seguro de vida fijo en el hook useMemo. Completado (2026-07-13) con Coherence Score 1.000.
- [x] **Quick-022 (WEB-SCORE-THRESHOLD-001):** Recalibración de umbrales del semáforo de crédito en getScoreBadge (verde ≥750, amarillo ≥500 y <750, rojo <500); Safe-Fallback preservado; NAMING LOCK score_resultado inmutable. Completado (2026-08-07) con Coherence Score 0.97.

---

# MILESTONE 3: Módulo de Gestión de Créditos (CRUD) — Fase 8 (REVERTIDA)

## Progreso

| Fase | Nombre | Estado | Planes | Fecha |
|------|--------|--------|--------|-------|
| 8 | Módulo de Gestión de Créditos (CRUD) | REVERTIDA | 08-01..08-06 | 2026-09-22 |

## Fases

### Fase 8: Módulo de Gestión de Créditos (CRUD) — REVERTIDA
**Meta:** CRUD operativo sobre las 6 colecciones canónicas con NAMING LOCK, Server Actions con registrado_por verificado, ledger historial_auditoria inmutable, nodo CreditCard en sidebar y rutas /admin/creditos/....
**Estado:** REVERTIDA (mismatch contractual con el Documento de Negocio; la Fase 9 impone su propio esquema sobre colecciones limpias).
**Commits de revert:** 1a6f54b (remove Fase 8 code, rules, and counters), 7e59b72 (remove Fase 8 block — contract reverted).

- [x] **Quick-023 (Deuda 3):** Migración middleware.ts a proxy.ts (Next 16.1.1). Completado (2026-09-23) con paridad perimetral 1:1 certificada.

- [x] **Quick-024 (Deuda 4):** Alineación CI Node 22 (deploy-beta.yml, deploy-prod.yml). Completado (2026-09-24) con certificación runtime CI #35932474469.
- [x] **Quick-025 (Deuda 2 / WEB-DEBT-002):** Unificación FK sys_admin_users a email canónico (Ruta A'). Completado (2026-09-24) con certificación runtime multi-navegador y purga E2E 1:1.
- [x] **Quick-026 (Deuda 5):** Silenciamiento de `MaxListenersExceededWarning` en Cloud Run Beta vía hook `src/instrumentation.ts` con `process.setMaxListeners(25)`. Completado (2026-09-24) con certificación forense en revisión `ssrtiendalasmotosbeta-00552-sop`.
- [x] **Quick-027 (Deuda P2):** Unificación singleton `firebase-admin` (`getAdminApp()` privada, `eval` conservado, firmas intactas). Completado (2026-09-24) con autopsia 1-7 verde + runtime en revisión `ssrtiendalasmotosbeta-00560-liz` (`ERR_MODULE_NOT_FOUND` → `[]`). Coherence Score 0.99.
- [x] **Quick-029 (WEB-029):** Migración de Users CRUD a Server Actions con Admin SDK. Bloqueo de escrituras desde cliente. Completado (2026-09-28).
- [x] **Quick-030 (WEB-030):** Guards residuales y gating UI para roles sin permiso (auditor/cobrador). Completado (2026-09-28).
- [x] **Quick-031 (WEB-031):** Hardening de lectura de usuarios (verificarWhitelist + getDoc por docId) y endurecimiento de reglas Firestore. Completado (2026-09-28).
- [x] **Quick-032 (WEB-032):** Purge de función huérfana loginAdminWithGoogle y imports exclusivos. Completado (2026-10-01).
- [x] **Quick-033 (WEB-033):** Remediation de accesibilidad (170 atributos id+htmlFor en 21 archivos). Completado (2026-10-01).
- [x] **Quick-035 (WEB-035):** Purge completo de src/lib/auth/admin-auth.ts (archivo huérfano, logout real en AuthContext). Completado (2026-10-01).
- [x] **Quick-037 (WEB-037):** Refactor estructural a11y (3 headings + 3 fieldset/legend con reset UA, 4 archivos). Completado (2026-10-01).
- [x] **Quick-038 (WEB-038):** Landing por rol (`admin_creditos`), flag `defaultLanding` + `RoleBasedRedirect`, guards de ruta en 5 páginas y dropdown extendido. Completado (2026-10-18) con deploy beta.
- [x] **Quick-039 (WEB-039):** Precedencia guard-dentro-de-wrapper + supresión de flash en `RoleBasedRedirect`. Completado (2026-10-19) con deploy beta run `39202182660` success.
- [x] **WEB-038 (v8.9.0):** Módulo de Inventario de Repuestos con Aislamiento Offline. Completado (2026-11-07) con certificación E2E en Beta: flujo asesor offline (IndexedDB) → sync → aprobación superadmin → ledger append-only (UID verificado) → catálogo con edición transaccional idempotente. Observaciones O-37 y O-38 registradas en SSOT.
- [x] **WEB-040 (v8.9.3):** Hardening del destino post-login (open-redirect cerrado + canonicalización de `/admin/simulator` → `/admin/simulador?defaultLanding=1` + garantía de `defaultLanding=1` + preservación de deep links). Completado (2026-11-07/08) con certificación UAT God Node en beta.web.app incógnito (3 roles: superadmin→/admin/simulador, asesor→/admin/inventario-asesor, admin_creditos→/admin/creditos; todos con shell, sin typo, sin pelado, sin alert, sin 503) + run #171 42418219718 success + merge beta→main aprobado (Opción 2).
- [x] **WEB-043 (v8.9.3):** Matching Vision-Catálogo y Selector de Referencias (F2-A). Completado (2026-11-09) con certificación E2E en Beta: matching puro sin dependencias, Server Actions con Faraday Cage, UI sin texto libre, validación de existencia en `crearConteoPendiente.ts`. Observaciones O-1 (alta de repuestos), O-2 (matching visual), O-3 (verificación de red) registradas en backlog.
- [x] **Quick-034 (WEB-LEGACY-CONFIG-001):** Fix runtime module-scope .value() en mailer.ts. Completado (2026-11-09).
- [x] **WEB-044-P1 Tier A (CERTIFICADO):** O-38 forward-only runtime (UID; ledger UID+email; sin backfill); MT-02 cerrado `NO_GHOST_OBSERVADO`; MT-03 sin trigger; O-37 reconvertido a deuda no reproducible en perfil normal; MT-04.C estático OK, runtime no curable en Tier A por `sw.js` byte-idéntico y prohibición de bump/unregister, derivado a Tier B; MT-06 ALL PASSED; CI #183 `5707b9e` success. Commits `c02e5e3`/`1cf14b6`/`1dc538e`/`5707b9e`. Observaciones: `OBS-PWA-RANCIO-NO-CURABLE-TIER-A`, `OBS-O37-NO-REPRODUCIBLE-PERFIL-NORMAL`, `OBS-CACHE-STORAGE-NO-VISIBLE-DEVTOOLS-NORMAL`, `OBS-FIRESTORE-ENABLEINDEXEDDBPERSISTENCE-DEPRECATED`. Tier B CONGELADO con 10 decisiones: backfill O-38; SA read-only de reconciliación; eliminar fallback global de `limpiarOutbox`; `tlm-shell-v3`; Vitest/fake-indexeddb/tsx; gate CI fail-closed; harness de componentes FUERA/DENTRO; versión canónica; sección 8; certificación final. (2026-11-09).
- [x] **WEB-044-P1 Tier B + Runtime J (CERTIFICADO):** E: outbox conserva borradores y no usa `clear()` global en fallo owner-scoped. F: `tlm-shell-v3` y worker #1422 activado 2026-11-09 19:46:04 COT sin unregister ni pérdida de IndexedDB. G: Vitest/fake-indexeddb/tsx, 66 tests unitarios, gate CI fail-closed. A+I: versión canónica v8.9.5 y sección 8 consolidada tras diff no semántico. J: `sw.js` desplegado con HTTP/2 200, ETag `7deceba8d0cf4519838dce55f91efb911ee27551167140b080b8256f94842bb8`, last-modified 2026-11-10T00:20:29Z; `tlm_offline` v2 intacto con 2 object stores, 0 borradores, 0 fotos, sin ghost O-37; consola PWA limpia; O-38 no revalidado porque las acciones no cambiaron. Coherence 0.95 por autopsia de diff canónico. `OBS-AGENT-EVAL-401-NO-UI-NEW`: agent-cli eval bloqueado por 401, sin UI nueva. Sin backfill, SA de reconciliación, render de componentes ni producción. (2026-11-09).
- [x] **WEB-045-P1 (CERTIFICADO 2026-11-10):** Endurecer `limpiarOutbox` contra purga global implícita por UID vacío/undefined. Commit `08abcf1`, CI beta #188 success. Runtime beta certificado: bundle `cc10283e970d296c.js` con `NO_OWNER_PURGE_BLOCKED`+`GLOBAL_PURGE_EXPLICIT`; logout válido sin purga global ni edge; `tlm_offline` v2 intacto. 72 tests. Deudas derivadas no bloqueantes: OBS-LOGOUT-NEXT-REDIRECT-CONSOLE-ERROR, OBS-MIGRATION-V2-INFO-AS-ERROR. Sin UI (eval no requerido, excepción documental), sin bot, sin producción. Coherence 0.97.
- [x] **WEB-048-P1 (2026-11-10):** Eliminado `window.location.reload()` de AuthContext; LoginForm espera rol/UID, consolida `CLAVE_FLAG_ASESOR` y navega después. `CLAVE_RECARGA_OFFLINE` preservada como clave. RoleBasedRedirect sin cambios; outbox owner-scoped intacto. 79 tests, tsc/lint/build verdes. Commit `2e4e20b`.
- [x] **Cierre ventana PRIORIDAD 1–4 (v8.9.9, 2026-11-10):** WEB-LOG-HIGIENE-001 (`9c87392`, estático+runtime); WEB-HARNESS-EXENCION-001 (Ruta B: riesgo aceptado por Dirección; harness de render inexistente, Vitest no lo sustituye, única cobertura de render = UAT runtime beta); WEB-043-O1-obs-001 (`2c63887`, `imagen_url:''` en Firestore); WEB-HIGIENE-RESILIENCIA-001 (O-1 runtime; O-16 `56de9de`; O-29 `472a6ba`+`0527fed`); WEB-O29-DIAG-001 erradicada (`c5b0171`→`dea6dcb`, diff 0527fed..HEAD vacío, run #196 verde). Sin cambios en src/, bot, producción ni NAMING LOCK.
- [x] **WEB-HARNESS-RENDER-001 (v8.9.10, 2026-11-11):** Ruta A implementada; Ruta B revocada/superada. Harness de render con Testing Library + jsdom; 3 archivos/10 tests (`harness.smoke`, `LoginForm.render`, `RoleBasedRedirect.render`); `npm run test:render` integrado en `test:ci`; 86 unit intactos; UAT runtime beta sigue vigente para Firebase Auth real, cookies, proxy, router real, SSR/hidratación, navegación hard y polling real de `EsperandoActivacion`. Sin cambios de producción ni NAMING LOCK.
- [x] **WEB-INV-SEDE-UBICACION-001 (v8.9.11, 2026-11-12):** inventario_repuestos a auto-ID; sede_id/ubicacion libre; documento_id DTO; conteos con sede_id+inventario_documento_id; aprobación sin stock. Commit `76f88e5`, CI #202.
- [x] **WEB-INV-REFERENCIAS-ALTERNATIVAS-001 (v8.9.11, 2026-11-12):** referencias_alternativas normalizadas + búsqueda maestra/alternativa + selector asesor extendido. Commit `e71227f`, CI #203.
- [x] **WEB-INV-REFALT-UX-EDIT-001 (v8.9.11, 2026-11-12):** errores atribuidos por campo/índice + hints + editor inline de alternativas + idempotencia; runtime beta + ledger UPDATE certificados; infra Vision verificada (P5-a cerrado). Commit `1b19f3a`, CI #204. OBS-SEDE-DOCID-CRUDO y OBS-APROBACIONES-SEDE-NO-VISIBLE diferidos.
- [x] **OBS-SEDE-DOCID-CRUDO (v8.9.12, 2026-11-12):** `sede_nombre` derivado de lectura, no persistido; `sede_id` intacto; fallbacks `Sin sede` / `Sede no disponible` + warning; runtime 7/7. Commit `a85060a`, CI #206 (43348085966) success.
- [x] **OBS-APROBACIONES-SEDE-NO-VISIBLE + OBS-APROBACIONES-COPY-STOCK-FALSO (v8.9.13, 2026-11-12):** sede_nombre en aprobaciones, enlace/anchor al catálogo, copy de arqueo independiente y cleanup de Invariantes duplicado. Commit `d25bda4`, CI #208 (43364257700) success.
- [x] **Promoción v8.9.13 beta→main (2026-11-13):** merge `ad3b497` (padres `24d1d0a` + `1a7350d`); deploy main #65 (`43468414966`) success; paridad de árbol `e89726f`; `--theirs` solo en los 3 documentos; `DISCARDED` vacío; sin cambios de código. OBS abiertas no bloqueantes: `OBS-PROD-DATOS-PRUEBA-RESIDUALES` y `OBS-PROMOTE-DIRECT-PUSH-BYPASS-PR`.
- [x] **Cierre OBS-SSOT-CI-PLACEHOLDER-XXX + OBS-SSOT-C4B-STALE-POST-PROMOCION (v8.9.13, 2026-11-14):** §18 sustituye `CI beta run #XXX` por CI beta run #190 (`42755251313`) success en `d9f4b03`; §28 añade la nota de supersesión C4/B; L347 conservada byte-idéntica; sin cambios de código.
- [x] **PSD v8.9.16 — Cierre P6/ledgers/PR #689 + Ruta 1 (2026-11-16):** P6 17+5; ledgers 32 + §28; revocación OBS-P6-CRE-2026-0001-INEXISTENTE; nuevas OBS de lookup/copy UX/log offline; backport `be81542` con C4 beta `8/8` 200 y `0/0/0`; 8º commit documental; Ruta 1 push beta→CI→ff main→push main→paridad. Sin cambios de código; NAMING LOCK intacto.
- [x] **Corrección v8.9.16 — Secuenciación PR #689 (2026-11-16):** `prepareFunctionsUpload` ignora `node_modules`; Cloud Build instalaba 0.11.8. Hook tarball `vendor/firebase-frameworks-0.11.8-pr689.tgz` + `file:` dependency + marcador runtime; commit `faeb3c9`; C4 beta cold/idle `8/8` 200 y `0/0/0`; producción pendiente Ruta 1. Sin cambios de código de app; NAMING LOCK intacto.

## Cierre Inventario F1/F2 (v8.9.17, 2026-11-19)
- [x] **Companions A/B/C — WEB-INV-COMPANIONS-ABC-001 (2026-11-19):** commits `b64219e`/`2ad70a2`/`30098aa`; PR #6 → beta `3f251ac`; deploy #218; UAT runtime A/B/C PASS (`unidad_medida` + ledger, borrado con guardia FK, paginación/conteo/filtros).
- [x] **WEB-INV-INGESTA-001-F1 (2026-11-18):** run-7 read-only PASS; 21.256 CREATE / 374 CENSAR / 94 CUARENTENA / 3.531 OMITIDA; §32 aditivo; scripts F1 y evidencia run-7.
- [x] **WEB-INV-INGESTA-002-F2 (2026-11-19):** apply real en beta; 21.256 CREATE + 21.256 asientos ledger; 213 batches; 42.512 writes; D4-B strict-abort; rollback por manifiesto sin tocar ledger; `FINAL_MANIFEST_SHA256=86e788ecf1e6079db66b5df1985f64a9837999ca8bd6f54bc48650f55fe8a916`.
- [x] **Promoción F2 beta→main (PR estricto):** PR #8 mergeado a main (`0a62a4d`); CI prod #75 Success; UAT runtime producción 50→100/21256, filtros 18.856, búsqueda maestra OK, alternativas visibles. Paridad beta↔prod confirmada.

## Cierre WEB-INV-CASE-NORMALIZATION-001 (v8.9.18, 2026-11-19)
- [x] **WEB-INV-CASE-NORMALIZATION-001 certificado en beta:** commit único `7f635f3` en `feature/web-inv-case-normalization-001`; schema compartido `textoCatalogoSchema` (`trim` → mayúsculas → max 100 canónico) aplicado a alta y filtros de `categoria`/`fabricante`; cubre `listarRepuestosSchema` y `contarRepuestosSchema`.
- [x] **Gates:** diff de exactamente 3 archivos; `tsc`/`lint`/`diff --check` EXIT 0; utils ALL PASSED; `actions.test.ts` 52/52; naming-lock + matching-ast 52/52 con SHA exigido; `test:ci` EXIT 0.
- [x] **Deploy beta + UAT read-only:** `tiendalasmotos-beta.web.app` HTTP 200; 21.256 sin filtro; 18.856 `repuestos`/`REPUESTOS`; 1.507 `los originales`/`LOS ORIGINALES`; paridad conteo/listado; suma por categoría 21.256; `fabricante bosch`/`BOSCH` 0/0; cero errores de índice y `FIRESTORE_WRITES=0`.
- [x] **OBS:** `OBS-INV-BUSQUEDA-CASE-PARTIAL-001` cerrada en su porción case-normalization; nuevas no bloqueantes `OBS-INV-ADMIN-EMPTY-COPY-MISLEADING` y `OBS-FRAMEWORKS-FUNCTIONS-VERSION-ADVISORY`.
- [x] **Promoción `beta → main`:** COMPLETA (2026-11-20); ver sección de promoción a producción. Sin push directo a `main`.
- **Invariantes:** §25–§33 byte-idénticas; NAMING LOCK y ledger append-only intactos; sin backfill/migración; sin cambios de código en este commit documental.

## Promoción a producción WEB-INV-CASE-NORMALIZATION-001 (v8.9.18, 2026-11-20)
- [x] **PR #11:** merge `5947d69` (`feature/web-inv-case-normalization-001 → beta`); CI beta run `44674219295` success.
- [x] **PR #12:** merge `a07dc36` (`beta → main`) vía bypass de admin; observación no bloqueante `OBS-MAIN-REVIEW-REQUIREMENT-ADMIN-BYPASS`.
- [x] **CI producción:** run `44676885590` (#77) success, headSha `a07dc36`.
- [x] **Paridad:** `PARITY=PASS` entre `origin/main` y `origin/beta`.
- [x] **UAT producción 7/7:** 21.256 sin filtro; 18.856 `repuestos`/`REPUESTOS`; 1.507 `los originales`/`LOS ORIGINALES`; `bosch`/`BOSCH` 0/0 mismo vacío.
- [x] **Cierre:** ticket cerrado end-to-end; versión v8.9.18 sin bump (precedente §28); residuo de 3 Chrome Issues no bloqueante.

## Cierre WEB-AUTH-SCHEMA-HOMOGENIZATION-001 (v8.9.18, 2026-11-22)
- [x] **A-1 — Lorena:** `zlorenamartinez1608@gmail.com` con `rol: "admin"` y `name: "Lorena Martinez"` vía `/admin/users` (`updateUser`); `createdAt` legacy preservado; sin `created_at` ni `role`; runtime beta verificado.
- [x] **A-2 — esquema forward-only:** `tobiasgaitan@gmail.com` recibe `name: "Tobias Gaitan"`; `nombre: "Tobias"` preservado como legado; cero renombres, borrados o backfill; `created_at` solo en Gen-2.
- [x] **Ledger 3/3:** `historial_auditoria` append-only (`t6qyl…`, `uIr3D…`, `90FAP…`); `registrado_por: t05Ki…`; cero update/delete.
- [x] **Documentación:** §34.16 aditivo al SSOT; `OBS-CONEXION-ROL-CHANGE-SIN-TRAZA-DOCUMENTAL`, `OBS-USERS-DUAL-WRITE-TIMESTAMPS`, `OBS-USERS-MODAL-DEFAULT-ROL-ADMIN`.
- [x] **Gates:** `test:ci`, `tsc`, `lint`, `build` EXIT 0; diff solo `Documento_Maestro_Pagina.md`, `.planning/STATE.md`, `.planning/ROADMAP.md`.
- [x] **Promoción:** `feature → beta → main`; deploy beta y producción success; paridad `origin/main` ↔ `origin/beta`; v8.9.18 sin bump.

## Cierre WEB-TEST-CI-COVERAGE-001 (v8.9.18, 2026-11-22)
- [x] **test:utils (11/11):** `package.json` añade el script aditivo con 11 tests huérfanos de `src/test/utils/`; `inventario-schemas` queda excluido por fixture obsoleto; `test:smoke` permanece 4/4.
- [x] **OBS CERRADA (2026-11-23):** `OBS-TEST-UTILS-INVENTARIO-SCHEMAS-STALE-001`: fixture `BASE` de WEB-038 (`c119864`) corregido en `47dea28` (`inventario_documento_id` + `sede_id`); reincorporado a `test:utils` en `7549833` (12/12); CI run #235 verde sobre `971e1d7`.
- [x] **test:ci actualizado:** `test:smoke && test:utils && test:unit && test:render`; unit 154 y render 10 intactos; `tsc`/`lint`/`build` EXIT 0.
- [x] **Invariantes:** `vitest.config.mts` y `vitest.render.config.mts` byte-idénticos; `package-lock.json` intacto; cero cambios en `src/`, `functions/`, `bot-*` y `firestore.rules`.
- [x] **Documentación:** §34.17 aditivo al SSOT; header L4 actualizado; v8.9.18 sin bump.
- [x] **Promoción:** `feature → beta → main`; deploy beta y producción success; paridad `origin/main` ↔ `origin/beta`.

## Cierre WEB-A11Y-FILTER-INPUTS-IDS-001 (v8.9.18, 2026-11-22)
- [x] **Remediación:** `id` y `name` añadidos a inputs de referencia, alternativa, categoría y fabricante.
- [x] **UAT:** 0 Chrome Issues en beta.
- [x] **Gates:** `test:ci`, `tsc`, `lint`, `build` EXIT 0; promoción `feature → beta → main` exitosa.

## Cierre WEB-USERS-TIMESTAMP-DUAL-WRITE-001 (v8.9.18, 2026-11-22)
- [x] **Normalización:** `createdAt` eliminado del payload de `createUser`; `created_at` consolidado como estándar.
- [x] **Tolerancia UI:** Tipo `AdminUser` actualizado para soportar documentos legacy sin romper el render.
- [x] **Gates:** `tsc`, `lint`, `build` EXIT 0; diff limitado a 2 archivos de código.
- [x] **Documentación:** §34.19 aditiva al SSOT; sync de STATE y ROADMAP.

## Cierre OBS-AUDIT-LEDGERS-UNIFICATION-001 (v8.9.18, 2026-11-23)
- [x] **Decisión:** Unificación física de ledgers rechazada como anti-patrón.
- [x] **Documentación:** §34.20 aditiva al SSOT; sync de STATE y ROADMAP.
- [x] **Gates:** diff limitado a 3 archivos de documentación.

## Cierre OBS-P6-FORENSE-CREDIT-LOOKUP-DEFECT (v8.9.18, 2026-11-23)
- [x] **Causa raíz:** `readCredit` en `scripts/forense-p6-test-data.ts` buscaba `CRE-2026-0001` como docId (`.doc(...)`), pero el valor canónico vive en el campo `numero_credito`.
- [x] **Fix:** commit `3dd11d5`; lookup `.where('numero_credito', '==', CREDIT_NUMERO).limit(1)` con guard `snap.empty`; `BaselineSnapshot`, firma y llamadores intactos; whitelist declara la query; warning corregido.
- [x] **Integración:** PR #46 fusionado a beta en `a317294`; CI run #237 verde (`45231957019`, headSha `a317294`).
- [x] **Documentación:** cierre en §29.D.1 del SSOT; sync de `Documento_Maestro_Pagina.md`, `.planning/STATE.md` y `.planning/ROADMAP.md`.
- [x] **Invariantes:** diff de 1 archivo de código (`scripts/forense-p6-test-data.ts`, 11+/8-); cero cambios en `src/`, `package.json`, `package-lock.json`, `firestore.indexes.json` ni `firestore.rules`; sin ejecución live; NAMING LOCK intacto; v8.9.18 sin bump.

## Cierre OBS-INV-FILTRO-ADMIN-SIN-ALTERNATIVAS-001 (v8.9.18, 2026-11-23)
- [x] **Causa raíz:** el filtro admin del catálogo no exponía `referencia_alternativa`; el corpus F2 tenía 224 documentos con alternativas.
- [x] **Fix:** T-01 (PR #14, `cfe7af1`): `referencia_alternativa` en `filtrosRepuestosShape`, `array-contains` en `listarRepuestos`/`contarRepuestos`, cuarto input UI y 4 índices; cubierto además en búsqueda de asesor y verificación por referencia.
- [x] **Documentación:** §33.5/§34.7/§34.15.E.2 y header reconciliados a CERRADA; §34.11.A histórico intacto.
- [x] **Invariantes:** sin cambios de código; NAMING LOCK; v8.9.18 sin bump.

## Registro de Gobernanza y Residuales Operativos (v8.9.18, 2026-11-23)
- [x] **SSOT:** §34.21 aditiva; header L5 con 6 OBS nuevas; §1–§34.20 (cuerpo) byte-idénticas.
- [x] **OBS registradas:** `OBS-PROMOTE-PR45-ADMIN-BYPASS-001`, `OBS-PROMOTE-PR48-ADMIN-BYPASS-001`, `OBS-PROMOTE-PR50-ADMIN-BYPASS-001`, `OBS-PROMOTE-PR37-38-ORPHAN-CLOSED-001`, `OBS-INV-APROBACION-FALLBACK-SIN-ALTERNATIVAS-001`, `OBS-PSD-HEADER-A11Y-DUPLICADO-001`.
- [x] **Invariantes:** sin cambios de código; NAMING LOCK; v8.9.18 sin bump.

## Cierre OBS-ASESOR-EMPTY-CATALOG-MISATTRIBUTION (v8.9.18, 2026-11-23)
- [x] **Causa raíz:** el selector atribuía todo vacío a “No hay referencias que coincidan con la búsqueda”, sin distinguir catálogo maestro vacío de búsqueda sin resultados.
- [x] **Fix:** `1407b9b`; `SelectorReferenciaRepuesto.tsx` añade `catalogoVacio` (`cacheActualizadoEn !== null && cacheTotal === 0`) y `filtroActivo`; copy diferenciado.
- [x] **Integración:** PR #53 a beta `6170fc9`; PR #54 a main `46cbd52`; deploy run #100 verde (`45304182877`).
- [x] **Documentación:** §29.D.2 CERRADA; header L5 con token; sync STATE/ROADMAP.
- [x] **Invariantes:** sin cambios de código en este ticket; NAMING LOCK; v8.9.18 sin bump.

## Registro de Gobernanza — Bypass de Promoción PR #54/#56 (v8.9.18, 2026-11-23)
- [x] **SSOT:** §34.22 aditiva; header L5 con 2 OBS nuevas; §1–§34.21 (cuerpo) byte-idénticas.
- [x] **OBS registradas:** `OBS-PROMOTE-PR54-ADMIN-BYPASS-001`, `OBS-PROMOTE-PR56-ADMIN-BYPASS-001`.
- [x] **Evidencia:** PR #54 `REVIEW_REQUIRED`, 0 revisiones, merge `46cbd52`, run #100 verde (`45304182877`); PR #56 `REVIEW_REQUIRED`, 0 revisiones, merge `81e0e03`, run #101 verde (`45308522748`).
- [x] **Invariantes:** sin cambios de código; NAMING LOCK; v8.9.18 sin bump.

## Convergencia de Gobernanza — Bypass Admin Mono-usuario (v8.9.18, 2026-11-23)
- [x] **SSOT:** §34.23 aditiva; header L5 con 1 token genérico; §1–§34.22 (cuerpo) byte-idénticas.
- [x] **OBS genérica:** `OBS-PROMOTE-ADMIN-BYPASS-MONO-USUARIO` aceptada por diseño.
- [x] **OBS absorbidas:** PR #45/#48/#50/#54/#56 (tokens individuales) + PR #58 (sin token individual).
- [x] **Evidencia:** PR #45 `62d1ce3`, PR #48 `109fe26`, PR #50 `1d4ff47`, PR #54 `46cbd52`/run #100 (`45304182877`), PR #56 `81e0e03`/run #101 (`45308522748`), PR #58 `35f2524`/run #102 (`45313381173`); todos `REVIEW_REQUIRED`, 0 revisiones.
- [x] **Regla:** no se generan OBS individuales por futuras promociones `--admin`, incluida la de este ticket.
- [x] **Invariantes:** sin cambios de código; NAMING LOCK; v8.9.18 sin bump.

## Cierre OBS-DOCTRINA-NO-VERSIONADA (v8.9.18, 2026-11-23)
- [x] **SSOT:** §34.24 aditiva; header L5 con token de cierre; §29.H y §29.D byte-idénticas.
- [x] **Archivo:** `DOCTRINA_QWEN_WEB.md` versionado en raíz, byte-idéntico a `~/qwen-prompts/DOCTRINA_QWEN_WEB.md`.
- [x] **Integridad:** 104 líneas / 14 909 bytes; SHA-256 `bf3520da92de598c120edc3f86bd739c313603e392db239a6e9e27d6d3bcb392`; EOF `0a`.
- [x] **Evidencia:** ausente en `origin/main`, `origin/beta` e historial antes del cierre (`git ls-tree` vacío en ambos refs).
- [x] **Cierre:** `OBS-DOCTRINA-NO-VERSIONADA` CERRADA (2026-11-23); §29.H conserva su redacción histórica.
- [x] **Invariantes:** sin cambios de código; NAMING LOCK; v8.9.18 sin bump.

## Cierre OBS-OFFLINE-MIGRATION-LOG-DUPLICADO (v8.9.18, 2026-11-23)
- [x] **Diagnóstico:** no hay log duplicado; era mala clasificación (`console.error` para descarte/finalización esperados).
- [x] **Fix previo:** `9c87392` (WEB-LOG-HIGIENE-001) reclasificó a `console.debug`/`console.info`; `console.error` queda solo para fallos reales.
- [x] **Residual:** ninguno; `bf3ed41` preservó la clasificación en `src/lib/offline/outbox/db.ts`.
- [x] **Cierre:** `OBS-OFFLINE-MIGRATION-LOG-DUPLICADO` CERRADA (2026-11-23); sin cambio de código.
- [x] **Invariantes:** NAMING LOCK; sin cambios de código ni `package*.json`; v8.9.18 sin bump.

## Cierre OBS-WEB046-REDIRECT-ASESOR-SIMULADOR (v8.9.18, 2026-11-23)
- [x] **Diagnóstico:** residual documental; WEB-048 ya consolidó el flag antes de navegar y `firebase.ts` lo lee en la carga destino.
- [x] **Flujo:** `LoginForm` espera `role !== null`, escribe `CLAVE_FLAG_ASESOR` y navega; el destino inicializa la caché persistente.
- [x] **Destino:** `landingPorRol('asesor')` → `/admin/inventario-asesor`; `RoleBasedRedirect` usa `router.replace` con `defaultLanding=1`.
- [x] **Cierre:** `OBS-WEB046-REDIRECT-ASESOR-SIMULADOR` CERRADA; sin cambio de código.
- [x] **Invariantes:** NAMING LOCK; sin cambios de código ni `package*.json`; v8.9.18 sin bump.

## Cierre WEB-INV-044 — Conteo multimodal con OpenRouter (v8.9.18, 2026-11-26)
- [x] **SSOT:** §10.G aditiva en `Documento_Maestro_Pagina.md` con `OBS-WEB-INV-044-EXACTITUD-LIMITADA-001`.
- [x] **Alcance:** Cliente OpenRouter, Server Action stateless, persistencia aditiva en `fotos_inventario`, UI paralela.
- [x] **Gates:** 0 autocompletados inseguros, 88% dentro de ±1, latencia mediana 1.47s.
- [x] **Invariantes:** NAMING LOCK intacto; `conteos_pendientes_repuestos` sin cambios; `cantidad_contada` humana.

## Cierre WEB-INV-047 — Evaluación de modelos alternativos (v8.9.18, 2026-11-26)
- [x] **WEB-INV-047 CERRADO SIN CÓDIGO (no viable):** Benchmark de 4 modelos de visión en OpenRouter. Los 3 alternativos (`deepseek-v4.1-flash`, `qwen2.5-vl-72b`, `hy4-flash`) fallan por timeouts/rate limiting. Se mantiene baseline `glm-5.3-flash` con 54% exactitud. Observación `OBS-WEB-INV-047-MODELO-ALTERNATIVO-NO-VIABLE-001` registrada.

## Cierre WEB-INV-048 — Mejora de copy en alertas de confianza multimodal (v8.9.18, 2026-11-26)
- [x] **WEB-INV-048 CERRADO CON CÓDIGO (UI):** Personalización de alertas en `SugerenciasVision.tsx` según `motivo_no_conteo`. 8 motivos con causa, acción y recuperabilidad. Justificación colapsable en `<details>`. 33 tests de render (13 previos + 20 nuevos). CI beta run `45851163015` success. Observación `OBS-WEB-INV-048-UAT-RUNTIME-BLOQUEADA-001` registrada (UAT runtime bloqueada por falta de configuración de OpenRouter en beta; mitigada por tests de render).

## Fase 049 — WEB-INV-049: imágenes de referencia por repuesto (CERRADO END-TO-END, 2026-11-27)
- [x] **Campo aditivo:** `imagenes_referencia: string[]` opcional en `inventario_repuestos`, máximo 5 URLs HTTPS canónicas de Firebase Storage.
- [x] **UI admin-only:** modal de curaduría con preview, lista y eliminación en `/admin/inventario-repuestos`.
- [x] **Ledger:** asiento UPDATE con `campos_modificados` incluyendo `imagenes_referencia`.
- [x] **Invariantes:** `imagen_url` intacto; flujo del Asesor sin cambios; sin reglas/índices/dependencias nuevas.
- [x] **Artefactos GSD:** `.planning/phases/049-web-inv-049-imagenes-referencia/`.


## Fase 050/051 — Matching visual on-demand + auditoría + D-2 (IMPLEMENTADO, UAT PENDIENTE, 2026-11-27)
- [x] **WEB-INV-050:** matching visual on-demand foto-vs-referencia con `glm-5.3-flash`, máximo 3 candidatos, timeout 2.8 s, UI no vinculante.
- [x] **WEB-INV-051:** colección `auditoria_matching_visual` admin-only read y script semanal read-only.
- [x] **D-2:** `VISION_MODEL_SLUG` versionada en `.env.tiendalasmotos`; `firebase.json` intacto. Beta verificada (run `46072218462`).
- [ ] **UAT beta:** 10 fotos vs 3 fichas, ≥70% Precision@1, mediana ≤3 s, 0 autocompletados inseguros.
- [ ] **Verificación post-deploy:** `VISION_MODEL_SLUG` presente en env de producción tras promoción.

## Fase 053 — WEB-INV-053: categorías canónicas de repuestos (IMPLEMENTADO LOCAL, 2026-11-27)
- [x] **Taxonomía D-0 = A:** los seis valores existentes (`REPUESTOS`, `LOS ORIGINALES`, `ACCESORIOS`, `LUBRICANTES`, `GENERICOS`, `LINEA DE CUIDADO`) son canónicos; 0 reescrituras de inventario.
- [x] **Colección `categorias_repuestos`:** CRUD admin+superadmin con Faraday Cage, nombre inmutable en v1, archivar en uso y borrado físico solo sin referencias.
- [x] **UI:** página `/admin/inventario-categorias`, nodo `Inventario > Categorías`, selector nativo en alta/filtro/edición inline.
- [x] **Validación:** `crearRepuesto` exige categoría canónica activa; `editarRepuesto` valida solo si cambia; `cambiosRepuestoSchema` incorpora `categoria`.
- [x] **Ledger:** `historial_auditoria_inventario` con `coleccion_afectada: 'categorias_repuestos'` y solo `tx.create`.
- [x] **Script:** `scripts/inv-053-categorias.ts` con `--dry-run`/`--apply`/`--verify`, whitelist cerrada y manifiesto.
- [x] **Dry-run:** 21.256 documentos, 6 valores, 0 vacíos, 0 desconocidos, 6 categorías a sembrar, 0 updates de inventario; evidencia externa con hashes.
- [x] **Gates locales:** `test:ci` EXIT 0 (234 unit, 43 render), `tsc`/`lint` EXIT 0.
- [ ] **Seed dry-run/apply/verify:** pendiente de credenciales y autorización del Director (Firestore compartido beta/prod).
- [ ] **UAT beta y promoción:** CRUD, dropdowns, permisos, latencia ≤500 ms, 0 huérfanos, `§34.31`.

## Fase 052 — WEB-INV-052: sugerencia proactiva de referencias por foto (IMPLEMENTADO LOCAL, 2026-11-28)
- [x] **Mapeo versionado:** `categoria-vision.json` + `categoria-vision.ts` con umbral 0.60, familias primarias y términos en español; `REPUESTOS` consulta `LOS ORIGINALES` y `GENERICOS` como familia.
- [x] **Selección pura:** `sugerencias-matching.ts` con máximo 3, solo `coincide=true`, sin relleno, desempate determinista y constantes de política.
- [x] **Server Action:** `sugerirReferenciasPorFoto.ts` con Faraday Cage, resolución server-side de categoría, ventana 120/categoría, top-10 y timeout 4.5 s/5 s.
- [x] **Guardas pre-LLM:** categoría baja, sin documentos, sin referencias válidas y sin configuración de OpenRouter devuelven 0 llamadas al modelo.
- [x] **UI no vinculante:** bloque proactivo en `SugerenciasVision.tsx`; `ConteoAsesorForm.tsx` dispara con `void`, respeta offline, ignora resultados tardíos y solo `aplicarCandidatoSeleccionado` confirma la referencia.
- [x] **Auditoría:** batch `origen:'proactivo'` best-effort 500 ms; el script semanal queda intacto y el campo `origen` permite separar `on_demand` y `proactivo` en el futuro.
- [x] **Gates locales:** `test:ci` EXIT 0 (312 unit, 57 render), `tsc`/`lint`/`build`/`git diff --check` EXIT 0; AST freeze y offline-isolation PASS.
- [ ] **UAT beta:** precisión familiar ≥70%, exacta ≥70% en `ACCESORIOS`/`LUBRICANTES`/`LINEA DE CUIDADO`, Precision@1 ≥70%, recall@10 ≥70%, p50 ≤5 s, 0 autocompletados inseguros.
- [ ] **Promoción:** bloqueada hasta cerrar UAT WEB-INV-050/051 y certificación QWEN; Builder no promueve en esta fase.

## Fase 052.1 — WEB-INV-052-HOTFIX-002: recall por prefijo + escape de categoría (IMPLEMENTADO LOCAL, 2026-11-29)
- [x] **Recall:** stems de términos + variantes de caja sobre `descripcion`, dedupe, filtro de familia, ranking antes del corte a 10 y fallback 120/categoría.
- [x] **Ficha 11039126:** recuperable por prefijo `BOMBI` sin depender de la ventana alfabética de referencia.
- [x] **Override:** `categoria_override` validado contra `NOMBRES_CANONICOS_V1`, con bypass del guard de baja confianza y auditoría separada.
- [x] **Categorías activas:** Admin SDK sobre `categorias_repuestos`; `categorias_disponibles` alimenta el selector.
- [x] **UI:** selector nativo “Corregir categoría”, visible en fallback, deshabilitado al analizar/guardar/offline/multimodal; re-disparo completo con secuencia.
- [x] **Gates:** `test:ci` EXIT 0 (345 unit, 62 render), `tsc`/`lint`/`build`/`git diff --check` EXIT 0; AST freeze y offline-isolation PASS.
- [ ] **Deploy beta y UAT:** foto H11/H8, recall@10 ≥70%, cambio ACCESORIOS→REPUESTOS, latencia ≤5 s, 0 autocompletados.
- [ ] **Ajuste post-UAT:** evaluar `SUGERENCIA_MAX_TERMINOS_BUSQUEDA` y `SUGERENCIA_VENTANA_POR_TERMINO` si recall <70% (C-1).

## Quick-048 — WEB-INV-ESCANEADOR-003 (CERRADO END-TO-END, 2026-12-08)

- [x] **Bug fix + UX clarification:** QR TVS verificación http/https no se trata como referencia; `MENSAJE_QR_URL_UN_SOLO_USO`; `esUrlDeVerificacion()`.
- [x] **URL semantics:** real `iRcode=240330727975` no es producto; `iRcode` no es `N\d{7}` ni `\d{6,8}`; producto printed `N9030250`; `CODIGO_TVS_REGEX`.
- [x] **Query params:** `extraerCodigoDeUrl()` con `referenciaSchema` + `N\d{7}` / `\d{6,8}` / alfanumérico; rechazo `?code=240330727975`; no `CANDIDATO_REGEX`; confianza `0.0`.
- [x] **Fase 1 resolution + formats:** `facingMode='environment'`, `width/height { ideal }`, 1920×1080; no exact/min; `video:true`; `OverconstrainedError`, `ConstraintNotSatisfiedError`; no retry NotAllowed / NotFound / NotReadable / NotSupported.
- [x] **Formats:** QR_CODE, EAN_13, CODE_128, EAN_8, CODE_39, DATA_MATRIX. EAN-13 `11029238`; EAN-13/CODE_128 / printed.
- [x] **Fase 2 OCR:** original prompt + printed `N\d{7}`; `\d{6,8}`; auteco/SAP alfanumérico; only code or `SIN_CODIGO`; no URLs / iRcode / price / names; printed N9030250.
- [x] **Invariants:** `referencia_alternativa`, `referencias_alternativas`, `referenciaSchema`, `textoCatalogoSchema`; no schema/Firestore/package; no server filtering; Faraday Cage; `filtro-referencia`, `filtro`, `creacion`, `edicion`; max50; duplicate + master; `filtro-referencia` reused; no bot/offline.
- [x] **OBS:** `OBS-INV-ESCANEADOR-QR-URL-UNSOLOUSO-001`, `OBS-INV-ESCANEADOR-WEBCAM-BAJA-RESOLUCION-001`; keep `OBS-INV-ESCANEADOR-LIGHTHOUSE-001`, `OBS-INV-ESCANEADOR-BLOB-ORFANO-001`, `OBS-INV-ESCANEADOR-ASESOR-FILTRO-001`.
- [x] **Docs:** PSD v8.9.21; §34.35; `Documento_Maestro_Pagina.md`; `.planning/STATE.md`; `.planning/ROADMAP.md`; `.planning/quick/048-web-inv-escaneador-003/`.
- [x] **Verification:** local `test:ci` 384+82 + smoke + utils; targeted 28+17+100; `build`; `tsc`; `lint`; `git diff --check`; `28+17+100`.
- [x] **Promotion:** PR #72 `beta→main`; `gh pr merge 72 --merge`; admin only for pending required review after checks; **no squash**; `2a9b4a4`, `62cd6b7`, `0d34546`, merge `32abd19`; CI beta `47928308558`, CI main `47929326625`.
- [x] **Fecha de cierre:** 2026-12-08.


## Quick-049 — UX-ESCANEADOR-COPY-001 (CERRADO END-TO-END, 2026-12-08)

- [x] **Copy:** `EscanerCodigo.tsx` reemplaza `textoDestinoCodigo` por `textoPorOrigen: Record<OrigenEscaneoCodigo, string>`; cuatro copy exactos contextuales; solo cambio copy.
- [x] **Orígenes:** `filtro`, `filtro-referencia`, `creacion`, `edicion`; destinos Referencia Alternativa, Referencia principal, agregar referencias alternativas, agregar o reemplazar referencias alternativas.
- [x] **Tests:** `EscanerCodigo.render.test.tsx` 17→21; `it.each` por origen verifica string exacto; `escaneo-codigo.test.ts` 28/28; `actions.test.ts` 100/100; no test removed.
- [x] **Gates:** `npm run test:ci` 384 unit + 86 render (baseline 384+82; +4 render); `npx tsc --noEmit`; `npm run lint`; `npm run build`; `git diff --check`; EXIT 0.
- [x] **PSD:** v8.9.21 sin bump; `Documento_Maestro_Pagina.md` L4 + §34.36; §1–§34.35 intactas; `.planning/STATE.md` sincronizado.
- [x] **Promoción quick-049:** PR #75 `beta→main`; merge normal `--merge`, NO squash; código `3a6eaf0`, docs `fac81ee`, corrección `03d61ce`; merge `2341422`; CI beta run #279, main run #118 success.
- [x] **UAT:** pendiente ejecución física del Director en beta para este addendum documental; UAT runtime quick-049 registrado en §34.36 sin inventar output.
- [x] **Fecha de cierre:** 2026-12-08.


## Fase 052.2 — WEB-INV-052-HOTFIX-003: variante única mayúscula + ventana 120 (IMPLEMENTADO LOCAL, 2026-11-29)
- [x] **Recall:** `variantesCaja` retorna solo `[stem.toUpperCase()]`; ventana por término 40→120.
- [x] **Presupuesto:** 4×1×120=480 lecturas; +360 fallback=840 máximo, sin aumento.
- [x] **Test de recall:** 200 distractores + 119 competidores `BOMBI...` + `11039126`; 4 consultas, `limit=120`, sin fallback.
- [x] **TDD:** pre-flight FAIL y post-flight PASS certificados.
- [x] **Gates:** `test:ci` EXIT 0 (345 unit, 62 render), `tsc`/`lint`/`build`/`git diff --check` EXIT 0; AST freeze y offline-isolation PASS.
- [x] **OBS:** `OBS-WEB-INV-052-VENTANA-ALFABETICA-RECALL-001` mitigada; `OBS-WEB-INV-052-DESCRIPCION-CASE-001` registrada.
- [ ] **Deploy beta y UAT:** foto H11/H8 con `11039126` entre los 10 evaluados; 0 autocompletados.

- [x] QWEN-WEB-20261220-001: Campos aditivos en formulario Nuevo contrato (CERTIFICADO EN BETA 2026-12-20, PR #77 merge 18c50ce)

## QWEN-TKT-052 — WEB-CREDITOS-INFORMES-DASHBOARD-001 (CERTIFICADO EN BETA 2026-12-20, PR #80 merge f90e8bf + hotfix PR #81 merge 537c72a)
- [x] **Catálogo D7:** 12 dimensiones, 10 medidas, 8 columnas de detalle y 6 filtros sobre las 6 colecciones del módulo; doble eje periodo_cobro/periodo_transaccion; C3 (dimensión de transacción bloquea medidas de contrato).
- [x] **Rango obligatorio (D5-A):** fecha_registro desde/hasta, default mes corriente acotado a hoy, máx. 92 días inclusivos, corte = fin del día hasta; mora conserva lectura histórica.
- [x] **Detalle agrupado:** subtotales por sección y total general (máx. 500 filas), PII enmascarada en servidor.
- [x] **Export:** XLSX estilizado con exceljs server-only (import dinámico en la Server Action) + CSV resumen/detalle con BOM y `;`.
- [x] **C4/scope:** medidas visibles por permiso de fuente; remisiones acotadas por `email_cobrador`; fail-closed sin mapeo.
- [x] **Gates:** `tsc`/`lint`/`test:ci` (444 unit + 86 render)/`build`/`git diff --check` EXIT 0; oráculo 001 DELTA=0; exceljs 0 coincidencias en `.next/static`.
- [x] **Índices:** `pagos_inversores[email_inversor,fecha_registro]` y `remisiones_dinero[email_cobrador,fecha_registro]` READY; drift repo/GCP 35/35 = 0.
- [ ] **D6 purga UAT:** export write-once + SHA-256 generado; aprobación del hash y borrado pendientes del Director.
- [ ] **UAT beta:** seed por UI, sesiones admin/cobrador/inversor, XLSX en Excel/Sheets, Lighthouse/Chrome Issues; push/PR/CI pendientes.

## WEB-DOC-SYNC-001 — Doble control documental del frontend (CERTIFICADO EN PRODUCCIÓN, 2026-12-21)

- [x] Script canónico `scripts/web_doc_sync.ts` + `scripts/lib/web-doc-sync/{core,hitos}.ts`.
- [x] Gate fail-closed D1/D2/D3 y transacción atómica con journal y recovery.
- [x] Pin de snapshot `.planning/web-doc-sync.pin.json` (17 colecciones, solo lectura).
- [x] `src/test/vitest/web-ledger-pin.test.ts` (1 it hermético; live bajo `WEB_LEDGER_PIN_LIVE=1`).
- [x] Gates: `test:ci` 1080 (165+401+425+89), `tsc`, `lint`, `build` y `git diff --check` EXIT 0.
- [x] Fase GSD: `.planning/phases/050-web-doc-sync-001/`.

## WEB-DOC-SYNC-001-P2 — Registro de promoción a producción (2026-12-21)

- [x] Promoción beta→main certificada: PR #84 merge 503f0d9; CI beta #287 success; CI prod run 50715816155 (#121) success.
- [x] Sin squash; commits propios de main preservados (cb72ca9, 10a9fc4).
- [x] Registro documental vía `append-milestone` (dogfooding); sin bump (v8.9.22).

## QWEN-WEB-20261222-001 — Purga de conteos aprobados/rechazados pre-2026-12-04 (2026-12-21)

- [x] P1 export XLSX de aprobados (17 columnas D1, UAT runtime PASS).
- [x] P2 censo read-only con manifiesto write-once (`8c72e8ce…`).
- [x] P3 apply con ratificación §34.14.G y post-paridad 49/49/21257/21289.
- [x] Pin de snapshot actualizado (`.planning/web-doc-sync.pin.json`).
- [x] OBS de gobernanza §34.41.1: OBS-AUDITOR-COMMAND-PLACEHOLDER-001 y OBS-PROMOTE-TLS-HANDSHAKE-001 CERRADAS.
- [ ] OBS-CI-NODE-20-DEPRECATION-001 abierta (no bloqueante; ticket propio futuro).

## WEB-SEC-SAVEFINANCIALPARAMS-GUARD-001 — Guard de rol en saveFinancialParams (2026-12-22)

- [x] Guard admin/superadmin activo en `src/app/actions.ts` (`saveFinancialParams`).
- [x] 10 tests de guard en `src/test/vitest/actions.test.ts`; `npm run test:ci` EXIT 0.
- [x] Registro SSOT §34.43 y pin de snapshot sincronizado (v8.9.24).
- [ ] UAT runtime beta (Director) y promoción a main pendientes de autorización.

## WEB-SEC-SAVEFINANCIALPARAMS-GUARD-001 — UAT runtime certificado y PSD v8.9.25 (2026-12-22)

- [x] UAT runtime beta: asesor rechazado con toast de permiso; admin activo persiste.
- [x] Addendum §34.44 y bump v8.9.25 anclado a línea de cabecera.
- [x] Pin de snapshot sincronizado; `web_doc_sync check` PASS.
- [ ] Promoción `beta → main` pendiente de autorización del Director.

## WEB-SEC-AUDIT-INTEGRAL-001 — Auditoría integral de seguridad web (2026-12-22)

- [x] Fase 0: worktree aislado desde `origin/beta` 410b52c, herramientas verificadas, ZAP confirmado ausente.
- [x] Fase 1: Semgrep con 5 reglas custom → 41 hallazgos triados.
- [x] Fase 2: Trivy → 190 HIGH/CRITICAL (17 CRITICAL).
- [x] Fase 3: gitleaks (3 pases, redactado) → 0 secretos activos; 1 secreto histórico pendiente de rotación.
- [x] Fase 4: cobertura de reglas → suite ausente en beta; harness 32/32 PASS; matriz completa.
- [x] Fase 5: `zap-report.html` pendiente justificado (ZAP no instalado) con evidencia pasiva.
- [x] Fase 6: threat model STRIDE con DFD y trust boundaries.
- [x] Fase 7: compliance colombiano (Ley 1266/2008, Ley 1581/2012, SFC condicionada).
- [x] Fase 8: Incident Response Plan.
- [x] Fase 9: propuesta de gates CI (sin modificar workflows).
- [ ] UAT runtime del Director y promoción a main.

## WEB-SEC-DEPENDENCIES-UPGRADE-001 — Actualización de dependencias con CVEs CRITICAL/HIGH (2026-12-23)

- [x] Fase 0: baseline en worktree aislado desde origin/beta c2fe4b8 (Trivy 190 = 17C/173H).
- [x] Fase 1: matriz C1–C10/O1–O3 en UPGRADE.md y manifiestos actualizados.
- [x] Fase 2: root y functions con gates verdes (tsc, lint, test:ci, build, functions build, smokes).
- [x] Fase 3: Trivy final 0 CRITICAL y 2 HIGH (reducción HIGH 98,8%).
- [x] Fase 4: commit atómico 7eca88b, PR #100 a beta con merge normal, CI beta.
- [ ] Fase 5: PSD v8.9.27, pin y UAT runtime beta del Director; promoción a main pendiente.

## WEB-SEC-PRESUPUESTO-500-HOTFIX-001 — Hotfix 500 en /presupuesto (regla financial_config) (2026-12-23)

- [x] Fase 0: worktree aislado desde origin/beta a8a8485; baseline verde y 500/307 reproducidos.
- [x] Fase 1: regla granular en firestore.rules; emulador 11/11 PASS; tsc/lint/test:ci/build EXIT 0.
- [x] Fase 2: PSD v8.9.28 §34.47, pin sincronizado y PR a beta.
- [ ] Fase 3: deploy project-wide de reglas con GO del Director y verificación live en beta y producción.
- [ ] Fase 4: UAT runtime beta del Director y promoción beta→main.

## WEB-SEC-CONFIG-PRECEDENCE-001 — Precedencia de reglas en configuracion (2026-12-23)

- [x] Fase 1: autopsia grep; solo L84/L85 laxas dentro de `configuracion/`, ninguna con `write: if true`.
- [x] Fase 2: diff de 2 líneas (`write: esAdminActivo()`); emulador Firestore 14/14 PASS.
- [x] Fase 3: lint y `git diff --check` EXIT 0; tsc con 34 errores preexistentes de entorno idénticos antes/después.
- [x] Fase 4: commit 396f55f + documentación GSD quick (c4f61e3).
- [x] Fase 5: deploy de reglas al proyecto compartido tiendalasmotos y UAT runtime beta (asesor denegado; admin activo escribe; lectura pública intacta).
- [x] Fase 6: PSD v8.9.30 §34.49; OBS-WEB-SEC-CONFIG-GENERAL-INFO-WRITE-AUTH-001 CERRADA.

## Backlog de Seguridad (2026-12-23)

### Tickets Pendientes de WEB-SEC-AUDIT-INTEGRAL-001

- [x] **WEB-SEC-CONFIG-PRECEDENCE-001** (HIGH): Endurecer reglas de configuracion/general_info y configuracion/general/sedes/** (CERTIFICADO 2026-12-24; `396f55f` + `c4f61e3`; emulador 14/14; §34.49)
- [ ] **WEB-SEC-GLOBAL-PARAMS-PUBLIC-READ-001** (MEDIUM): Lecturas públicas de global_params en componentes cliente
- [ ] **WEB-SEC-FIREBASE-FUNCTIONS-V2-MIGRATION-001** (HIGH): Migrar firebase-functions 4→7
- [ ] **WEB-SEC-FIREBASE-TOOLS-16-BREAKING-REVIEW-001** (LOW): Revisar breaking changes de firebase-tools 16
- [ ] **WEB-SEC-NEXT-ESLINT-CONFIG-ALIGN-001** (LOW): Alinear eslint-config-next con Next 16.5.3
- [ ] **WEB-SEC-UNZIPPER-EXCELJS-CONTRACT-001** (LOW): Verificar contrato unzipper/ExcelJS
- [ ] **WEB-SEC-FIREBASE-GRPC-1-9-RESIDUAL-001** (MEDIUM): CVE en @grpc/grpc-js 1.9.16
- [ ] **WEB-SEC-CHEERIO-PARSE5-MAJOR-001** (LOW): CVE en parse5 7.3.0
- [ ] **WEB-SEC-NPM-AUDIT-RESIDUAL-TRIAGE-001** (LOW): Divergencia npm audit vs Trivy
- [ ] **WEB-SEC-ROTACION-CLAVE-BETA-001** (P2, BLOQUEADO): Separación de secretos beta/prod

## WEB-SEC-DOCTRINA-PIN-ATOMICITY-001 — Integración de OBS-PSD-PIN-ATOMICITY-001 en DOCTRINA (2026-12-24)

- [x] `DOCTRINA_QWEN_WEB.md`: sed global derogado; bump anclado a línea 2 y actualización atómica del pin obligatorios.
- [x] PSD v8.9.31 §34.50; `.planning/web-doc-sync.pin.json` actualizado en el mismo commit (SSOT 262315 bytes, SHA-256 `f657bc5f003cd284c696124f2e61cb2bb1cba01643f7bff64926bcaab1e1c00e`).
- [x] `web-ledger-pin.test.ts` PASS y `web_doc_sync check` PASS; 7 untracked preexistentes intactos.

## PSD-OBS-PIN-STALE-POST-34.53-001 — Cierre documental del pin SSOT v8.9.36 (§34.54) (2026-12-24)
- [x] Bump v8.9.36 anclado a la línea 2 del SSOT y addendum aditivo §34.54 (cierre + 2 OBS).
- [x] Pin atómico: canonical_version, ssot.bytes, ssot.sha256, last_addendum y milestones corregidos.
- [x] STATE y ROADMAP sincronizados en el mismo commit de 4 archivos.
- [x] OBS-PSD-PIN-LEDGERS-STALE-001: seguimiento dedicado de contadores de ledgers/colecciones (fuera de alcance; no se tocan collections). CERRADA (2026-12-26; §34.57).
- [x] OBS-CONFIG-GENERAL-INFO-PHONE-EMPTY-001: teléfono vacío en configuracion/general_info; hot reload Firestore Console por el Director; runtime producción PASS (TopBar muestra 573214338358, anchor wa.me/573214338358). CERRADA (2026-12-26; §34.58).

## WEB-DESIGN-DIRECTION-003 — Home mobile-first "Concesionario costero" (2026-12-26)

- [x] **Dirección de diseño:** "Concesionario costero — tu moto a crédito" (AUTECO distribuidor, 7/10 a crédito, venta emocional desde redes).
- [x] **Paleta bandera de Colombia:** amarillo (#FCD116) acción, azul (#003893) estructura, rojo (#CE1126) escasez <10%.
- [x] **Tipografía:** Oswald (display condensada) + Barlow (body humanista); autohospedadas en public/fonts con licencias SIL OFL.
- [x] **Elemento firma:** banda diagonal tricolor en hero, divisores y subrayado de CTA.
- [x] **Hero:** foto real del catálogo (campo imagen_url, VICTORY ADVANCE R 125), H1 "Financia tu moto", subcopy "7 de cada 10 motos se entregan a crédito".
- [x] **Copy conversacional:** "Hablemos por WhatsApp", "Simular mi crédito", "Respuesta inmediata", labels y submit de LeadForm conversacionales.
- [x] **Esqueleto 052 preservado:** sticky táctil (56/48px), fail-closed, éxito desacoplado del bot, Lighthouse 100 local / 91 beta, NAMING LOCK intacto.
- [x] **Tests:** 106 render + 528 unit (baseline 105+528, +1 test "sin imagen válida no hay foto").
- [x] **Pipeline:** feature/web-design-direction-003 → beta (PR #112 merge 4d028a4) → deploy beta run 51871214297.
- [x] **UAT runtime beta:** 5/5 PASS (Tobias 2026-12-26).
- [x] **UAT runtime producción:** 5/5 PASS (2026-12-26) — §34.56, PSD v8.9.37.
- [x] **PSD:** v8.9.36, pin atómico actualizado (276792 bytes, SHA-256 30cec965...).
- [x] **Promoción beta → main:** PROMOCIONADO 2026-12-26 — PR #115 merge df0acc6 (--merge --admin), deploy prod run 51880835780 success.

## OBS-PSD-PIN-LEDGERS-STALE-001 — Reconciliación documental de contadores append-only del pin SSOT (CERRADA 2026-12-26; §34.57)
- [x] `historial_auditoria_inventario`: 21289 → 21337 (altas_gobernadas 48, exclusiones 0); `historial_auditoria`: 21 → 28 (altas_gobernadas 7, exclusiones 0); 15 colecciones restantes intactas.
- [x] Origen documentado en §34.57: operaciones legítimas append-only 2026-12-21→2026-12-26; sin purga, corrupción ni defecto de código.
- [x] Pin atómico v8.9.37: `canonical_version` intacta, `last_addendum` §34.57, `ssot.bytes`/`sha256` físicos, `live_verified_at` real y milestone indexado.
- [x] Validación: `web_doc_sync check --live` EXIT 0 (D1/D2/D3/LIVE PASS); `web-ledger-pin.test.ts` PASS; `git diff --name-only` = 4 archivos.
- [x] Invariantes: NAMING LOCK y ledger append-only intactos; sin bump; cero cambios de código, reglas, índices o dependencias.

## OBS-CONFIG-GENERAL-INFO-PHONE-EMPTY-001 — Cierre de teléfono en TopBar por hot reload de datos (CERRADA 2026-12-26; §34.58)
- [x] Campo `phone` de `configuracion/general_info` en Firestore editado por el Director (Tobias) a `"573214338358"` vía Firebase Console.
- [x] Hot reload inmediato: TopBar producción renderiza «Escríbenos a WhatsApp: 573214338358» (fallback «Contacto no disponible» desaparecido).
- [x] Anchor verificado en DevTools: `href="https://wa.me/573214338358"` con `target="_blank" rel="noopener noreferrer"`.
- [x] Span interno `<span class="text-blue-100">573214338358</span>` visible; CTA «Hablemos por WhatsApp» operativo.
- [x] Consola limpia en filtro `grpc|firestore|hydrate`: «No hay problema».
- [x] Causa raíz: defecto de datos, no de código. TopBar limpia no-dígitos y formatea; cero deploy, cero PR, cero cambios en `src/**`.
- [x] Evidencia: capturas de Firebase Console (phone: "573214338358") y DevTools producción incógnito (2026-12-26).
- [x] Validación: `web_doc_sync check --live` EXIT 0 (D1/D2/D3/LIVE PASS); `web-ledger-pin.test.ts` PASS; `git diff --name-only` = 4 archivos.
- [x] Invariantes: NAMING LOCK y ledger append-only intactos; sin bump (v8.9.37); cero cambios de código, reglas, índices o dependencias.

## WEB-SEC-BOT-KEY-EXPOSURE-001 — Puente server-side del bot y retiro de la clave pública (CRITICAL; §34.59; v8.9.38)
- [x] **Autopsia baseline:** `npm run test:ci` EXIT 0 (smoke/utils PASS, unit 528, render 106); 6 call sites de clave pública en 5 componentes cliente; `LeadForm` único con render test.
- [x] **Server Actions:** `src/app/actions/bot-bridge.ts` con `orchestrateCampaign` y `resetBotHandoff`, guard fail-closed (`__session` + `verifySessionCookie` + `sys_admin_users/{email}` + `admin`/`superadmin` activo + `requirePermiso`), `BOT_API_KEY` server-only en `X-Admin-API-Key`.
- [x] **Flujos públicos:** `submitLead` dispara el bot server-side con `after()` para `WEB_COTIZADOR_MODAL` (payload LeadForm) y `WEB_COTIZADOR_PRO` (payload SmartQuotaSlider), fallos aislados.
- [x] **Flujos admin:** `prospectos/page.tsx` (handleOrchestrate, handleBotToggle), `CampaignControl.tsx` y `ProspectModal.tsx` migrados a Server Actions.
- [x] **Entorno/workflow:** `.env.local` → `BOT_API_KEY`; `.env.example` con placeholder; `deploy-beta.yml` Build y Deploy con `BOT_API_KEY`; `.env.production` ausente por diseño; `deploy-prod.yml` sin cambios.
- [x] **Tests:** `LeadForm.render.test.tsx` sin stub público ni fetch cliente; 12 pruebas nuevas en `actions.test.ts` (submitLead/after, payloads, guard, fail-closed, header, errores); test:ci post 540 unit + 106 render EXIT 0.
- [x] **Gates:** `npx tsc --noEmit` EXIT 0; `npm run lint` EXIT 0 (4 warnings preexistentes); `npm run build` EXIT 0; `git diff --check` EXIT 0; grep `NEXT_PUBLIC_BOT_API_KEY` en `src/` vacío; grep `BOT_API_KEY` en `.next/static/chunks/` vacío y valor real ausente; `X-Admin-API-Key` solo server-side.
- [x] **Docs/pin:** §34.59 en SSOT v8.9.38; pin atómico (bytes/sha256 físicos); STATE y ROADMAP sincronizados.
- [ ] **OBS (no bloqueantes):** `OBS-WEB-SEC-BOT-KEY-GITHUB-SECRETS-001`, `OBS-WEB-SEC-BOT-KEY-CLOUD-RUN-001`, `OBS-WEB-SEC-BOT-KEY-ROTATION-001` (rotación bloqueada hasta separar claves beta/prod), `OBS-WEB-SEC-BOT-KEY-RENDER-COVERAGE-001`.
- [ ] **UAT runtime beta:** 6/6 flujos (orquestar individual, toggle bot, campaña masiva, reactivar bot modal, LeadForm, WhatsApp cotizador) — PENDIENTE de ejecución/certificación de Tobias tras secreto `BOT_API_KEY` repo-level y deploy beta.
- [x] **Invariantes:** sin cambios en `bot-tiendalasmotos/**`, `functions/**`, reglas/índices/storage/firebase.json, `package*.json`, God Nodes, `src/lib/offline/**`, admin inventario/users/credits, `next.config.ts`, `tsconfig.json`, `tailwind.config.ts`; sin purgas/backfills; NAMING LOCK y ledgers append-only intactos.

## WEB-SEC-BOT-KEY-EXPOSURE-001-HOTFIX-001 — Coerción legacy number→string en bot-bridge (CRITICAL; §34.59.1; v8.9.39)
- [x] **Autopsia baseline:** `npx vitest run src/test/vitest/actions.test.ts` (12 tests del bloque bot, 129 total) y `npm run test:ci` EXIT 0 (540 unit + 106 render); `grep NEXT_PUBLIC_BOT_API_KEY src/` vacío; `web_doc_sync check` PASS v8.9.38.
- [x] **Fix:** `telefonoCorto(max)` con `z.preprocess` (number finito → `String`) aplicado solo en `orchestrateIndividualSchema.targets[].celular` y `resetBotHandoffSchema.phone`; `template_a`/`template_b`/`phone_id`/`language` conservan `textoCorto` estricto; tipos `OrchestrateCampaignInput`/`ResetBotHandoffInput` con entrada `string | number` y salida validada string.
- [x] **Tests (rojo primero):** 3 tests de regresión dentro del describe existente; con el código previo fallaban los 2 de coerción y pasaba el de no ampliación; después 15/15 del bloque, 543 unit + 106 render.
- [x] **Gates:** `npx tsc --noEmit` EXIT 0; `npm run build` EXIT 0; `git diff --check` EXIT 0; `grep -rn 'NEXT_PUBLIC_BOT_API_KEY' src/` vacío.
- [x] **Docs/pin:** §34.59.1 en SSOT con bump anclado L2 a v8.9.39; pin atómico (292427 bytes, SHA-256 `0df98349…`, `last_addendum` §34.59.1, milestone nuevo); STATE y ROADMAP sincronizados en el mismo commit.
- [ ] **UAT runtime beta:** toggle de prospecto → toast «Modo Humano Activado»/«Bot Reactivado» sin error; botón WhatsApp → toast «Mensaje orquestado» sin error; Response tab `{"success":true,...}` — PENDIENTE de ejecución/evidencia de Tobias.
- [x] **Invariantes:** sin cambios en `bot-tiendalasmotos/**`, `functions/**`, reglas/índices/storage/firebase.json, `package*.json`, God Nodes, `src/lib/offline/**`, admin inventario/creditos/users/financial-parameters, `prospectos/page.tsx`, `LeadForm.tsx`, `SmartQuotaSlider.tsx`, `CampaignControl.tsx`, `ProspectModal.tsx`, `src/app/actions.ts`, `next.config.ts`, `tsconfig.json`, `tailwind.config.ts`; NAMING LOCK intacto (`X-Admin-API-Key`, `BOT_API_KEY` server-only); ledgers append-only intactos.

## WEB-SEC-BOT-KEY-EXPOSURE-001-HOTFIX-002 — Fallback al docId cuando celular es undefined (CRITICAL; §34.59.2; v8.9.40)
- [x] **Autopsia baseline:** `npx vitest run src/test/vitest/actions.test.ts` (15 tests del bloque bot, 129 total) y `npm run test:ci` EXIT 0 (543 unit + 106 render); `grep NEXT_PUBLIC_BOT_API_KEY src/` vacío; `web_doc_sync check` PASS v8.9.39; contrato del bulk import confirmado (`docId` = celular normalizado 57 + 10 dígitos).
- [x] **Fix:** `targets: [{ celular: lead.celular ?? lead.id }]` y `phone: lead.celular ?? lead.id` en `prospectos/page.tsx`; `phone: prospect.celular ?? prospect.id` en `ProspectModal.tsx`; `bot-bridge.ts` intacto (el schema sigue rechazando `undefined`).
- [x] **Tests (rojo primero):** 3 tests de regresión en el describe existente (contrato de fuente ×2 + simulación de fallback con docId normalizado y rechazo de `undefined` directo); con el código previo fallaban los 2 de contrato de fuente; después 132 PASS (18 del bloque), 546 unit + 106 render.
- [x] **Gates:** `npx tsc --noEmit` EXIT 0; `npm run build` EXIT 0; `git diff --check` EXIT 0; `grep -rn 'NEXT_PUBLIC_BOT_API_KEY' src/` vacío.
- [x] **Docs/pin:** §34.59.2 en SSOT con bump anclado L2 a v8.9.40; pin atómico (296237 bytes, SHA-256 `55ed53e1…`, `last_addendum` §34.59.2, milestone nuevo); STATE y ROADMAP sincronizados en el mismo commit.
- [ ] **UAT runtime beta:** toggle de prospecto → toast «Modo Humano Activado»/«Bot Reactivado» sin error; botón WhatsApp → toast «Mensaje orquestado» sin error; Carga útil con `celular`/`phone` string numérico (no `undefined`) y Response `{"success":true,...}` — PENDIENTE de ejecución/evidencia de Tobias.
- [x] **Invariantes:** sin cambios en `bot-tiendalasmotos/**`, `functions/**`, reglas/índices/storage/firebase.json, `package*.json`, God Nodes, `src/lib/offline/**`, admin inventario/creditos/users/financial-parameters, `LeadForm.tsx`, `SmartQuotaSlider.tsx`, `CampaignControl.tsx`, `src/app/actions.ts`, `src/app/actions/bot-bridge.ts`, `next.config.ts`, `tsconfig.json`, `tailwind.config.ts`; NAMING LOCK intacto (`X-Admin-API-Key`, `BOT_API_KEY` server-only); ledgers append-only intactos.

## WEB-SEC-BOT-KEY-EXPOSURE-001-HOTFIX-003 — Rotación de BOT_API_KEY con la clave real del bot beta (CRITICAL; §34.59.3; v8.9.41)
- [x] **Autopsia:** secreto `BOT_API_KEY` v1 = placeholder de 26 chars; `bot-tiendalasmotos-beta` valida contra `ADMIN_API_KEY` de 64 hex; Response 401 `{"detail":"Invalid API key"}`; payloads cliente y `bot-bridge.ts` correctos.
- [x] **Rotación v2:** versión 2 creada 2026-12-26T19:16:11Z por pipe `gcloud→python3→gcloud` desde `ADMIN_API_KEY` del bot, sin exponer el valor; v1 histórica intacta; `ssrtiendalasmotosbeta` por `secretKeyRef latest`.
- [x] **Verificación:** v2 ENABLED; `wc -c` = 64 (≠ 26); `cmp -s` exit 0 (igualdad con el bot, sin imprimir valor).
- [x] **UAT runtime beta 6/6 PASS** (Tobias, 2:30–2:37 p.m. COT, 5 capturas): CampaignControl `{limit:1,...}`, ProspectModal «Modo Humano Activado»/«Bot Reactivado», LeadForm «¡MENSAJE ENVIADO!», SmartQuotaSlider «Cotización registrada», + toggle y WhatsApp individual del turno 1:12 p.m.
- [x] **Docs/pin:** §34.59.3 en SSOT con bump anclado L2 a v8.9.41; pin atómico (299655 bytes, SHA-256 `8236c81c…`, `last_addendum` §34.59.3, milestone nuevo); STATE y ROADMAP sincronizados en el mismo commit.
- [x] **OBS reafirmada:** `OBS-WEB-SEC-BOT-KEY-ROTATION-001` ABIERTA (no se rotó físicamente la clave del bot; bloqueada por §34.42 Fase 5 hasta separar claves beta/prod; ticket propio).
- [x] **Invariantes:** cero cambios en `src/**`, `functions/**`, `bot-tiendalasmotos/**`, reglas/índices/storage/firebase.json, `package*.json`, workflows, God Nodes, `next.config.ts`, `tsconfig.json`, `tailwind.config.ts`; NAMING LOCK intacto (`X-Admin-API-Key`, `BOT_API_KEY` server-only); valor de la clave ausente de diff/commit/chat; ledgers append-only intactos.

## WEB-A11Y-90 — Viewport sin restricción de zoom y contraste AA del copyright (HIGH; §34.60; v8.9.42)
- [x] **Fix viewport:** eliminadas `maximumScale` y `userScalable` de `src/app/layout.tsx` (WCAG 2.1 SC 1.4.4); `width`, `initialScale` y `themeColor` intactos.
- [x] **Fix contraste:** copyright de `SmartFooter` de `text-blue-400` a `text-blue-100` sobre `bg-brand-blue` (#003893), ratio aproximado 8.6:1 (WCAG AA/AAA).
- [x] **Gates:** `npx eslint src/app/layout.tsx src/components/SmartFooter.tsx` EXIT 0; `npm run build` EXIT 0; `git diff --check` EXIT 0.
- [x] **Docs/pin:** §34.60 en SSOT; pin atómico (301846 bytes, SHA-256 `4712974f…`, `last_addendum` §34.60, milestone nuevo); STATE y ROADMAP sincronizados en el mismo commit.
- [x] **Invariantes:** sin cambios en `bot-tiendalasmotos/**`, `src/context/**`, Providers, reglas/índices/storage/firebase.json, `package*.json`, God Nodes.

## WEB-ANTI-SLOP-001 — Anti-slop OpenCode, política Thermos y consolidación PSD (HIGH; §34.61; v8.9.43)
- [x] **/antislop:** skills `antislop`, `antislop-code` y `antislop-human` vendorizadas verbatim desde el tag `v4.1.9` (commit `bf84720b…`) en `.opencode/skills/`; pointer en `AGENTS.md` y whitelist Chesterton (God Node intacto).
- [x] **Thermos:** sin configuración nativa (plugin de revisión de Cursor); política ejecutable en `.planning/tooling/thermos-policy.json` (exención PSD ≥2000, cascada de hotfix a 24h, gate de 1000 líneas con bypass por UAT) y gate propio `scripts/slop_policy_gate.ts` (`check`, `scan-hotfix`, `gate`); documentación en `.planning/tooling/THERMOS_POLICY.md`.
- [x] **src/:** 78 separadores decorativos eliminados en 9 archivos (solo comentarios; cero cambios ejecutables). Sitemap intacto por C2 → `OBS-ANTI-SLOP-SITEMAP-TODO-001` registrada.
- [x] **PSD:** header L4–L5 conciso con histórico íntegro en §34.61.A; índice OBS consolidado en §34.61.B; §1–§34.60 byte-idénticos.
- [x] **Gates:** `test:ci` EXIT 0 (551 unit + 106 render); `tsc --noEmit` EXIT 0; `lint` EXIT 0 (4 warnings preexistentes); `build` EXIT 0; `web_doc_sync check --live` PASS; `web-ledger-pin.test.ts` + `slop-policy.test.ts` PASS; `slop_policy_gate check` PASS; `scan-hotfix` 9 avisos no bloqueantes; `gate` PASS.
- [x] **Docs/pin:** §34.61 en SSOT; pin atómico (v8.9.43, `last_addendum` §34.61, milestone nuevo); STATE y ROADMAP sincronizados en el mismo commit.
- [x] **Invariantes:** sin cambios en `bot-tiendalasmotos/**`, `functions/src/**`, reglas/índices/storage/firebase.json, `package*.json`, God Nodes, `next.config.ts`, `tsconfig.json`, `tailwind.config.ts`; NAMING LOCK intacto.

## WEB-REFACTOR-BOT-BRIDGE-001 — Consolidación del puente del bot (HIGH; §34.62; v8.9.44)
- [x] **Transporte:** `src/lib/bot/server.ts` server-only (única lectura de `BOT_API_KEY`, `X-Admin-API-Key`, `postBotJson`/`postBotPublico`); `src/lib/bot/prospecto.ts` puro.
- [x] **Guard:** Faraday Cage conservado en `bot-bridge.ts` (`verifySessionCookie`, docId `sys_admin_users/{email}`, `active === true`, rol, `requirePermiso`); wrapper `ejecutarAccionAdmin` (guard→validación→red) y schema telefónico único.
- [x] **Callers:** `prospectos/page.tsx` y `ProspectModal.tsx` con `telefonoDeProspecto`; `CampaignControl.tsx` sin cambios.
- [x] **Tests:** 554 unit + 106 render (+3 nuevos, sin regresión).
- [x] **Gates:** `test:ci` EXIT 0; `tsc --noEmit` EXIT 0; `lint` EXIT 0; `build` EXIT 0; `web_doc_sync check --live` PASS; pin test PASS; `slop_policy_gate check` PASS.
- [x] **UAT runtime beta 6/6 PASS (§34.62.1, 2026-12-28):** individual, toggle bot, campaña masiva (targets explícitos + entrega real), ProspectModal y cotizador; flujo 5 LeadForm NO APLICA (`OBS-WEB-REDESIGN-LEADFORM-NOT-MOUNTED-001`).

## WEB-CAMPAIGN-TOAST-REFLEJA-RESPUESTA-001 — Cierre OBSOLETO (LOW; §34.64; v8.9.47)
- [x] **Cierre OBSOLETO:** defecto reportado antes de §34.62 (`5f0cb84`) y del guard `if (!result.success)` (`73cdfa5`); el código actual inspecciona `result.success` (L336 de `CampaignControl.tsx`).
- [x] **Docs/pin:** §34.64 único en SSOT (duplicado eliminado); pin atómico v8.9.47 (`last_addendum` §34.64, milestone indexado); STATE y ROADMAP sincronizados en el mismo commit.
- [x] **Invariantes:** NAMING LOCK, Faraday Cage y ledgers append-only intactos; cero cambios de código.

## OBS-WEB-GOBERNANZA-PR119-SIN-CERT-QWEN-001 — CERRADA CONCILIADA (OBS; §34.65; v8.9.47)
- [x] **Cierre CONCILIADO:** PR #119 (contrato v3.0.0, commit `d0cf3ac`) entró a beta fuera del flujo Planner→QWEN→Builder; la observación ya fue conciliada en §34.62.1; merge y contrato vigentes.
- [x] **Regla operativa:** futuros PRs directos a beta requieren ticket QWEN previo con certificación de Fase 0 y plan atómico del Planner; excepciones solo con autorización explícita del Director y registro de OBS de gobernanza.
- [x] **Docs/pin:** §34.65 único en SSOT; pin atómico v8.9.47 (`last_addendum` §34.65, milestone indexado); STATE y ROADMAP sincronizados en el mismo commit.

## BACKLOG-3-OBS-CLOSURE-001 — 3 OBS del backlog cerradas (§34.66, §34.67, §34.68; v8.9.47)
- [x] **OBS-WEB-REDESIGN-LEADFORM-NOT-MOUNTED-001 → CERRADA OBSOLETA (§34.66):** LeadForm es modal condicional (`if (!isOpen) return null`, `LeadForm.tsx` L184), montado en `layout.tsx` L76 vía `LeadModalContext`.
- [x] **OBS-WEB-SEC-CSP-LH3-IMG-001 → CERRADA OBSOLETA (§34.67):** `grep lh3.googleusercontent` vacío en `src/`; CSP de `firebase.json` no incluye lh3.
- [x] **OBS-PSD-SECTION-34.61-COLLISION-001 → CERRADA CONCILIADA (§34.68):** colisión cosmética L2447 vs L2525; parser tolera ambos; append-only prohíbe renumeración.
- [x] **Docs/pin:** SSOT §34.66, §34.67, §34.68 (instancia única cada uno); pin atómico v8.9.47 (`last_addendum` §34.68, milestones indexados); STATE y ROADMAP sincronizados.

## WEB-UX-PRESUPUESTO-001/002/003 — Corrección UX del cotizador /presupuesto (§34.69; v8.9.48)
- [x] **WEB-UX-PRESUPUESTO-001/002/003 CERRADO END-TO-END (2026-12-28; PRs #120/#121/#122; CI beta #342/#343/#344; UAT runtime 6/8 casos; PSD v8.9.48 §34.69).**

### v8.9.49 (2026-12-29)
- [x] Cierre OBS-INFRA-PROMOTE-SQUASH-BREAKS-LINEARITY-001
- [x] Cierre OBS-PROMOTE-PR14-SKIP-BETA-001

### WEB-INV-053-PERMISO-REUTILIZADO-001 (2026-12-29)
- [x] Separación semántica de categorias_repuestos (código + tests + gates locales PASS)
- [ ] Seed de matriz pendiente de ejecución manual del Director (scripts/seed-permissions-categorias.ts)

### WEB-INV-053-PERMISO-REUTILIZADO-001 — Cierre operativo (2026-12-29)
- [x] Seed de matriz ejecutado y verificado físicamente (scripts/seed-permissions-categorias.ts)
- [x] Estado físico: superadmin/admin CRUD, auditor read, resto AUSENTE

### WEB-INV-EXPORT-WORLD-OFFICE-001 — Export XLSX World Office y filtro por fecha (2026-12-30)
- [x] Export XLSX de conteos aprobados en formato World Office (21 columnas, estáticos y dinámicos)
- [x] Filtro por `revisado_en >= fecha_inicial` en UI y fallback legacy por `referencia_confirmada` (`CHUNK_IN = 10`)
- [x] Tests de integración, gates locales PASS y 4 fixes antislop AFTER
- [x] UAT beta 3/3 PASS (§34.73.1): input visible, sin filtro 21 columnas WO y filtro `fecha_inicial` operativo

### WEB-INV-053-RENAME-FUTURO-001 — Rename atómico de categorías con umbral 490 (2026-12-30)
- [x] Schema `renombrarCategoriaRepuestoSchema` + `RENOMBRE_LIMITE_REFERENCIAS = 490` (500 ops − 3 fijas − 7 margen)
- [x] Server Action `renombrarCategoriaRepuesto` (Faraday Cage + transacción única; 2 asientos ledger; fail-closed > 490)
- [x] UI: botón Renombrar (guard `puedeEditar`) + `CategoriaRenameModal`
- [x] Tests de integración y unitarios (576 unit + 113 render) y gates locales PASS
- [ ] UAT runtime beta pendiente de Director (BOMBILLERIA → BOMBILLERÍA; negativo REPUESTOS)

### WEB-INV-053-RENAME-FUTURO-001 (2026-12-31)
- [x] Rename atómico con umbral 490 (código + tests + UAT runtime beta + CI producción PASS)
- [x] Bump documental v8.9.51 + pin atómico

### OBS-WEB-INV-052-DESCRIPCION-CASE-001 (2027-01-01)
- [x] `crearRepuestoSchema.descripcion` (L111) y `cambiosRepuestoSchema.descripcion` (L70) normalizan trim→upper; recall proactivo HOTFIX-003 preservado
- [x] Tests: schema lower→upper, recall 11039126 desde input lowercase y 2 tests de acción (579 unit + 113 render)
- [x] Deploy beta `8f30395` (run `53070561140`) y UAT runtime 2/2 PASS (`KCJQ6Iw4moB19SMr3RrT` upper; `N2lHFaEd1Cj835BuCGOx` purgado)
- [x] Bump documental v8.9.52 + §34.76 + reconciliación D3 + pin atómico
