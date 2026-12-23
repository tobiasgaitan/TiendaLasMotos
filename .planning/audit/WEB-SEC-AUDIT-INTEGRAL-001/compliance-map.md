# Mapa de compliance regulatorio colombiano — WEB-SEC-AUDIT-INTEGRAL-001

> **Insumo técnico, no asesoría legal.** La aplicabilidad final la valida un abogado.
> Base auditada: `origin/beta` @ `410b52c` (v8.9.25) · 2026-12-22.

## 1. Inventario de datos personales

| Colección / fuente | Datos | Categoría | Base legal probable |
| --- | --- | --- | --- |
| `prospectos`, `leads` | nombre, celular, ciudad, ingresos mensuales, monto de crédito, moto de interés, `habeas_data`, `reportado_datacredito` | PII + datos financieros | Autorización del titular (Ley 1581/2012; Ley 1266/2008 para lo crediticio) |
| `clientes_credito`, `creditos`, `pagos_y_multas`, `pagos_inversores`, `remisiones_dinero`, `historial_auditoria` | identidad, obligaciones, pagos, multas | Datos financieros/crediticios | Ley 1266/2008 (Habeas Data financiero) + 1581/2012 |
| `documentos`, `auditoria_documentos` (Storage privado) | documentos de identidad | Datos sensibles/identificativos | Autorización + medidas de seguridad reforzadas |
| `sys_admin_users`, `sys_permissions_matrix` | email, rol, estado | Datos de empleados/colaboradores | Relación laboral/contractual |
| `usuarios`, `imported_tables` | PII operativa | PII | Según origen |
| `financial_config/**` | parámetros de negocio | No personal | N/A |

Transferencias a terceros: Google (Firebase/GCP, hosting y datos), OpenRouter (imágenes de repuestos para visión; sin documentos de identidad verificados), Auteco (consulta de motos).

## 2. Mapeo normativo

### Ley 1266/2008 (Habeas Data financiero/crediticio)
Aplica a datos personales financieros, crediticios y comerciales. Deberes clave: autorización previa, finalidad, circulación restringida a usuarios autorizados, calidad/actualización de la información, preservación de la seguridad, atención de consultas/reclamos del titular (HABEAS DATA), caducidad de la información negativa, e informe a la fuente si hay error.

### Ley 1581/2012 + Decreto 1377/2013 + Ley 2157/2021
Principios de finalidad, libertad, veracidad, transparencia, acceso y circulación restringida, seguridad y confidencialidad; derechos ARCO (conocer, actualizar, rectificar, suprimir, revocar); deber de notificar incidentes a la SIC; registro nacional de bases (RNBD); transferencias internacionales con autorización o cláusulas contractuales; medidas de seguridad proporcionales.

### Circular Básica Jurídica SFC (Parte I, Parte 9)
Aplica **si** la actividad de financiación de motos encuadra como operación supervisada (crédito/leasing/factoring). Implica: gestión de riesgo operativo, seguridad de la información, protección al consumidor financiero (SARC), reportes a centrales de riesgo y continuidad del negocio. **Aplicabilidad condicionada**: requiere validación con counsel y, si aplica, registro ante la SFC.

## 3. Hallazgo → deber regulatorio → evidencia → recomendación

| # | Hallazgo (auditoría) | Deber regulatorio | Evidencia | Recomendación |
| --- | --- | --- | --- | --- |
| C1 | Cualquier usuario autenticado lee créditos, pagos y clientes | Ley 1266: circulación restringida · Ley 1581: acceso y circulación restringida | `firestore.rules:117-122` (`allow read: if request.auth != null`) | Scoping de lecturas por rol/scope (`WEB-SEC-RULES-READ-SCOPING-001`) |
| C2 | Cualquier autenticado escribe `general_info`/`sedes` y catálogo | Ley 1581: seguridad y confidencialidad · veracidad | `rules:48,84-85` | Precedencia (`WEB-SEC-CONFIG-PRECEDENCE-001`) + migrar catálogo a Admin SDK |
| C3 | PII de usuarios y prospectos legible por cualquier autenticado | Ley 1581: circulación restringida | `rules:70-71,80,83` | Scoping por rol + auditoría de accesos |
| C4 | Acciones Admin SDK sin verificación de identidad ni auditoría | Ley 1581: medidas de seguridad y responsabilidad demostrada | `saveProduct`, `updateProspectAction`, `bulkImportProspectsAction`, `normalizeInventory` | Guard + `appendAuditoria` (`WEB-SEC-SERVER-ACTION-GUARDS-001`) |
| C5 | Secreto histórico `CRON_SECRET_TOKEN` en git + clave beta/prod compartida | Ley 1581: seguridad; notificación de incidentes si hubo compromiso | Histórico commit `c6e9c51b`; `OBS-WEB-SEC-ENV-PROD-SHARED-BOT-KEY-001` | Rotar secreto y separar entornos; evaluar notificación a SIC si se confirma compromiso |
| C6 | Consentimiento: el formulario lo captura, pero la importación masiva y herramientas admin fijan `habeas_data=true` sin evidencia del titular | Ley 1581: autorización previa, expresa e informada | `BulkImportModal.tsx`, `QuoteGenerator.tsx`, `actions.ts:565-566` | Registrar origen/fecha del consentimiento; no asumir consentimiento en importaciones |
| C7 | Sin canal ARCO visible en la app (solo página de política) | Ley 1581: derechos ARCO; Ley 1266: consultas/reclamos | `src/app/politica-de-privacidad` | Canal de solicitudes + procedimiento y plazos (15 días hábiles) |
| C8 | Sin política de retención/borrado en Firestore | Ley 1266: caducidad · Ley 1581: finalidad | Sin TTL ni jobs de purga | Definir retención por colección y borrado seguro (sin tocar ledger append-only) |
| C9 | Datos en Google (US) y OpenRouter sin cláusulas documentadas | Ley 1581: transferencia internacional | Arquitectura Firebase | Cláusulas contractuales con encargados + registro en RNBD |
| C10 | Sin DAST ni tests de reglas en CI | Ley 1581: seguridad; Ley 1266: preservación de seguridad | ZAP pendiente; suite ausente en beta | Gates CI (`ci-security-gates.md`) |
| C11 | `reportado_datacredito` almacenado en prospectos | Ley 1266: datos negativos, autorización y caducidad | `types/index.ts`, `actions.ts` | Verificar autorización, temporalidad y fuente de reporte |
| C12 | Sin plan de respuesta a incidentes | Ley 1581: notificación a SIC; SFC (continuidad) | `incident-response-plan.md` creado en esta auditoría | Aprobarlo y probarlo |

## 4. Priorización

1. **C1, C3** (exposición de datos financieros/PII) y **C5** (secreto histórico): riesgo regulatorio y reputacional inmediato.
2. **C4, C2** (integridad/autorización de escrituras).
3. **C6, C7, C8, C9** (consentimiento, ARCO, retención, transferencias) requieren decisión legal/operativa.
4. **C10, C12** son controles de sostenibilidad.

## 5. Tickets propuestos

`WEB-SEC-RULES-READ-SCOPING-001`, `WEB-SEC-SERVER-ACTION-GUARDS-001`,
`WEB-SEC-ROTATE-CRON-SECRET-001`, `WEB-PRIVACY-CONSENT-EVIDENCE-001`,
`WEB-PRIVACY-ARCO-CHANNEL-001`, `WEB-PRIVACY-RETENTION-001`,
`WEB-PRIVACY-TRANSFER-CLAUSES-001`, `WEB-SEC-RULES-TESTS-PORT-001`.
