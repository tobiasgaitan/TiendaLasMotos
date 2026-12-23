# WEB-SEC-FIREBASE-GRPC-1-9-RESIDUAL-001
**Estado:** PENDIENTE
**Prioridad:** MEDIUM
**Origen:** WEB-SEC-DEPENDENCIES-UPGRADE-001 (O3)
**Causa raíz:** @grpc/grpc-js 1.9.16 tiene CVE-2026-101916 HIGH sin fix en línea 1.9 (fix 1.13.6/1.14.5). Consumidor @firebase/firestore ~1.9.
**Alcance:** Evaluar si actualizar @grpc/grpc-js a 1.14.7 rompe @firebase/firestore 1.9, o si se acepta el residual hasta major de Firebase.
**Restricciones:** No modificar package.json en este ticket.
