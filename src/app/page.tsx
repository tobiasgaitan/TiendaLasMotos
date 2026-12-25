import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, ShieldCheck } from "lucide-react";
import StickyWhatsApp from "@/components/StickyWhatsApp";
import WhatsAppCta from "@/components/WhatsAppCta";
import { construirUrlWhatsApp } from "@/lib/utils/whatsapp";

export const metadata: Metadata = {
    title: "Financia tu moto en Santa Marta, Riohacha y Zona Bananera | Tienda Las Motos",
    description:
        "Financiación fácil y rápida para motos en Santa Marta, Riohacha y Zona Bananera. Cotiza por WhatsApp o simula tu crédito con Tienda Las Motos.",
};

const FINANCIAL_PARTNERS = [
    "Brilla",
    "Addi",
    "Sistecrédito",
    "Banco de Bogotá",
    "ProgreSER",
    "Crediorbe",
    "Galgo",
    "Soluciones Integrales",
];

const STEPS = [
    {
        title: "Cuéntanos qué buscas",
        description: "Elige una moto o escríbenos si aún no sabes cuál.",
    },
    {
        title: "Simula o escribe por WhatsApp",
        description: "Calcula tu cuota o pide ayuda directa a un asesor.",
    },
    {
        title: "Un asesor te contacta",
        description: "Te acompañamos para completar tu solicitud.",
    },
];

const WHATSAPP_HOME_MESSAGE = "Hola, quiero cotizar una moto. Vengo desde la página de inicio.";

