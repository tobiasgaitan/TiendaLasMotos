/**
 * Contrato de transporte entre las Server Actions del informe y la página.
 * Tipos puros: la página los importa sin arrastrar código de servidor.
 */

import type {
    DimensionDashboard,
    DimensionInforme,
    GrupoDashboard,
    GrupoInforme,
    MedidaDashboard,
    MedidaInforme,
    MetaDashboard,
    MetaInforme,
} from './motor';

export interface PresupuestoLecturas {
    /** Consultas Firestore ejecutadas. */
    consultas: number;
    creditos: number;
    pagos: number;
    clientes: number;
    /** Dashboard 052: documentos leídos de otras fuentes del módulo. */
    giros?: number;
    remisiones?: number;
}

export type InformeActionResult =
    | {
          success: true;
          dimensiones: DimensionInforme[];
          medidas: MedidaInforme[];
          grupos: GrupoInforme[];
          totales: Record<string, number>;
          meta: MetaInforme;
          presupuesto: PresupuestoLecturas;
      }
    | { success: false; message: string };

export type DetalleCsvResult =
    | {
          success: true;
          nombreArchivo: string;
          contenido: string;
          presupuesto: PresupuestoLecturas;
      }
    | { success: false; message: string };

// ==========================================
// Dashboard 052
// ==========================================

/** Fila de detalle ya enmascarada en el servidor (PII nunca sale cruda). */
export interface FilaDetalleDashboardSalida {
    creditoId: string;
    numeroCredito: string;
    placa: string;
    clienteEnmascarado: string;
    modalidad: string;
    valorCuota: number;
    fechaEntrega: string;
    ultimaTransaccion: string;
    saldo: number;
}

export interface SeccionDetalleSalida {
    valores: Record<string, string>;
    filas: FilaDetalleDashboardSalida[];
    subtotales: { valor_cuota: number; saldo: number; filas: number };
}

export interface TotalesDetalle {
    valor_cuota: number;
    saldo: number;
    filas: number;
}

export type DashboardActionResult =
    | {
          success: true;
          dimensiones: DimensionDashboard[];
          medidas: MedidaDashboard[];
          grupos: GrupoDashboard[];
          totales: Record<string, number>;
          meta: MetaDashboard;
          presupuesto: PresupuestoLecturas;
          detalle: SeccionDetalleSalida[];
          totalGeneralDetalle: TotalesDetalle;
      }
    | { success: false; message: string };

export type XlsxResult =
    | {
          success: true;
          nombreArchivo: string;
          contenidoBase64: string;
          presupuesto: PresupuestoLecturas;
      }
    | { success: false; message: string };

/** Entrada pura del generador XLSX (sin PII cruda ni acceso a datos). */
export interface DashboardXlsxInput {
    rango: { desde: string; hasta: string };
    filtros: string[];
    dimensiones: DimensionDashboard[];
    medidas: MedidaDashboard[];
    grupos: GrupoDashboard[];
    totales: Record<string, number>;
    detalle: SeccionDetalleSalida[];
    totalGeneralDetalle: TotalesDetalle;
    generadoEn: string;
}
