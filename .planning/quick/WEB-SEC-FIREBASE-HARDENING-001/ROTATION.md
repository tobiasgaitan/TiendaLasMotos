# ROTATION.md — Rotación de `NEXT_PUBLIC_BOT_API_KEY` (beta)

**Ticket:** WEB-SEC-FIREBASE-HARDENING-001
**Certificación:** QWEN-WEB-20261222-SEC-001
**Fase:** 5 (P2, operador) — **BLOQUEADA / PENDIENTE**
**Fecha:** 2026-12-21
**Responsable:** Director (Tobias) / operador con acceso GCP

## Estado

No se ejecutó rotación. La fase está bloqueada por la precondición del ticket:
**sin separación física de secretos beta/prod no se puede rotar la clave beta sin
romper producción.**

## Evidencia física de bloqueo (sin valores secretos)

| Comprobación | Resultado |
| --- | --- |
| `.env.local` vs `.env.production` para `NEXT_PUBLIC_BOT_API_KEY` | Hash SHA-256 idéntico → misma clave |
| `.env.local` vs `.env.production` para `NEXT_PUBLIC_API_URL` | Hash SHA-256 idéntico → mismo backend (beta) |
| `gh secret list` (repo-level) | Un único secreto `NEXT_PUBLIC_BOT_API_KEY` |
| GitHub environment `beta` | Tiene `NEXT_PUBLIC_BOT_API_KEY` y `NEXT_PUBLIC_API_URL` propios, pero `deploy-beta.yml` no declara `environment: beta` (no los consume) |
| Cloud Run `bot-tiendalasmotos-beta` / `bot-tiendalasmotos` | No definen `NEXT_PUBLIC_BOT_API_KEY`; `ADMIN_API_KEY` es idéntico en ambos servicios |
| `gcloud secrets list --project tiendalasmotos` | Sin secreto dedicado a `NEXT_PUBLIC_BOT_API_KEY` |

Conclusión: **no existe hoy una clave de producción separada**. Rotar la clave
actual afectaría a la vez beta y producción.

## Precondiciones para desbloquear (en orden)

1. Crear un secreto beta-only (p. ej. `NEXT_PUBLIC_BOT_API_KEY_BETA` en el
   environment `beta`) y un secreto prod-only distinto.
2. Declarar `environment: beta` en `deploy-beta.yml` para que consuma los
   secretos del environment (o mapear el secreto beta con nombre distinto).
3. Confirmar que producción consume un secreto distinto.
4. Localizar el consumidor real de la clave (Cloud Run/bot o solo build-time).
   Si Cloud Run no la consume, documentarlo y no afirmar rotación en ese recurso.
5. Rotar solo beta, actualizar el consumidor beta, invalidar la clave antigua
   cuando producción ya no dependa de ella.
6. Verificar salud del bot beta, flujo de campaña/leads y que producción sigue
   operativa.

## Verificación posterior (cuando se desbloquee)

- [ ] `gh secret list` muestra secretos separados beta/prod
- [ ] Cloud Run beta usa la clave nueva y producción la suya
- [ ] Bot beta responde / campaña y leads funcionan
- [ ] `curl -I https://tiendalasmotos.com` responde 200
- [ ] Evidencia registrada aquí con fecha, responsable e IDs de revisión (cero valores secretos)

## Nota de seguridad

`NEXT_PUBLIC_*` viaja al bundle del navegador: la rotación **invalida** la clave
filtrada, no la vuelve secreta. La clave histórica en `.env.production`
(eliminada del índice en este ticket) debe considerarse comprometida hasta que
se complete la rotación.
