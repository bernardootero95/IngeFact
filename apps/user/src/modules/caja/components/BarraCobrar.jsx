import { Button } from "@ingefact/ui";
import { pesos } from "../../inventory/inventario";

/** En pantallas pequeñas la venta queda debajo de los productos: el total y Cobrar siguen a la vista. */
export default function BarraCobrar({ productos, total, disabled, onVer, onCobrar }) {
  return (
    <div className="lg:hidden sticky bottom-0 -mx-3 -mb-3 md:-mx-4 md:-mb-4 px-3 md:px-4 py-2 flex items-center gap-3 bg-white border-t border-neutralCustom-200">
      <button type="button" onClick={onVer}
        className="flex-1 min-h-11 text-left rounded-brand-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
        <span className="block text-xs text-brand-700 underline underline-offset-2">
          Ver venta ({productos === 1 ? "1 producto" : `${productos} productos`})
        </span>
        <span className="block text-xl font-semibold text-neutralCustom-800 tabular-nums">{pesos(total)}</span>
      </button>
      <Button variant="primary" size="lg" disabled={disabled} onClick={onCobrar} className="text-base">Cobrar</Button>
    </div>
  );
}
