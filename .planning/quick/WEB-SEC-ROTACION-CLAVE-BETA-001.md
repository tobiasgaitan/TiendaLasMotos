# WEB-SEC-ROTACION-CLAVE-BETA-001
**Estado:** BLOQUEADO (P2)
**Prioridad:** P2
**Origen:** WEB-SEC-FIREBASE-HARDENING-001 (Fase 5)
**Causa raíz:** Falta separación de secretos beta/prod. La clave compartida beta/prod (valor omitido aquí por política de secretos; ver .planning/quick/WEB-SEC-FIREBASE-HARDENING-001/ROTATION.md) es la misma en ambos entornos.
**Alcance:** Separar secretos beta/prod en GCP Secret Manager, luego rotar clave beta.
**Restricciones:** Requiere acceso GCP y autorización del Director.
