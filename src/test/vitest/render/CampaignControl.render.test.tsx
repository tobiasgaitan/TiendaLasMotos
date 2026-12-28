import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CampaignControl from "@/components/admin/CampaignControl";
import { orchestrateCampaign } from "@/app/actions/bot-bridge";

vi.mock("@/app/actions/bot-bridge", () => ({
    orchestrateCampaign: vi.fn(),
}));

vi.mock("sonner", () => ({
    toast: { success: vi.fn(), error: vi.fn() },
}));

describe("CampaignControl render", () => {
    beforeEach(() => {
        vi.mocked(orchestrateCampaign).mockReset();
    });

    it("envía targets PENDING explícitos (incluye fallback docId) y NO envía limit", async () => {
        vi.mocked(orchestrateCampaign).mockResolvedValue({
            success: true,
            status: 200,
            data: { success: true, processed: 2 },
        });
        const user = userEvent.setup();

        render(
            <CampaignControl
                prospects={[
                    { id: "573001234567", celular: "573001234567", status: "PENDING" },
                    { id: "+573001234568", status: "PENDING" },
                    { id: "573009999999", celular: "573009999999", status: "IN_PROGRESS" },
                ]}
            />
        );

        expect(screen.getByText(/Destinatarios PENDING/)).toHaveTextContent("2");
        expect(screen.queryByLabelText(/Límite de Envío/)).not.toBeInTheDocument();

        await user.click(screen.getByRole("button", { name: /Iniciar Envío Masivo/ }));

        await waitFor(() => expect(orchestrateCampaign).toHaveBeenCalledTimes(1));
        const body = vi.mocked(orchestrateCampaign).mock.calls[0][0];
        expect(body).toEqual({
            targets: [
                { celular: "573001234567" },
                { celular: "+573001234568" },
            ],
            template_a: "contactos_impulsa",
            template_b: "contactos_impulsa",
            language: "en",
            phone_id: "1021779847693778",
        });
        expect(body).not.toHaveProperty("limit");
    });

    it("sin prospectos PENDING falla cerrado sin llamar al orquestador", async () => {
        const user = userEvent.setup();
        render(
            <CampaignControl
                prospects={[
                    { id: "573001234567", celular: "573001234567", status: "IN_PROGRESS" },
                ]}
            />
        );

        await user.click(screen.getByRole("button", { name: /Iniciar Envío Masivo/ }));

        expect(orchestrateCampaign).not.toHaveBeenCalled();
        expect(screen.getByText(/No hay prospectos PENDING/)).toBeInTheDocument();
    });
});
