'use server';

/**
 * Capa de lectura server-side del informe de créditos (WEB-CREDITOS-INFORMES-001).
 *
 * - Autoriza con idToken verificado (requireActor) + rol/matriz canónicos.
 * - Aplica alcance por rol (email_usuario / email_inversor) en el servidor.
 * - Solo LEE: cero escrituras y cero asientos de auditoría.
 * - Pagos por lotes de 30 IDs (`in`) y corte por fecha_registro.
 * - Devuelve agregados y CSV; nunca documentos crudos ni PII sin enmascarar.
 *
 * Presupuesto de lecturas:
 *   R = 1 (sys_admin_users) + 1 (sys_permissions_matrix si existe doc)
 *       + C (créditos del alcance) + P (pagos con fecha_registro < fin de corte).
 *   El export de detalle suma K <= 500 documentos de clientes.
 */

import { z } from 'zod';
import { getDb } from '@/lib/firebase-admin';
import { requireActor, validarActor } from '@/lib/actions/actor';
import { cargarPermisosRol, resolverRolActor } from '@/lib/auth/require-permiso';
import type { CreditoCondiciones, CreditoVehiculo } from '@/types/creditos';
import {
    DIMENSIONES_DASHBOARD,
    DIMENSIONES_INFORME,
    MAX_DIMENSIONES_DASHBOARD,
    MEDIDAS_DASHBOARD,
    MEDIDAS_INFORME,
    ErrorInforme,
    construirDashboard,
    construirDetalle,
    construirInforme,
    validarConsultaDashboard,
    type ConsultaDashboard,
    type ConsultaInforme,
    type CreditoInforme,
    type GiroInforme,
    type GrupoDashboard,
    type MedidaDashboard,
    type PagoInforme,
    type RemisionInforme,
} from './motor';
import {
    campoScopeDe,
    creditoEnAlcance,
    medidasNoPermitidas,
    resolverAlcance,
    type AlcanceInforme,
} from './alcance';
import { finExclusivoDiaCOT, inicioDiaCOT } from './fechas';
import {
    construirCsvDetalle,
    enmascararCliente,
    formatearFechaCO,
    type ClientePiiInforme,
} from './csv';
import type {
    DashboardActionResult,
    DetalleCsvResult,
    InformeActionResult,
    PresupuestoLecturas,
    SeccionDetalleSalida,
    XlsxResult,
} from './contrato';

// ==========================================
// 1. Validación de entrada
// ==========================================

const diaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const diaOpcional = z
    .union([diaSchema, z.literal('')])
    .optional()
    .transform((v) => (v ? v : undefined));

const consultaSchema = z.object({
    fecha_inicio_desde: diaOpcional,
    fecha_inicio_hasta: diaOpcional,
    fecha_corte: diaSchema,
    dimensiones: z.array(z.enum(DIMENSIONES_INFORME)).min(1).max(2),
    medidas: z.array(z.enum(MEDIDAS_INFORME)).min(1),
});

function mensajeError(error: unknown): string {
    if (error instanceof ErrorInforme) return error.message;
    return 'No se pudo generar el informe. Verifica tu sesión e inténtalo de nuevo.';
}

// ==========================================
// 2. Normalización de documentos
// ==========================================

function aFecha(valor: unknown): Date | null {
    if (valor === null || valor === undefined || valor === '') return null;
    if (valor instanceof Date) {
        return Number.isNaN(valor.getTime()) ? null : valor;
    }
    if (typeof valor === 'object') {
        const conToDate = valor as { toDate?: () => Date };
        if (typeof conToDate.toDate === 'function') {
            try {
                const fecha = conToDate.toDate();
                return Number.isNaN(fecha.getTime()) ? null : fecha;
            } catch {
                return null;
            }
        }
    }
    if (typeof valor === 'string' || typeof valor === 'number') {
        const fecha = new Date(valor);
        return Number.isNaN(fecha.getTime()) ? null : fecha;
    }
    return null;
}

