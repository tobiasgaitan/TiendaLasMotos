# WEB-SEC-CONFIG-PRECEDENCE-001
**Estado:** PENDIENTE
**Prioridad:** HIGH
**Origen:** OBS-WEB-SEC-CONFIG-GENERAL-INFO-WRITE-AUTH-001 (WEB-SEC-FIREBASE-HARDENING-001)
**Causa raíz:** Las reglas específicas de configuracion/general_info y configuracion/general/sedes/** preceden a la regla endurecida configuracion/{document=**}, permitiendo escritura a cualquier usuario autenticado (incluido admin inactivo).
**Alcance:** Modificar firestore.rules para que configuracion/general_info y configuracion/general/sedes/** requieran esAdminActivo() en escritura.
**Restricciones:** NAMING LOCK intacto, God Nodes blindados, deploy solo a beta primero.
