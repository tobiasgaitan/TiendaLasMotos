/**
 * Contrato de transporte entre las Server Actions del informe y la página.
 * Tipos puros: la página los importa sin arrastrar código de servidor.
 */

import type {
    DimensionInforme,
    GrupoInforme,
    MedidaInforme,
    MetaInforme,
} from './motor';

export interface PresupuestoLecturas {
    /** Consultas Firestore ejecutadas. */
    consultas: number;
    creditos: number;
    pagos: number;
    clientes: number;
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
