"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CheckCircle2, Loader2, X } from "lucide-react";
import { createPortal } from "react-dom";
import { useLeadModal } from "@/context/LeadModalContext";
import { submitLead } from "@/app/actions";

/**
 * Validación cliente alineada con submitLead:
 * el servidor exige 10 dígitos móviles colombianos (3XXXXXXXXX) o 57 + 10 dígitos.
 */
const clientSchema = z.object({
    nombre: z
        .string()
        .trim()
        .min(3, "El nombre es muy corto")
        .max(120, "El nombre es demasiado largo"),
    celular: z
        .string()
        .trim()
        .refine(
            (valor) => /^(3\d{9}|573\d{9})$/.test(valor.replace(/\D/g, "")),
            "Ingresa un celular colombiano válido de 10 dígitos"
        ),
    motivo_inscripcion: z.enum(
        [
            "Solicitud de Crédito",
            "Pago de Contado",
            "Asesoría General",
            "Repuestos/Accesorios",
        ],
        { message: "Selecciona un motivo" }
    ),
    habeas_data: z.boolean().refine((valor) => valor === true, {
        message: "Debes aceptar la política de datos",
    }),
});

type ClientFormSchema = z.infer<typeof clientSchema>;

interface BotNotificationPayload {
    phone: string;
    name: string;
    moto: string;
}

/**
 * Dispara el orquestador del bot sin bloquear la confirmación al usuario.
 * Mantiene exactamente URL, cabeceras y cuerpo del contrato existente.
 */
function notificarBotEnSegundoPlano({ phone, name, moto }: BotNotificationPayload) {
    try {
        const cloudRunUrl = process.env.NEXT_PUBLIC_API_URL || "";
        void fetch(`${cloudRunUrl}/api/admin/campaign/start`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Admin-API-Key": process.env.NEXT_PUBLIC_BOT_API_KEY || "",
            },
            body: JSON.stringify({
                phone,
                name,
                moto,
                template_name: "contactos_impulsa",
            }),
        }).catch((botError) => {
            console.error("Error disparando el webhook del bot:", botError);
        });
    } catch (botError) {
        console.error("Error disparando el webhook del bot:", botError);
    }
}

/**
 * LeadForm Component
 *
 * Modal de captura de leads. Guarda en Firestore mediante submitLead y confirma
 * al usuario en cuanto el lead queda persistido; el aviso al bot corre en segundo plano.
 */
