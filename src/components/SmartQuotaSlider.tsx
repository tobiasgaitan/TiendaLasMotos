"use client";

import { useState, useEffect, useMemo } from "react";
import Image from "next/image";
import { Moto, Lead } from "@/types";
import { City, SoatRate, FinancialEntity, FinancialMatrix } from "@/types/financial";
import { calculateQuote, QuoteResult } from "@/lib/utils/calculator";
import { routeFinancialEntities, RoutingProfile } from "@/lib/utils/routing";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { submitLead } from "@/app/actions";
import { FINANCIAL_SCENARIOS } from "@/lib/constants";

interface Props {
    motos: Moto[];
    cities?: City[]; // Deprecated
    soatRates: SoatRate[];
    financialEntities: FinancialEntity[];
}

export default function SmartQuotaSlider({ motos, soatRates, financialEntities: allFinancialEntities }: Props) {
    // Default to first moto if available
    const [selectedMotoId, setSelectedMotoId] = useState<string>(motos?.[0]?.id || "");

    // [NEW] Mode State
    const [saleMode, setSaleMode] = useState<'credit' | 'cash'>('credit');

    // Filter Scenarios based on Mode
    const availableScenarios = useMemo(() => {
        return FINANCIAL_SCENARIOS.filter(s => s.method === saleMode);
    }, [saleMode]);

    // Auto-select first scenario when mode changes
    const [selectedScenarioId, setSelectedScenarioId] = useState<string>(availableScenarios[0]?.id || FINANCIAL_SCENARIOS[0].id);

    // Sync Scenario Selection with Mode Change
    useEffect(() => {
        // If current selected scenario is not in available list, switch it
        const current = FINANCIAL_SCENARIOS.find(s => s.id === selectedScenarioId);
        if (current && current.method !== saleMode) {
            setSelectedScenarioId(availableScenarios[0]?.id || selectedScenarioId);
        }
    }, [saleMode, availableScenarios, selectedScenarioId]);

    // User Contact State
    const [userName, setUserName] = useState("");
    const [userPhone, setUserPhone] = useState("");
    const [habeasAccepted, setHabeasAccepted] = useState(false);

    // Profiling State (Only for Credit)
    const [userProfile, setUserProfile] = useState<RoutingProfile>({
        age: null,
        income: "",
        activity: "",
        reported: false
    });

    const [hasInteractedWithProfile, setHasInteractedWithProfile] = useState(false);

    // Routing Logic (Only relevant for Credit)
    const routingResult = useMemo(() => {
        return routeFinancialEntities(userProfile, allFinancialEntities);
    }, [userProfile, allFinancialEntities]);

    const availableEntities = routingResult.suitableEntities;

    // Financial Entity Selection
    const [selectedFinancialId, setSelectedFinancialId] = useState<string>("");

    useEffect(() => {
        if (saleMode === 'credit') {
            if (availableEntities && availableEntities.length > 0) {
                if (!availableEntities.find(e => e.id === selectedFinancialId)) {
                    setSelectedFinancialId(availableEntities[0].id);
                }
            } else {
                setSelectedFinancialId("");
            }
        }
    }, [availableEntities, selectedFinancialId, saleMode]);

    const [months, setMonths] = useState<number>(48);
    const [downPayment, setDownPayment] = useState<number>(0);
    const [downPaymentStr, setDownPaymentStr] = useState<string>("");

    // [NEW] Cash Mode Discount
    const [discount, setDiscount] = useState<number>(0);
    const [discountStr, setDiscountStr] = useState<string>("");

    const [quote, setQuote] = useState<QuoteResult | null>(null);
    const [matrix, setMatrix] = useState<FinancialMatrix>({ rows: [], lastUpdated: "" });
    const [isSaving, setIsSaving] = useState(false);
    const [isExempt, setIsExempt] = useState(false); // [NEW] Manual Exemption

    // Search State
    const [filterText, setFilterText] = useState("");

    // Filtered Motos Logic
    const filteredMotos = useMemo(() => {
        if (!Array.isArray(motos)) return [];
        return motos.filter(m =>
            m.referencia.toLowerCase().includes(filterText.toLowerCase()) ||
            m.marca.toLowerCase().includes(filterText.toLowerCase())
        );
    }, [motos, filterText]);

    // Ensure selectedMotoId is valid
    useEffect(() => {
        if (filteredMotos.length > 0 && !filteredMotos.find(m => m.id === selectedMotoId)) {
            setSelectedMotoId(filteredMotos[0].id);
        }
    }, [filterText, filteredMotos]);

    const selectedMoto = Array.isArray(motos) ? motos.find(m => m.id === selectedMotoId) : undefined;

    const activeScenario = FINANCIAL_SCENARIOS.find(s => s.id === selectedScenarioId) || FINANCIAL_SCENARIOS[0];
    const isCredit = saleMode === 'credit';

    // Initial Matrix Fetch
    useEffect(() => {
        const fetchMatrix = async () => {
            try {
                const docRef = doc(db, 'financial_config/general/global_params/global_params');
                const snap = await getDoc(docRef);
                if (snap.exists()) {
                    setMatrix(snap.data() as FinancialMatrix || { rows: [], lastUpdated: "" });
                }
            } catch (e) {
                console.error("Error fetching matrix", e);
            }
        };
        fetchMatrix();
    }, []);

    // Update Default Down Payment (10%) when moto changes
    // [STRICT] This effect must only run when selectedMotoId changes.
    // Guardrail: Do not reset if other params (like matrix loading later) change,
    // unless it's a fresh moto selection.
    useEffect(() => {
        if (!selectedMoto) return;
        const ratio = (matrix as any)?.default_down_payment_ratio ?? 0.10;
        const def = Math.floor(selectedMoto.precio * ratio);
        setDownPayment(def);
        setDownPaymentStr(def.toLocaleString('es-CO'));

        // Reset Discount
        setDiscount(0);
        setDiscountStr("");

        // Auto-Exempt Logc
        const isPatineta = selectedMoto.category?.toUpperCase() === 'PATINETA'
            || selectedMoto.referencia.toUpperCase().includes('PATINETA')
            || selectedMoto.referencia.toUpperCase().includes('ECOMAD')
            || selectedMoto.exemptRegistration === true;

        setIsExempt(isPatineta);

    }, [selectedMotoId]); // Keeping only selectedMotoId to protect user autonomy.

    // Director's rule: cash discount is fixed at 2% of the moto price.
    useEffect(() => {
        if (!selectedMoto) return;
        const val = saleMode === 'cash' ? Math.floor(selectedMoto.precio * 0.02) : 0;
        setDiscount(val);
        setDiscountStr(val > 0 ? val.toLocaleString('es-CO') : "");
    }, [saleMode, selectedMotoId]);

    // Calculate Quote
    useEffect(() => {
        if (!selectedMoto) return;

        const financialEntity = availableEntities.find(f => f.id === selectedFinancialId);

        // Allow calculation even if no entity for Credit (returns null or partial?)
        // calculateQuote handles undefined entity gracefully for 'cash' but for 'credit' it might be needed.

        const mockCity: City = {
            id: activeScenario.id,
            name: activeScenario.cityName,
            department: 'Magdalena',
            isActive: true,
            documentationFee: 0
        };

        const result = calculateQuote(
            selectedMoto,
            mockCity,
            soatRates,
            activeScenario.method,
            isCredit ? financialEntity : undefined,
            months,
            downPayment,
            matrix,
            isExempt
        );

        setQuote(result);
    }, [selectedScenarioId, selectedFinancialId, months, downPayment, selectedMoto, soatRates, availableEntities, matrix, activeScenario, isCredit, isExempt, saleMode]);

    // Validation
    const validateContact = (requireProfile = false) => {
        if (!userName.trim() || userPhone.length < 7) {
            alert("⚠️ Requerido: Por favor ingresa el Nombre Completo y WhatsApp del cliente.");
            return false;
        }
        if (!habeasAccepted) {
            alert("⚠️ Requerido: Debes aceptar la política de tratamiento de datos.");
            return false;
        }
        // Mirror of submitLead's server-side rules so the user gets the
        // specific reason instead of the generic catch alert.
        if (requireProfile && !/^(3\d{9}|573\d{9})$/.test(userPhone.replace(/\D/g, ''))) {
            alert("El celular debe ser válido (10 dígitos)");
            return false;
        }
        if (requireProfile && userName.trim().length < 3) {
            alert("El nombre debe tener al menos 3 caracteres");
            return false;
        }
        // Empty or underage credit profiles block submit; no-quota leads still
        // register as RECHAZADO_AUTO.
        if (requireProfile && isCredit && (userProfile.age === null || userProfile.age === undefined || userProfile.age < 18)) {
            alert(routingResult.reason || "Perfil incompleto: completa la edad del cliente antes de continuar.");
            return false;
        }
        return true;
    };

    // PDF Generation
    const handlePDF = async () => {
        if (!quote || !selectedMoto) return;
        if (!validateContact()) return;

        setIsSaving(true);
        try {
            // Dynamic Import to avoid SSR issues
            const { generateQuotationPDF } = await import('@/lib/pdf/generator');

            await generateQuotationPDF({
                moto: selectedMoto,
                quoteResult: quote,
                customerName: userName,
                customerPhone: userPhone,
                isCredit: isCredit,
                months: months,
                downPayment: downPayment,
                discount: discount
            });
        } catch (e) {
            console.error(e);
            alert("Error generando PDF");
        } finally {
            setIsSaving(false);
        }
    };

    // WhatsApp Handler [MODIFICADO PARA ORQUESTADOR IA]
    const handleWhatsapp = async () => {
        if (!quote || !selectedMoto) return;
        if (!validateContact(true)) return;

        setIsSaving(true);
        const cleanPhone = userPhone.replace(/\D/g, '');

        try {
            // 1. [ESTRICTO] Preparar FormData para Centralización v8.0.0
            const formData = new FormData();
            formData.append("nombre", userName);
            formData.append("celular", userPhone); // submitLead se encarga de normalizar a 57...
            formData.append("moto_interest", selectedMoto.referencia);
            formData.append("motivo_inscripcion", isCredit ? 'Solicitud de Crédito' : 'Pago de Contado');
            formData.append("habeas_data", "true");
            formData.append("origen", 'WEB_COTIZADOR_PRO');
            
            // Metadatos adicionales para perfilamiento e IA (Solo si interactuó)
            formData.append("ciudad", activeScenario.cityName || "No especificada");
            formData.append("chatbot_status", 'ACTIVE');
            formData.append("human_help_requested", "false");
            
            if (hasInteractedWithProfile) {
                if (userProfile.age !== null) formData.append("edad", String(userProfile.age));
                if (userProfile.income) formData.append("ingresos_mensuales", String(userProfile.income));
                if (userProfile.activity) formData.append("actividad_economica", String(userProfile.activity));
                formData.append("reportado_datacredito", String(userProfile.reported));
            }
            
            formData.append("eligibility_status", isCredit ? (routingResult.status === 'Eligible' ? 'APTO' : 'RECHAZADO_AUTO') : 'N/A');

            // 2. Ejecutar Server Action (Single Source of Truth)
            const result = await submitLead({ success: false }, formData);

            if (!result.success) {
                throw new Error(result.message || "Error al procesar el registro");
            }

            // 3. El orquestador IA se detona server-side dentro de submitLead
            // (after()) — WEB-SEC-BOT-KEY-EXPOSURE-001: sin clave en el cliente.

            // 4. Feedback Interfaz de Usuario
            alert("✅ Cotización registrada. El Asesor IA enviará la información a tu WhatsApp en segundos.");

        } catch (e: any) {
            console.error("[ERROR FIREBASE/FETCH]", e);
            alert(`Error crítico al procesar la solicitud: ${e.message || 'Error desconocido'}`);
        } finally {
            setIsSaving(false);
        }
    };

    if (!selectedMoto) return null;

    return (
        <div className="bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200" suppressHydrationWarning>
            {/* HERDER */}
            <div className={`p-6 text-white text-center relative transition-colors duration-500 ${isCredit ? 'bg-brand-blue' : 'bg-green-600'}`}>
                <h3 className="text-2xl font-bold uppercase tracking-wide flex items-center justify-center gap-2">
                    {isCredit ? 'Simulador de Crédito' : 'Cotizador de Contado'}
                </h3>
                <p className="text-white/80 text-sm">Versión Profesional V23.1</p>
                {quote?.matchIdentifier && (
                    <div className="absolute top-2 right-2 bg-black/30 px-2 py-1 rounded text-[10px] font-mono opacity-70 hover:opacity-100">
                        {quote.matchIdentifier}
                    </div>
                )}
            </div>

            <div className="p-6 space-y-6">

                {/* --- MOTO IMAGE --- */}
                <div className="relative w-full h-56 -mt-2 mb-4 rounded-3xl overflow-hidden bg-gradient-to-br from-white to-slate-50 border border-slate-100 shadow-[inset_0_2px_10px_rgba(0,0,0,0.02)] group">
                    {selectedMoto?.imagen_url ? (
                        <Image
                            src={selectedMoto.imagen_url}
                            alt={selectedMoto.referencia}
                            fill
                            className="object-contain p-6 group-hover:scale-105 transition-transform duration-1000 ease-out"
                            unoptimized
                        />
                    ) : (
                        <div className="flex flex-col items-center justify-center h-full text-slate-300 font-black uppercase tracking-tighter opacity-40">
                            <span className="text-5xl mb-2">🏍️</span>
                            <span className="text-[10px] tracking-[0.2em]">{selectedMoto?.referencia}</span>
                        </div>
                    )}
                    <div className="absolute top-4 right-4 bg-brand-blue/5 backdrop-blur-md px-4 py-1.5 rounded-full border border-brand-blue/10 shadow-sm">
                        <span className="text-[10px] font-black text-brand-blue tracking-widest uppercase">
                            {selectedMoto?.marca}
                        </span>
                    </div>
                    <div className="absolute bottom-0 left-0 right-0 h-1/4 bg-gradient-to-t from-white/80 to-transparent pointer-events-none"></div>
                </div>

                {/* --- TOGGLE MODE --- */}
                <div className="bg-slate-100 p-1 rounded-xl flex relative">
                    <button
                        onClick={() => setSaleMode('credit')}
                        className={`flex-1 py-3 rounded-lg text-sm font-bold uppercase transition-all z-10 ${isCredit ? 'bg-white shadow-md text-brand-blue' : '!text-black hover:text-gray-900 bg-slate-200'}`}
                    >
                        Financiación
                    </button>
                    <button
                        onClick={() => setSaleMode('cash')}
                        className={`flex-1 py-3 rounded-lg text-sm font-bold uppercase transition-all z-10 ${!isCredit ? 'bg-white shadow-md text-green-700' : '!text-black hover:text-gray-900 bg-slate-200'}`}
                    >
                        De Contado
                    </button>
                </div>

                {/* --- MOTO & SEARCH --- */}
                <div>
                    <label htmlFor="slider-buscar-moto" className="text-xs font-bold text-slate-500 uppercase mb-1 block">Vehículo</label>
                    <input
                        id="slider-buscar-moto"
                        type="text"
                        placeholder="Buscar moto..."
                        className="w-full p-3 mb-2 border border-slate-300 rounded-xl bg-slate-50 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-blue"
                        value={filterText}
                        onChange={(e) => setFilterText(e.target.value)}
                    />
                    <select
                        id="slider-moto-select"
                        aria-label="Seleccionar moto"
                        className="w-full p-3 border border-slate-300 rounded-xl bg-slate-50 font-bold text-slate-900 focus:ring-2 focus:ring-brand-blue outline-none"
                        value={selectedMotoId}
                        onChange={(e) => setSelectedMotoId(e.target.value)}
                    >
                        {Array.isArray(filteredMotos) && filteredMotos.map(m => (
                            <option key={m.id} value={m.id}>{m.referencia}</option>
                        ))}
                    </select>
                </div>

                {/* --- CONTACT INFO (REQUIRED) --- */}
                <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="slider-cliente" className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Cliente *</label>
                            <input id="slider-cliente" type="text" placeholder="Nombre Completo" value={userName} onChange={e => setUserName(e.target.value)}
                                className="w-full p-3 border border-slate-300 rounded-xl text-sm font-bold text-slate-900" />
                        </div>
                        <div>
                            <label htmlFor="slider-whatsapp" className="block text-[10px] font-bold text-slate-500 uppercase mb-1">WhatsApp *</label>
                            <input id="slider-whatsapp" type="tel" placeholder="300 000 0000" value={userPhone} onChange={e => setUserPhone(e.target.value)}
                                className="w-full p-3 border border-slate-300 rounded-xl text-sm font-bold text-slate-900" />
                        </div>
                    </div>
                    <label htmlFor="slider-habeas" className="flex items-start gap-2 cursor-pointer bg-slate-50 p-2 rounded-lg border border-slate-200">
                        <input
                            id="slider-habeas"
                            type="checkbox"
                            checked={habeasAccepted}
                            onChange={e => setHabeasAccepted(e.target.checked)}
                            className="mt-1 rounded text-brand-blue"
                        />
                        <span className="text-[10px] text-slate-500 leading-tight">
                            Acepto el tratamiento de mis datos y autorizo el contacto comercial.
                        </span>
                    </label>
                </div>

                {/* --- PROFILING (CREDIT ONLY) --- */}
                {isCredit && (
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                        <div className="flex items-center gap-2 mb-3">
                            <div className="bg-brand-yellow text-slate-900 rounded-full w-5 h-5 flex items-center justify-center font-bold text-xs">P</div>
                            <h4 className="text-xs font-bold text-slate-900 uppercase">Perfilamiento</h4>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label htmlFor="slider-edad" className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Edad *</label>
                                <input 
                                    id="slider-edad"
                                    type="number" 
                                    value={userProfile.age ?? ""} 
                                    onChange={(e) => {
                                        setHasInteractedWithProfile(true);
                                        setUserProfile({ ...userProfile, age: e.target.value === "" ? null : Number(e.target.value) });
                                    }}
                                    placeholder="Ej: 25"
                                    className="w-full p-2 border border-slate-300 rounded-lg text-sm font-bold text-slate-900"
                                />
                            </div>
                            <div>
                                <label htmlFor="slider-actividad" className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Actividad</label>
                                <select 
                                    id="slider-actividad"
                                    value={userProfile.activity} 
                                    onChange={(e) => {
                                        setHasInteractedWithProfile(true);
                                        setUserProfile({ ...userProfile, activity: e.target.value });
                                    }}
                                    className="w-full p-2 border border-slate-300 rounded-lg text-sm font-bold text-slate-900"
                                >
                                    <option value="">Seleccionar...</option>
                                    <option value="Empleado">Empleado</option>
                                    <option value="Independiente">Independiente</option>
                                    <option value="Pensionado">Pensionado</option>
                                </select>
                            </div>
                        </div>
                        {routingResult.status === 'Rejected' && (
                            <div className="mt-2 text-xs text-red-600 font-bold bg-red-50 p-2 rounded">
                                {routingResult.reason}
                            </div>
                        )}
                    </div>
                )}

                {/* --- SCENARIO & PARAMS --- */}
                <div>
                    <label htmlFor="slider-ubicacion" className="block text-xs font-bold text-slate-900 uppercase mb-1">Ubicación / Trámite</label>
                    <select
                        id="slider-ubicacion"
                        className="w-full p-3 border border-slate-300 rounded-xl bg-slate-50 text-sm font-bold text-slate-900 mb-3"
                        value={selectedScenarioId}
                        onChange={(e) => setSelectedScenarioId(e.target.value)}
                    >
                        {availableScenarios.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>

                    {/* CREDIT PARAMS */}
                    {isCredit && (
                        <div className="space-y-3 animate-in fade-in">
                            <div>
                                <label htmlFor="slider-entidad" className="block text-xs font-bold text-slate-500 uppercase mb-1">Entidad Bancaria</label>
                                <select
                                    id="slider-entidad"
                                    className="w-full p-3 border border-slate-300 rounded-xl font-bold text-brand-blue"
                                    value={selectedFinancialId}
                                    onChange={(e) => setSelectedFinancialId(e.target.value)}
                                    disabled={availableEntities.length === 0}
                                >
                                    {availableEntities.length > 0 ? (
                                        availableEntities.map(f => (
                                            <option key={f.id} value={f.id}>{f.name} ({f.interestRate}% NMV)</option>
                                        ))
                                    ) : <option>Sin cupo automático</option>}
                                </select>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <div className="flex justify-between items-center">
                                        <label htmlFor="slider-cuota-inicial" className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Cuota Inicial ($)</label>
                                        <span className="text-[10px] font-bold text-brand-blue">{((downPayment / selectedMoto.precio) * 100).toFixed(0)}%</span>
                                    </div>
                                    <input
                                        id="slider-cuota-inicial"
                                        type="text"
                                        className="w-full p-2.5 border border-slate-300 rounded-xl font-black text-slate-900 bg-slate-50/50 focus:ring-2 focus:ring-brand-blue outline-none transition-all"
                                        value={downPaymentStr}
                                        onChange={(e) => {
                                            const val = Number(e.target.value.replace(/\D/g, ''));
                                            setDownPayment(val);
                                            setDownPaymentStr(val > 0 ? val.toLocaleString('es-CO') : "");
                                        }}
                                        placeholder="0"
                                    />
                                    <input
                                        id="slider-cuota-inicial-rango"
                                        aria-label="Cuota inicial (deslizador)"
                                        type="range"
                                        min={Math.floor(selectedMoto.precio * 0.1)}
                                        max={Math.floor(selectedMoto.precio * 0.9)}
                                        step={50000}
                                        className="w-full h-1.5 bg-slate-200 accent-brand-blue rounded-lg cursor-pointer hover:accent-brand-blue/80"
                                        value={downPayment}
                                        onChange={(e) => {
                                            const val = Number(e.target.value);
                                            setDownPayment(val);
                                            setDownPaymentStr(val.toLocaleString('es-CO'));
                                        }}
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label htmlFor="slider-plazo" className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Plazo Deseado: {months} Meses</label>
                                    <div className="relative pt-1">
                                        <input id="slider-plazo" type="range" min="12" max="60" step="12" className="w-full h-1.5 bg-slate-200 accent-brand-blue rounded-lg cursor-pointer"
                                            value={months} onChange={(e) => setMonths(Number(e.target.value))} />
                                        <div className="flex justify-between text-[8px] font-bold text-slate-400 mt-1 uppercase">
                                            <span>12m</span>
                                            <span>24m</span>
                                            <span>36m</span>
                                            <span>48m</span>
                                            <span>60m</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* CASH PARAMS */}
                    {!isCredit && (
                        <div className="animate-in fade-in">
                            <label htmlFor="slider-descuento" className="block text-xs font-bold text-red-500 uppercase mb-1">Descuento Especial ($)</label>
                            <input
                                id="slider-descuento"
                                type="text"
                                readOnly
                                className="w-full p-3 border border-red-200 bg-red-50 rounded-xl font-black text-red-600"
                                value={discountStr}
                                placeholder="0"
                            />
                        </div>
                    )}
                </div>

                {/* --- RESULTS SUMMARY --- */}
                {quote && (
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2 text-sm">
                        <div className="flex justify-between">
                            <span className="text-slate-500">Precio Lista</span>
                            <span className="font-bold">${quote.vehiclePrice.toLocaleString()}</span>
                        </div>

                        {/* Discount Row */}
                        {!isCredit && discount > 0 && (
                            <div className="flex justify-between text-red-600">
                                <span>- Descuento</span>
                                <span className="font-bold">-${discount.toLocaleString()}</span>
                            </div>
                        )}

                        <div className="flex justify-between">
                            <span className="text-slate-500">Trámites ({isCredit ? 'Crédito' : 'Contado'})</span>
                            <span className="font-bold">${((quote.registrationPrice || 0) + (quote.documentationFee || 0)).toLocaleString()}</span>
                        </div>

                        <div className="pt-2 border-t border-slate-200 flex justify-between items-center mt-2">
                            <span className="font-black text-slate-800 uppercase">{isCredit ? 'CUOTA MENSUAL' : 'TOTAL NETO'}</span>
                            <span className={`text-2xl font-black ${isCredit ? 'text-brand-blue' : 'text-green-600'}`}>
                                ${isCredit ? quote.monthlyPayment?.toLocaleString() : (quote.total - discount).toLocaleString()}
                            </span>
                        </div>
                        {isCredit && (
                            <div className="text-center text-xs text-slate-500">
                                Diaria Aprox: <span className="font-bold text-slate-700">${Math.round((quote.monthlyPayment || 0) / 30).toLocaleString()}</span>
                            </div>
                        )}

                        {/* EXEMPT CHECKBOX */}
                        <div className="flex justify-end pt-2">
                            <label htmlFor="slider-exento" className="flex items-center gap-1 cursor-pointer">
                                <input id="slider-exento" type="checkbox" checked={isExempt} onChange={e => setIsExempt(e.target.checked)} className="text-brand-blue rounded" />
                                <span className="text-[10px] uppercase font-bold text-brand-blue">Exento Matrícula</span>
                            </label>
                        </div>
                    </div>
                )}

                {/* --- ACTIONS --- */}
                <div className="grid grid-cols-2 gap-3">
                    <button
                        onClick={handlePDF}
                        disabled={isSaving}
                        className="col-span-1 bg-gray-800 hover:bg-gray-900 text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                    >
                        <span>📄 PDF</span>
                    </button>
                    <button
                        onClick={handleWhatsapp}
                        disabled={isSaving}
                        className="col-span-1 bg-[#25D366] hover:bg-[#20bd5a] text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                    >
                        <span>WhatsApp</span>
                    </button>
                </div>

                <p className="text-[10px] text-center text-slate-400 leading-tight">
                    * Precios sujetos a cambios. Validez 3 días.
                </p>

            </div>
        </div >
    );
}