function texto(valor: unknown): string | undefined {
    return typeof valor === 'string' && valor.trim() ? valor.trim() : undefined;
}

function leerCondiciones(data: Record<string, unknown>, id: string): CreditoCondiciones {
    const raw = data.condiciones;
    if (!raw || typeof raw !== 'object') {
        throw new ErrorInforme(`El crédito ${id} no tiene condiciones registradas.`);
    }
    const c = raw as Record<string, unknown>;
    const modalidad = c.modalidad_credito;
    if (modalidad !== 'renting' && modalidad !== 'credito' && modalidad !== 'contado') {
        throw new ErrorInforme(`El crédito ${id} tiene una modalidad inválida.`);
    }
    const valorCuota = c.valor_cuota;
    const porcentaje = c.porcentaje_comision;
    if (typeof valorCuota !== 'number' || !Number.isFinite(valorCuota)) {
        throw new ErrorInforme(`El crédito ${id} tiene valor_cuota inválido.`);
    }
    if (typeof porcentaje !== 'number' || !Number.isFinite(porcentaje)) {
        throw new ErrorInforme(`El crédito ${id} tiene porcentaje_comision inválido.`);
    }
    if (typeof c.excluir_domingos !== 'boolean') {
        throw new ErrorInforme(`El crédito ${id} tiene excluir_domingos inválido.`);
    }
    return {
        porcentaje_comision: porcentaje,
        valor_cuota: valorCuota,
        excluir_domingos: c.excluir_domingos,
        modalidad_credito: modalidad,
    };
}

function leerVehiculo(data: Record<string, unknown>): CreditoVehiculo {
    const raw = (data.vehiculo ?? {}) as Record<string, unknown>;
    const vehiculo: CreditoVehiculo = {
        placa: typeof raw.placa === 'string' ? raw.placa : '',
    };
    const marca = texto(raw.marca);
    const modelo = texto(raw.modelo);
    const color = texto(raw.color);
    const chasis = texto(raw.chasis);
    const numeracion = texto(raw.numeracion_motor);
    if (marca) vehiculo.marca = marca;
    if (modelo) vehiculo.modelo = modelo;
    if (color) vehiculo.color = color;
    if (chasis) vehiculo.chasis = chasis;
    if (numeracion) vehiculo.numeracion_motor = numeracion;
    if (typeof raw.anio === 'number' && Number.isFinite(raw.anio)) vehiculo.anio = raw.anio;
    return vehiculo;
}

function leerAsignaciones(data: Record<string, unknown>): {
    email_usuario?: string;
    email_inversor?: string;
} {
    const raw = (data.asignaciones ?? {}) as Record<string, unknown>;
    return {
        email_usuario: texto(raw.email_usuario),
        email_inversor: texto(raw.email_inversor),
    };
}

// ==========================================
// 3. Lecturas
// ==========================================

function lotes<T>(items: T[], tamaño: number): T[][] {
    const salida: T[][] = [];
    for (let i = 0; i < items.length; i += tamaño) salida.push(items.slice(i, i + tamaño));
    return salida;
}

interface LecturaCreditos {
    creditos: CreditoInforme[];
    presupuesto: PresupuestoLecturas;
}

