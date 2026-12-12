import { PosPlanCard } from "@/components/ui/PosPlanCard";
import { POS_PLANS } from "@/data/posPricing";

/** Las 3 tarjetas de planes de IngeFact POS con su nota de condiciones. */
export function PosPlans() {
  return (
    <>
      <div className="mx-auto grid max-w-[1100px] grid-cols-1 gap-6 text-center md:grid-cols-3">
        {POS_PLANS.map((plan) => (
          <PosPlanCard key={plan.nombre} {...plan} />
        ))}
      </div>
      <p className="mx-auto mt-8 max-w-[720px] text-center text-[13px] leading-relaxed text-neutralCustom-500">
        Precios en COP por año. El valor mensual es una referencia: el precio anual dividido entre 12. El cupo de
        documentos se renueva cada mes. Puedes agregar usuarios, cajas o sedes a cualquier plan.
      </p>
    </>
  );
}
