import type { Metadata } from "next";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { FeatureCard } from "@/components/ui/FeatureCard";
import { PosPlanCard } from "@/components/ui/PosPlanCard";
import { FaqList } from "@/components/ui/FaqList";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Button";
import { WhatsAppButton } from "@/components/ui/WhatsAppButton";
import { WhatsAppIcon } from "@/components/ui/icons";
import { POS_FAQ, POS_FEATURES, POS_PATH, POS_PLAN_DESDE, POS_PLANS } from "@/data/posPricing";
import { buildWhatsAppLink } from "@/lib/whatsapp";
import { JsonLd } from "@/components/seo/JsonLd";
import { faqJsonLd } from "@/lib/seo";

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
        <div className="mx-auto grid max-w-[1100px] grid-cols-1 gap-6 md:grid-cols-3">
          {POS_PLANS.map((plan) => (
            <PosPlanCard key={plan.nombre} {...plan} />
          ))}
        </div>
        <p className="mx-auto mt-8 max-w-[720px] text-[13px] leading-relaxed text-neutralCustom-500">
          Precios en COP por año. El valor mensual es una referencia: el precio anual dividido entre 12. El cupo de
          documentos se renueva cada mes. Puedes agregar usuarios, cajas o sedes a cualquier plan.
        </p>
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
