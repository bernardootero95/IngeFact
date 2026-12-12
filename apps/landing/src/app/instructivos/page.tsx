import type { Metadata } from "next";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { GuideCard } from "@/components/ui/GuideCard";
import { ProductTabs } from "@/components/ui/ProductTabs";
import { GUIDE_GROUPS, type GuideGroup } from "@/data/guides";
import { POS_GUIDE_GROUPS } from "@/data/posGuides";

export const metadata: Metadata = {
  title: "Instructivos",
  description:
    "Guías paso a paso para emitir facturas, nómina electrónica y documento soporte con IngeFact, y para vender, cobrar y manejar tu inventario con IngeFact POS.",
  alternates: { canonical: "/instructivos" },
};

function GuideGroups({ groups }: { groups: GuideGroup[] }) {
  return (
    <div className="space-y-14">
      {groups.map((group) => (
        <div key={group.title}>
          <h2 className="mb-5 text-xl font-extrabold text-neutralCustom-800">{group.title}</h2>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {group.guides.map((guide) => (
              <GuideCard key={guide.slug} {...guide} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function InstructivosPage() {
  return (
    <SiteLayout active="instructivos">
      <section className="bg-neutralCustom-50 px-6 pb-12 pt-16 text-center md:px-16">
        <h1 className="mb-3.5 text-[32px] font-extrabold text-neutralCustom-800 md:text-[38px]">
          Guías para sacarle el máximo provecho a IngeFact
        </h1>
        <p className="mx-auto max-w-[600px] text-base text-neutralCustom-500">
          Paso a paso para facturar, hacer nómina y documento soporte con IngeFact, o para vender en tu mostrador con
          IngeFact POS.
        </p>
      </section>

      <section className="px-6 pb-14 pt-10 md:px-16">
        <ProductTabs
          tabs={[
            {
              id: "ingefact",
              label: "IngeFact",
              hint: "Facturación, nómina y más",
              content: <GuideGroups groups={GUIDE_GROUPS} />,
            },
            {
              id: "pos",
              label: "IngeFact POS",
              hint: "Punto de venta",
              content: <GuideGroups groups={POS_GUIDE_GROUPS} />,
            },
          ]}
        />
      </section>
    </SiteLayout>
  );
}
