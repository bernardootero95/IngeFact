import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteLayout } from "@/components/layout/SiteLayout";
import { GuideVideo } from "@/components/ui/GuideVideo";
import { WhatsAppButton } from "@/components/ui/WhatsAppButton";
import { ALL_GUIDES, findGuideBySlug } from "@/data/guides";
import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbJsonLd } from "@/lib/seo";

export function generateStaticParams() {
  return ALL_GUIDES.map((guide) => ({ slug: guide.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const found = findGuideBySlug(slug);
  if (!found) return {};

  return {
    title: found.guide.title,
    description: found.guide.description,
    alternates: { canonical: `/instructivos/${slug}` },
  };
}

export default async function GuideDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = findGuideBySlug(slug);
  if (!found) notFound();

  const { guide, groupTitle, product } = found;
  const Icon = guide.icon;
  // Vuelve a la pestaña del producto de la guía.
  const listPath = product === "IngeFact POS" ? "/instructivos#pos" : "/instructivos";

  return (
    <SiteLayout active="instructivos">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Instructivos", path: "/instructivos" },
          { name: guide.title, path: `/instructivos/${slug}` },
        ])}
      />
      <section className="bg-neutralCustom-50 px-6 py-14 md:px-16">
        <div className="mx-auto max-w-[720px]">
          <nav aria-label="Ruta de navegación" className="mb-3 flex flex-wrap items-center gap-1.5 text-[13px] text-neutralCustom-500">
            <Link href="/instructivos" className="inline-flex min-h-11 items-center hover:text-brand-600">
              Instructivos
            </Link>
            <span aria-hidden="true">/</span>
            <Link href={listPath} className="inline-flex min-h-11 items-center hover:text-brand-600">
              {product}
            </Link>
            <span aria-hidden="true">/</span>
            <span>{groupTitle}</span>
          </nav>
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-brand-md bg-brand-50">
            <Icon className="h-6 w-6 text-brand-600" />
          </div>
          <h1 className="mb-3 text-[30px] font-extrabold text-neutralCustom-800 md:text-[34px]">{guide.title}</h1>
          <p className="text-base text-neutralCustom-500">{guide.intro}</p>
        </div>
      </section>

      <section className="px-6 py-14 md:px-16">
        <div className="mx-auto max-w-[720px]">
          {guide.video && <GuideVideo slug={guide.slug} title={guide.title} duracion={guide.video.duracion} />}
          <ol className="flex flex-col gap-5">
            {guide.steps.map((step, index) => (
              <li key={step} className="flex gap-4">
                <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-brand-600 text-[13px] font-bold text-white">
                  {index + 1}
                </span>
                <p className="pt-0.5 text-[15px] leading-relaxed text-neutralCustom-800">{step}</p>
              </li>
            ))}
          </ol>

          {guide.note && (
            <div className="mt-8 rounded-brand-md border border-brand-50 bg-brand-50 px-5 py-4 text-sm text-brand-600">
              {guide.note}
            </div>
          )}

          <div className="mt-12 flex flex-col items-start gap-3 rounded-brand-lg border border-neutralCustom-100 bg-neutralCustom-50 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-[15px] font-bold text-neutralCustom-800">¿Tienes dudas con este paso?</div>
              <p className="text-sm text-neutralCustom-500">Escríbenos por WhatsApp y te ayudamos directamente.</p>
            </div>
            <WhatsAppButton message={`Hola, tengo una duda con la guía de ${product} "${guide.title}".`} />
          </div>

          <Link href={listPath} className="mt-6 inline-flex min-h-11 items-center gap-1 text-[14px] font-semibold text-brand-600 hover:text-brand-700">
            <span aria-hidden="true">←</span> Volver a todas las guías
          </Link>
        </div>
      </section>
    </SiteLayout>
  );
}
