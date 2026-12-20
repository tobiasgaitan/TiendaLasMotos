'use client';

/**
 * Subpestaña Informes bajo Gestión de Créditos (WEB-CREDITOS-INFORMES-001).
 *
 * UI de un motor ACOTADO dimensiones × medidas: enums cerrados, sin pivot libre.
 * Todas las lecturas de datos ocurren en las Server Actions (`actions.ts`);
 * esta página no importa Firestore ni lee colecciones del cliente.
 */

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { BarChart3, Download, FileSpreadsheet, Loader2, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
    DIMENSIONES_INFORME,
    DIMENSIONES_POR_DEFECTO,
    MEDIDAS_INFORME,
    MEDIDAS_MONETARIAS,
    MEDIDAS_POR_DEFECTO,
    type DimensionInforme,
    type MedidaInforme,
} from './motor';
import { hoyCOT } from './fechas';
import { construirCsvAgregado } from './csv';
import { exportarDetalleCreditosCsv, generarInformeCreditos } from './actions';
import type { InformeActionResult } from './contrato';

const ETIQUETAS_DIMENSION: Record<DimensionInforme, string> = {
    periodo: 'Periodo (inicio de cobro)',
    modalidad_credito: 'Modalidad',
    estado_mora: 'Estado de mora',
    email_usuario: 'Cobrador',
    email_inversor: 'Inversor',
    vehiculo_placa: 'Placa',
    vehiculo_marca: 'Marca',
    vehiculo_modelo: 'Modelo',
    vehiculo_anio: 'Año',
    vehiculo_color: 'Color',
    vehiculo_chasis: 'Chasis',
    vehiculo_numeracion_motor: 'Numeración motor',
    vehiculo_fecha_entrega: 'Fecha de entrega',
};

const ETIQUETAS_MEDIDA: Record<MedidaInforme, string> = {
    contratos: 'Contratos',
    recaudo: 'Recaudo',
    comision: 'Comisión',
    neto_empresa: 'Neto empresa',
    exigible: 'Exigible',
    saldo_mora: 'Saldo en mora',
    contratos_en_mora: 'Contratos en mora',
    dias_cobrables: 'Días cobrables',
};

const inputCls =
    'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-amber-500';
const labelCls = 'block text-xs font-medium text-gray-400 mb-1';

type Resultado = Extract<InformeActionResult, { success: true }>;

function fmtMedida(medida: MedidaInforme, valor: number): string {
    if (!Number.isFinite(valor)) return '—';
    if (MEDIDAS_MONETARIAS.includes(medida)) {
        return new Intl.NumberFormat('es-CO', {
            style: 'currency',
            currency: 'COP',
            maximumFractionDigits: 2,
        }).format(valor);
    }
    return new Intl.NumberFormat('es-CO').format(valor);
}

function descargarCsv(nombreArchivo: string, contenido: string): void {
    const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombreArchivo;
    document.body.appendChild(enlace);
    enlace.click();
    document.body.removeChild(enlace);
    URL.revokeObjectURL(url);
}

