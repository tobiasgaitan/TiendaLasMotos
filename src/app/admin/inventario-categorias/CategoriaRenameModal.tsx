'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, AlertTriangle, Loader2, PencilLine } from 'lucide-react';
import { toast } from 'sonner';
import ModalWrapper from '@/components/admin/ModalWrapper';
import { useAuth } from '@/context/AuthContext';
import { renombrarCategoriaRepuesto } from './actions/renombrarCategoria';
import {
    RENOMBRE_LIMITE_REFERENCIAS,
    renombrarCategoriaRepuestoSchema,
} from '@/lib/actions/categorias-repuestos-schemas';
import { normalizarNombreCategoria } from '@/lib/inventario/categorias';
import type { CategoriaRepuestoDTO } from '@/types/categorias-repuestos';

interface CategoriaRenameModalProps {
    categoria: CategoriaRepuestoDTO | null;
    onClose: () => void;
    onRenombrada: () => Promise<void>;
}

function mensajeDeRespuesta(
    message: string | undefined,
    fallback: string
): string {
    if (typeof message === 'string' && message.trim()) {
        return message;
    }
    return fallback;
}

/**
 * WEB-INV-053 — Confirmación de rename de categoría canónica.
 *
 * El rename migra en una sola transacción el campo `nombre` de la categoría y
 * el campo `categoria` de los repuestos referenciados. Si hay más de
 * RENOMBRE_LIMITE_REFERENCIAS documentos, la Server Action falla cerrada y la
 * UI muestra el mensaje.
 */
export default function CategoriaRenameModal({
    categoria,
    onClose,
    onRenombrada,
}: CategoriaRenameModalProps) {
    const { user } = useAuth();
    const [nuevoNombre, setNuevoNombre] = useState('');
    const [renombrando, setRenombrando] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        setNuevoNombre(categoria?.nombre ?? '');
        setRenombrando(false);
        setError(null);
    }, [categoria]);

    const nombreNormalizado = normalizarNombreCategoria(nuevoNombre);
    const sinCambios =
        categoria !== null && nombreNormalizado === categoria.nombre;

    function cerrar(): void {
        if (renombrando) return;
        onClose();
    }

    async function handleSubmit(
        event: FormEvent<HTMLFormElement>
    ): Promise<void> {
        event.preventDefault();
        if (!categoria) return;

        setError(null);

        const usuario = user;
        if (!usuario) {
            setError('Sesión inválida. Vuelve a iniciar sesión.');
            return;
        }

        const validacion = renombrarCategoriaRepuestoSchema.safeParse({
            clave: categoria.clave,
            nombre: categoria.nombre,
            nuevoNombre,
        });
        if (!validacion.success) {
            setError(
                validacion.error.issues[0]?.message ??
                    'Revisa el nuevo nombre de la categoría.'
            );
            return;
        }
        if (validacion.data.nuevoNombre === categoria.nombre) {
            setError('El nuevo nombre debe ser distinto al actual.');
            return;
        }

        setRenombrando(true);
        try {
            const idToken = await usuario.getIdToken();
            const resultado = await renombrarCategoriaRepuesto(
                validacion.data,
                { uid: usuario.uid, idToken }
            );

            if (!resultado.success) {
                const mensaje = mensajeDeRespuesta(
                    resultado.message,
                    'No se pudo renombrar la categoría.'
                );
                setError(mensaje);
                toast.error(mensaje);
                return;
            }

            toast.success(
                resultado.idempotente
                    ? 'Sin cambios en la categoría.'
                    : 'Categoría renombrada.'
            );
            await onRenombrada();
            onClose();
        } catch (errorRenombrar) {
            console.error(
                '[inventario-categorias-ui] renombrarCategoria falló:',
                errorRenombrar
            );
            const mensaje =
                errorRenombrar instanceof Error &&
                errorRenombrar.message.trim()
                    ? errorRenombrar.message
                    : 'No se pudo renombrar la categoría.';
            setError(mensaje);
            toast.error(mensaje);
        } finally {
            setRenombrando(false);
        }
    }

    return (
        <ModalWrapper
            isOpen={categoria !== null}
            onClose={cerrar}
            title="Renombrar categoría"
            maxWidth="520px"
        >
            {categoria ? (
                <form onSubmit={handleSubmit} className="space-y-4 p-6">
                    <div className="flex items-start gap-3 rounded-xl border border-amber-900/70 bg-amber-950/30 p-4 text-sm text-amber-100">
                        <AlertTriangle
                            aria-hidden="true"
                            className="mt-0.5 h-5 w-5 shrink-0"
                        />
                        <div className="space-y-1">
                            <p className="font-semibold">
                                ¿Renombrar «{categoria.nombre}»?
                            </p>
                            <p>
                                Se actualizarán la categoría y los repuestos que
                                la referencian en una sola transacción. Si hay
                                más de {RENOMBRE_LIMITE_REFERENCIAS} documentos
                                referenciados, la acción se rechaza y requiere
                                un ticket de migración masiva.
                            </p>
                            <p>
                                La clave interna ({categoria.clave}) no cambia.
                            </p>
                        </div>
                    </div>

                    <div>
                        <label
                            htmlFor="categoria-nuevo-nombre"
                            className="block text-xs font-semibold uppercase tracking-wide text-gray-400"
                        >
                            Nuevo nombre
                        </label>
                        <input
                            id="categoria-nuevo-nombre"
                            type="text"
                            value={nuevoNombre}
                            maxLength={100}
                            disabled={renombrando}
                            autoFocus
                            onChange={(event) =>
                                setNuevoNombre(event.target.value)
                            }
                            placeholder="Ej. BOMBILLERÍA"
                            className="mt-1.5 w-full rounded-lg border border-gray-700 bg-gray-950/80 px-3 py-2.5 text-sm text-white placeholder:text-gray-600 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                        />
                        <p className="mt-1.5 text-xs text-gray-500">
                            Se guarda en mayúsculas. Debe ser único entre las
                            categorías.
                        </p>
                    </div>

                    {error ? (
                        <div
                            role="alert"
                            className="flex items-start gap-2 rounded-xl border border-red-900/70 bg-red-950/30 p-3 text-sm text-red-100"
                        >
                            <AlertCircle
                                aria-hidden="true"
                                className="mt-0.5 h-4 w-4 shrink-0"
                            />
                            <span>{error}</span>
                        </div>
                    ) : null}

                    <div className="flex justify-end gap-2">
                        <button
                            type="button"
                            onClick={cerrar}
                            disabled={renombrando}
                            className="rounded-lg border border-gray-700 px-4 py-2 text-sm font-semibold text-gray-200 transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={
                                renombrando ||
                                !nombreNormalizado ||
                                sinCambios
                            }
                            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {renombrando ? (
                                <Loader2
                                    aria-hidden="true"
                                    className="h-4 w-4 animate-spin"
                                />
                            ) : (
                                <PencilLine
                                    aria-hidden="true"
                                    className="h-4 w-4"
                                />
                            )}
                            Renombrar
                        </button>
                    </div>
                </form>
            ) : null}
        </ModalWrapper>
    );
}
