import { act } from "react";
import { render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import { LeadModalProvider } from "@/context/LeadModalContext";
import { getCatalogoMotos } from "@/lib/firestore";

vi.mock("@/lib/firestore", () => ({
    getCatalogoMotos: vi.fn(),
}));

type MotoCatalogo = Awaited<ReturnType<typeof getCatalogoMotos>>[number];

const MOTO_HERO = {
    referencia: "TVS Sport 100",
    marca: "TVS",
    imagen_url: "https://res.cloudinary.com/demo/image/upload/moto.jpg",
} as MotoCatalogo;

const NUMERO_VALIDO = "3001234567";
const URL_ESPERADA =
    "https://wa.me/573001234567?text=Hola%2C%20quiero%20cotizar%20una%20moto.%20Vengo%20desde%20la%20p%C3%A1gina%20de%20inicio.";

async function renderHome() {
    const ui = await Home();
    return render(
        <LeadModalProvider>
            {ui}
        </LeadModalProvider>
    );
}

describe("Home render", () => {
    beforeEach(() => {
        vi.stubEnv("NEXT_PUBLIC_WHATSAPP_NUMBER", NUMERO_VALIDO);
        vi.mocked(getCatalogoMotos).mockResolvedValue([MOTO_HERO]);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    it("renderiza H1 aprobado, CTAs y sticky sin ejecutar fetch", async () => {
        const fetchSpy = vi.spyOn(globalThis, "fetch");

        await renderHome();

        expect(
            screen.getByRole("heading", { level: 1, name: "Financia tu moto" })
        ).toBeVisible();
        expect(screen.getByText(/Santa Marta · Riohacha · Zona Bananera/i)).toBeVisible();
        expect(
            screen.getByText("7 de cada 10 motos se entregan a crédito")
        ).toBeVisible();
        expect(document.querySelector(".banda-tricolor")).not.toBeNull();

        const fotoHero = screen.getByRole("img", { name: /TVS Sport 100/ });
        expect(fotoHero).toHaveAttribute(
            "src",
            "https://res.cloudinary.com/demo/image/upload/moto.jpg"
        );

        const whatsappLinks = screen.getAllByRole("link", {
            name: /hablemos por whatsapp/i,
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

    it("elimina placeholders de asesor y testimonios falsos", async () => {
        await renderHome();

        expect(screen.queryByText(/Imagen placeholder/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/Video testimonial/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/Cliente Feliz/i)).not.toBeInTheDocument();
    });

    it("sin moto con imagen válida no renderiza foto ni placeholder", async () => {
        vi.mocked(getCatalogoMotos).mockResolvedValue([]);

        await renderHome();

        expect(screen.queryByRole("img")).toBeNull();
        expect(
            screen.getByText("7 de cada 10 motos se entregan a crédito")
        ).toBeVisible();
    });

    it("falla cerrado al formulario cuando el número no está configurado", async () => {
        vi.stubEnv("NEXT_PUBLIC_WHATSAPP_NUMBER", "");

        await renderHome();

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

    it("incluye el CTA sticky y el enlace WhatsApp en el HTML inicial", async () => {
        const ui = await Home();
        const html = renderToString(
            <LeadModalProvider>
                {ui}
            </LeadModalProvider>
        );

        expect(html).toContain("data-mobile-conversion-bar");
        expect(html).toContain("https://wa.me/573001234567");
        expect(html).toContain("Financia tu moto");
        expect(html).toContain("7 de cada 10 motos se entregan a crédito");
        expect(html).toContain("https://res.cloudinary.com/demo/image/upload/moto.jpg");
    });

    it("hidrata la home sin errores de consola", async () => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
        const ui = await Home();
        const container = document.createElement("div");
        container.innerHTML = renderToString(
            <LeadModalProvider>
                {ui}
            </LeadModalProvider>
        );
        document.body.appendChild(container);

        let root: Root | undefined;
        await act(async () => {
            root = hydrateRoot(
                container,
                <LeadModalProvider>
                    {ui}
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