async function leerCreditosConPagos(
    alcance: AlcanceInforme,
    fechaCorte: string
): Promise<LecturaCreditos> {
    const db = getDb();
    const coleccion = db.collection('creditos');

    const snap =
        alcance.tipo === 'global'
            ? await coleccion.where('activo', '==', true).get()
            : await coleccion
                  .where(
                      alcance.campo === 'email_usuario'
                          ? 'asignaciones.email_usuario'
                          : 'asignaciones.email_inversor',
                      '==',
                      alcance.email
                  )
                  .get();

    const docs = snap.docs
        .map((d: { id: string; data: () => Record<string, unknown> }) => ({
            id: d.id,
            data: d.data(),
        }))
        .filter((d: { data: Record<string, unknown> }) => d.data.activo === true)
        .filter(
            (d: { data: Record<string, unknown> }) =>
                alcance.tipo === 'global' ||
                creditoEnAlcance(alcance, leerAsignaciones(d.data))
        );

    const finCorte = finExclusivoDiaCOT(fechaCorte);
    const pagosPorCredito = new Map<string, PagoInforme[]>();
    let pagosLeidos = 0;
    let consultasPagos = 0;

    for (const lote of lotes(
        docs.map((d: { id: string }) => d.id),
        30
    )) {
        consultasPagos += 1;
        const pagosSnap = await db
            .collection('pagos_y_multas')
            .where('id_credito', 'in', lote)
            .where('fecha_registro', '<', finCorte)
            .get();
        for (const doc of pagosSnap.docs) {
            pagosLeidos += 1;
            const p = doc.data() as Record<string, unknown>;
            const fecha = aFecha(p.fecha_registro);
            if (!fecha) {
                throw new ErrorInforme(`El pago ${doc.id} no tiene fecha_registro válida.`);
            }
            const valor = p.valor_pagado_cliente;
            const comision = p.valor_comision;
            const neto = p.valor_neto_empresa;
            if (
                typeof valor !== 'number' ||
                !Number.isFinite(valor) ||
                typeof comision !== 'number' ||
                !Number.isFinite(comision) ||
                typeof neto !== 'number' ||
                !Number.isFinite(neto)
            ) {
                throw new ErrorInforme(`El pago ${doc.id} tiene valores financieros inválidos.`);
            }
            const idCredito = typeof p.id_credito === 'string' ? p.id_credito : '';
            if (!idCredito) continue;
            const lista = pagosPorCredito.get(idCredito) ?? [];
            lista.push({
                id: doc.id,
                id_credito: idCredito,
                tipo_transaccion:
                    typeof p.tipo_transaccion === 'string' ? p.tipo_transaccion : undefined,
                metodo_pago: typeof p.metodo_pago === 'string' ? p.metodo_pago : undefined,
                valor_pagado_cliente: valor,
                valor_comision: comision,
                valor_neto_empresa: neto,
                fecha_registro: fecha,
                activo: p.activo !== false,
            });
            pagosPorCredito.set(idCredito, lista);
        }
    }

    const creditos: CreditoInforme[] = docs.map(
        (d: { id: string; data: Record<string, unknown> }) => {
            const condiciones = leerCondiciones(d.data, d.id);
            const condicionesRaw = d.data.condiciones as Record<string, unknown>;
            const vehiculoRaw = (d.data.vehiculo ?? {}) as Record<string, unknown>;
            return {
                id: d.id,
                idCliente: typeof d.data.id_cliente === 'string' ? d.data.id_cliente : '',
                numeroCredito: texto(d.data.numero_credito),
                condiciones,
                vehiculo: leerVehiculo(d.data),
                asignaciones: leerAsignaciones(d.data),
                fechaInicioCobro: aFecha(condicionesRaw.fecha_inicio_cobro),
                fechaEntrega: aFecha(vehiculoRaw.fecha_entrega),
                pagos: pagosPorCredito.get(d.id) ?? [],
            };
        }
    );

    return {
        creditos,
        presupuesto: {
            consultas: 3 + consultasPagos,
            // 1 sys_admin_users + 1 sys_permissions_matrix + 1 créditos
            creditos: docs.length,
            pagos: pagosLeidos,
            clientes: 0,
        },
    };
}

/** Resuelve idToken + rol + matriz y aplica el alcance por rol. */
async function autorizarAlcance(actor: unknown): Promise<AlcanceInforme> {
    const actorValido = validarActor(actor);
    if (!actorValido) throw new ErrorInforme('No autorizado. Sesión inválida.');
    const me = await requireActor(actorValido.idToken);
    const email = (me.email ?? '').toLowerCase().trim();
    const { rol } = await resolverRolActor(email);
    const { permisos } = await cargarPermisosRol(rol);
    const resultado = resolverAlcance(rol, permisos, email);
    if (!resultado.ok) throw new ErrorInforme(resultado.motivo);
    return resultado.alcance;
}

