import type { Metadata } from "next";
import Link from "next/link";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { FeatureCard } from "@/components/ui/FeatureCard";
import { PosPlans } from "@/components/ui/PosPlans";
import { GuideCard } from "@/components/ui/GuideCard";
import { POS_GUIDE_GROUPS } from "@/data/posGuides";
import { FaqList } from "@/components/ui/FaqList";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Button";
import { WhatsAppButton } from "@/components/ui/WhatsAppButton";
import { WhatsAppIcon } from "@/components/ui/icons";
import { POS_FAQ, POS_FEATURES, POS_PATH, POS_PLAN_DESDE } from "@/data/posPricing";
import { buildWhatsAppLink } from "@/lib/whatsapp";
import { JsonLd } from "@/components/seo/JsonLd";
import { faqJsonLd } from "@/lib/seo";

/** Configurar la tienda, abrir el turno y vender: lo justo para la primera venta. */
const POS_PRIMERAS_GUIAS = ["pos-sedes-cajas-resolucion", "pos-abrir-turno", "pos-hacer-venta"].map((slug) => {
  const guide = POS_GUIDE_GROUPS.flatMap((group) => group.guides).find((g) => g.slug === slug);
  if (!guide) throw new Error(`No existe la guía del POS "${slug}"`);
  return guide;
});

const WHATSAPP_MESSAGE = "Hola, quiero conocer IngeFact POS para mi negocio.";

export const metadata: Metadata = {
  title: `IngeFact POS: punto de venta con facturación DIAN, desde ${POS_PLAN_DESDE.equivalenteMensual} al mes`,
  description: `Software de punto de venta para minimercados, ferreterías, droguerías y tiendas: venta en caja, documento electrónico DIAN, inventario y reportes. Plan anual desde ${POS_PLAN_DESDE.precioAnual}.`,
  alternates: { canonical: POS_PATH },
};

export default function PuntoDeVentaPosPage() {
  return (
    <SiteLayout active="pos">
      <JsonLd data={faqJsonLd(POS_FAQ)} />
      <section className="bg-neutralCustom-50 px-6 py-16 text-center md:px-16 md:py-20">
        <span className="mb-5 inline-block rounded-full bg-brand-50 px-3.5 py-1.5 text-[13px] font-bold text-brand-600">
          Nuevo · IngeFact POS
        </span>
        <h1 className="mx-auto mb-5 max-w-[760px] text-balance text-4xl font-extrabold leading-[1.12] text-neutralCustom-800 md:text-[46px]">
          Punto de venta con facturación electrónica DIAN para tu tienda
        </h1>
        <p className="mx-auto mb-8 max-w-[620px] text-[17px] leading-relaxed text-neutralCustom-500">
          Vende en caja, emite el documento electrónico de cada venta y controla tu inventario. Para minimercados,
          ferreterías, droguerías y tiendas de ropa, desde {POS_PLAN_DESDE.equivalenteMensual} al mes con el plan anual.
        </p>
        <div className="flex flex-wrap justify-center gap-3.5">
          <PrimaryButton
            href={buildWhatsAppLink(WHATSAPP_MESSAGE)}
            external
            icon={<WhatsAppIcon className="h-4 w-4" />}
            className="py-3.5 text-base"
          >
            Quiero IngeFact POS
          </PrimaryButton>
          <SecondaryButton href="#planes-pos">Ver planes</SecondaryButton>
        </div>
      </section>

      <section aria-labelledby="funciones-pos" className="px-6 py-20 text-center md:px-16 md:py-[88px]">
        <h2 id="funciones-pos" className="mb-3.5 text-[28px] font-extrabold text-neutralCustom-800 md:text-[34px]">
          Todo lo que pasa en tu mostrador
        </h2>
        <p className="mx-auto mb-12 max-w-[600px] text-base text-neutralCustom-500 md:mb-14">
          De la venta al cierre de caja, con la DIAN al día y sin hojas de cálculo.
        </p>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {POS_FEATURES.map((feature) => (
            <FeatureCard key={feature.title} {...feature} />
          ))}
        </div>
      </section>

      <section
        id="planes-pos"
        aria-labelledby="planes-pos-titulo"
        className="scroll-mt-24 bg-neutralCustom-50 px-6 py-20 text-center md:px-16 md:py-[88px]"
      >
        <h2 id="planes-pos-titulo" className="mb-3.5 text-[28px] font-extrabold text-neutralCustom-800 md:text-[34px]">
          Planes anuales de IngeFact POS
        </h2>
        <p className="mx-auto mb-14 max-w-[600px] text-base text-neutralCustom-500">
          Pagas una vez al año, por adelantado. Te mostramos cuánto sale cada mes para que compares.
        </p>
        <PosPlans />
      </section>

      <section aria-labelledby="guias-pos" className="px-6 pt-20 md:px-16">
        <h2 id="guias-pos" className="mb-3.5 text-center text-[28px] font-extrabold text-neutralCustom-800 md:text-[34px]">
          Arranca en minutos
        </h2>
        <p className="mx-auto mb-10 max-w-[600px] text-center text-base text-neutralCustom-500">
          Guías paso a paso para dejar lista tu tienda y hacer tu primera venta.
        </p>
        <div className="mx-auto grid max-w-[1100px] grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {POS_PRIMERAS_GUIAS.map((guide) => (
            <GuideCard key={guide.slug} {...guide} />
          ))}
        </div>
        <div className="mt-4 text-center">
          <Link
            href="/instructivos#pos"
            className="inline-flex min-h-11 items-center gap-1 text-[14px] font-semibold text-brand-600 underline-offset-4 hover:text-brand-700 hover:underline"
          >
            Ver todas las guías de IngeFact POS <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      <section aria-labelledby="faq-pos" className="px-6 py-20 md:px-16">
        <h2 id="faq-pos" className="mb-6 text-center text-2xl font-extrabold text-neutralCustom-800">
          Preguntas frecuentes sobre IngeFact POS
        </h2>
        <FaqList items={POS_FAQ} />
      </section>

      <section className="px-6 pb-20 md:px-16">
        <div className="mx-auto flex max-w-[920px] flex-col items-start justify-between gap-6 rounded-brand-lg bg-brand-600 px-7 py-6 text-left sm:flex-row sm:items-center">
          <div>
            <div className="mb-0.5 text-[15px] font-bold text-white">¿No sabes qué plan te sirve?</div>
            <div className="text-[13px] text-brand-50">Cuéntanos cuántas sedes, cajas y ventas tienes y te recomendamos uno.</div>
          </div>
          <WhatsAppButton message={WHATSAPP_MESSAGE} className="flex-shrink-0" />
        </div>
      </section>
    </SiteLayout>
  );
}
