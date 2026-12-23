# WEB-SEC-CHEERIO-PARSE5-MAJOR-001
**Estado:** PENDIENTE
**Prioridad:** LOW
**Origen:** WEB-SEC-DEPENDENCIES-UPGRADE-001 (O3)
**Causa raíz:** parse5 7.3.0 tiene CVE-2026-133245 HIGH; fix solo en major 8.1.1. Dependencia transitiva de cheerio 1.2.0 en functions.
**Alcance:** Evaluar si actualizar cheerio a versión que use parse5 8.x rompe functions/src/**, o si se acepta el residual.
**Restricciones:** No tocar functions/src/** en este ticket.
