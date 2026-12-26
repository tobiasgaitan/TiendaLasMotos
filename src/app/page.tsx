import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import StickyWhatsApp from "@/components/StickyWhatsApp";
import WhatsAppCta from "@/components/WhatsAppCta";
import { getCatalogoMotos } from "@/lib/firestore";
import { construirUrlWhatsApp } from "@/lib/utils/whatsapp";

export const metadata: Metadata = {
    title: "Financia tu moto en Santa Marta, Riohacha y Zona Bananera | Tienda Las Motos",
    description:
        "Financiación fácil y rápida para motos en Santa Marta, Riohacha y Zona Bananera. Cotiza por WhatsApp o simula tu crédito con Tienda Las Motos.",
};

// WEB-DESIGN-DIRECTION-003: la foto del hero viene del catálogo real (ISR 1 h,
// mismo criterio que /catalogo). Si no hay imagen válida no se renderiza nada.
export const revalidate = 3600;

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
        title: "Cuéntanos qué moto te gusta",
        description: "Elige una moto del catálogo o escríbenos si aún no sabes cuál.",
    },
    {
        title: "Simula tu crédito o escríbenos",
        description: "Calcula tu cuota o pídele ayuda a un asesor por WhatsApp.",
    },
    {
        title: "Un asesor te responde en minutos",
        description: "Te acompañamos hasta completar tu solicitud.",
    },
];

const WHATSAPP_HOME_MESSAGE = "Hola, quiero cotizar una moto. Vengo desde la página de inicio.";

function esImagenHttpsValida(valor: string): boolean {
    try {
        return new URL(valor).protocol === "https:";
    } catch {
        return false;
    }
}

