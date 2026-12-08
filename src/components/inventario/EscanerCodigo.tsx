'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
    AlertCircle,
    ImageUp,
    Loader2,
    RefreshCw,
    X,
} from 'lucide-react';
import { toast } from 'sonner';
import ModalWrapper from '@/components/admin/ModalWrapper';
import { useAuth } from '@/context/AuthContext';
import { storage } from '@/lib/firebase';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { extraerStoragePath } from '@/lib/actions/inventario-schemas';
import {
    conTimeout,
    TIMEOUT_ANALISIS_MS,
} from '@/lib/inventario/timeout';
import {
    validarCodigoEscaneado,
    type OrigenEscaneoCodigo,
} from '@/lib/inventario/codigos-escaneados';
import { extraerCodigoDeImagen } from '@/app/admin/inventario-repuestos/actions/extraerCodigoDeImagen';

const MAX_BYTES_FOTO = 5 * 1024 * 1024;
const TIEMPO_MAX_ESCANEO_MS = 20_000;
const MAX_DIMENSION_FOTO = 2_000;

export const RESTRICCIONES_CAMARA_ALTA_RESOLUCION = {
    video: {
        facingMode: 'environment',
        width: { ideal: 1920 },
        height: { ideal: 1080 },
    },
} satisfies MediaStreamConstraints;

export const RESTRICCIONES_CAMARA_POR_DEFECTO = {
    video: true,
} satisfies MediaStreamConstraints;

const EXTENSION_POR_MIME: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
};

type FaseEscaner =
    | 'iniciando'
    | 'escaneando'
    | 'fallo'
    | 'foto'
    | 'analizando';

interface EscanerCodigoProps {
    isOpen: boolean;
    origen: OrigenEscaneoCodigo;
    onClose: () => void;
    onDetected: (codigo: string) => void;
}

function mensajeDeError(error: unknown, fallback: string): string {
    if (error instanceof Error && error.message.trim()) {
        return error.message;
    }
    return fallback;
}

function esTimeout(error: unknown): boolean {
    return (
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError')
    );
}

function mensajeCamara(error: unknown): string {
    if (error instanceof Error) {
        if (error.name === 'NotAllowedError') {
            return 'No se pudo acceder a la cámara. Revisa los permisos del navegador o usa una foto.';
        }
        if (error.name === 'NotFoundError') {
            return 'No se encontró una cámara disponible. Usa una foto.';
        }
        if (
            error.name === 'NotSupportedError' ||
            error.name === 'OverconstrainedError'
        ) {
            return 'Este navegador no permite escanear con cámara. Usa una foto.';
        }
    }
    return 'No se pudo iniciar la cámara. Usa una foto o reintenta.';
}

function esFalloDeRestricciones(error: unknown): boolean {
    const nombre =
        typeof error === 'object' && error !== null && 'name' in error
            ? String(error.name)
            : '';

    return (
        nombre === 'OverconstrainedError' ||
        nombre === 'ConstraintNotSatisfiedError'
    );
}

async function convertirAJpeg(file: File): Promise<Blob> {
    if (
        typeof createImageBitmap !== 'function' ||
        typeof document === 'undefined'
    ) {
        return file;
    }

    try {
        const bitmap = await createImageBitmap(file, {
            imageOrientation: 'from-image',
        });
        const escala = Math.min(
            1,
            MAX_DIMENSION_FOTO / Math.max(bitmap.width, bitmap.height)
        );
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * escala));
        canvas.height = Math.max(1, Math.round(bitmap.height * escala));

        const contexto = canvas.getContext('2d');
        if (!contexto) {
            bitmap.close();
            return file;
        }

        contexto.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();

        const blob = await new Promise<Blob | null>((resolve) => {
            canvas.toBlob(resolve, 'image/jpeg', 0.9);
        });

        return blob ?? file;
    } catch (error) {
        console.error(
            '[escaner-codigo] no se pudo convertir la foto a JPEG:',
            error instanceof Error ? error.message : 'error desconocido'
        );
        return file;
    }
}

