'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { orchestrateCampaign } from '@/app/actions/bot-bridge';
import { telefonoDeProspecto } from '@/lib/bot/prospecto';

// --- Tipos y Contratos ---

/**
 * CampaignStartRequest - Contrato del body POST hacia el orquestador.
 * Contrato v3.0.0 (BOT-CAMPAIGN-TARGETS-001) — coincide con CampaignRequest
 * en app/routers/admin.py: targets explícitos, SIN limit.
 */
interface CampaignStartRequest {
    targets: Array<{ celular: string }>;
    template_a: string;
    template_b: string;
    language: string;
    /** phone_id — WhatsApp Business Account Phone ID para la línea de salida. */
    phone_id: string;
}

interface CampaignProspect {
    id: string;
    celular?: string | number | null;
    status?: string;
}

/**
 * TemplateOption - Opciones de plantilla disponibles para el dropdown.
 * Cada opción expone el nombre de la plantilla y el código de idioma requerido por Meta.
 */
interface TemplateOption {
    label: string;
    template_name: string;
    language: string;
}

const TEMPLATE_OPTIONS: TemplateOption[] = [
    { label: 'contactos_impulsa (en)', template_name: 'contactos_impulsa', language: 'en' },
    { label: 'envio_mensaje_prospectos (es_CO)', template_name: 'envio_mensaje_prospectos', language: 'es_CO' },
];

/**
 * PhoneOption — Líneas de salida de WhatsApp Business disponibles.
 * POR QUÉ: Permite seleccionar el Phone Number ID de la WABA desde el que se envía
 * la campaña, habilitando operación multi-número sin re-despliegue del backend.
 */
interface PhoneOption {
    label: string;
    phone_id: string;
}

const PHONE_OPTIONS: PhoneOption[] = [
    { label: 'Línea Principal (1021779847693778)', phone_id: '1021779847693778' },
];

// Si la Server Action no responde en 45 s, el watchdog libera el panel y registra el fallo.
const CAMPAIGN_RESPONSE_TIMEOUT_MS = 45_000;
const CAMPAIGN_TIMEOUT_ERROR = new Error('CAMPAIGN_RESPONSE_TIMEOUT');

// --- Estilos (Bypass Nuclear — sin Tailwind arbitrario) ---

const styles: Record<string, React.CSSProperties> = {
    container: {
        background: '#111827',
        border: '1px solid #374151',
        borderRadius: '16px',
        padding: '32px',
        display: 'flex',
        flexDirection: 'column',
        gap: '28px',
    },
    header: {
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
    },
    headerTitle: {
        color: '#ffffff',
        fontWeight: '700',
        fontSize: '22px',
        margin: 0,
    },
    headerSubtitle: {
        color: '#9ca3af',
        fontSize: '14px',
        margin: 0,
    },
    formGrid: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: '20px',
    },
    formGroup: {
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
    },
    label: {
        color: '#d1d5db',
        fontSize: '13px',
        fontWeight: '600',
        textTransform: 'uppercase',
        letterSpacing: '0.05em',
    },
    select: {
        background: '#1f2937',
        border: '1px solid #374151',
        borderRadius: '10px',
        color: '#f9fafb',
        fontSize: '14px',
        fontWeight: '500',
        padding: '10px 14px',
        outline: 'none',
        cursor: 'pointer',
        width: '100%',
        appearance: 'none' as const,
        WebkitAppearance: 'none' as const,
    },
    numberInput: {
        background: '#1f2937',
        border: '1px solid #374151',
        borderRadius: '10px',
        color: '#f9fafb',
        fontSize: '15px',
        fontWeight: '700',
        padding: '10px 14px',
        outline: 'none',
        width: '100%',
        boxSizing: 'border-box' as const,
    },
    launchButton: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '10px',
        background: '#16a34a',
        color: '#ffffff',
        padding: '13px 36px',
        borderRadius: '12px',
        fontWeight: '700',
        fontSize: '15px',
        border: 'none',
        cursor: 'pointer',
        transition: 'background 0.15s ease, opacity 0.15s ease',
        alignSelf: 'flex-start',
    },
    launchButtonDisabled: {
        background: '#374151',
        cursor: 'not-allowed',
        opacity: 0.7,
    },
    logArea: {
        background: '#0d1117',
        border: '1px solid #1f2937',
        borderRadius: '12px',
        padding: '20px',
        minHeight: '140px',
        fontFamily: '"Fira Code", "Cascadia Code", "Courier New", monospace',
        fontSize: '13px',
        lineHeight: '1.7',
        overflowY: 'auto' as const,
        maxHeight: '320px',
    },
    logPlaceholder: {
        color: '#4b5563',
        fontStyle: 'italic',
    },
    logConnecting: {
        color: '#fbbf24',
    },
    logSuccess: {
        color: '#34d399',
    },
    logError: {
        color: '#f87171',
    },
    metadataBadge: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        background: '#1f2937',
        border: '1px solid #374151',
        borderRadius: '8px',
        padding: '6px 12px',
        color: '#9ca3af',
        fontSize: '12px',
        fontWeight: '500',
    },
};

