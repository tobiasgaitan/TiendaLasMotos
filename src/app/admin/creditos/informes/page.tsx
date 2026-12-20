'use client';

/**
 * Dashboard de informes de créditos (WEB-CREDITOS-INFORMES-DASHBOARD-001).
 *
 * Consume el motor certificado 001 a través de Server Actions:
 * - catálogo cerrado D7 (12 dimensiones, 10 medidas, 6 filtros),
 * - rango de fecha_registro obligatorio (máx. 92 días),
 * - tabla de detalle agrupada con subtotales y total general,
 * - export XLSX estilizado (servidor) y CSV (cliente, datos ya enmascarados).
 *
 * Esta página NO importa Firestore ni exceljs: todas las lecturas y el
 * enmascaramiento de PII ocurren en el servidor.
 */

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { BarChart3, Download, FileSpreadsheet, Loader2, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
    DIMENSIONES_DASHBOARD,
    DIMENSIONES_DASHBOARD_POR_DEFECTO,
    MAX_DIAS_RANGO,
    MAX_DIMENSIONES_DASHBOARD,
    MEDIDAS_DASHBOARD,
    MEDIDAS_DASHBOARD_POR_DEFECTO,
    MEDIDAS_MONETARIAS_DASHBOARD,
    diasInclusivosCOT,
    type DimensionDashboard,
    type MedidaDashboard,
} from './motor';
import { FUENTE_MEDIDA } from './alcance';
import { mesCorrienteCOT } from './fechas';
import { construirCsvAgregado, construirCsvDetalleDashboard } from './csv';
import { exportarXlsx, generarDashboard } from './actions';
import type { DashboardActionResult } from './contrato';

const ETIQUETAS_DIMENSION: Record<DimensionDashboard, string> = {
    periodo_cobro: 'Periodo cobro',
    periodo_transaccion: 'Periodo transacción',
    email_usuario: 'Cobrador',
    email_inversor: 'Inversor',
    modalidad_credito: 'Modalidad',
    estado_mora: 'Estado de mora',
    vehiculo_placa: 'Placa',
    vehiculo_marca: 'Marca',
    vehiculo_modelo: 'Modelo',
    vehiculo_fecha_entrega: 'Fecha de entrega',
    tipo_transaccion: 'Tipo de transacción',
    metodo_pago: 'Método de pago',
};

const ETIQUETAS_MEDIDA: Record<MedidaDashboard, string> = {
    contratos: 'Contratos',
    recaudo: 'Recaudo',
    comision: 'Comisión',
    neto_empresa: 'Neto empresa',
    exigible: 'Exigible',
    saldo_mora: 'Saldo en mora',
    dias_cobrables: 'Días cobrables',
    giros_inversor: 'Giros inversor',
    remisiones: 'Remisiones (monto)',
    restante_semana: 'Restante semana',
};

const inputCls =
    'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-amber-500 disabled:opacity-60';
const labelCls = 'block text-xs font-medium text-gray-400 mb-1';

type Resultado = Extract<DashboardActionResult, { success: true }>;

interface ConsultaAplicada {
    fecha_registro_desde: string;
    fecha_registro_hasta: string;
    fecha_inicio_desde?: string;
    fecha_inicio_hasta?: string;
    modalidad?: 'renting' | 'credito' | 'contado';
    tipo_transaccion?: 'pago_cuota' | 'multa' | 'nota_credito';
    email_usuario?: string;
    email_inversor?: string;
    dimensiones: DimensionDashboard[];
    medidas: MedidaDashboard[];
}

const FORMATO_COP = new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 2,
});

function fmtMoneda(valor: number): string {
    return Number.isFinite(valor) ? FORMATO_COP.format(valor) : '—';
}

function fmtMedida(medida: MedidaDashboard, valor: number): string {
    if (!Number.isFinite(valor)) return '—';
    if (MEDIDAS_MONETARIAS_DASHBOARD.includes(medida)) return fmtMoneda(valor);
    return new Intl.NumberFormat('es-CO').format(valor);
}

function descargarBlob(nombreArchivo: string, contenido: BlobPart, tipo: string): void {
    const blob = new Blob([contenido], { type: tipo });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombreArchivo;
    document.body.appendChild(enlace);
    enlace.click();
    document.body.removeChild(enlace);
    URL.revokeObjectURL(url);
}

function descargarCsv(nombreArchivo: string, contenido: string): void {
    descargarBlob(nombreArchivo, contenido, 'text/csv;charset=utf-8');
}