// ==========================================
// 4. Server Actions
// ==========================================

export async function generarInformeCreditos(
    input: unknown,
    actor: unknown
): Promise<InformeActionResult> {
    try {
        const parsed = consultaSchema.safeParse(input);
        if (!parsed.success) {
            return { success: false, message: 'Parámetros del informe inválidos.' };
        }
        const consulta: ConsultaInforme = parsed.data;
        const alcance = await autorizarAlcance(actor);
        const { creditos, presupuesto } = await leerCreditosConPagos(
            alcance,
            consulta.fecha_corte
        );
        const resultado = construirInforme(creditos, consulta);
        return {
            success: true,
            dimensiones: consulta.dimensiones,
            medidas: consulta.medidas,
            grupos: resultado.grupos,
            totales: resultado.totales,
            meta: resultado.meta,
            presupuesto,
        };
    } catch (error) {
        console.error('[informes] generarInformeCreditos falló:', error);
        return { success: false, message: mensajeError(error) };
    }
}

async function leerClientes(
    ids: string[]
): Promise<{ clientes: Map<string, ClientePiiInforme>; leidos: number }> {
    const db = getDb();
    const clientes = new Map<string, ClientePiiInforme>();
    let leidos = 0;
    const unicos = [...new Set(ids)].filter(Boolean);
    for (const lote of lotes(unicos, 100)) {
        const refs = lote.map((id) => db.collection('clientes_credito').doc(id));
        const snaps = await db.getAll(...refs);
        for (const snap of snaps) {
            leidos += 1;
            if (!snap.exists) continue;
            const data = snap.data() as Record<string, unknown>;
            clientes.set(snap.id, {
                cedula: texto(data.cedula),
                celular: texto(data.celular),
                direccion: texto(data.direccion),
            });
        }
    }
    return { clientes, leidos };
}

export async function exportarDetalleCreditosCsv(
    input: unknown,
    actor: unknown
): Promise<DetalleCsvResult> {
    try {
        const parsed = consultaSchema.safeParse(input);
        if (!parsed.success) {
            return { success: false, message: 'Parámetros del informe inválidos.' };
        }
        const consulta: ConsultaInforme = parsed.data;
        const alcance = await autorizarAlcance(actor);
        const { creditos, presupuesto } = await leerCreditosConPagos(
            alcance,
            consulta.fecha_corte
        );
        const detalle = construirDetalle(creditos, consulta);
        const { clientes, leidos } = await leerClientes(
            detalle.map((fila) => fila.idCliente)
        );
        const contenido = construirCsvDetalle(detalle, consulta.fecha_corte, clientes);
        return {
            success: true,
            nombreArchivo: `informe-detalle-cobro-mora-${consulta.fecha_corte}.csv`,
            contenido,
            presupuesto: { ...presupuesto, clientes: leidos },
        };
    } catch (error) {
        console.error('[informes] exportarDetalleCreditosCsv falló:', error);
        return { success: false, message: mensajeError(error) };
    }
}

// ==========================================
// 5. Dashboard self-service (052)
// ==========================================

/**
 * Presupuesto del dashboard:
 *   consultas = 2 (auth) + 1 (créditos) + ceil(C/30) (pagos)
 *               + 1 si giros_inversor + 1 si remisiones
 *               + ceil(K/100) si hay detalle (clientes).
 *   documentos = C (créditos del alcance) + P (pagos < corte, P_hist para mora)
 *               + G (pagos_inversores en rango) + R (remisiones en rango)
 *               + K (clientes del detalle, máx. 500).
 * El rango obligatorio (<= 92 días) acota G, R y el recaudo visible; la mora
 * conserva el histórico de pagos anterior al corte (D5-A).
 */

const emailOpcional = z
    .string()
    .max(200)
    .optional()
    .transform((v) => {
        const t = (v ?? '').trim().toLowerCase();
        return t ? t : undefined;
    });

