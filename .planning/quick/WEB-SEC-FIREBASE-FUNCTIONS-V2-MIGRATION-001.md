# WEB-SEC-FIREBASE-FUNCTIONS-V2-MIGRATION-001
**Estado:** PENDIENTE
**Prioridad:** HIGH
**Origen:** WEB-SEC-DEPENDENCIES-UPGRADE-001 (C2)
**Causa raíz:** firebase-functions 4.9.0 → 7.4.1 requiere cambios en functions/src/** (TS2339 'runWith'), excluido del ticket de dependencias.
**Alcance:** Migrar functions/src/** a firebase-functions 7.x, actualizando API de triggers (runWith, pubsub.schedule, https.onRequest, defineString/defineSecret).
**Restricciones:** functions/src/** es código de Cloud Functions, requiere UAT exhaustivo.
