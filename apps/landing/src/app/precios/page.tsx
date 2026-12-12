import type { Metadata } from "next";
import Link from "next/link";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { PriceCard } from "@/components/ui/PriceCard";
import { CustomAmountBanner } from "@/components/ui/CustomAmountBanner";
import { FaqList } from "@/components/ui/FaqList";
import { PricingConditions } from "@/components/ui/PricingConditions";
import { PricingTabs } from "@/components/ui/PricingTabs";
import { PosPlans } from "@/components/ui/PosPlans";
import { PRICING_PACKAGES, PRICING_PACKAGE_VALUES } from "@/data/pricing";
import { POS_PATH, POS_PLAN_DESDE } from "@/data/posPricing";
import { PRICING_FAQ } from "@/data/faq";
import { JsonLd } from "@/components/seo/JsonLd";
import { faqJsonLd, softwareJsonLd } from "@/lib/seo";

export const metadata: Metadata = {
  title: `Precios: paquetes desde $${new Intl.NumberFormat("es-CO").format(PRICING_PACKAGE_VALUES[0].precio)}, sin mensualidades`,
  description: `Paquetes prepagados de documentos electrónicos, desde 10 hasta 10.000 documentos, válidos por 12 meses. Y el punto de venta IngeFact POS con plan anual desde ${POS_PLAN_DESDE.precioAnual}.`,
  alternates: { canonical: "/precios" },
};

const paquetesPanel = (
  <>
    <p className="mx-auto mb-10 max-w-[560px] text-center text-base text-neutralCustom-500">
      Paquetes prepagados, sin mensualidades. Un mismo paquete sirve para facturas, notas, nómina, documento soporte y
      eventos RADIAN.
    </p>
    <div className="mx-auto grid max-w-[1100px] grid-cols-2 gap-5 sm:grid-cols-4">
      {PRICING_PACKAGES.map((pkg) => (
        <PriceCard key={pkg.documentos} {...pkg} />
      ))}
    </div>
    <PricingConditions className="mx-auto mb-8 mt-8 max-w-[920px]" />
    <CustomAmountBanner className="mx-auto max-w-[920px]" />
  </>
);

const posPanel = (
  <>
    <p className="mx-auto mb-14 max-w-[600px] text-center text-base text-neutralCustom-500">
      Punto de venta con facturación electrónica DIAN para tu tienda. Pagas una vez al año, por adelantado; te
      mostramos cuánto sale cada mes para que compares.
    </p>
    <PosPlans />
    <div className="mt-4 text-center">
      <Link
        href={POS_PATH}
        className="inline-flex min-h-11 items-center gap-1 text-[14px] font-semibold text-brand-600 underline-offset-4 hover:text-brand-700 hover:underline"
      >
        Conoce todo lo que hace IngeFact POS <span aria-hidden="true">→</span>
      </Link>
    </div>
  </>
);

export default function PreciosPage() {
  return (
    <SiteLayout active="precios">
      <JsonLd data={softwareJsonLd()} />
      <JsonLd data={faqJsonLd(PRICING_FAQ)} />
      <section className="bg-neutralCustom-50 px-6 pb-16 pt-16 md:px-16">
        <h1 className="mb-3.5 text-center text-[32px] font-extrabold text-neutralCustom-800 md:text-[38px]">
          Precios de IngeFact
        </h1>
        <p className="mx-auto mb-10 max-w-[560px] text-center text-base text-neutralCustom-500">
          Elige el producto que necesitas: paquetes de documentos para facturar, o IngeFact POS para vender en tu
          mostrador.
        </p>
        <PricingTabs
          tabs={[
            { id: "paquetes", label: "IngeFact", hint: "Paquetes de documentos", content: paquetesPanel },
            { id: "pos", label: "IngeFact POS", hint: "Planes anuales", content: posPanel },
          ]}
        />
      </section>

      <section aria-labelledby="faq-precios" className="px-6 py-20 md:px-16">
        <h2 id="faq-precios" className="mb-6 text-center text-2xl font-extrabold text-neutralCustom-800">
          Preguntas frecuentes sobre precios
        </h2>
        <FaqList items={PRICING_FAQ} />
      </section>
    </SiteLayout>
  );
}
