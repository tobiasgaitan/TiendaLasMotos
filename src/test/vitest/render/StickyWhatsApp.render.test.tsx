import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import StickyWhatsApp from "@/components/StickyWhatsApp";
import { LeadModalProvider, useLeadModal } from "@/context/LeadModalContext";

const URL_WHATSAPP =
    "https://wa.me/573001234567?text=Hola%2C%20quiero%20cotizar%20una%20moto";

function ModalProbe() {
    const { isOpen } = useLeadModal();
    return <span data-testid="modal-state">{isOpen ? "abierto" : "cerrado"}</span>;
}

function renderSticky(whatsappUrl: string | null) {
    return render(
        <LeadModalProvider>
            <StickyWhatsApp whatsappUrl={whatsappUrl} />
            <ModalProbe />
        </LeadModalProvider>
    );
}

describe("StickyWhatsApp render", () => {
    it("muestra WhatsApp primario y Simular mi crédito hacia /presupuesto", () => {
        renderSticky(URL_WHATSAPP);

        const whatsappLink = screen.getByRole("link", { name: "Hablemos por WhatsApp" });
        expect(whatsappLink).toHaveAttribute("href", URL_WHATSAPP);
        expect(whatsappLink).toHaveAttribute("target", "_blank");
        expect(whatsappLink).toHaveAttribute("rel", "noopener noreferrer");
        expect(whatsappLink.className).toContain("min-h-[var(--spacing-cta-mobile)]");

        const simulateLink = screen.getByRole("link", { name: "Simular mi crédito" });
        expect(simulateLink).toHaveAttribute("href", "/presupuesto");
        expect(simulateLink.className).toContain("min-h-[var(--spacing-touch-min)]");
        expect(screen.getByTestId("modal-state")).toHaveTextContent("cerrado");
    });

    it("falla cerrado al simulador y al formulario cuando no hay URL", async () => {
        const user = userEvent.setup();
        renderSticky(null);

        expect(document.querySelector('a[href^="https://wa.me/"]')).toBeNull();
        expect(screen.getByRole("link", { name: "Simular mi crédito" })).toHaveAttribute(
            "href",
            "/presupuesto"
        );

        await user.click(screen.getByRole("button", { name: "Dejar mis datos" }));
        expect(screen.getByTestId("modal-state")).toHaveTextContent("abierto");
    });

    it("no llama a fetch al renderizar", () => {
        const fetchSpy = vi.spyOn(globalThis, "fetch");
        renderSticky(URL_WHATSAPP);
        expect(fetchSpy).not.toHaveBeenCalled();
    });
});
