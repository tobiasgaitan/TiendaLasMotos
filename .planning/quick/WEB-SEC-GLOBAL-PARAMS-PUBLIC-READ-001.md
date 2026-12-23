# WEB-SEC-GLOBAL-PARAMS-PUBLIC-READ-001
**Estado:** PENDIENTE
**Prioridad:** MEDIUM
**Origen:** Residual de WEB-SEC-PRESUPUESTO-500-HOTFIX-001
**Causa raíz:** Las lecturas de global_params desde cliente público (/buscador, SmartQuotaSlider, QuoteGenerator) siguen denegadas con fallback a defaults tras el endurecimiento de reglas.
**Alcance:** Evaluar si global_params debe ser público (lectura anónima) o si los componentes deben manejar el fallback gracefully.
**Restricciones:** NAMING LOCK intacto, God Nodes blindados.
