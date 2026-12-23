# WEB-SEC-UNZIPPER-EXCELJS-CONTRACT-001
**Estado:** PENDIENTE
**Prioridad:** LOW
**Origen:** WEB-SEC-DEPENDENCIES-UPGRADE-001 (O3)
**Causa raíz:** unzipper 0.12.5 está fuera del rango declarado por ExcelJS (^0.10.11), pero smoke real write/read xlsx pasa.
**Alcance:** Verificar contrato de dependencia entre ExcelJS y unzipper, y decidir si aceptar el residual o forzar versión compatible.
**Restricciones:** No modificar package.json en este ticket.