// --- Componente Principal ---

/**
 * CampaignControl — Panel de disparo de campañas masivas de WhatsApp.
 *
 * POR QUÉ: Este componente centraliza el control de campaña en el frontend de admin,
 * eliminando la necesidad de llamadas curl manuales al orquestador. Actúa como
 * envoltorio UI sobre el endpoint POST /api/admin/campaign/start del backend.
 *
 * Contrato: El body POST envía {targets, template_a, template_b, language, phone_id}
 * — targets explícitos de prospectos PENDING, SIN limit (contrato v3.0.0).
 */
export default function CampaignControl({
    prospects = [],
}: {
    prospects?: CampaignProspect[];
}) {
    // Línea de salida (WhatsApp Phone Number ID) — default: Línea Principal
    const [selectedPhone, setSelectedPhone] = useState('1021779847693778');

    // Dropdown selection (índice dentro de TEMPLATE_OPTIONS)
    const [selectedTemplateIdx, setSelectedTemplateIdx] = useState<number>(0);

    // Targets explícitos: todos los prospectos PENDING cargados en el panel.
    const pendingTargets = useMemo(
        () =>
            prospects
                .filter((p) => p.status === 'PENDING')
                .map((p) => ({ celular: String(telefonoDeProspecto(p)) })),
        [prospects]
    );

    // Estado del log de feedback
    const [logLines, setLogLines] = useState<{ text: string; type: 'connecting' | 'success' | 'error' | 'idle' }[]>([]);

    // Flag de petición en vuelo — previene doble disparo
    const [isSending, setIsSending] = useState(false);

    const watchdogRef = useRef<AbortController | null>(null);

    const selectedTemplate = TEMPLATE_OPTIONS[selectedTemplateIdx];

    // Al desmontar, cancela el watchdog para no actualizar estado ni lanzar un toast tardío.
    useEffect(() => {
        return () => {
            watchdogRef.current?.abort();
        };
    }, []);

    /**
     * Añade una línea al área de log con su tipo de estilo.
     */
    const appendLog = (text: string, type: 'connecting' | 'success' | 'error') => {
        setLogLines(prev => [...prev, { text, type }]);
    };

    /**
     * handleLaunch — Dispara la campaña masiva contra el orquestador.
     *
     * POR QUÉ BLOQUEANTE: La petición es síncrona (`await`) por mandato de observabilidad.
     * No usamos fire-and-forget: el log DEBE reflejar la respuesta real del servidor
     * antes de habilitar el botón nuevamente (Protocolo PVN Hardened).
     *
     * Body Contract:
     *   template_a == template_b == selectedTemplate.template_name
     *   (El orquestador usa template_a como plantilla principal — contrato actual del backend)
     */
    const handleLaunch = async () => {
        if (isSending) return;

        // Validación de targets explícitos (contrato v3: 1..500)
        if (pendingTargets.length === 0) {
            setLogLines([{ text: '⚠️ Error: No hay prospectos PENDING para enviar.', type: 'error' }]);
            toast.error('No hay prospectos PENDING para enviar.');
            return;
        }
        if (pendingTargets.length > 500) {
            setLogLines([{ text: '⚠️ Error: La campaña supera el máximo de 500 prospectos PENDING.', type: 'error' }]);
            toast.error('Máximo 500 destinatarios por campaña.');
            return;
        }

        setIsSending(true);
        setLogLines([{ text: '🔌 Conectando con el Bot...', type: 'connecting' }]);

        const requestBody: CampaignStartRequest = {
            targets: pendingTargets,
            template_a: selectedTemplate.template_name,
            template_b: selectedTemplate.template_name,
            language: selectedTemplate.language,
            phone_id: selectedPhone,
        };

        const controller = new AbortController();
        watchdogRef.current = controller;
        let watchdogFired = false;
        let timeoutId: ReturnType<typeof setTimeout> | undefined;

        try {
            appendLog(
                '📤 POST → /api/admin/campaign/start (puente server-side)',
                'connecting'
            );
            appendLog(
                `📦 Body: ${JSON.stringify(requestBody)}`,
                'connecting'
            );

            // WEB-SEC-BOT-KEY-EXPOSURE-001: Server Action con guard admin;
            // la clave del bot permanece en el servidor.
            const campaignPromise = orchestrateCampaign(requestBody);

            // Si el watchdog gana y la acción rechaza después, el rechazo queda trazado en consola.
            campaignPromise.catch((err: unknown) => {
                if (watchdogFired || controller.signal.aborted) {
                    console.error('[CampaignControl] watchdog: promesa perdedora rechazada', err);
                }
            });

            const timeoutPromise = new Promise<never>((_, reject) => {
                timeoutId = setTimeout(() => {
                    watchdogFired = true;
                    reject(CAMPAIGN_TIMEOUT_ERROR);
                }, CAMPAIGN_RESPONSE_TIMEOUT_MS);
                controller.signal.addEventListener(
                    'abort',
                    () => {
                        if (timeoutId !== undefined) clearTimeout(timeoutId);
                    },
                    { once: true }
                );
            });

            const result = await Promise.race([
                campaignPromise,
                timeoutPromise,
            ]);

            if (controller.signal.aborted) return;

            // Blindaje de Observabilidad HTTP (Zero-Silent-Failures)
            // Si el servidor devuelve un status !== 2xx, mostramos el body crudo.
            if (!result.success) {
                appendLog(
                    `❌ HTTP ${result.status ?? 'sin estado'}`,
                    'error'
                );
                appendLog(
                    `📋 Cuerpo del error: ${result.errorBody ?? result.message ?? 'sin detalle'}`,
                    'error'
                );
                toast.error(
                    result.status
                        ? `Error HTTP ${result.status}. Revisa el log.`
                        : (result.message ?? 'No se pudo disparar la campaña.')
                );
                return;
            }

            appendLog('✅ Respuesta del servidor:', 'success');
            appendLog(JSON.stringify(result.data, null, 2), 'success');
            toast.success('Campaña masiva disparada.');

        } catch (err: unknown) {
            if (controller.signal.aborted) return;

            if (err === CAMPAIGN_TIMEOUT_ERROR) {
                const seconds = CAMPAIGN_RESPONSE_TIMEOUT_MS / 1000;
                appendLog(
                    `⏱ Sin respuesta del servidor tras ${seconds} s. Recarga la página (Ctrl+Shift+R) y vuelve a intentar.`,
                    'error'
                );
                toast.error('Sin respuesta del servidor. Recarga la página.');
                console.error(
                    '[CampaignControl] watchdog: sin respuesta de orchestrateCampaign tras',
                    `${seconds} s`
                );
                return;
            }

            // Captura errores de red (sin conexión, timeout)
            const message = err instanceof Error ? err.message : String(err);
            appendLog(`❌ Error de red: ${message}`, 'error');
            toast.error(message ? `Error de red: ${message}` : 'Error de red.');
        } finally {
            if (timeoutId !== undefined) clearTimeout(timeoutId);
            if (watchdogRef.current === controller) {
                watchdogRef.current = null;
            }
            if (!controller.signal.aborted) {
                setIsSending(false);
            }
        }
    };

    const getLogStyle = (type: string): React.CSSProperties => {
        if (type === 'connecting') return styles.logConnecting;
        if (type === 'success') return styles.logSuccess;
        if (type === 'error') return styles.logError;
        return styles.logPlaceholder;
    };

    return (
        <div style={styles.container}>
            {/* Header */}
            <div style={styles.header}>
                <h2 style={styles.headerTitle}>🚀 Panel de Envío Masivo</h2>
                <p style={styles.headerSubtitle}>
                    Dispara una campaña de WhatsApp a los prospectos seleccionados con estado <strong style={{ color: '#fbbf24' }}>PENDING</strong>.
                </p>
            </div>

            {/* Controles */}
            <div style={styles.formGrid}>
                {/* Dropdown: Línea de Salida (phone_id) */}
                <div style={styles.formGroup}>
                    <label htmlFor="campaign-phone-select" style={styles.label}>
                        Línea de Salida (WhatsApp ID)
                    </label>
                    <select
                        id="campaign-phone-select"
                        style={styles.select}
                        value={selectedPhone}
                        onChange={(e) => setSelectedPhone(e.target.value)}
                        disabled={isSending}
                    >
                        {PHONE_OPTIONS.map((opt) => (
                            <option key={opt.phone_id} value={opt.phone_id}>
                                {opt.label}
                            </option>
                        ))}
                    </select>
                </div>

                {/* Dropdown: Plantilla */}
                <div style={styles.formGroup}>
                    <label htmlFor="campaign-template-select" style={styles.label}>
                        Plantilla de Mensaje
                    </label>
                    <select
                        id="campaign-template-select"
                        style={styles.select}
                        value={selectedTemplateIdx}
                        onChange={(e) => setSelectedTemplateIdx(Number(e.target.value))}
                        disabled={isSending}
                    >
                        {TEMPLATE_OPTIONS.map((opt, idx) => (
                            <option key={opt.template_name} value={idx}>
                                {opt.label}
                            </option>
                        ))}
                    </select>
                </div>

            </div>

            {/* Metadata preview */}
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' as const }}>
                <span style={styles.metadataBadge}>
                    🗣️ Idioma: <strong style={{ color: '#e5e7eb' }}>{selectedTemplate.language}</strong>
                </span>
                <span style={styles.metadataBadge}>
                    📋 Plantilla: <strong style={{ color: '#e5e7eb' }}>{selectedTemplate.template_name}</strong>
                </span>
                <span style={styles.metadataBadge}>
                    🎯 Destinatarios PENDING: <strong style={{ color: '#e5e7eb' }}>{pendingTargets.length}</strong>
                </span>
            </div>

            {/* Botón de acción */}
            <button
                id="campaign-launch-btn"
                style={{
                    ...styles.launchButton,
                    ...(isSending ? styles.launchButtonDisabled : {}),
                }}
                onClick={handleLaunch}
                disabled={isSending}
            >
                {isSending ? (
                    <>
                        <span
                            style={{
                                display: 'inline-block',
                                width: '16px',
                                height: '16px',
                                border: '2px solid rgba(255,255,255,0.3)',
                                borderTopColor: '#ffffff',
                                borderRadius: '50%',
                                animation: 'spin 0.8s linear infinite',
                            }}
                        />
                        Enviando...
                    </>
                ) : (
                    '🚀 Iniciar Envío Masivo'
                )}
            </button>

            {/* Área de Log */}
            <div>
                <div role="heading" aria-level={4} style={{ ...styles.label, display: 'block', marginBottom: '10px' }}>
                    📡 Log de Ejecución
                </div>
                <div style={styles.logArea}>
                    {logLines.length === 0 ? (
                        <span style={styles.logPlaceholder}>
                            El log de la campaña aparecerá aquí al iniciar el envío...
                        </span>
                    ) : (
                        logLines.map((line, idx) => (
                            <div key={idx} style={getLogStyle(line.type)}>
                                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontFamily: 'inherit' }}>
                                    {line.text}
                                </pre>
                            </div>
                        ))
                    )}
                </div>
            </div>

            {/* Spinner keyframe — inyectado como style tag para evitar dependencia CSS global */}
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
    );
}