export default function EscanerCodigo({
    isOpen,
    origen,
    onClose,
    onDetected,
}: EscanerCodigoProps) {
    const { user } = useAuth();
    const [fase, setFase] = useState<FaseEscaner>('iniciando');
    const [mensaje, setMensaje] = useState<string | null>(null);
    const [intento, setIntento] = useState(0);
    const [archivo, setArchivo] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);

    const videoRef = useRef<HTMLVideoElement | null>(null);
    const controlsRef = useRef<{ stop: () => void } | null>(null);
    const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const procesandoRef = useRef(false);
    const analisisSeqRef = useRef(0);
    const previewRef = useRef<string | null>(null);
    const onDetectedRef = useRef(onDetected);
    const onCloseRef = useRef(onClose);

    useEffect(() => {
        onDetectedRef.current = onDetected;
        onCloseRef.current = onClose;
    }, [onDetected, onClose]);

    function detenerCamara(): void {
        if (timeoutRef.current !== null) {
            clearTimeout(timeoutRef.current);
            timeoutRef.current = null;
        }

        controlsRef.current?.stop();
        controlsRef.current = null;

        const video = videoRef.current;
        if (video) {
            const stream = video.srcObject;
            if (
                typeof MediaStream !== 'undefined' &&
                stream instanceof MediaStream
            ) {
                for (const track of stream.getTracks()) {
                    track.stop();
                }
            }
            video.srcObject = null;
        }
    }

    useEffect(() => {
        if (!isOpen) return;

        let cancelado = false;
        procesandoRef.current = false;
        setFase('iniciando');
        setMensaje(null);
        setArchivo(null);

        const iniciar = async (): Promise<void> => {
            try {
                if (
                    typeof navigator === 'undefined' ||
                    !navigator.mediaDevices?.getUserMedia
                ) {
                    const error = new Error('Cámara no soportada');
                    error.name = 'NotSupportedError';
                    throw error;
                }

                const { BrowserMultiFormatReader } = await import(
                    '@zxing/browser'
                );
                const { BarcodeFormat, DecodeHintType } = await import(
                    '@zxing/library'
                );
                if (cancelado) return;

                const hints = new Map();
                hints.set(DecodeHintType.POSSIBLE_FORMATS, [
                    BarcodeFormat.QR_CODE,
                    BarcodeFormat.EAN_13,
                    BarcodeFormat.CODE_128,
                    BarcodeFormat.EAN_8,
                    BarcodeFormat.CODE_39,
                    BarcodeFormat.DATA_MATRIX,
                ]);

                const lector = new BrowserMultiFormatReader(hints);
                const video = videoRef.current;
                if (!video) {
                    throw new Error('No se pudo preparar la vista de cámara.');
                }

                const alDetectar: Parameters<
                    typeof lector.decodeFromConstraints
                >[2] = (resultado) => {
                    if (
                        cancelado ||
                        procesandoRef.current ||
                        !resultado
                    ) {
                        return;
                    }

                    const validado = validarCodigoEscaneado(
                        resultado.getText()
                    );
                    if (!validado.ok) {
                        setMensaje(validado.mensaje);
                        return;
                    }

                    procesandoRef.current = true;
                    detenerCamara();
                    onDetectedRef.current(validado.codigo);
                    onCloseRef.current();
                };

                let controls: Awaited<
                    ReturnType<typeof lector.decodeFromConstraints>
                >;
                try {
                    controls = await lector.decodeFromConstraints(
                        RESTRICCIONES_CAMARA_ALTA_RESOLUCION,
                        video,
                        alDetectar
                    );
                } catch (error) {
                    if (!esFalloDeRestricciones(error)) throw error;

                    controls = await lector.decodeFromConstraints(
                        RESTRICCIONES_CAMARA_POR_DEFECTO,
                        video,
                        alDetectar
                    );
                }

                if (cancelado) {
                    controls.stop();
                    return;
                }

                controlsRef.current = controls;
                setFase('escaneando');

                timeoutRef.current = setTimeout(() => {
                    if (cancelado || procesandoRef.current) return;
                    detenerCamara();
                    setFase('fallo');
                    setMensaje(
                        'No se detectó ningún código en 20 segundos. Usa una foto o reintenta.'
                    );
                }, TIEMPO_MAX_ESCANEO_MS);
            } catch (error) {
                if (cancelado) return;
                detenerCamara();
                setFase('fallo');
                setMensaje(mensajeCamara(error));
            }
        };

        void iniciar();

        return () => {
            cancelado = true;
            detenerCamara();
        };
    }, [isOpen, intento]);

    useEffect(() => {
        if (isOpen) return;
        analisisSeqRef.current += 1;
        if (previewRef.current) {
            URL.revokeObjectURL(previewRef.current);
            previewRef.current = null;
        }
        setArchivo(null);
        setPreviewUrl(null);
        setMensaje(null);
        setFase('iniciando');
    }, [isOpen]);

    useEffect(() => {
        return () => {
            if (previewRef.current) {
                URL.revokeObjectURL(previewRef.current);
                previewRef.current = null;
            }
        };
    }, []);

    function cerrar(): void {
        analisisSeqRef.current += 1;
        detenerCamara();
        onCloseRef.current();
    }

    function reintentarCamara(): void {
        detenerCamara();
        if (previewRef.current) {
            URL.revokeObjectURL(previewRef.current);
            previewRef.current = null;
        }
        setPreviewUrl(null);
        setMensaje(null);
        setArchivo(null);
        setFase('iniciando');
        setIntento((actual) => actual + 1);
    }

    function seleccionarArchivo(event: ChangeEvent<HTMLInputElement>): void {
        const seleccionado = event.target.files?.[0] ?? null;
        event.target.value = '';
        if (!seleccionado) return;

        if (!EXTENSION_POR_MIME[seleccionado.type]) {
            setMensaje('Formato no permitido. Usa una imagen JPG, PNG o WebP.');
            return;
        }

        if (seleccionado.size <= 0) {
            setMensaje('La imagen está vacía. Intenta seleccionarla de nuevo.');
            return;
        }

        if (seleccionado.size > MAX_BYTES_FOTO) {
            setMensaje('La foto debe pesar máximo 5 MB.');
            return;
        }

        detenerCamara();

        if (previewRef.current) {
            URL.revokeObjectURL(previewRef.current);
        }

        const url = URL.createObjectURL(seleccionado);
        previewRef.current = url;
        setArchivo(seleccionado);
        setPreviewUrl(url);
        setMensaje(null);
        setFase('foto');
    }

    async function analizarFoto(): Promise<void> {
        if (!archivo || fase === 'analizando') return;

        const usuario = user;
        const email = usuario?.email?.trim().toLowerCase() ?? '';
        if (!usuario || !email) {
            setMensaje('Sesión inválida. Vuelve a iniciar sesión.');
            return;
        }

        const secuencia = analisisSeqRef.current + 1;
        analisisSeqRef.current = secuencia;
        setFase('analizando');
        setMensaje(null);

        try {
            const jpeg = await convertirAJpeg(archivo);
            if (secuencia !== analisisSeqRef.current) return;

            if (jpeg.type !== 'image/jpeg') {
                throw new Error(
                    'No se pudo preparar la foto como JPG. Usa una imagen JPG.'
                );
            }

            if (jpeg.size <= 0 || jpeg.size > MAX_BYTES_FOTO) {
                throw new Error('La foto debe pesar máximo 5 MB.');
            }

            const storagePath = `inventario_repuestos/${email}/escaneo-${Date.now()}.jpg`;
            const storageRef = ref(storage, storagePath);

            await uploadBytes(storageRef, jpeg, {
                contentType: 'image/jpeg',
            });
            const url = await getDownloadURL(storageRef);
            const pathEnUrl = extraerStoragePath(url);
            if (!pathEnUrl || pathEnUrl !== storagePath) {
                throw new Error(
                    'La URL de la foto no coincide con la ruta subida.'
                );
            }

            const idToken = await usuario.getIdToken();
            const resultado = await conTimeout(
                extraerCodigoDeImagen(
                    { foto_url: url, origen },
                    { uid: usuario.uid, idToken }
                ),
                TIMEOUT_ANALISIS_MS,
                'El análisis tardó demasiado. Inténtalo de nuevo.'
            );

            if (secuencia !== analisisSeqRef.current) return;

            if (!resultado.success) {
                setFase('foto');
                setMensaje(resultado.message);
                toast.error(resultado.message);
                return;
            }

            const validado = validarCodigoEscaneado(resultado.codigo);
            if (!validado.ok) {
                setFase('foto');
                setMensaje(
                    validado.mensaje ??
                        'No se pudo leer un código válido en la foto.'
                );
                return;
            }

            procesandoRef.current = true;
            onDetectedRef.current(validado.codigo);
            onCloseRef.current();
        } catch (error) {
            if (secuencia !== analisisSeqRef.current) return;
            const mensajeError = esTimeout(error)
                ? 'El análisis tardó demasiado. Inténtalo de nuevo.'
                : mensajeDeError(
                      error,
                      'No se pudo analizar la foto. Inténtalo de nuevo.'
                  );
            setFase('foto');
            setMensaje(mensajeError);
            toast.error(mensajeError);
        }
    }

    const mostrarVideo = fase === 'iniciando' || fase === 'escaneando';

    const textoPorOrigen: Record<OrigenEscaneoCodigo, string> = {
        filtro:
            'Apunta la cámara al código QR o de barras. El código se aplicará al filtro de Referencia Alternativa.',
        'filtro-referencia':
            'Apunta la cámara al código QR o de barras. El código se aplicará al filtro de Referencia.',
        creacion:
            'Apunta la cámara al código QR o de barras. El código se normaliza y valida antes de agregarse a las referencias alternativas.',
        edicion:
            'Apunta la cámara al código QR o de barras. El código se normaliza y valida antes de agregarse o reemplazarse en las referencias alternativas.',
    };

    return (
        <ModalWrapper
            isOpen={isOpen}
            onClose={cerrar}
            title="Escanear código"
            maxWidth="560px"
        >
            <div className="space-y-4 p-6">
                <p className="text-xs leading-relaxed text-gray-400">
                    {textoPorOrigen[origen]}
                </p>

                {mostrarVideo ? (
                    <div className="relative overflow-hidden rounded-xl border border-gray-700 bg-black">
                        <video
                            ref={videoRef}
                            muted
                            playsInline
                            autoPlay
                            aria-label="Vista previa de la cámara para escanear el código"
                            className="h-64 w-full object-cover"
                        />
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <div className="h-36 w-56 rounded-lg border-2 border-red-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                        </div>
                        <p
                            role="status"
                            className="absolute inset-x-0 bottom-0 bg-black/70 px-3 py-2 text-center text-xs font-semibold text-white"
                        >
                            {fase === 'iniciando'
                                ? 'Iniciando cámara…'
                                : 'Buscando código…'}
                        </p>
                    </div>
                ) : null}

                {fase === 'fallo' ? (
                    <div
                        role="alert"
                        className="flex items-start gap-2 rounded-xl border border-amber-900/70 bg-amber-950/30 p-3 text-sm text-amber-100"
                    >
                        <AlertCircle
                            aria-hidden="true"
                            className="mt-0.5 h-4 w-4 shrink-0"
                        />
                        <p className="leading-relaxed">
                            {mensaje ??
                                'La cámara no está disponible. Usa una foto.'}
                        </p>
                    </div>
                ) : null}

                {previewUrl ? (
                    <div className="overflow-hidden rounded-xl border border-gray-700 bg-gray-950">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            src={previewUrl}
                            alt="Vista previa de la foto para analizar"
                            className="max-h-56 w-full object-contain"
                        />
                    </div>
                ) : null}

                {fase === 'foto' || fase === 'analizando' ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-800 bg-gray-950/60 p-3">
                        <p className="text-xs text-gray-400">
                            {archivo
                                ? `${archivo.name} · ${Math.max(
                                      1,
                                      Math.round(archivo.size / 1024)
                                  )} KB`
                                : 'Selecciona una foto del código.'}
                        </p>
                        <button
                            type="button"
                            onClick={() => {
                                void analizarFoto();
                            }}
                            disabled={fase === 'analizando' || !archivo}
                            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {fase === 'analizando' ? (
                                <Loader2
                                    aria-hidden="true"
                                    className="h-4 w-4 animate-spin"
                                />
                            ) : (
                                <ImageUp
                                    aria-hidden="true"
                                    className="h-4 w-4"
                                />
                            )}
                            {fase === 'analizando'
                                ? 'Analizando…'
                                : 'Analizar foto'}
                        </button>
                    </div>
                ) : null}

                {mensaje && fase !== 'fallo' ? (
                    <p
                        role="alert"
                        className="flex items-start gap-2 rounded-lg border border-red-900/60 bg-red-950/30 px-3 py-2 text-xs leading-relaxed text-red-100"
                    >
                        <AlertCircle
                            aria-hidden="true"
                            className="mt-0.5 h-4 w-4 shrink-0"
                        />
                        {mensaje}
                    </p>
                ) : null}

                <div className="flex flex-col-reverse gap-2 border-t border-gray-800 pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-2">
                        <label
                            htmlFor="escaner-codigo-foto"
                            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-xs font-semibold text-gray-200 transition-colors hover:border-gray-500 hover:text-white"
                        >
                            <ImageUp
                                aria-hidden="true"
                                className="h-4 w-4"
                            />
                            Usar foto (IA)
                            <input
                                id="escaner-codigo-foto"
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                capture="environment"
                                onChange={seleccionarArchivo}
                                disabled={fase === 'analizando'}
                                className="sr-only"
                            />
                        </label>

                        {fase === 'fallo' ? (
                            <button
                                type="button"
                                onClick={reintentarCamara}
                                className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-xs font-semibold text-gray-200 transition-colors hover:border-gray-500 hover:text-white"
                            >
                                <RefreshCw
                                    aria-hidden="true"
                                    className="h-4 w-4"
                                />
                                Reintentar cámara
                            </button>
                        ) : null}
                    </div>

                    <button
                        type="button"
                        onClick={cerrar}
                        disabled={fase === 'analizando'}
                        className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-700 px-3 py-2 text-xs font-semibold text-gray-200 transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <X aria-hidden="true" className="h-4 w-4" />
                        Cerrar
                    </button>
                </div>
            </div>
        </ModalWrapper>
    );
}
