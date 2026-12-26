import type { ReactNode } from "react";
import { MessageCircle } from "lucide-react";

interface WhatsAppCtaProps {
    href: string;
    children: ReactNode;
    className?: string;
    ariaLabel?: string;
}

/**
 * Ancla presentacional de WhatsApp.
 * No tiene estado ni dependencias de red: el href llega validado desde el servidor.
 */
export default function WhatsAppCta({
    href,
    children,
    className = "",
    ariaLabel,
}: WhatsAppCtaProps) {
    return (
        <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={ariaLabel}
            className={`inline-flex min-h-[var(--spacing-cta-mobile)] items-center justify-center gap-2 rounded-full bg-conversion-primary px-5 text-center text-base font-extrabold text-conversion-ink shadow-sm transition-colors hover:bg-conversion-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-conversion-focus focus-visible:ring-offset-2 ${className}`}
        >
            <MessageCircle aria-hidden="true" className="h-5 w-5 shrink-0" />
            <span>{children}</span>
        </a>
    );
}
