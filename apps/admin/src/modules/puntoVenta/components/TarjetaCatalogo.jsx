import { Link } from "react-router-dom";
import { formatoCop } from "../../conciliacion/conciliacion";
import Margen from "./Margen";

/** Tarjeta de un plan o una bolsa: toda la tarjeta lleva a editarlo. */
export default function TarjetaCatalogo({ to, nombre, precio, periodo, activo, margen, pie, children }) {
  return (
    <Link
      to={to}
      className="group flex flex-col rounded-brand-lg border border-neutralCustom-100 bg-white p-5 shadow-sm transition-colors hover:border-brand-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
    >
      <div className="flex items-start justify-between gap-2">
        <h4 className="text-base font-semibold text-neutralCustom-800 group-hover:text-brand-700">{nombre}</h4>
        {!activo && (
          <span className="shrink-0 rounded-full bg-neutralCustom-100 px-2.5 py-0.5 text-xs font-medium text-neutralCustom-600">
            No se vende
          </span>
        )}
      </div>
      <p className="mt-3">
        <span className="text-2xl font-bold tabular-nums text-neutralCustom-800">{formatoCop(precio)}</span>
        {periodo && <span className="text-sm text-neutralCustom-500"> {periodo}</span>}
      </p>
      <div className="mb-5 mt-3 space-y-1 text-sm text-neutralCustom-700">{children}</div>
      <div className="mt-auto flex flex-wrap justify-between gap-2 border-t border-neutralCustom-100 pt-3 text-xs">
        <Margen valor={margen} />
        {pie && <span className="text-neutralCustom-500">{pie}</span>}
      </div>
    </Link>
  );
}
