import { pesos } from "../../inventory/inventario";

/** `filas`: [[texto, valor]]; las que valen 0 no se muestran. */
export default function TotalesCompra({ filas, total }) {
  return (
    <dl className="w-full sm:w-72 sm:ml-auto space-y-1 text-sm text-neutralCustom-600">
      {filas
        .filter(([, valor]) => valor !== 0)
        .map(([texto, valor]) => (
          <div key={texto} className="flex justify-between gap-4">
            <dt>{texto}</dt>
            <dd className="tabular-nums">{pesos(valor)}</dd>
          </div>
        ))}
      <div className="flex justify-between gap-4 pt-2 border-t border-neutralCustom-200 text-base font-semibold text-neutralCustom-800">
        <dt>Total</dt>
        <dd className="tabular-nums">{pesos(total)}</dd>
      </div>
    </dl>
  );
}