export default function LeadForm() {
    const { isOpen, closeModal, selectedMoto } = useLeadModal();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitSuccess, setSubmitSuccess] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const dialogRef = useRef<HTMLDivElement>(null);

    const {
        register,
        handleSubmit,
        formState: { errors, isValid },
        reset,
    } = useForm<ClientFormSchema>({
        resolver: zodResolver(clientSchema),
        mode: "onTouched",
        reValidateMode: "onChange",
    });

    const resetAndClose = useCallback(() => {
        setSubmitError(null);
        setSubmitSuccess(false);
        reset();
        closeModal();
    }, [closeModal, reset]);

    // Enfoca el diálogo, bloquea el scroll de fondo y atrapa el foco mientras está abierto.
    useEffect(() => {
        if (!isOpen) return;

        const previousFocus =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        dialogRef.current?.focus();

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.preventDefault();
                const isBusy = dialogRef.current?.querySelector('form[aria-busy="true"]');
                if (!isBusy) {
                    resetAndClose();
                }
                return;
            }

            if (event.key !== "Tab") return;

            const dialog = dialogRef.current;
            if (!dialog) return;

            const focusable = dialog.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            );

            if (focusable.length === 0) {
                event.preventDefault();
                dialog.focus();
                return;
            }

            const first = focusable[0];
            const last = focusable[focusable.length - 1];

            if (event.shiftKey) {
                if (document.activeElement === first || document.activeElement === dialog) {
                    event.preventDefault();
                    last.focus();
                }
            } else if (document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener("keydown", handleKeyDown);

        return () => {
            document.removeEventListener("keydown", handleKeyDown);
            document.body.style.overflow = previousOverflow;
            previousFocus?.focus();
        };
    }, [isOpen, resetAndClose]);

    // Cierra automáticamente tras mostrar la confirmación.
    useEffect(() => {
        if (!submitSuccess) return;
        const timer = setTimeout(() => {
            resetAndClose();
        }, 3000);
        return () => clearTimeout(timer);
    }, [submitSuccess, resetAndClose]);

    const onSubmit = async (data: ClientFormSchema) => {
        setIsSubmitting(true);
        setSubmitError(null);

        try {
            const cleanPhone = data.celular.replace(/\D/g, "");
            const moto = selectedMoto ? selectedMoto.referencia : "General";

            const formData = new FormData();
            formData.append("nombre", data.nombre.trim());
            formData.append("celular", cleanPhone);
            formData.append("moto_interest", moto);
            formData.append("motivo_inscripcion", data.motivo_inscripcion);
            formData.append("habeas_data", String(data.habeas_data));
            formData.append("origen", "WEB_COTIZADOR_MODAL");
            formData.append("chatbot_status", "ACTIVE");
            formData.append("human_help_requested", "false");

            const result = await submitLead({ success: false }, formData);

            if (!result.success) {
                throw new Error(result.message || "Error al procesar el registro");
            }

            // El lead ya está persistido: confirmar primero y avisar al bot sin bloquear.
            setSubmitSuccess(true);
            notificarBotEnSegundoPlano({
                phone: cleanPhone,
                name: data.nombre.trim(),
                moto,
            });
        } catch (error: unknown) {
            console.error("Error submitting lead:", error);
            setSubmitError(
                error instanceof Error
                    ? error.message
                    : "Hubo un error al enviar tus datos. Por favor intenta de nuevo."
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    if (!isOpen) return null;

    return createPortal(
        <div
            className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !isSubmitting) {
                    resetAndClose();
                }
            }}
        >
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="lead-form-title"
                tabIndex={-1}
                className="relative flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-slate-700 bg-slate-900 font-body text-white shadow-2xl outline-none sm:max-h-[90dvh] sm:rounded-2xl"
                style={{ paddingBottom: "var(--safe-area-bottom)" }}
            >
                <div className="flex items-start justify-between gap-3 border-b border-slate-800 p-5 sm:p-6">
                    <div>
                        <h2 id="lead-form-title" className="font-display text-2xl font-semibold uppercase tracking-wide text-white">
                            {selectedMoto ? `Hablemos de tu ${selectedMoto.referencia}` : "Hablemos de tu moto"}
                        </h2>
                        <p className="mt-1 text-sm text-slate-400">
                            Déjanos tus datos y te respondemos en minutos.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={resetAndClose}
                        disabled={isSubmitting}
                        aria-label="Cerrar formulario"
                        className="-mr-1 -mt-1 inline-flex min-h-[var(--spacing-touch-min)] min-w-[var(--spacing-touch-min)] shrink-0 items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-conversion-primary disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <X aria-hidden="true" className="h-6 w-6" />
                    </button>
                </div>

                <div className="overflow-y-auto p-5 sm:p-6">
                    {submitSuccess ? (
                        <div
                            role="status"
                            className="rounded-xl border border-green-800 bg-green-900/20 p-6 text-center"
                        >
                            <div className="mx-auto mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-green-600 shadow-lg shadow-green-900/50">
                                <CheckCircle2 aria-hidden="true" className="h-6 w-6 text-white" />
                            </div>
                            <h3 className="mb-2 font-display text-xl font-semibold uppercase tracking-wide text-white">¡Mensaje enviado!</h3>
                            <p className="text-slate-300">
                                Un asesor te escribe por WhatsApp en minutos.
                            </p>
                        </div>
                    ) : (
                        <form
                            onSubmit={handleSubmit(onSubmit)}
                            className="space-y-4"
                            aria-busy={isSubmitting || undefined}
                            noValidate
                        >
                            <div>
                                <label
                                    htmlFor="nombre"
                                    className="mb-1.5 block text-sm font-medium text-slate-200"
                                >
                                    ¿Cómo te llamas?
                                </label>
                                <input
                                    {...register("nombre")}
                                    type="text"
                                    id="nombre"
                                    autoComplete="name"
                                    maxLength={120}
                                    placeholder="Ej: Juan Pérez"
                                    aria-invalid={errors.nombre ? true : undefined}
                                    aria-describedby={errors.nombre ? "nombre-error" : undefined}
                                    className={`min-h-[var(--spacing-touch-min)] w-full rounded-xl border bg-slate-950 px-4 text-base text-white placeholder:text-slate-500 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-orange-500 ${
                                        errors.nombre ? "border-red-500" : "border-slate-700"
                                    }`}
                                />
                                {errors.nombre ? (
                                    <p id="nombre-error" className="mt-1.5 text-sm text-red-300">
                                        {errors.nombre.message}
                                    </p>
                                ) : null}
                            </div>

                            <div>
                                <label
                                    htmlFor="celular"
                                    className="mb-1.5 block text-sm font-medium text-slate-200"
                                >
                                    Tu celular (WhatsApp)
                                </label>
                                <input
                                    {...register("celular")}
                                    type="tel"
                                    id="celular"
                                    inputMode="tel"
                                    autoComplete="tel"
                                    maxLength={20}
                                    placeholder="Ej: 300 123 4567"
                                    aria-invalid={errors.celular ? true : undefined}
                                    aria-describedby={errors.celular ? "celular-error" : undefined}
                                    className={`min-h-[var(--spacing-touch-min)] w-full rounded-xl border bg-slate-950 px-4 text-base text-white placeholder:text-slate-500 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-orange-500 ${
                                        errors.celular ? "border-red-500" : "border-slate-700"
                                    }`}
                                />
                                {errors.celular ? (
                                    <p id="celular-error" className="mt-1.5 text-sm text-red-300">
                                        {errors.celular.message}
                                    </p>
                                ) : null}
                            </div>

                            <div>
                                <label
                                    htmlFor="motivo_inscripcion"
                                    className="mb-1.5 block text-sm font-medium text-slate-200"
                                >
                                    ¿Qué buscas?
                                </label>
                                <select
                                    {...register("motivo_inscripcion")}
                                    id="motivo_inscripcion"
                                    defaultValue=""
                                    aria-invalid={errors.motivo_inscripcion ? true : undefined}
                                    aria-describedby={
                                        errors.motivo_inscripcion ? "motivo_inscripcion-error" : undefined
                                    }
                                    className={`min-h-[var(--spacing-touch-min)] w-full appearance-none rounded-xl border bg-slate-950 px-4 text-base text-white focus:border-transparent focus:outline-none focus:ring-2 focus:ring-orange-500 ${
                                        errors.motivo_inscripcion ? "border-red-500" : "border-slate-700"
                                    }`}
                                >
                                    <option value="" disabled>
                                        Selecciona una opción
                                    </option>
                                    <option value="Solicitud de Crédito">Solicitud de Crédito</option>
                                    <option value="Pago de Contado">Pago de Contado</option>
                                    <option value="Asesoría General">Asesoría General</option>
                                    <option value="Repuestos/Accesorios">Repuestos / Accesorios</option>
                                </select>
                                {errors.motivo_inscripcion ? (
                                    <p
                                        id="motivo_inscripcion-error"
                                        className="mt-1.5 text-sm text-red-300"
                                    >
                                        {errors.motivo_inscripcion.message}
                                    </p>
                                ) : null}
                            </div>

                            <div>
                                <label
                                    htmlFor="habeas_data"
                                    className={`flex min-h-[var(--spacing-touch-min)] cursor-pointer items-start gap-3 rounded-xl border bg-slate-950/60 p-3 ${
                                        errors.habeas_data ? "border-red-500" : "border-slate-800"
                                    }`}
                                >
                                    <input
                                        {...register("habeas_data")}
                                        type="checkbox"
                                        id="habeas_data"
                                        aria-invalid={errors.habeas_data ? true : undefined}
                                        aria-describedby={errors.habeas_data ? "habeas_data-error" : undefined}
                                        className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-600 bg-slate-900 text-orange-500 focus:ring-2 focus:ring-orange-500 focus:ring-offset-slate-900"
                                    />
                                    <span className="text-sm leading-snug text-slate-300">
                                        Acepto la{" "}
                                        <a
                                            href="/politica-de-privacidad"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={(event) => event.stopPropagation()}
                                            className="font-medium text-orange-300 underline hover:text-orange-200"
                                        >
                                            política de tratamiento de datos personales
                                        </a>{" "}
                                        y autorizo el contacto vía WhatsApp.
                                    </span>
                                </label>
                                {errors.habeas_data ? (
                                    <p id="habeas_data-error" className="mt-1.5 text-sm text-red-300">
                                        {errors.habeas_data.message}
                                    </p>
                                ) : null}
                            </div>

                            {submitError ? (
                                <div
                                    role="alert"
                                    className="rounded-xl border border-red-800 bg-red-900/20 p-3 text-sm text-red-200"
                                >
                                    {submitError}
                                </div>
                            ) : null}

                            <button
                                type="submit"
                                disabled={isSubmitting || !isValid}
                                className="inline-flex min-h-[var(--spacing-cta-mobile)] w-full items-center justify-center gap-2 rounded-xl bg-conversion-primary px-4 py-4 font-display text-lg font-semibold uppercase tracking-wide text-conversion-ink shadow-lg shadow-black/30 transition-colors hover:bg-conversion-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                {isSubmitting ? (
                                    <>
                                        <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
                                        Enviando...
                                    </>
                                ) : (
                                    "Cuéntanos qué moto te gusta"
                                )}
                            </button>

                            <p className="text-center text-xs leading-relaxed text-slate-400">
                                Respuesta en minutos. Tus datos se usan solo para contactarte.
                            </p>
                        </form>
                    )}
                </div>
            </div>
        </div>,
        document.body
    );
}