export default async function Home() {
    const whatsappUrl = construirUrlWhatsApp(
        process.env.NEXT_PUBLIC_WHATSAPP_NUMBER,
        WHATSAPP_HOME_MESSAGE
    );

    if (!whatsappUrl && process.env.NODE_ENV !== "test") {
        console.warn(
            "[home] NEXT_PUBLIC_WHATSAPP_NUMBER no configurado o inválido; el CTA de WhatsApp usará el formulario como fallback."
        );
    }

    const motos = await getCatalogoMotos();
    const motoHero = motos.find((moto) => esImagenHttpsValida(moto.imagen_url));

    const secondaryLinkClasses = whatsappUrl
        ? "inline-flex min-h-[var(--spacing-cta-mobile)] items-center justify-center rounded-full border border-white/40 bg-transparent px-5 text-base font-bold text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-coste-azul-profundo"
        : "inline-flex min-h-[var(--spacing-cta-mobile)] items-center justify-center rounded-full bg-conversion-primary px-5 text-base font-extrabold text-conversion-ink transition-colors hover:bg-conversion-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-coste-azul-profundo";

    return (
        <div className="flex min-h-screen flex-col bg-white font-body text-coste-tinta">
            <main className="flex-grow">
                <section className="relative overflow-hidden bg-coste-azul-profundo text-white">
                    <div className="container relative mx-auto px-5 pb-10 pt-8 md:px-8 md:pb-14 md:pt-14">
                        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
                            <div className="max-w-2xl">
                                <p className="inline-flex items-center gap-2 border-b-4 border-brand-yellow pb-1 text-xs font-bold uppercase tracking-[0.18em] text-brand-yellow sm:text-sm">
                                    Santa Marta · Riohacha · Zona Bananera
                                </p>

                                <h1 className="mt-5 font-display text-5xl font-semibold uppercase leading-[0.95] tracking-tight sm:text-6xl lg:text-7xl">
                                    Financia tu moto
                                </h1>

                                <p className="mt-6 flex max-w-xl items-baseline gap-3 border-l-4 border-brand-red bg-coste-papel/10 py-2 pl-4 pr-3 text-base leading-relaxed text-blue-50 sm:text-lg">
                                    <span
                                        aria-hidden="true"
                                        className="font-display text-2xl font-semibold uppercase leading-none text-brand-red"
                                    >
                                        7 de 10
                                    </span>
                                    <span className="font-semibold">
                                        7 de cada 10 motos se entregan a crédito
                                    </span>
                                </p>

                                <p className="mt-5 max-w-xl text-base leading-relaxed text-blue-100 sm:text-lg">
                                    Financiación fácil y rápida para estrenar tu moto, con
                                    atención directa por WhatsApp o desde nuestro formulario.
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

                                <p className="mt-3 text-sm font-semibold text-blue-100">
                                    Respuesta inmediata por WhatsApp · Distribuidor oficial AUTECO
                                </p>
                            </div>

                            {motoHero ? (
                                <figure className="overflow-hidden rounded-2xl bg-coste-papel shadow-2xl">
                                    <div aria-hidden="true" className="banda-tricolor h-2.5 w-full sm:h-3" />
                                    <div className="relative aspect-[4/3] w-full">
                                        <Image
                                            src={motoHero.imagen_url}
                                            alt={`${motoHero.marca} ${motoHero.referencia}`}
                                            fill
                                            sizes="(max-width: 1023px) 100vw, 560px"
                                            priority
                                            unoptimized
                                            className="object-cover"
                                        />
                                    </div>
                                    <figcaption className="flex items-baseline justify-between gap-3 px-4 py-3 text-coste-tinta">
                                        <span className="font-display text-lg font-semibold uppercase tracking-wide">
                                            {motoHero.referencia}
                                        </span>
                                        <span className="shrink-0 text-xs font-bold uppercase tracking-[0.14em] text-brand-blue">
                                            {motoHero.marca}
                                        </span>
                                    </figcaption>
                                </figure>
                            ) : null}
                        </div>
                    </div>
                    <div aria-hidden="true" className="banda-tricolor h-2.5 w-full sm:h-3" />
                </section>

                <section aria-labelledby="pasos-title" className="bg-coste-papel py-10 md:py-14">
                    <div className="container mx-auto px-5 md:px-8">
                        <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-red">
                            Así funciona tu crédito
                        </p>
                        <h2
                            id="pasos-title"
                            className="mt-2 font-display text-3xl font-semibold uppercase tracking-tight text-coste-azul-profundo sm:text-4xl"
                        >
                            Tres pasos y te subes a tu moto
                        </h2>
                        <p className="mt-3 max-w-2xl text-slate-700">
                            Sin filas y sin vueltas: cuéntanos qué moto te gusta y un asesor
                            te acompaña en todo el trámite.
                        </p>
                        <ol className="mt-8 grid gap-8 sm:grid-cols-3 sm:gap-6">
                            {STEPS.map((step, index) => (
                                <li key={step.title} className="border-t-4 border-coste-azul-profundo pt-4">
                                    <span
                                        aria-hidden="true"
                                        className="font-display text-5xl font-semibold leading-none text-brand-blue"
                                    >
                                        {String(index + 1).padStart(2, "0")}
                                    </span>
                                    <h3 className="mt-3 font-display text-xl font-semibold uppercase tracking-wide text-coste-tinta">
                                        {step.title}
                                    </h3>
                                    <p className="mt-2 leading-relaxed text-slate-600">{step.description}</p>
                                </li>
                            ))}
                        </ol>
                    </div>
                </section>

                <section aria-labelledby="aliados-title" className="border-y border-coste-azul-profundo/15 bg-white py-10 md:py-12">
                    <div className="container mx-auto px-5 md:px-8">
                        <h2
                            id="aliados-title"
                            className="font-display text-2xl font-semibold uppercase tracking-tight text-coste-azul-profundo md:text-3xl"
                        >
                            Aliados financieros
                        </h2>
                        <p className="mt-2 max-w-2xl text-slate-600">
                            Entidades que te ayudan a encontrar un plan de financiación para tu moto.
                        </p>
                        <ul
                            aria-label="Aliados financieros"
                            className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3"
                        >
                            {FINANCIAL_PARTNERS.map((partner, index) => (
                                <li key={partner} className="flex items-center gap-5">
                                    <span className="font-display text-lg font-medium uppercase tracking-wide text-coste-azul-profundo/80">
                                        {partner}
                                    </span>
                                    {index < FINANCIAL_PARTNERS.length - 1 ? (
                                        <span aria-hidden="true" className="h-2 w-2 rotate-45 bg-brand-yellow" />
                                    ) : null}
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>

                <section className="bg-coste-papel py-12 md:py-16">
                    <div className="container mx-auto px-5 md:px-8">
                        <div className="overflow-hidden rounded-2xl bg-coste-azul-profundo text-white">
                            <div aria-hidden="true" className="banda-tricolor h-2.5 w-full sm:h-3" />
                            <div className="px-6 py-9 text-center md:px-10 md:py-12">
                                <h2 className="font-display text-3xl font-semibold uppercase tracking-tight md:text-4xl">
                                    ¿Listo para cotizar tu moto?
                                </h2>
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
                                <p className="mt-4 text-sm font-semibold text-blue-100">
                                    Respuesta inmediata por WhatsApp
                                </p>
                            </div>
                        </div>
                    </div>
                </section>
            </main>

            <StickyWhatsApp whatsappUrl={whatsappUrl} />
        </div>
    );
}