const dashboardSchema = z.object({
    fecha_registro_desde: diaSchema,
    fecha_registro_hasta: diaSchema,
    fecha_inicio_desde: diaOpcional,
    fecha_inicio_hasta: diaOpcional,
    modalidad: z.enum(['renting', 'credito', 'contado']).optional(),
    tipo_transaccion: z.enum(['pago_cuota', 'multa', 'nota_credito']).optional(),
    email_usuario: emailOpcional,
    email_inversor: emailOpcional,
    dimensiones: z
        .array(z.enum(DIMENSIONES_DASHBOARD))
        .min(1)
        .max(MAX_DIMENSIONES_DASHBOARD),
    medidas: z.array(z.enum(MEDIDAS_DASHBOARD)).min(1),
});

type Permisos = Parameters<typeof resolverAlcance>[1];

interface AutorizacionDashboard {
    alcance: AlcanceInforme;
    rol: string;
    permisos: Permisos;
}

async function autorizarDashboard(actor: unknown): Promise<AutorizacionDashboard> {
    const actorValido = validarActor(actor);
    if (!actorValido) throw new ErrorInforme('No autorizado. Sesión inválida.');
    const me = await requireActor(actorValido.idToken);
    const email = (me.email ?? '').toLowerCase().trim();
    const { rol } = await resolverRolActor(email);
    const { permisos } = await cargarPermisosRol(rol);
    const resultado = resolverAlcance(rol, permisos, email);
    if (!resultado.ok) throw new ErrorInforme(resultado.motivo);
    return { alcance: resultado.alcance, rol: resultado.rol, permisos };
}

/** Un scope propio solo puede consultar su propio email (fail-closed). */
function aplicarScopeEmail(
    consulta: ConsultaDashboard,
    alcance: AlcanceInforme
): ConsultaDashboard {
    if (alcance.tipo === 'global') return consulta;
    const solicitado = consulta[alcance.campo];
    if (solicitado && solicitado !== alcance.email) {
        throw new ErrorInforme('No puedes consultar informes de otro usuario.');
    }
    return { ...consulta, [alcance.campo]: alcance.email };
}

function validarMedidasPermitidas(
    permisos: Permisos,
    medidas: readonly MedidaDashboard[]
): void {
    const noPermitidas = medidasNoPermitidas(permisos, medidas);
    if (noPermitidas.length > 0) {
        throw new ErrorInforme(
            `Tu rol no tiene acceso a las medidas: ${noPermitidas.join(', ')}.`
        );
    }
}

interface LecturaFuente<T> {
    documentos: T[];
    leidos: number;
}

async function leerGirosDashboard(
    alcance: AlcanceInforme,
    consulta: ConsultaDashboard
): Promise<LecturaFuente<GiroInforme>> {
    try {
        campoScopeDe('pagos_inversores', alcance);
    } catch {
        throw new ErrorInforme('Tu rol no puede consultar giros de inversores.');
    }
    const db = getDb();
    let query = db
        .collection('pagos_inversores')
        .where('fecha_registro', '>=', inicioDiaCOT(consulta.fecha_registro_desde))
        .where('fecha_registro', '<', finExclusivoDiaCOT(consulta.fecha_registro_hasta));
    if (consulta.email_inversor) {
        query = query.where('email_inversor', '==', consulta.email_inversor);
    }
    const snap = await query.get();
    const documentos: GiroInforme[] = [];
    for (const doc of snap.docs) {
        const d = doc.data() as Record<string, unknown>;
        const fecha = aFecha(d.fecha_registro);
        if (!fecha) throw new ErrorInforme(`El giro ${doc.id} no tiene fecha_registro válida.`);
        const monto = d.monto;
        if (typeof monto !== 'number' || !Number.isFinite(monto)) {
            throw new ErrorInforme(`El giro ${doc.id} tiene monto inválido.`);
        }
        documentos.push({
            id: doc.id,
            id_credito: texto(d.id_credito),
            email_inversor: texto(d.email_inversor),
            metodo_pago: texto(d.metodo_pago),
            monto,
            fecha_registro: fecha,
            activo: d.activo !== false,
        });
    }
    return { documentos, leidos: snap.size };
}