export default function InformesCreditosPage() {
    const { user, loading: authLoading, puedeVerNodo } = useAuth();

    const [desde, setDesde] = useState('');
    const [hasta, setHasta] = useState('');
    const [corte, setCorte] = useState('');
    const [dimensiones, setDimensiones] = useState<DimensionInforme[]>([
        DIMENSIONES_POR_DEFECTO[0],
    ]);
    const [cruce, setCruce] = useState<DimensionInforme | ''>('');
    const [medidas, setMedidas] = useState<MedidaInforme[]>([...MEDIDAS_POR_DEFECTO]);

    const [generando, setGenerando] = useState(false);
    const [exportando, setExportando] = useState(false);
    const [resultado, setResultado] = useState<Resultado | null>(null);
    const [consultaAplicada, setConsultaAplicada] = useState<{
        fecha_inicio_desde?: string;
        fecha_inicio_hasta?: string;
        fecha_corte: string;
        dimensiones: DimensionInforme[];
        medidas: MedidaInforme[];
    } | null>(null);

    useEffect(() => {
        setCorte((actual) => actual || hoyCOT());
    }, []);

    const dimensionesSeleccionadas = useMemo(() => {
        const lista: DimensionInforme[] = [...dimensiones];
        if (cruce && !lista.includes(cruce)) lista.push(cruce);
        return lista;
    }, [dimensiones, cruce]);

    const autorizado = !authLoading && puedeVerNodo('creditos-informes');

    const alternarMedida = (medida: MedidaInforme) => {
        setMedidas((actual) =>
            actual.includes(medida)
                ? actual.filter((m) => m !== medida)
                : [...actual, medida]
        );
    };

    const construirConsulta = () => ({
        ...(desde ? { fecha_inicio_desde: desde } : {}),
        ...(hasta ? { fecha_inicio_hasta: hasta } : {}),
        fecha_corte: corte,
        dimensiones: dimensionesSeleccionadas,
        medidas,
    });

    const validarAntesDeEnviar = (): boolean => {
        if (!user) {
            toast.error('Sesión inválida.');
            return false;
        }
        if (!corte) {
            toast.error('Selecciona la fecha de corte.');
            return false;
        }
        if (medidas.length === 0) {
            toast.error('Selecciona al menos una medida.');
            return false;
        }
        if (dimensionesSeleccionadas.length === 0) {
            toast.error('Selecciona al menos una dimensión.');
            return false;
        }
        return true;
    };

    const handleGenerar = async () => {
        if (generando || !validarAntesDeEnviar() || !user) return;
        const consulta = construirConsulta();
        setGenerando(true);
        try {
            const res = await generarInformeCreditos(consulta, {
                uid: user.uid,
                idToken: await user.getIdToken(),
            });
            if (!res.success) {
                toast.error(res.message);
                return;
            }
            setResultado(res);
            setConsultaAplicada(consulta);
            toast.success(`Informe generado: ${res.grupos.length} grupos.`);
        } catch (error) {
            console.error('[informes] generar falló:', error);
            toast.error('Error al generar el informe.');
        } finally {
            setGenerando(false);
        }
    };

    const handleDescargarAgregado = () => {
        if (!resultado || !consultaAplicada) return;
        const csv = construirCsvAgregado(
            consultaAplicada.dimensiones,
            consultaAplicada.medidas,
            resultado.grupos,
            resultado.totales
        );
        descargarCsv(`informe-cobro-mora-${consultaAplicada.fecha_corte}.csv`, csv);
    };

    const handleDescargarDetalle = async () => {
        if (exportando || !consultaAplicada || !user) return;
        setExportando(true);
        try {
            const res = await exportarDetalleCreditosCsv(consultaAplicada, {
                uid: user.uid,
                idToken: await user.getIdToken(),
            });
            if (!res.success) {
                toast.error(res.message);
                return;
            }
            descargarCsv(res.nombreArchivo, res.contenido);
            toast.success('Detalle exportado con PII enmascarada.');
        } catch (error) {
            console.error('[informes] exportar detalle falló:', error);
            toast.error('Error al exportar el detalle.');
        } finally {
            setExportando(false);
        }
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

    return (
        <div className="space-y-6 max-w-6xl">
            <div>
                <h1 className="text-2xl font-bold text-white flex items-center gap-2">
                    <BarChart3 className="w-6 h-6 text-amber-400" />
                    Informes de Créditos
                </h1>
                <p className="text-sm text-gray-400">
                    Cobro, mora y periodo por inicio de cobro · modelo acotado dimensiones × medidas
                </p>
            </div>

            <section className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                        <label className={labelCls} htmlFor="informe-desde">
                            Inicio de cobro desde
                        </label>
                        <input id="informe-desde" type="date" value={desde}
                            onChange={(e) => setDesde(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                        <label className={labelCls} htmlFor="informe-hasta">
                            Inicio de cobro hasta
                        </label>
                        <input id="informe-hasta" type="date" value={hasta}
                            onChange={(e) => setHasta(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                        <label className={labelCls} htmlFor="informe-corte">
                            Fecha de corte *
                        </label>
                        <input id="informe-corte" type="date" value={corte}
                            onChange={(e) => setCorte(e.target.value)} className={inputCls} />
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                        <label className={labelCls} htmlFor="informe-dimension">
                            Dimensión
                        </label>
                        <select id="informe-dimension" value={dimensiones[0]}
                            onChange={(e) => {
                                const valor = e.target.value as DimensionInforme;
                                setDimensiones([valor]);
                                if (cruce === valor) setCruce('');
                            }}
                            className={inputCls}>
                            {DIMENSIONES_INFORME.map((d) => (
                                <option key={d} value={d}>{ETIQUETAS_DIMENSION[d]}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className={labelCls} htmlFor="informe-cruce">
                            Cruce (opcional)
                        </label>
                        <select id="informe-cruce" value={cruce}
                            onChange={(e) => setCruce(e.target.value as DimensionInforme | '')}
                            className={inputCls}>
                            <option value="">— Sin cruce —</option>
                            {DIMENSIONES_INFORME.filter((d) => d !== dimensiones[0]).map((d) => (
                                <option key={d} value={d}>{ETIQUETAS_DIMENSION[d]}</option>
                            ))}
                        </select>
                    </div>
                </div>

                <fieldset>
                    <legend className={labelCls}>Medidas *</legend>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                        {MEDIDAS_INFORME.map((medida) => (
                            <label key={medida}
                                className="flex items-center gap-2 text-xs text-gray-300 bg-gray-800/60 border border-gray-700 rounded-lg px-3 py-2 cursor-pointer">
                                <input type="checkbox" checked={medidas.includes(medida)}
                                    onChange={() => alternarMedida(medida)}
                                    className="accent-amber-500" />
                                {ETIQUETAS_MEDIDA[medida]}
                            </label>
                        ))}
                    </div>
                </fieldset>

                <button type="button" onClick={handleGenerar} disabled={generando}
                    className="flex items-center gap-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-semibold">
                    {generando ? <Loader2 className="w-4 h-4 animate-spin" /> : <BarChart3 className="w-4 h-4" />}
                    {generando ? 'Generando…' : 'Generar informe'}
                </button>
            </section>

            {resultado && consultaAplicada && (
                <section className="bg-gray-900 border border-gray-800 rounded-xl overflow-x-auto">
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-gray-800">
                        <p className="text-xs text-gray-400" aria-live="polite">
                            {resultado.meta.creditosConsiderados} créditos · {resultado.grupos.length} grupos ·
                            {' '}{resultado.presupuesto.creditos} créditos leídos · {resultado.presupuesto.pagos} pagos leídos
                        </p>
                        <div className="flex gap-2">
                            <button type="button" onClick={handleDescargarAgregado}
                                className="flex items-center gap-2 bg-gray-800 hover:bg-gray-700 text-gray-200 px-3 py-1.5 rounded-lg text-xs font-medium">
                                <Download className="w-3.5 h-3.5" /> CSV agregado
                            </button>
                            <button type="button" onClick={handleDescargarDetalle} disabled={exportando}
                                className="flex items-center gap-2 bg-gray-800 hover:bg-gray-700 disabled:opacity-50 text-gray-200 px-3 py-1.5 rounded-lg text-xs font-medium">
                                {exportando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
                                CSV detalle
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
                                    <td colSpan={consultaAplicada.dimensiones.length + consultaAplicada.medidas.length}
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
                    <p className="flex items-center gap-2 px-4 py-3 text-[11px] text-gray-500 border-t border-gray-800">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                        El detalle exportado enmascara cédula, celular y dirección. Los valores de comisión y neto
                        provienen del registro contable (Regla A), no se recalculan.
                    </p>
                </section>
            )}
        </div>
    );
}