function descargarXlsx(nombreArchivo: string, base64: string): void {
    const binario = atob(base64);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
    descargarBlob(
        nombreArchivo,
        bytes,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
}

export default function InformesCreditosPage() {
    const { user, role, loading: authLoading, puedeVerNodo, puedeAccion } = useAuth();

    const [desde, setDesde] = useState('');
    const [hasta, setHasta] = useState('');
    const [inicioDesde, setInicioDesde] = useState('');
    const [inicioHasta, setInicioHasta] = useState('');
    const [modalidad, setModalidad] = useState<'' | 'renting' | 'credito' | 'contado'>('');
    const [tipoTransaccion, setTipoTransaccion] = useState<
        '' | 'pago_cuota' | 'multa' | 'nota_credito'
    >('');
    const [emailUsuario, setEmailUsuario] = useState('');
    const [emailInversor, setEmailInversor] = useState('');

    const [dimensiones, setDimensiones] = useState<(DimensionDashboard | '')[]>([
        DIMENSIONES_DASHBOARD_POR_DEFECTO[0],
        '',
        '',
    ]);
    const [medidas, setMedidas] = useState<MedidaDashboard[]>([...MEDIDAS_DASHBOARD_POR_DEFECTO]);

    const [generando, setGenerando] = useState(false);
    const [exportando, setExportando] = useState(false);
    const [resultado, setResultado] = useState<Resultado | null>(null);
    const [consultaAplicada, setConsultaAplicada] = useState<ConsultaAplicada | null>(null);

    useEffect(() => {
        const mes = mesCorrienteCOT();
        setDesde((actual) => actual || mes.desde);
        setHasta((actual) => actual || mes.hasta);
    }, []);

    // C4: solo medidas cuya colección fuente es legible por el rol.
    const medidasVisibles = useMemo(
        () => MEDIDAS_DASHBOARD.filter((m) => puedeAccion(FUENTE_MEDIDA[m], 'read')),
        [puedeAccion]
    );

    useEffect(() => {
        setMedidas((actual) => actual.filter((m) => medidasVisibles.includes(m)));
    }, [medidasVisibles]);

    const emailBloqueadoUsuario = role === 'cobrador';
    const emailBloqueadoInversor = role === 'inversor';

    useEffect(() => {
        if (emailBloqueadoUsuario) setEmailUsuario((user?.email ?? '').toLowerCase());
        if (emailBloqueadoInversor) setEmailInversor((user?.email ?? '').toLowerCase());
    }, [emailBloqueadoUsuario, emailBloqueadoInversor, user?.email]);

    const dimensionesSeleccionadas = useMemo(
        () => dimensiones.filter((d): d is DimensionDashboard => Boolean(d)),
        [dimensiones]
    );

    const autorizado = !authLoading && puedeVerNodo('creditos-informes');

    const alternarMedida = (medida: MedidaDashboard) => {
        setMedidas((actual) =>
            actual.includes(medida) ? actual.filter((m) => m !== medida) : [...actual, medida]
        );
    };

    const construirConsulta = (): ConsultaAplicada => ({
        fecha_registro_desde: desde,
        fecha_registro_hasta: hasta,
        ...(inicioDesde ? { fecha_inicio_desde: inicioDesde } : {}),
        ...(inicioHasta ? { fecha_inicio_hasta: inicioHasta } : {}),
        ...(modalidad ? { modalidad } : {}),
        ...(tipoTransaccion ? { tipo_transaccion: tipoTransaccion } : {}),
        ...(emailUsuario ? { email_usuario: emailUsuario.trim().toLowerCase() } : {}),
        ...(emailInversor ? { email_inversor: emailInversor.trim().toLowerCase() } : {}),
        dimensiones: dimensionesSeleccionadas,
        medidas,
    });

    const validarAntesDeEnviar = (): boolean => {
        if (!user) {
            toast.error('Sesión inválida.');
            return false;
        }
        if (!desde || !hasta) {
            toast.error('El rango de fechas de pagos es obligatorio.');
            return false;
        }
        if (desde > hasta) {
            toast.error('La fecha inicial no puede ser posterior a la final.');
            return false;
        }
        if (diasInclusivosCOT(desde, hasta) > MAX_DIAS_RANGO) {
            toast.error(`El rango no puede superar ${MAX_DIAS_RANGO} días.`);
            return false;
        }
        if (dimensionesSeleccionadas.length === 0) {
            toast.error('Selecciona al menos una dimensión.');
            return false;
        }
        if (medidas.length === 0) {
            toast.error('Selecciona al menos una medida.');
            return false;
        }
        return true;
    };

    const handleGenerar = async () => {
        if (generando || !validarAntesDeEnviar() || !user) return;
        const consulta = construirConsulta();
        setGenerando(true);
        try {
            const res = await generarDashboard(consulta, {
                uid: user.uid,
                idToken: await user.getIdToken(),
            });
            if (!res.success) {
                toast.error(res.message);
                return;
            }
            setResultado(res);
            setConsultaAplicada(consulta);
            toast.success(
                `Dashboard generado: ${res.grupos.length} grupos · ${res.detalle.length} secciones.`
            );
        } catch (error) {
            console.error('[informes] generar dashboard falló:', error);
            toast.error('Error al generar el dashboard.');
        } finally {
            setGenerando(false);
        }
    };

    const handleDescargarXlsx = async () => {
        if (exportando || !consultaAplicada || !user) return;
        setExportando(true);
        try {
            const res = await exportarXlsx(consultaAplicada, {
                uid: user.uid,
                idToken: await user.getIdToken(),
            });
            if (!res.success) {
                toast.error(res.message);
                return;
            }
            descargarXlsx(res.nombreArchivo, res.contenidoBase64);
            toast.success('XLSX exportado con totales estilizados y PII enmascarada.');
        } catch (error) {
            console.error('[informes] exportar XLSX falló:', error);
            toast.error('Error al exportar el XLSX.');
        } finally {
            setExportando(false);
        }
    };

    const handleDescargarCsvResumen = () => {
        if (!resultado || !consultaAplicada) return;
        const csv = construirCsvAgregado(
            consultaAplicada.dimensiones,
            consultaAplicada.medidas,
            resultado.grupos,
            resultado.totales,
            MEDIDAS_MONETARIAS_DASHBOARD
        );
        descargarCsv(
            `informe-creditos-resumen-${consultaAplicada.fecha_registro_hasta}.csv`,
            csv
        );
    };

    const handleDescargarCsvDetalle = () => {
        if (!resultado) return;
        const csv = construirCsvDetalleDashboard(
            resultado.detalle,
            resultado.totalGeneralDetalle
        );
        descargarCsv(
            `informe-creditos-detalle-${consultaAplicada?.fecha_registro_hasta ?? 'export'}.csv`,
            csv
        );
    };

    if (authLoading) {
        return (
            <div className="flex items-center justify-center py-20 text-gray-400">
                <Loader2 className="w-6 h-6 animate-spin mr-2" /> Cargando…
            </div>
        );
    }

    if (!autorizado) {
        return (
            <div className="max-w-2xl rounded-xl border border-red-500/30 bg-red-500/10 p-5 text-sm text-red-300">
                No tienes permiso para ver los informes de créditos.
            </div>
        );
    }

    const colSpanResumen = (consultaAplicada?.dimensiones.length ?? 0) + (consultaAplicada?.medidas.length ?? 0);

    return (
        <div className="space-y-6 max-w-6xl">
            <div>
                <h1 className="text-2xl font-bold text-white flex items-center gap-2">
                    <BarChart3 className="w-6 h-6 text-amber-400" />
                    Informes de Créditos
                </h1>
                <p className="text-sm text-gray-400">
                    Dashboard self-service sobre las 6 colecciones del módulo · rango de pagos obligatorio ·
                    catálogo cerrado dimensiones × medidas
                </p>
            </div>

            <section className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                        <label className={labelCls} htmlFor="dashboard-desde">
                            Pagos desde *
                        </label>
                        <input id="dashboard-desde" type="date" value={desde}
                            onChange={(e) => setDesde(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                        <label className={labelCls} htmlFor="dashboard-hasta">
                            Pagos hasta * (máx. {MAX_DIAS_RANGO} días)
                        </label>
                        <input id="dashboard-hasta" type="date" value={hasta}
                            onChange={(e) => setHasta(e.target.value)} className={inputCls} />
                    </div>
                </div>

                <details className="text-sm">
                    <summary className="cursor-pointer text-gray-400 hover:text-gray-200">
                        Más filtros (inicio de cobro, modalidad, tipo, emails)
                    </summary>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
                        <div>
                            <label className={labelCls} htmlFor="dashboard-inicio-desde">
                                Inicio de cobro desde
                            </label>
                            <input id="dashboard-inicio-desde" type="date" value={inicioDesde}
                                onChange={(e) => setInicioDesde(e.target.value)} className={inputCls} />
                        </div>
                        <div>
                            <label className={labelCls} htmlFor="dashboard-inicio-hasta">
                                Inicio de cobro hasta
                            </label>
                            <input id="dashboard-inicio-hasta" type="date" value={inicioHasta}
                                onChange={(e) => setInicioHasta(e.target.value)} className={inputCls} />
                        </div>
                        <div>
                            <label className={labelCls} htmlFor="dashboard-modalidad">Modalidad</label>
                            <select id="dashboard-modalidad" value={modalidad}
                                onChange={(e) => setModalidad(e.target.value as typeof modalidad)}
                                className={inputCls}>
                                <option value="">— Todas —</option>
                                <option value="renting">Renting</option>
                                <option value="credito">Crédito</option>
                                <option value="contado">Contado</option>
                            </select>
                        </div>
                        <div>
                            <label className={labelCls} htmlFor="dashboard-tipo">Tipo de transacción</label>
                            <select id="dashboard-tipo" value={tipoTransaccion}
                                onChange={(e) => setTipoTransaccion(e.target.value as typeof tipoTransaccion)}
                                className={inputCls}>
                                <option value="">— Todos —</option>
                                <option value="pago_cuota">Pago cuota</option>
                                <option value="multa">Multa</option>
                                <option value="nota_credito">Nota crédito</option>
                            </select>
                        </div>
                        <div>
                            <label className={labelCls} htmlFor="dashboard-email-usuario">Cobrador (email)</label>
                            <input id="dashboard-email-usuario" type="email" value={emailUsuario}
                                onChange={(e) => setEmailUsuario(e.target.value)}
                                disabled={emailBloqueadoUsuario}
                                placeholder="todos" className={inputCls} />
                            {emailBloqueadoUsuario && (
                                <p className="text-[11px] text-gray-500 mt-1">
                                    Tu rol solo puede consultar sus propios contratos.
                                </p>
                            )}
                        </div>
                        <div>
                            <label className={labelCls} htmlFor="dashboard-email-inversor">Inversor (email)</label>
                            <input id="dashboard-email-inversor" type="email" value={emailInversor}
                                onChange={(e) => setEmailInversor(e.target.value)}
                                disabled={emailBloqueadoInversor}
                                placeholder="todos" className={inputCls} />
                            {emailBloqueadoInversor && (
                                <p className="text-[11px] text-gray-500 mt-1">
                                    Tu rol solo puede consultar su propia inversión.
                                </p>
                            )}
                        </div>
                    </div>
                </details>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {[0, 1, 2].map((indice) => (
                        <div key={indice}>
                            <label className={labelCls} htmlFor={`dashboard-dim-${indice}`}>
                                {indice === 0 ? 'Dimensión *' : `Cruce ${indice} (opcional)`}
                            </label>
                            <select id={`dashboard-dim-${indice}`} value={dimensiones[indice]}
                                onChange={(e) => {
                                    const copia = [...dimensiones];
                                    copia[indice] = e.target.value as DimensionDashboard | '';
                                    setDimensiones(copia);
                                }}
                                className={inputCls}>
                                <option value="">{indice === 0 ? 'Selecciona…' : '— Sin cruce —'}</option>
                                {DIMENSIONES_DASHBOARD.filter(
                                    (d) => d === dimensiones[indice] || !dimensiones.includes(d)
                                ).map((d) => (
                                    <option key={d} value={d}>{ETIQUETAS_DIMENSION[d]}</option>
                                ))}
                            </select>
                        </div>
                    ))}
                </div>
                <p className="text-[11px] text-gray-500">
                    Máximo {MAX_DIMENSIONES_DASHBOARD} dimensiones. Las dimensiones de transacción
                    (tipo, método de pago) no se combinan con medidas de contrato.
                </p>

                <fieldset>
                    <legend className={labelCls}>Medidas *</legend>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                        {MEDIDAS_DASHBOARD.filter((m) => medidasVisibles.includes(m)).map((medida) => (
                            <label key={medida}
                                className="flex items-center gap-2 text-xs text-gray-300 bg-gray-800/60 border border-gray-700 rounded-lg px-3 py-2 cursor-pointer">
                                <input type="checkbox" checked={medidas.includes(medida)}
                                    onChange={() => alternarMedida(medida)}
                                    className="accent-amber-500" />
                                {ETIQUETAS_MEDIDA[medida]}
                            </label>
                        ))}
                    </div>
                    {medidasVisibles.length < MEDIDAS_DASHBOARD.length && (
                        <p className="text-[11px] text-gray-500 mt-2">
                            Algunas medidas no están disponibles para tu rol según la matriz de permisos.
                        </p>
                    )}
                </fieldset>

                <button type="button" onClick={handleGenerar} disabled={generando}
                    className="flex items-center gap-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-semibold">
                    {generando ? <Loader2 className="w-4 h-4 animate-spin" /> : <BarChart3 className="w-4 h-4" />}
                    {generando ? 'Generando…' : 'Generar dashboard'}
                </button>
            </section>

            {resultado && consultaAplicada && (
                <>
                    <section className="bg-gray-900 border border-gray-800 rounded-xl overflow-x-auto">
                        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-gray-800">
                            <p className="text-xs text-gray-400" aria-live="polite">
                                {resultado.meta.creditosConsiderados} créditos · {resultado.grupos.length} grupos ·
                                {' '}{resultado.presupuesto.creditos} créditos leídos · {resultado.presupuesto.pagos} pagos leídos
                                {resultado.presupuesto.giros ? ` · ${resultado.presupuesto.giros} giros` : ''}
                                {resultado.presupuesto.remisiones ? ` · ${resultado.presupuesto.remisiones} remisiones` : ''}
                                {' '}· {resultado.presupuesto.consultas} consultas
                            </p>
                            <div className="flex flex-wrap gap-2">
                                <button type="button" onClick={handleDescargarXlsx} disabled={exportando}
                                    className="flex items-center gap-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white px-3 py-1.5 rounded-lg text-xs font-medium">
                                    {exportando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                                    XLSX estilizado
                                </button>
                                <button type="button" onClick={handleDescargarCsvResumen}
                                    className="flex items-center gap-2 bg-gray-800 hover:bg-gray-700 text-gray-200 px-3 py-1.5 rounded-lg text-xs font-medium">
                                    <Download className="w-3.5 h-3.5" /> CSV resumen
                                </button>
                                <button type="button" onClick={handleDescargarCsvDetalle}
                                    className="flex items-center gap-2 bg-gray-800 hover:bg-gray-700 text-gray-200 px-3 py-1.5 rounded-lg text-xs font-medium">
                                    <FileSpreadsheet className="w-3.5 h-3.5" /> CSV detalle
                                </button>
                            </div>
                        </div>
                        <table className="w-full text-sm text-left">
                            <thead className="text-xs uppercase text-gray-400 border-b border-gray-800">
                                <tr>
                                    {consultaAplicada.dimensiones.map((d) => (
                                        <th key={d} className="px-4 py-3">{ETIQUETAS_DIMENSION[d]}</th>
                                    ))}
                                    {consultaAplicada.medidas.map((m) => (
                                        <th key={m} className="px-4 py-3 text-right">{ETIQUETAS_MEDIDA[m]}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {resultado.grupos.map((grupo, indice) => (
                                    <tr key={indice} className="border-b border-gray-800/50 hover:bg-gray-800/30">
                                        {consultaAplicada.dimensiones.map((d) => (
                                            <td key={d} className="px-4 py-2.5 text-gray-300">{grupo.valores[d]}</td>
                                        ))}
                                        {consultaAplicada.medidas.map((m) => (
                                            <td key={m} className="px-4 py-2.5 text-right text-gray-200 tabular-nums">
                                                {fmtMedida(m, grupo.medidas[m])}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                                {resultado.grupos.length === 0 && (
                                    <tr>
                                        <td colSpan={colSpanResumen}
                                            className="px-4 py-10 text-center text-gray-500">
                                            Sin datos para los filtros seleccionados.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                            <tfoot className="border-t border-gray-700 bg-gray-900/80">
                                <tr>
                                    {consultaAplicada.dimensiones.map((d, indice) => (
                                        <td key={d} className="px-4 py-3 text-xs font-semibold text-amber-300 uppercase">
                                            {indice === 0 ? 'Total' : ''}
                                        </td>
                                    ))}
                                    {consultaAplicada.medidas.map((m) => (
                                        <td key={m} className="px-4 py-3 text-right text-amber-300 font-semibold tabular-nums">
                                            {fmtMedida(m, resultado.totales[m])}
                                        </td>
                                    ))}
                                </tr>
                            </tfoot>
                        </table>
                    </section>

                    {resultado.detalle.length > 0 && (
                        <section className="bg-gray-900 border border-gray-800 rounded-xl overflow-x-auto">
                            <div className="px-4 py-3 border-b border-gray-800">
                                <h2 className="text-sm font-semibold text-white">
                                    Detalle agrupado · {resultado.totalGeneralDetalle.filas} contratos
                                </h2>
                                <p className="text-xs text-gray-400">
                                    Subtotales por sección y total general · PII enmascarada
                                </p>
                            </div>
                            <table className="w-full text-sm text-left">
                                <thead className="text-xs uppercase text-gray-400 border-b border-gray-800">
                                    <tr>
                                        <th className="px-4 py-3">Contrato</th>
                                        <th className="px-4 py-3">Placa</th>
                                        <th className="px-4 py-3">Cliente</th>
                                        <th className="px-4 py-3">Modalidad</th>
                                        <th className="px-4 py-3 text-right">Valor cuota</th>
                                        <th className="px-4 py-3">Entrega</th>
                                        <th className="px-4 py-3">Última transacción</th>
                                        <th className="px-4 py-3 text-right">Saldo</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {resultado.detalle.map((seccion, indice) => (
                                        <SeccionDetalle key={indice} seccion={seccion} />
                                    ))}
                                </tbody>
                                <tfoot className="border-t border-gray-700 bg-amber-500/10">
                                    <tr>
                                        <td colSpan={4} className="px-4 py-3 text-xs font-bold text-amber-300 uppercase">
                                            Total general ({resultado.totalGeneralDetalle.filas} contratos)
                                        </td>
                                        <td className="px-4 py-3 text-right font-bold text-amber-300 tabular-nums">
                                            {fmtMoneda(resultado.totalGeneralDetalle.valor_cuota)}
                                        </td>
                                        <td colSpan={2} />
                                        <td className="px-4 py-3 text-right font-bold text-amber-300 tabular-nums">
                                            {fmtMoneda(resultado.totalGeneralDetalle.saldo)}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        </section>
                    )}
                </>
            )}

            <p className="flex items-center gap-2 text-[11px] text-gray-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                Lecturas solo en el servidor con alcance por rol · cédula/celular enmascarados (últimos 4) ·
                dirección nunca sale del servidor · comisión y neto se leen del registro contable (Regla A).
            </p>
        </div>
    );
}

function SeccionDetalle({
    seccion,
}: {
    seccion: Resultado['detalle'][number];
}) {
    return (
        <>
            <tr className="bg-gray-800/60">
                <td colSpan={8} className="px-4 py-2 text-xs font-semibold text-amber-300 uppercase">
                    {Object.entries(seccion.valores)
                        .map(([dimension, valor]) =>
                            `${ETIQUETAS_DIMENSION[dimension as DimensionDashboard]}: ${valor}`
                        )
                        .join(' · ') || 'Sin agrupación'}
                </td>
            </tr>
            {seccion.filas.map((fila) => (
                <tr key={fila.creditoId} className="border-b border-gray-800/40 hover:bg-gray-800/20">
                    <td className="px-4 py-2 text-gray-300">{fila.numeroCredito || '—'}</td>
                    <td className="px-4 py-2 text-gray-300">{fila.placa || '—'}</td>
                    <td className="px-4 py-2 text-gray-300">{fila.clienteEnmascarado || '—'}</td>
                    <td className="px-4 py-2 text-gray-300">{fila.modalidad || '—'}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-gray-200">
                        {fmtMoneda(fila.valorCuota)}
                    </td>
                    <td className="px-4 py-2 text-gray-400">{fila.fechaEntrega || '—'}</td>
                    <td className="px-4 py-2 text-gray-400">{fila.ultimaTransaccion || '—'}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-gray-200">
                        {fmtMoneda(fila.saldo)}
                    </td>
                </tr>
            ))}
            <tr className="bg-amber-500/5 border-b border-gray-800">
                <td colSpan={4} className="px-4 py-2 text-xs font-semibold text-amber-200">
                    Subtotal ({seccion.subtotales.filas} contratos)
                </td>
                <td className="px-4 py-2 text-right font-semibold tabular-nums text-amber-200">
                    {fmtMoneda(seccion.subtotales.valor_cuota)}
                </td>
                <td colSpan={2} />
                <td className="px-4 py-2 text-right font-semibold tabular-nums text-amber-200">
                    {fmtMoneda(seccion.subtotales.saldo)}
                </td>
            </tr>
        </>
    );
}
