'use client';

/**
 * BOT-SEC-DOCS-PRIV-PANEL-001 — Visor de documentos privados del prospecto.
 *
 * No recibe ni renderiza URLs: recibe la referencia opaca
 * (`doc_cedula_id` / `doc_recibo_gas_id`) y pide el binario al gateway
 * autenticado solo cuando el usuario lo solicita. El object URL es efímero.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Eye, Flame, Loader2, UserRound, X } from 'lucide-react';
import { toast } from 'sonner';
import { obtenerDocumentoPrivado } from '@/lib/documentos/cliente';

export type TipoDocumentoPrivado = 'CEDULA' | 'RECIBO_GAS';

interface DocumentoPrivadoProps {
    docId?: string | null;
    tipo: TipoDocumentoPrivado;
    variante?: 'icono' | 'ficha';
}

const CONFIG = {
    CEDULA: {
        etiqueta: 'Cédula',
        titulo: 'Documento de Identidad',
        Icono: UserRound,
        botonIcono:
            'bg-slate-800 text-blue-400 hover:bg-blue-500/20 hover:text-white',
        acento: 'text-blue-400',
        botonPrimario: 'bg-blue-600 hover:bg-blue-500 text-white',
    },
    RECIBO_GAS: {
        etiqueta: 'Recibo de Gas',
        titulo: 'Recibo de Gas',
        Icono: Flame,
        botonIcono:
            'bg-slate-800 text-orange-400 hover:bg-orange-500/20 hover:text-white',
        acento: 'text-orange-400',
        botonPrimario: 'bg-orange-600 hover:bg-orange-500 text-white',
    },
} as const;

interface VisorDocumento {
    url: string;
    mime: string;
    nombre: string;
}

export default function DocumentoPrivado({
    docId,
    tipo,
    variante = 'icono',
}: DocumentoPrivadoProps) {
    const config = CONFIG[tipo];
    const { Icono } = config;

    const [cargando, setCargando] = useState(false);
    const [descargando, setDescargando] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [visor, setVisor] = useState<VisorDocumento | null>(null);
    const urlRef = useRef<string | null>(null);

    const revocarUrl = useCallback(() => {
        if (urlRef.current) {
            URL.revokeObjectURL(urlRef.current);
            urlRef.current = null;
        }
    }, []);

    useEffect(() => () => revocarUrl(), [revocarUrl]);

    const nombreArchivo = useCallback(() => {
        const base = config.etiqueta
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-');
        return `${base}-${docId ?? 'documento'}`;
    }, [config.etiqueta, docId]);

    const reportarError = useCallback((e: unknown) => {
        const mensaje =
            e instanceof Error
                ? e.message
                : 'No se pudo cargar el documento.';
        setError(mensaje);
        toast.error('Documento no disponible', { description: mensaje });
    }, []);

    const verDocumento = useCallback(async () => {
        if (!docId || cargando) return;
        setCargando(true);
        setError(null);
        try {
            const { blob, contentType } = await obtenerDocumentoPrivado(docId);
            revocarUrl();
            const url = URL.createObjectURL(blob);
            urlRef.current = url;
            setVisor({ url, mime: contentType, nombre: nombreArchivo() });
        } catch (e) {
            reportarError(e);
        } finally {
            setCargando(false);
        }
    }, [cargando, docId, nombreArchivo, reportarError, revocarUrl]);

    const cerrarVisor = useCallback(() => {
        setVisor(null);
        revocarUrl();
    }, [revocarUrl]);

    useEffect(() => {
        if (!visor) return;
        const alPresionar = (evento: KeyboardEvent) => {
            if (evento.key === 'Escape') cerrarVisor();
        };
        window.addEventListener('keydown', alPresionar);
        return () => window.removeEventListener('keydown', alPresionar);
    }, [visor, cerrarVisor]);

    const dispararDescarga = (url: string, nombre: string) => {
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = nombre;
        document.body.appendChild(enlace);
        enlace.click();
        document.body.removeChild(enlace);
    };

    const descargarDocumento = useCallback(async () => {
        if (!docId || descargando) return;
        if (visor) {
            dispararDescarga(visor.url, visor.nombre);
            return;
        }
        setDescargando(true);
        setError(null);
        try {
            const { blob } = await obtenerDocumentoPrivado(docId);
            const url = URL.createObjectURL(blob);
            dispararDescarga(url, nombreArchivo());
            window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
        } catch (e) {
            reportarError(e);
        } finally {
            setDescargando(false);
        }
    }, [descargando, docId, nombreArchivo, reportarError, visor]);

    const visorOverlay = visor ? (
        <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={`Vista previa: ${config.titulo}`}
            onClick={(evento) => {
                evento.stopPropagation();
                cerrarVisor();
            }}
        >
            <div
                className="w-full max-w-4xl max-h-[92vh] overflow-auto rounded-2xl border border-gray-700 bg-gray-900 shadow-2xl"
                onClick={(evento) => evento.stopPropagation()}
            >
                <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-gray-800 bg-gray-900 px-4 py-3">
                    <h3 className={`text-sm font-bold uppercase tracking-wider ${config.acento}`}>
                        {config.titulo}
                    </h3>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => dispararDescarga(visor.url, visor.nombre)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-600 bg-gray-800 px-3 py-1.5 text-xs font-semibold text-gray-200 hover:bg-gray-700"
                        >
                            <Download className="h-4 w-4" />
                            Descargar
                        </button>
                        <button
                            type="button"
                            onClick={cerrarVisor}
                            aria-label="Cerrar visor"
                            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-800 hover:text-white"
                        >
                            <X className="h-5 w-5" />
                        </button>
                    </div>
                </div>
                <div className="p-4">
                    {visor.mime.startsWith('image/') ? (
                        // Object URL local y efímero: no es una URL pública.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                            src={visor.url}
                            alt={`Vista previa de ${config.titulo}`}
                            className="mx-auto max-h-[72vh] rounded-lg object-contain"
                        />
                    ) : (
                        <div className="flex flex-col items-center gap-3 py-12 text-center">
                            <p className="text-sm text-gray-300">
                                Vista previa no disponible para este formato.
                            </p>
                            <button
                                type="button"
                                onClick={() => dispararDescarga(visor.url, visor.nombre)}
                                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold ${config.botonPrimario}`}
                            >
                                <Download className="h-4 w-4" />
                                Descargar documento
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    ) : null;

    if (variante === 'icono') {
        return (
            <>
                <button
                    type="button"
                    onClick={(evento) => {
                        evento.stopPropagation();
                        void verDocumento();
                    }}
                    disabled={!docId || cargando}
                    title={
                        docId
                            ? `Ver ${config.etiqueta}`
                            : `${config.etiqueta} pendiente`
                    }
                    aria-label={`Ver ${config.etiqueta}`}
                    className={`rounded-full p-2 transition-all disabled:cursor-not-allowed disabled:opacity-40 ${config.botonIcono}`}
                >
                    {cargando ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                        <Icono className="h-5 w-5" />
                    )}
                </button>
                {visorOverlay}
            </>
        );
    }

    return (
        <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-tight text-slate-500">
                {config.titulo}
            </p>
            <div className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-700 bg-slate-900/50 p-3">
                {docId ? (
                    <>
                        <Icono className={`h-6 w-6 ${config.acento}`} />
                        <div className="flex flex-wrap items-center justify-center gap-2">
                            <button
                                type="button"
                                onClick={() => void verDocumento()}
                                disabled={cargando}
                                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${config.botonPrimario}`}
                            >
                                {cargando ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                    <Eye className="h-3.5 w-3.5" />
                                )}
                                Ver
                            </button>
                            <button
                                type="button"
                                onClick={() => void descargarDocumento()}
                                disabled={descargando}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                            >
                                {descargando ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                    <Download className="h-3.5 w-3.5" />
                                )}
                                Descargar
                            </button>
                        </div>
                    </>
                ) : (
                    <>
                        <span className="text-xs italic text-slate-500">
                            Pendiente
                        </span>
                        <span className="text-lg">❌</span>
                    </>
                )}
            </div>
            {error && (
                <p className="text-xs text-red-400" role="alert">
                    {error}
                </p>
            )}
            {visorOverlay}
        </div>
    );
}