async function leerRemisionesDashboard(
    alcance: AlcanceInforme,
    consulta: ConsultaDashboard
): Promise<LecturaFuente<RemisionInforme>> {
    try {
        campoScopeDe('remisiones_dinero', alcance);
    } catch {
        throw new ErrorInforme('Tu rol no puede consultar remisiones de dinero.');
    }
    const db = getDb();
    let query = db
        .collection('remisiones_dinero')
        .where('fecha_registro', '>=', inicioDiaCOT(consulta.fecha_registro_desde))
        .where('fecha_registro', '<', finExclusivoDiaCOT(consulta.fecha_registro_hasta));
    if (consulta.email_usuario) {
        query = query.where('email_cobrador', '==', consulta.email_usuario);
    }
    const snap = await query.get();
    const documentos: RemisionInforme[] = [];
    for (const doc of snap.docs) {
        const d = doc.data() as Record<string, unknown>;
        const fecha = aFecha(d.fecha_registro);
        if (!fecha) {
            throw new ErrorInforme(`La remisión ${doc.id} no tiene fecha_registro válida.`);
        }
        const monto = d.monto;
        if (typeof monto !== 'number' || !Number.isFinite(monto)) {
            throw new ErrorInforme(`La remisión ${doc.id} tiene monto inválido.`);
        }
        documentos.push({
            id: doc.id,
            email_cobrador: texto(d.email_cobrador),
            monto,
            fecha_registro: fecha,
            estado: texto(d.estado),
            activo: d.activo !== false,
        });
    }
    return { documentos, leidos: snap.size };
}

interface DashboardPreparado {
    consulta: ConsultaDashboard;
    grupos: GrupoDashboard[];
    totales: Record<string, number>;
    meta: Extract<DashboardActionResult, { success: true }>['meta'];
    detalle: SeccionDetalleSalida[];
    totalGeneralDetalle: { valor_cuota: number; saldo: number; filas: number };
    presupuesto: PresupuestoLecturas;
}

async function ejecutarDashboard(
    input: unknown,
    actor: unknown
): Promise<DashboardPreparado> {
    const parsed = dashboardSchema.safeParse(input);
    if (!parsed.success) throw new ErrorInforme('Parámetros del dashboard inválidos.');
    const { alcance, permisos } = await autorizarDashboard(actor);
    const acotada = aplicarScopeEmail(parsed.data as ConsultaDashboard, alcance);
    validarMedidasPermitidas(permisos, acotada.medidas);
    validarConsultaDashboard(acotada);

    const { creditos, presupuesto } = await leerCreditosConPagos(
        alcance,
        acotada.fecha_registro_hasta
    );
    let consultas = presupuesto.consultas;

    let giros: GiroInforme[] = [];
    let remisiones: RemisionInforme[] = [];
    let leidosGiros = 0;
    let leidosRemisiones = 0;

    if (acotada.medidas.includes('giros_inversor')) {
        const lectura = await leerGirosDashboard(alcance, acotada);
        giros = lectura.documentos;
        leidosGiros = lectura.leidos;
        consultas += 1;
    }
    if (acotada.medidas.includes('remisiones')) {
        const lectura = await leerRemisionesDashboard(alcance, acotada);
        remisiones = lectura.documentos;
        leidosRemisiones = lectura.leidos;
        consultas += 1;
    }

    const resultado = construirDashboard({ creditos, giros, remisiones }, acotada);

    const idsClientes = [
        ...new Set(resultado.detalle.flatMap((s) => s.filas.map((f) => f.idCliente))),
    ].filter(Boolean);
    const { clientes, leidos } = await leerClientes(idsClientes);
    if (idsClientes.length > 0) consultas += Math.ceil(idsClientes.length / 100);

    const detalle: SeccionDetalleSalida[] = resultado.detalle.map((seccion) => ({
        valores: seccion.valores,
        filas: seccion.filas.map((fila) => ({
            creditoId: fila.creditoId,
            numeroCredito: fila.numeroCredito,
            placa: fila.placa,
            clienteEnmascarado: enmascararCliente(clientes.get(fila.idCliente)),
            modalidad: fila.modalidad,
            valorCuota: fila.valorCuota,
            fechaEntrega: formatearFechaCO(fila.fechaEntrega),
            ultimaTransaccion: formatearFechaCO(fila.ultimaTransaccion),
            saldo: fila.saldo,
        })),
        subtotales: seccion.subtotales,
    }));

    return {
        consulta: acotada,
        grupos: resultado.grupos,
        totales: resultado.totales,
        meta: resultado.meta,
        detalle,
        totalGeneralDetalle: resultado.totalGeneralDetalle,
        presupuesto: {
            consultas,
            creditos: presupuesto.creditos,
            pagos: presupuesto.pagos,
            clientes: leidos,
            giros: leidosGiros,
            remisiones: leidosRemisiones,
        },
    };
}

