# WEB-SEC-FIREBASE-TOOLS-16-BREAKING-REVIEW-001
**Estado:** PENDIENTE
**Prioridad:** LOW
**Origen:** WEB-SEC-DEPENDENCIES-UPGRADE-001 (O3)
**Causa raíz:** firebase-tools 15.1.0 → 16.0.1 tiene breaking changes (Node 20 eliminado, Java 25 para emuladores, retirada de claves top-level en firebase.json).
**Alcance:** Revisar breaking changes de firebase-tools 16 y verificar compatibilidad con workflows CI y firebase.json actual.
**Restricciones:** No modificar workflows CI en este ticket.
