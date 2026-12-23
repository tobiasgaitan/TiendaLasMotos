# Propuesta de gates de seguridad en CI — WEB-SEC-AUDIT-INTEGRAL-001

**Estado actual verificado** (`origin/beta` @ `410b52c`): `.github/workflows/deploy-beta.yml` y
`deploy-prod.yml` ejecutan WEB-042 guard, `npm ci`, `test:ci`, build y deploy. **No hay**
Semgrep, Trivy, gitleaks ni `test:rules`. Este documento **solo propone**; no modifica workflows.

## 1. Gates propuestos

| Gate | Herramienta | Alcance | Umbral de bloqueo | Salida |
| --- | --- | --- | --- | --- |
| G-SAST | Semgrep OSS + `.semgrep/nextjs-firebase.yml` | `src/`, `functions/src/`, `scripts/` | Hallazgos `ERROR` (reglas custom) | JSON/SARIF artefacto |
| G-SCA | Trivy `fs` | `package-lock.json`, `functions/package-lock.json` | HIGH/CRITICAL con fix disponible; sin fix → reporte | SARIF artefacto |
| G-SECRETS | gitleaks | diff del PR y árbol versionado | Cualquier secreto no allowlisted | JSON artefacto (redactado) |
| G-RULES | `npm run test:rules` (cuando se porte) | `firestore.rules` + emulador | Cualquier test fallido | Log |

Política: **CRITICAL/HIGH bloquean deploy**; MEDIUM/LOW generan reporte y requieren revisión
del Director. Excepciones *timeboxed* (máx. 30 días) registradas en un archivo versionado
(`.security/allowlist.yml`) con justificación, OBS y fecha de expiración.

## 2. Workflow de PR propuesto (opcional, no bloqueante de deploy)

`.github/workflows/security.yml` — solo lectura, sin secretos, apto para forks:

```yaml
name: Security Gates
on:
  pull_request:
    branches: [beta, main]

permissions:
  contents: read
  security-events: write   # solo si se suben SARIF a code scanning

jobs:
  security:
    runs-on: ubuntu-latest
    steps:
      # fijar cada action a SHA completo en la adopción (precedente de pinning §34.42)
      - uses: actions/checkout@8ade135a41bc03ea155e62e844d188df1ea18608
      - uses: actions/setup-node@60edb5dd545a775178f52524783378180af0d1f8
        with:
          node-version: 22
      - run: npm ci --legacy-peer-deps

      - name: Semgrep (reglas custom)
        run: |
          semgrep scan --config .semgrep/ --error \
            --exclude node_modules --exclude .next --exclude .firebase \
            --exclude .serena --exclude .lighthouseci --exclude .planning \
            --json --output semgrep-report.json

      - name: gitleaks (diff del PR)
        run: |
          gitleaks detect --source . --redact --report-format json \
            --report-path gitleaks-report.json \
            --log-opts="origin/${{ github.base_ref }}..HEAD"

      - name: Trivy (SCA)
        run: |
          trivy fs . --scanners vuln --severity HIGH,CRITICAL \
            --ignore-unfixed --exit-code 1 \
            --format sarif --output trivy.sarif

      - uses: actions/upload-artifact@<sha-en-adopcion>
        if: always()
        with:
          name: security-reports
          path: |
            semgrep-report.json
            gitleaks-report.json
            trivy.sarif
```

## 3. Pasos a insertar en `deploy-beta.yml` / `deploy-prod.yml`

Antes de `Build` (después de `npm ci`), como *gate duro*:

```yaml
      - name: Security gate · Semgrep
        run: |
          semgrep scan --config .semgrep/ --error --severity ERROR \
            --exclude node_modules --exclude .next --exclude .firebase \
            --exclude .serena --exclude .lighthouseci --exclude .planning

      - name: Security gate · gitleaks
        run: gitleaks detect --source . --redact --no-banner

      - name: Security gate · Trivy
        run: |
          trivy fs . --scanners vuln --severity HIGH,CRITICAL \
            --ignore-unfixed --exit-code 1
```

Notas:
- No exponer secretos a PRs de forks: los gates de deploy corren en `push` a ramas protegidas, no en `pull_request_target` con checkout del PR.
- Trivy descarga la DB (~2 min la primera vez); cachear `~/.cache/trivy` con `actions/cache` (pinned a SHA).
- gitleaks necesita una config versionada propia (`.gitleaks.toml`) con allowlist de cachés y FPs justificados (`firebase_config.json`, `inv-ingesta-utils.ts:559`); **no** reutilizar la config temporal de esta auditoría.
- `test:rules` requiere Java en el runner (`actions/setup-java`, pinned) y `firebase-tools`; añadirlo solo tras portar la suite (`WEB-SEC-RULES-TESTS-PORT-001`).

## 4. Plan de adopción por fases

| Fase | Duración | Qué se activa | Efecto |
| --- | --- | --- | --- |
| 0. Observación | 1-2 semanas | Workflow PR no bloqueante + artefactos | Medir volumen real (hoy: 41 Semgrep, 190 Trivy HIGH/CRITICAL, 2 gitleaks FP). |
| 1. Baseline | siguiente | Allowlist timeboxed de hallazgos existentes (`trivyignore`/`allowlist.yml` con OBS) | Solo bloquean hallazgos **nuevos**. |
| 2. Bloqueo | tras limpiar la allowlist | CRITICAL/HIGH bloquean deploy | Regresión cero. |
| 3. Hardening | continuo | `test:rules`, DAST programado (ZAP), SCA de imágenes Cloud Run | Cobertura integral. |

Sin la fase 0-1, activar el bloqueo hoy pararía todos los deploys (190 HIGH/CRITICAL preexistentes).

## 5. Costos y mantenimiento

- Tiempo añadido por pipeline: Semgrep ~30 s, gitleaks ~5 s, Trivy ~30 s (con caché), `test:rules` ~1 min.
- Responsable de allowlist: Director (aprobación) + Builder (mantenimiento). Revisión mensual.
- Los reportes se retienen como artefactos (90 días) y los hallazgos aceptados se registran en OBS del PSD.

## 6. Tickets de seguimiento propuestos

- `WEB-SEC-CI-SECURITY-GATES-001` (implementación de este documento).
- `WEB-SEC-RULES-TESTS-PORT-001` (suite de reglas + gate).
- `WEB-SEC-ZAP-DAST-001` (DAST programado).
- `WEB-SEC-TRIVY-BASELINE-001` (allowlist inicial de SCA).
