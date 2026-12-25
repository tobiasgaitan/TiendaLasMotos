const WHATSAPP_MESSAGE_DEFAULT = "Hola, quiero cotizar una moto";

/**
 * Normaliza un número de WhatsApp colombiano al formato internacional
 * requerido por wa.me (57 + 10 dígitos móviles).
 *
 * Acepta 10 dígitos que inicien por 3 o 12 dígitos que inicien por 573.
 * Cualquier otro valor se considera inválido y devuelve null.
 */
export function normalizarNumeroWhatsApp(numero: string | null | undefined): string | null {
    if (!numero) return null;

    const digits = numero.replace(/\D/g, "");

    if (/^3\d{9}$/.test(digits)) {
        return `57${digits}`;
    }

    if (/^573\d{9}$/.test(digits)) {
        return digits;
    }

    return null;
}

/**
 * Construye una URL de wa.me con mensaje prellenado.
 * Devuelve null si el número no es válido para fallar cerrado.
 */
export function construirUrlWhatsApp(
    numero: string | null | undefined,
    mensaje: string = WHATSAPP_MESSAGE_DEFAULT
): string | null {
    const normalized = normalizarNumeroWhatsApp(numero);
    if (!normalized) return null;

    const text = mensaje.trim() || WHATSAPP_MESSAGE_DEFAULT;
    return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}
