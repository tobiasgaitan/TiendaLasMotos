# Fase 050 — WEB-DOC-SYNC-001: Doble control documental del frontend

**Ticket:** WEB-DOC-SYNC-001 · **Prioridad:** HIGH · **Tipo:** ARCHITECTURE
**Certificación:** QWEN `[APROBADO]` 2026-12-21 · **Ejecutor:** OPENCODE (BUILDER)
**Modo GSD:** fase nueva sobre un proyecto existente. NO se reinicializa `PROJECT.md`,
`REQUIREMENTS.md` ni `ROADMAP.md` (aprobado D-05).

## Objetivo

Adaptar al frontend (TypeScript/Next.js) el sistema de doble control documental del
backend: tri-mirror del SSOT, script canónico único, transacciones atómicas, gate
fail-closed, pin de snapshot, eval canónico y doble control (A estructura + B conteo).

## SSOT y NAMING LOCK

- SSOT = `Documento_Maestro_Pagina.md` en la RAÍZ. **Prohibido** el prefijo `docs/`
  (`docs/` no existe y no debe crearse).
- Los otros dos espejos: `.planning/STATE.md` y `.planning/ROADMAP.md`.
- Versión canónica de esta fase: **v8.9.22** (D-01), porque `§34.37` la declara como
  bump documental de cabecera y STATE ya la usa. Sincronizar a v8.9.21 contradiría el
  addendum más reciente y exigiría editar su cuerpo (prohibido por el precedente aditivo).

## Decisiones

| ID | Decisión |
|----|----------|
| D-01 | Versión canónica v8.9.22; resolución dinámica (flag → última declaración `Versión:` del SSOT → mayoría → abort). |
| D-02 | Denominador dinámico `D = smoke + utils + unit + render + pin`; se mide de `test:ci`, nunca se hardcodea. |
| D-03 | Pin dual: hermético por defecto (CI sin credenciales Firestore); live solo con `WEB_LEDGER_PIN_LIVE=1` o `check --live`. |
| D-04 | D2 se operacionaliza con `registry_sha256` pinneado + igualdad de sets; renombre exige `reconcile --rekey`. |
| D-05 | GSD como fase nueva; no reinicialización. |

## Límites duros

- `src/**` intacto salvo `src/test/vitest/web-ledger-pin.test.ts`.
- Prohibidos: `bot-tiendalasmotos/**`, `functions/**`, `firestore.rules`,
  `firestore.indexes.json`, `firebase.json`, `package-lock.json`, `docs/**`,
  `PROJECT.md`, `REQUIREMENTS.md`.
- Cero escrituras en Firestore desde el script o el test.
- El WIP ajeno del árbol de trabajo se preserva byte a byte (hashes T0/T13).

## Base medida (2026-12-20/21, árbol de trabajo)

- `test:smoke` 165 · `test:utils` 401 · `test:unit` 424 · `test:render` 89
  (HEAD trackeado: unit 396 + render 86; el resto es WIP ajeno no trackeado).
- Tri-header divergente: SSOT v8.9.21 · STATE v8.9.22 · ROADMAP v8.9.21.
- Firestore live (solo lectura, ADC): `inventario_repuestos` 21257,
  `historial_auditoria_inventario` 21288, `historial_auditoria` 21, etc.

## Evidencia

`/Users/tobiasgaitangallego/opencode-evidence/web-doc-sync-001/` (fuera del repo).
