import { act } from "react";
import { render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import { LeadModalProvider } from "@/context/LeadModalContext";

const NUMERO_VALIDO = "3001234567";
const URL_ESPERADA =
    "https://wa.me/573001234567?text=Hola%2C%20quiero%20cotizar%20una%20moto.%20Vengo%20desde%20la%20p%C3%A1gina%20de%20inicio.";

function renderHome() {
    return render(
        <LeadModalProvider>
            <Home />
        </LeadModalProvider>
    );
}

describe("Home render", () => {
    beforeEach(() => {
        vi.stubEnv("NEXT_PUBLIC_WHATSAPP_NUMBER", NUMERO_VALIDO);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    it("renderiza H1 aprobado, CTAs y sticky sin ejecutar fetch", () => {
        const fetchSpy = vi.spyOn(globalThis, "fetch");

        renderHome();

        expect(
            screen.getByRole("heading", { level: 1, name: "Financia tu moto" })
        ).toBeVisible();
        expect(screen.getByText(/Santa Marta, Riohacha y Zona Bananera/i)).toBeVisible();

        const whatsappLinks = screen.getAllByRole("link", {
            name: /cotizar por whatsapp/i,
        });
        expect(whatsappLinks).toHaveLength(3);
        for (const link of whatsappLinks) {
            expect(link).toHaveAttribute("href", URL_ESPERADA);
            expect(link).toHaveAttribute("target", "_blank");
            expect(link).toHaveAttribute("rel", "noopener noreferrer");
        }

        const sticky = document.querySelector("[data-mobile-conversion-bar]");
        expect(sticky).not.toBeNull();
        expect(sticky).toHaveAttribute("aria-label", "Acciones rápidas de contacto");
        const stickyQueries = within(sticky as HTMLElement);
        expect(
            stickyQueries.getByRole("link", { name: "Simular mi crédito" })
        ).toHaveAttribute("href", "/presupuesto");
        expect(
            stickyQueries.queryByRole("button", { name: /cotizar/i })
        ).not.toBeInTheDocument();
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("elimina placeholders de asesor y testimonios falsos", () => {
        renderHome();

        expect(screen.queryByText(/Imagen placeholder/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/Video testimonial/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/Cliente Feliz/i)).not.toBeInTheDocument();
    });

    it("falla cerrado al formulario cuando el número no está configurado", () => {
        vi.stubEnv("NEXT_PUBLIC_WHATSAPP_NUMBER", "");

        renderHome();

        expect(document.querySelector('a[href^="https://wa.me/"]')).toBeNull();
        expect(
            screen.getByRole("button", { name: "Dejar mis datos" })
        ).toBeInTheDocument();
        expect(screen.queryByRole("link", { name: /whatsapp/i })).not.toBeInTheDocument();
        const simulateLinks = screen.getAllByRole("link", {
            name: "Simular mi crédito",
        });
        expect(simulateLinks.length).toBeGreaterThanOrEqual(2);
        for (const link of simulateLinks) {
            expect(link).toHaveAttribute("href", "/presupuesto");
        }
    });

    it("incluye el CTA sticky y el enlace WhatsApp en el HTML inicial", () => {
        const html = renderToString(
            <LeadModalProvider>
                <Home />
            </LeadModalProvider>
        );

        expect(html).toContain("data-mobile-conversion-bar");
        expect(html).toContain("https://wa.me/573001234567");
        expect(html).toContain("Financia tu moto");
    });

    it("hidrata la home sin errores de consola", async () => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
        const container = document.createElement("div");
        container.innerHTML = renderToString(
            <LeadModalProvider>
                <Home />
            </LeadModalProvider>
        );
        document.body.appendChild(container);

        let root: Root | undefined;
        await act(async () => {
            root = hydrateRoot(
                container,
                <LeadModalProvider>
                    <Home />
                </LeadModalProvider>
            );
        });

        expect(consoleError).not.toHaveBeenCalled();

        await act(async () => {
            root?.unmount();
        });
        container.remove();
    });
});
