import { formatoCop } from "../../conciliacion/conciliacion";
import Margen from "../../puntoVenta/components/Margen";

/** Último vistazo antes de guardar: qué queda y cuánto se va a facturar. */
export default function ResumenVenta({ filas, precio, margen, minimo, razonSocial }) {
  return (
    <section aria-labelledby="resumen-titulo" className="rounded-brand-lg border border-brand-200 bg-brand-50/40 p-6">
      <h3 id="resumen-titulo" tabIndex={-1} className="text-base font-semibold text-neutralCustom-800 outline-none">
        Revisa antes de confirmar
      </h3>
      <dl className="mt-4 space-y-2">
        {filas.map(([etiqueta, valor]) => (
          <div key={etiqueta} className="flex flex-wrap justify-between gap-x-4 text-sm">
            <dt className="text-neutralCustom-600">{etiqueta}</dt>
            <dd className="font-medium tabular-nums text-neutralCustom-800">{valor}</dd>
          </div>
        ))}
      </dl>
      {precio === null ? (
        <p className="mt-4 border-t border-brand-100 pt-4 text-sm text-neutralCustom-700">
          Es una corrección: no se cobra ni se factura.
        </p>
      ) : (
        <div className="mt-4 border-t border-brand-100 pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <p className="text-sm text-neutralCustom-600">Valor a facturar</p>
            <p className="text-2xl font-bold tabular-nums text-neutralCustom-800">{formatoCop(precio)}</p>
          </div>
          {margen !== null && (
            <p className="mt-1 text-right text-xs">
              <Margen valor={margen} minimo={minimo} />
            </p>
          )}
          <p className="mt-3 text-sm text-neutralCustom-700">
            {precio > 0
              ? `Al confirmar se emite la factura electrónica de contado a nombre de ${razonSocial}.`
              : "Con valor 0 se activa sin emitir factura."}
          </p>
        </div>
      )}
    </section>
  );
}
