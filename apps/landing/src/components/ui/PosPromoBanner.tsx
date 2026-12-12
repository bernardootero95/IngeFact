import Link from "next/link";
import { StoreIcon } from "@/components/ui/icons";
import { POS_PATH, POS_PLAN_DESDE } from "@/data/posPricing";

/** Presenta IngeFact POS en las páginas de IngeFact y lleva a su página. */
export function PosPromoBanner({ className = "" }: { className?: string }) {
  return (
    <div
      className={`flex flex-col items-start gap-6 rounded-brand-lg border-2 border-brand-600 bg-white p-7 text-left md:flex-row md:items-center md:justify-between ${className}`}
    >
      <div className="flex gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-brand-md bg-brand-50">
          <StoreIcon className="h-6 w-6 text-brand-600" />
        </div>
        <div>
          <span className="mb-1.5 inline-block rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-bold text-brand-600">
            Nuevo
          </span>
          <h3 className="mb-1 text-lg font-extrabold text-neutralCustom-800">IngeFact POS: punto de venta para tu tienda</h3>
          <p className="max-w-[560px] text-sm leading-relaxed text-neutralCustom-500">
            Venta en caja, documento electrónico DIAN, inventario y reportes. Plan anual desde{" "}
            <strong className="font-bold text-neutralCustom-800">{POS_PLAN_DESDE.precioAnual}</strong>, que equivale a{" "}
            <strong className="font-bold text-neutralCustom-800">{POS_PLAN_DESDE.equivalenteMensual} al mes</strong>.
          </p>
        </div>
      </div>
      <Link
        href={POS_PATH}
        className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-brand-md bg-brand-600 px-6 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-brand-700"
      >
        Conocer IngeFact POS <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
