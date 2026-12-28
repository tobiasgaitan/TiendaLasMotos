# Política Thermos y /antislop (WEB-ANTI-SLOP-001)

## Thermos

Thermos (`cursor/plugins`, plugin `thermos` v1.0.0, commit de referencia `3f7f415a`) es un plugin
de revisión de Cursor: 3 skills (`thermos`, `thermo-nuclear-review`,
`thermo-nuclear-code-quality-review`) y 2 subagentes de revisión. Su manifest
`.cursor-plugin/plugin.json` solo declara `skills` y `agents`: **no tiene configuración,
`fileOverrides`, umbrales, hooks ni gates de PR**. Instalación oficial en Cursor:
`/add-plugin thermos` (o marketplace `cursor/plugins` → Thermos → Install).

Por eso las prevenciones del ticket viven en esta política versionada y se ejecutan con un gate
propio (`scripts/slop_policy_gate.ts`). Thermos sigue siendo una revisión manual de calidad en
Cursor; el gate es el mecanismo verificable en CI/local para OpenCode.

### Reglas

| Regla | Fuente | Efecto |
|---|---|---|
| Exención de tamaño del PSD | `fileOverrides` (`Documento_Maestro_Pagina.md` umbral 2000; `Documento_*.md` en raíz; `.planning/**/*.md`) | La regla de 1000 líneas de Thermos no aplica a documentación de control. |
| Hotfix en cascada | `hotfixCascade` (24h, ≥2 commits al mismo archivo `src/**`, UAT intermedia requerida) | Emite advertencia, nunca bloquea. |
| Whitelist Chesterton | `chestertonWhitelist` + `AGENTS.md` | `src/lib/firebase-admin.ts` y los comentarios `Valla de Chesterton`, `WEB-029`, `QUICK-023`, `eval(require` no se limpian. |
| Gate de tamaño beta | `betaGating` (>1000 líneas añadidas en `src/**`) | Bloquea solo sin UAT certificada; con `--uat-certified` permite con advertencia. |

### Comandos

```bash
npx tsx scripts/slop_policy_gate.ts check
npx tsx scripts/slop_policy_gate.ts scan-hotfix --since=24h
npx tsx scripts/slop_policy_gate.ts gate --base origin/beta [--head REF] [--uat-certified]
```

`check` valida la política y que el God Node conserve la Valla de Chesterton. `scan-hotfix`
recorre `git log` de `src/**` y advierte cascadas sin UAT intermedia. `gate` suma las líneas
añadidas en `src/**` contra la base y aplica el bypass por UAT certificada.

## /antislop

Las skills `antislop`, `antislop-code` y `antislop-human` están vendorizadas verbatim desde el
tag `v4.1.9` (commit `bf84720b8e00e0c04f94825844440314ef4794f4`) en `.opencode/skills/`, con el
bloque pointer en `AGENTS.md`. El instalador `npx antislop-ai` exige TTY; la actualización se
hace re-vendorizando desde un tag fijado (nunca desde `main` flotante).

`antislop-code` solo modifica comentarios, nunca código ejecutable. Sus exenciones de proyecto
(God Node y whitelist Chesterton) están declaradas en `AGENTS.md`.
