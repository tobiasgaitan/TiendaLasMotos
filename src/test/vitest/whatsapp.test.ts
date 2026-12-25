import { describe, expect, it } from "vitest";
import {
    construirUrlWhatsApp,
    normalizarNumeroWhatsApp,
} from "@/lib/utils/whatsapp";

describe("whatsapp utils", () => {
    it("normaliza un móvil colombiano de 10 dígitos anteponiendo 57", () => {
        expect(normalizarNumeroWhatsApp("300 123 4567")).toBe("573001234567");
        expect(normalizarNumeroWhatsApp("+57 (300) 123-4567")).toBe("573001234567");
    });

    it("acepta el formato internacional 57 + 10 dígitos", () => {
        expect(normalizarNumeroWhatsApp("573001234567")).toBe("573001234567");
    });

    it("rechaza números ausentes o inválidos para fallar cerrado", () => {
        expect(normalizarNumeroWhatsApp(undefined)).toBeNull();
        expect(normalizarNumeroWhatsApp("")).toBeNull();
        expect(normalizarNumeroWhatsApp("12345")).toBeNull();
        expect(normalizarNumeroWhatsApp("57300123456")).toBeNull();
        expect(normalizarNumeroWhatsApp("5730012345678")).toBeNull();
    });

    it("construye la URL wa.me con el mensaje codificado", () => {
        expect(construirUrlWhatsApp("3001234567", "Hola, quiero cotizar")).toBe(
            "https://wa.me/573001234567?text=Hola%2C%20quiero%20cotizar"
        );
    });

    it("devuelve null si el número no es válido", () => {
        expect(construirUrlWhatsApp("000", "Hola")).toBeNull();
    });
});
