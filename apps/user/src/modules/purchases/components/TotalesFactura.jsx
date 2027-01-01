import { pesos } from "../../inventory/inventario";
import TotalesCompra from "./TotalesCompra";

/** Totales de una compra guardada. */
export default function TotalesFactura({ compra }) {
  const distinto = compra.total_documento !== null && Math.abs(compra.total_documento - compra.total) >= 1;
  return (
    <>
      <TotalesCompra
        filas={[
          ["Subtotal", compra.subtotal],
          ["Descuento", -compra.descuento],
          ["Cargos", compra.cargos],
          ["IVA", compra.iva],
          ["Otros impuestos", compra.otros_impuestos],
        ]}
        total={compra.total}
      />
      {distinto && (
        <p className="mt-3 sm:text-right text-xs text-amber-700">
          La factura dice que hay que pagar {pesos(compra.total_documento)}. Puede traer anticipos o redondeos.
        </p>
      )}
    </>
  );
}