export default function Home() {
    const whatsappUrl = construirUrlWhatsApp(
        process.env.NEXT_PUBLIC_WHATSAPP_NUMBER,
        WHATSAPP_HOME_MESSAGE
    );

    if (!whatsappUrl && process.env.NODE_ENV !== "test") {
        console.warn(
            "[home] NEXT_PUBLIC_WHATSAPP_NUMBER no configurado o inválido; el CTA de WhatsApp usará el formulario como fallback."
        );
    }

    const secondaryLinkClasses = whatsappUrl
        ? "inline-flex min-h-[var(--spacing-cta-mobile)] items-center justify-center rounded-full border border-white/40 bg-transparent px-5 text-base font-bold text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-blue"
        : "inline-flex min-h-[var(--spacing-cta-mobile)] items-center justify-center rounded-full bg-conversion-primary px-5 text-base font-extrabold text-conversion-ink transition-colors hover:bg-conversion-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-blue";

    return (
        <div className="flex min-h-screen flex-col bg-white font-sans">
            <main className="flex-grow">
                <section className="relative overflow-hidden bg-gradient-to-br from-brand-blue via-brand-blue to-blue-950 text-white">
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-yellow/10 blur-3xl"
                    />
                    <div className="container relative mx-auto px-5 pb-10 pt-8 md:px-8 md:pb-16 md:pt-14">
                        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
                            <div className="max-w-2xl">
                                <p className="inline-flex rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.14em] text-brand-yellow sm:text-sm">
                                    Santa Marta · Riohacha · Zona Bananera
                                </p>

                                <h1 className="mt-5 text-4xl font-black leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
                                    Financia tu moto
                                </h1>

                                <p className="mt-5 max-w-xl text-base leading-relaxed text-blue-100 sm:text-lg">
                                    <span className="font-semibold text-white">
                                        Santa Marta, Riohacha y Zona Bananera.
                                    </span>{" "}
                                    Financiación fácil y rápida para estrenar tu moto. Atención directa por
                                    WhatsApp o desde nuestro formulario.
                                </p>

                                <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                                    {whatsappUrl ? (
                                        <WhatsAppCta href={whatsappUrl} className="w-full sm:w-auto">
                                            Cotizar por WhatsApp
                                        </WhatsAppCta>
                                    ) : null}
                                    <Link href="/presupuesto" className={`${secondaryLinkClasses} w-full sm:w-auto`}>
                                        Simular mi crédito
                                    </Link>
                                </div>

                                <ul className="mt-6 flex flex-col gap-2 text-sm text-blue-100 sm:flex-row sm:flex-wrap sm:gap-x-5">
                                    <li className="flex items-center gap-2">
                                        <BadgeCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-brand-yellow" />
                                        <span>Aliados: Brilla, Addi, Sistecrédito y más</span>
                                    </li>
                                    <li className="flex items-center gap-2">
                                        <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-brand-yellow" />
                                        <span>Tus datos se usan solo para contactarte</span>
                                    </li>
                                </ul>
                            </div>

                            <div className="hidden lg:block">
                                <div className="rounded-3xl border border-white/15 bg-white/10 p-6 backdrop-blur-sm">
                                    <p className="text-sm font-bold uppercase tracking-[0.18em] text-brand-yellow">
                                        Tu ruta para estrenar
                                    </p>
                                    <ol className="mt-5 space-y-4">
                                        {STEPS.map((step, index) => (
                                            <li key={step.title} className="flex gap-4 rounded-2xl bg-blue-950/25 p-4">
                                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-yellow text-sm font-black text-brand-blue">
                                                    {index + 1}
                                                </span>
                                                <div>
                                                    <p className="font-bold text-white">{step.title}</p>
                                                    <p className="mt-1 text-sm leading-relaxed text-blue-100">
                                                        {step.description}
                                                    </p>
                                                </div>
                                            </li>
                                        ))}
                                    </ol>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                <section
                    aria-labelledby="pasos-title"
                    className="border-b border-slate-100 bg-white py-9 lg:hidden"
                >
                    <div className="container mx-auto px-5 md:px-8">
                        <h2 id="pasos-title" className="text-2xl font-black text-brand-blue">
                            Así de fácil
                        </h2>
                        <ol className="mt-5 grid gap-3 sm:grid-cols-3">
                            {STEPS.map((step, index) => (
                                <li
                                    key={step.title}
                                    className="flex gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4"
                                >
                                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-blue text-sm font-black text-brand-yellow">
                                        {index + 1}
                                    </span>
                                    <div>
                                        <p className="font-bold text-slate-900">{step.title}</p>
                                        <p className="mt-1 text-sm leading-relaxed text-slate-600">
                                            {step.description}
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </div>
                </section>

                <section aria-labelledby="aliados-title" className="bg-white py-10 md:py-14">
                    <div className="container mx-auto px-5 md:px-8">
                        <div className="max-w-2xl">
                            <h2 id="aliados-title" className="text-2xl font-black text-brand-blue md:text-3xl">
                                Aliados financieros
                            </h2>
                            <p className="mt-2 text-slate-600">
                                Entidades que te ayudan a encontrar un plan de financiación para tu moto.
                            </p>
                        </div>

                        <ul
                            aria-label="Aliados financieros"
                            className="-mx-5 mt-6 flex snap-x gap-3 overflow-x-auto px-5 pb-2 md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0"
                        >
                            {FINANCIAL_PARTNERS.map((partner) => (
                                <li
                                    key={partner}
                                    className="flex min-h-16 min-w-[9.5rem] snap-start items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-center text-sm font-bold leading-tight text-brand-blue md:min-w-0"
                                >
                                    {partner}
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>

                <section className="bg-slate-50 py-12 md:py-16">
                    <div className="container mx-auto px-5 md:px-8">
                        <div className="rounded-3xl bg-brand-blue px-6 py-9 text-center text-white md:px-10 md:py-12">
                            <h2 className="text-2xl font-black md:text-3xl">¿Listo para cotizar tu moto?</h2>
                            <p className="mx-auto mt-3 max-w-xl text-blue-100">
                                Escríbenos por WhatsApp o simula tu crédito ahora. Un asesor te ayuda a continuar.
                            </p>
                            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
                                {whatsappUrl ? (
                                    <WhatsAppCta href={whatsappUrl} className="w-full sm:w-auto">
                                        Cotizar por WhatsApp
                                    </WhatsAppCta>
                                ) : null}
                                <Link href="/presupuesto" className={`${secondaryLinkClasses} w-full sm:w-auto`}>
                                    Simular mi crédito
                                </Link>
                            </div>
                        </div>
                    </div>
                </section>
            </main>

            <StickyWhatsApp whatsappUrl={whatsappUrl} />
        </div>
    );
}
