import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LeadForm from "@/components/LeadForm";
import { LeadModalProvider, useLeadModal } from "@/context/LeadModalContext";
import { submitLead } from "@/app/actions";
import type { Moto } from "@/types";

vi.mock("@/app/actions", () => ({
    submitLead: vi.fn(),
}));

const MOTO_PRUEBA = {
    referencia: "TVS Sport 100",
} as unknown as Moto;

function Harness({ moto }: { moto?: Moto }) {
    const { openModal } = useLeadModal();
    return (
        <>
            <button type="button" onClick={() => openModal(moto)}>
                Abrir formulario
            </button>
            <LeadForm />
        </>
    );
}

function renderHarness(moto?: Moto) {
    return render(
        <LeadModalProvider>
            <Harness moto={moto} />
        </LeadModalProvider>
    );
}

async function abrirFormulario(
    user: ReturnType<typeof userEvent.setup>,
    moto?: Moto
) {
    renderHarness(moto);
    await user.click(screen.getByRole("button", { name: "Abrir formulario" }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog).toHaveFocus());
    return dialog;
}

async function completarFormulario(
    user: ReturnType<typeof userEvent.setup>,
    celular = "300 123 4567"
) {
    await user.type(screen.getByLabelText("¿Cómo te llamas?"), "Juan Pérez");
    await user.type(screen.getByLabelText("Tu celular (WhatsApp)"), celular);
    await user.selectOptions(
        screen.getByLabelText("¿Qué buscas?"),
        "Solicitud de Crédito"
    );
    await user.click(screen.getByRole("checkbox"));
}

describe("LeadForm render", () => {
    beforeEach(() => {
        vi.mocked(submitLead).mockReset();
        vi.stubEnv("NEXT_PUBLIC_API_URL", "https://bot.example.test");
        vi.stubEnv("NEXT_PUBLIC_BOT_API_KEY", "clave-prueba");
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    it("cerrado no renderiza portal ni ejecuta red", () => {
        const fetchSpy = vi.spyOn(globalThis, "fetch");

        renderHarness();

        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(submitLead).not.toHaveBeenCalled();
        expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("abre como diálogo accesible y cierra con Escape restaurando el foco", async () => {
        const user = userEvent.setup();
        const dialog = await abrirFormulario(user);

        expect(dialog).toHaveAttribute("aria-modal", "true");
        expect(dialog).toHaveAccessibleName("Hablemos de tu moto");

        await user.keyboard("{Escape}");

        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        await waitFor(() => {
            expect(
                screen.getByRole("button", { name: "Abrir formulario" })
            ).toHaveFocus();
        });
    });

    it("rechaza un celular que el servidor también rechazaría", async () => {
        const user = userEvent.setup();
        await abrirFormulario(user);

        await user.type(screen.getByLabelText("¿Cómo te llamas?"), "Juan Pérez");
        const celular = screen.getByLabelText("Tu celular (WhatsApp)");
        await user.type(celular, "12345");
        await user.tab();

        expect(
            await screen.findByText(
                "Ingresa un celular colombiano válido de 10 dígitos"
            )
        ).toBeVisible();
        expect(celular).toHaveAttribute("aria-invalid", "true");
        expect(
            screen.getByRole("button", { name: "Cuéntanos qué moto te gusta" })
        ).toBeDisabled();
        expect(submitLead).not.toHaveBeenCalled();
    });

    it("muestra éxito sin esperar al bot y conserva el contrato FormData", async () => {
        vi.mocked(submitLead).mockResolvedValue({ success: true });
        const fetchPendiente = new Promise<Response>(() => {});
        const fetchSpy = vi
            .spyOn(globalThis, "fetch")
            .mockImplementation(() => fetchPendiente);

        const user = userEvent.setup();
        await abrirFormulario(user, MOTO_PRUEBA);
        await completarFormulario(user);

        const submit = screen.getByRole("button", {
            name: "Cuéntanos qué moto te gusta",
        });
        await waitFor(() => expect(submit).toBeEnabled());
        await user.click(submit);

        expect(await screen.findByText("¡Mensaje enviado!")).toBeVisible();

        await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
        expect(submitLead).toHaveBeenCalledTimes(1);

        const [, formData] = vi.mocked(submitLead).mock.calls[0];
        expect(formData.get("nombre")).toBe("Juan Pérez");
        expect(formData.get("celular")).toBe("3001234567");
        expect(formData.get("moto_interest")).toBe("TVS Sport 100");
        expect(formData.get("motivo_inscripcion")).toBe("Solicitud de Crédito");
        expect(formData.get("habeas_data")).toBe("true");
        expect(formData.get("origen")).toBe("WEB_COTIZADOR_MODAL");
        expect(formData.get("chatbot_status")).toBe("ACTIVE");
        expect(formData.get("human_help_requested")).toBe("false");

        const [url, init] = fetchSpy.mock.calls[0];
        expect(url).toBe("https://bot.example.test/api/admin/campaign/start");
        expect(init?.method).toBe("POST");
        expect(init?.headers).toEqual({
            "Content-Type": "application/json",
            "X-Admin-API-Key": "clave-prueba",
        });
        expect(JSON.parse(String(init?.body))).toEqual({
            phone: "3001234567",
            name: "Juan Pérez",
            moto: "TVS Sport 100",
            template_name: "contactos_impulsa",
        });
    });

    it("muestra error del servidor sin disparar el bot", async () => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
        vi.mocked(submitLead).mockResolvedValue({
            success: false,
            message: "No se pudo guardar el lead",
        });
        const fetchSpy = vi.spyOn(globalThis, "fetch");

        const user = userEvent.setup();
        await abrirFormulario(user);
        await completarFormulario(user);

        const submit = screen.getByRole("button", {
            name: "Cuéntanos qué moto te gusta",
        });
        await waitFor(() => expect(submit).toBeEnabled());
        await user.click(submit);

        expect(await screen.findByRole("alert")).toHaveTextContent(
            "No se pudo guardar el lead"
        );
        expect(screen.queryByText("¡Mensaje enviado!")).not.toBeInTheDocument();
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(consoleError).toHaveBeenCalled();
    });
});
