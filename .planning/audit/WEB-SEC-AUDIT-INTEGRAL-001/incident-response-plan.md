# Incident Response Plan (IRP) — tiendalasmotos

**Versión:** 1.0 (borrador de auditoría) · **Ticket:** WEB-SEC-AUDIT-INTEGRAL-001 · QWEN-WEB-20261222-SEC-003
**Alcance:** aplicaciones web (beta y producción), Firebase/GCP, CI/CD y secretos del proyecto.
**Nota de escala:** equipo reducido; una misma persona puede cubrir varios roles. El Director decide toda acción destructiva o de notificación externa.

## 1. Roles

| Rol | Responsabilidad | Titular |
| --- | --- | --- |
| **Comandante de incidente** | Decide severidad, autoriza contención destructiva, notifica al exterior | Director (Tobias) |
| **Evaluador / contención técnica** | Triage, análisis, evidencia, propone remediación | Auditor (QWEN) |
| **Ejecutor** | Aplica parches, rotaciones, rollbacks, revoca accesos | Builder (OPENCODE) |
| **Revisor / postmortem** | Verifica recuperación, valida evidencias, redacta postmortem | Reviewer |

Canales: chat privado del proyecto + Issues privados. Nunca detalles del incidente en canales públicos ni en commits con mensajes explotables (usar mensaje genérico y referencia interna).

## 2. Severidad y tiempos de notificación

| Severidad | Criterio | Notificación interna | Acciones externas |
| --- | --- | --- | --- |
| **CRÍTICO** | Acceso o modificación no autorizada de datos financieros/PII, secreto de producción expuesto, toma de cuenta admin, sitio comprometido | **< 1 h** | Evaluar notificación a SIC y a titulares; SFC si aplica |
| **ALTO** | Bypass de autorización explotable, secreto de beta expuesto, regla de Firestore abierta, CVE crítica en runtime servidor | **< 4 h** | Evaluar notificación |
| **MEDIO** | Escritura de cliente sin auditoría, lectura amplia de PII, CVE alta no explotada | **< 24 h** | Registro interno |
| **BAJO** | Defecto de configuración sin exposición, hallazgo informativo | **< 72 h** | Registro interno |

Regla de oro: ante duda de compromiso de datos personales, tratar como ALTO mínimo.

## 3. Clasificación inicial (triage)

1. Confirmar el hecho con evidencia mínima (no alterar la escena).
2. Identificar activos afectados: Auth, Firestore, Storage, hosting, CI, secretos.
3. Asignar severidad y comandante.
4. Abrir registro del incidente (fecha, detector, evidencias, acciones, decisiones).

## 4. Contención

**Inmediatas (reversibles):**
- Revocar sesiones: Firebase Admin `revokeRefreshTokens(uid)` y/o eliminar cookie `__session` en el cliente afectado.
- Desactivar cuenta: `sys_admin_users/{email}.active = false` o deshabilitar el usuario en Firebase Auth.
- Bloquear origen si hay patrón claro (regla temporal de Firestore/Hosting o filtro en el proxy/WAF si existiera).
- Rotar secretos expuestos en GitHub Actions (Settings → Secrets): `FIREBASE_SERVICE_ACCOUNT_KEY`, `NEXT_PUBLIC_*` comprometidos, `CRON_SECRET_TOKEN`, `ADMIN_API_KEY`, bot key, OpenRouter key.
- Revocar/rotar claves de service account GCP en IAM (crear nueva, deshabilitar la vieja, eliminar tras validación).
- Rollback de deploy: `git revert <merge>` en rama propia → PR a beta → merge normal → dejar que CI despliegue **solo** el target correspondiente (`hosting:beta` o el workflow de `main`). **Nunca** `git push --force` ni `firebase deploy --only hosting` (despliega ambos targets).

**De reglas Firestore:** si el incidente es una regla abierta, preparar parche en rama, validar con emulador, y desplegar `firebase deploy --only firestore:rules` **solo con GO explícito del Director** (deploy project-wide).

## 5. Erradicación

- Identificar la causa raíz (código, regla, secreto, credencial, dependencia, cadena de suministro).
- Aplicar el parche en rama aislada + tests (incluyendo `test:rules` cuando exista en la base).
- Actualizar dependencias comprometidas; nunca `npm audit fix --force`.
- Invalidar credenciales derivadas (tokens, cookies, API keys).

## 6. Recuperación

- Verificar integridad de Firestore: comparar contra backups/PITR; revisar `historial_auditoria` y ledgers append-only (solo lectura; **prohibido** purgar o borrar asientos).
- Restaurar datos solo desde backup autorizado, con registro de lo restaurado y validación posterior.
- Desplegar el fix a beta, ejecutar UAT de humo (login asesor/admin, guardado de parámetros financieros, catálogo, prospectos) y solo entonces promover a main con autorización.
- Confirmar métricas/logs durante 24-72 h.

## 7. Notificación externa (evaluación, no automática)

- **SIC** (protección de datos): si hay compromiso de datos personales, notificar conforme a la Ley 1581/2012 y el Decreto 1377/2013 (contenido: hechos, datos afectados, medida tomada, plan de acción). El Director decide con counsel.
- **Titulares afectados**: comunicación clara de qué ocurrió y qué hacer.
- **SFC**: solo si la actividad financiera está supervisada.
- **Autoridades penales**: si hay delito (acceso abusivo, fraude).
- Sin promesas automáticas: toda notificación externa requiere decisión del Director.

## 8. Evidencia y cadena de custodia

Preservar antes de remediar: logs de Cloud Logging (auth, Firestore, Cloud Run), logs de GitHub Actions, export del estado de reglas y commits, hashes SHA-256 de artefactos. Guardar copia inmutable fuera del repo afectado. No incluir secretos en claro en informes.

## 9. Postmortem (≤ 5 días hábiles)

Formato: resumen, línea de tiempo, impacto (datos/usuarios/servicio), causa raíz, detección, respuesta, qué funcionó/falló, acciones con dueño y fecha. Actualizar controles, reglas, tests y PSD (addendum).

## 10. Restricciones permanentes del proyecto

Prohibido durante un incidente: `git push --force`, `firebase deploy --only hosting`, `npm audit fix --force`, purgas/backfills del ledger, borrar asientos de auditoría, modificar God Nodes sin ticket, deshabilitar reglas "temporalmente" en producción.
