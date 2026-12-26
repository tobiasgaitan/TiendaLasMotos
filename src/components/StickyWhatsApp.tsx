"use client";

import Link from "next/link";
import { useLeadModal } from "@/context/LeadModalContext";
import WhatsAppCta from "./WhatsAppCta";

interface StickyWhatsAppProps {
    whatsappUrl: string | null;
}

/**
 * Barra de conversión móvil persistente.
 *
 * - Se renderiza desde el servidor (la isla solo hidrata el fallback del formulario).
 * - No ejecuta red en el primer render.
 * - Primario conversacional: "Hablemos por WhatsApp"; secundario: "Simular mi crédito" hacia /presupuesto.
 * - Si no hay URL válida de WhatsApp falla cerrado hacia el simulador y el formulario.
 */
export default function StickyWhatsApp({ whatsappUrl }: StickyWhatsAppProps) {
    const { openModal } = useLeadModal();

    const primaryActionClasses =
        "min-h-[var(--spacing-cta-mobile)] min-w-0 flex-1 rounded-full px-4 text-sm font-extrabold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-conversion-focus focus-visible:ring-offset-2 sm:text-base";

    const secondaryLinkClasses =
        "inline-flex min-h-[var(--spacing-touch-min)] shrink-0 items-center justify-center rounded-full border border-brand-blue bg-white px-4 text-sm font-bold text-brand-blue transition-colors hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-conversion-focus focus-visible:ring-offset-2";

    return (
        <aside
            data-mobile-conversion-bar
            aria-label="Acciones rápidas de contacto"
            className="fixed inset-x-0 bottom-0 z-[var(--z-sticky-conversion)] border-t border-slate-200 bg-white/95 px-3 shadow-[0_-8px_24px_rgba(15,23,42,0.14)] backdrop-blur md:hidden"
            style={{ paddingBottom: "calc(0.625rem + var(--safe-area-bottom))" }}
        >
            <div aria-hidden="true" className="banda-tricolor-cta -mx-3 h-2.5" />
            <div className="mx-auto flex max-w-lg items-center gap-2 pt-2.5">
                {whatsappUrl ? (
                    <>
                        <WhatsAppCta
                            href={whatsappUrl}
                            ariaLabel="Hablemos por WhatsApp"
                            className={primaryActionClasses}
                        >
                            Hablemos por WhatsApp
                        </WhatsAppCta>
                        <Link href="/presupuesto" className={secondaryLinkClasses}>
                            Simular mi crédito
                        </Link>
                    </>
                ) : (
                    <>
                        <Link
                            href="/presupuesto"
                            className={`${primaryActionClasses} inline-flex items-center justify-center bg-conversion-primary text-conversion-ink transition-colors hover:bg-conversion-primary-hover`}
                        >
                            Simular mi crédito
                        </Link>
                        <button
                            type="button"
                            onClick={() => openModal()}
                            className={secondaryLinkClasses}
                        >
                            Dejar mis datos
                        </button>
                    </>
                )}
            </div>
        </aside>
    );
}
