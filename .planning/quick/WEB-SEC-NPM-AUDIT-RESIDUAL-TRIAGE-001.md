# WEB-SEC-NPM-AUDIT-RESIDUAL-TRIAGE-001
**Estado:** PENDIENTE
**Prioridad:** LOW
**Origen:** WEB-SEC-DEPENDENCIES-UPGRADE-001 (O3)
**Causa raíz:** Catálogos npm audit y Trivy son distintos; npm audit reporta advisories que exigen majors fuera de alcance (Firebase 13, cheerio/parse5, zod 4).
**Alcance:** Documentar divergencia entre npm audit y Trivy, y definir cuál es el oráculo canónico para SCA.
**Restricciones:** No modificar package.json en este ticket.