function describirFiltros(consulta: ConsultaDashboard): string[] {
    const filtros = [
        `Rango de pagos: ${consulta.fecha_registro_desde} → ${consulta.fecha_registro_hasta}`,
    ];
    if (consulta.fecha_inicio_desde || consulta.fecha_inicio_hasta) {
        filtros.push(
            `Inicio de cobro: ${consulta.fecha_inicio_desde ?? '—'} → ${consulta.fecha_inicio_hasta ?? '—'}`
        );
    }
    if (consulta.modalidad) filtros.push(`Modalidad: ${consulta.modalidad}`);
    if (consulta.tipo_transaccion) filtros.push(`Tipo transacción: ${consulta.tipo_transaccion}`);
    if (consulta.email_usuario) filtros.push(`Usuario: ${consulta.email_usuario}`);
    if (consulta.email_inversor) filtros.push(`Inversor: ${consulta.email_inversor}`);
    return filtros;
}

export async function generarDashboard(
    input: unknown,
    actor: unknown
): Promise<DashboardActionResult> {
    try {
        const p = await ejecutarDashboard(input, actor);
        return {
            success: true,
            dimensiones: p.consulta.dimensiones,
            medidas: p.consulta.medidas,
            grupos: p.grupos,
            totales: p.totales,
            meta: p.meta,
            presupuesto: p.presupuesto,
            detalle: p.detalle,
            totalGeneralDetalle: p.totalGeneralDetalle,
        };
    } catch (error) {
        console.error('[informes] generarDashboard falló:', error);
        return { success: false, message: mensajeError(error) };
    }
}

export async function exportarXlsx(
    input: unknown,
    actor: unknown
): Promise<XlsxResult> {
    try {
        const p = await ejecutarDashboard(input, actor);
        // exceljs se importa dinámicamente dentro de la Server Action: nunca
        // llega al bundle cliente.
        const { construirXlsxDashboard } = await import('./xlsx');
        const contenido = await construirXlsxDashboard({
            rango: {
                desde: p.consulta.fecha_registro_desde,
                hasta: p.consulta.fecha_registro_hasta,
            },
            filtros: describirFiltros(p.consulta),
            dimensiones: p.consulta.dimensiones,
            medidas: p.consulta.medidas,
            grupos: p.grupos,
            totales: p.totales,
            detalle: p.detalle,
            totalGeneralDetalle: p.totalGeneralDetalle,
            generadoEn: new Intl.DateTimeFormat('es-CO', {
                timeZone: 'America/Bogota',
                dateStyle: 'short',
                timeStyle: 'short',
            }).format(new Date()),
        });
        return {
            success: true,
            nombreArchivo: `informe-creditos-${p.consulta.fecha_registro_desde}_${p.consulta.fecha_registro_hasta}.xlsx`,
            contenidoBase64: contenido.toString('base64'),
            presupuesto: p.presupuesto,
        };
    } catch (error) {
        console.error('[informes] exportarXlsx falló:', error);
        return { success: false, message: mensajeError(error) };
    }
}
