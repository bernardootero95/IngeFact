import { FILTROS, pesos } from "../inventario";

/** Valor total y los filtros, cada uno con cuántos productos tiene. */
export default function ResumenInventario({ resumen, filtro, onFiltro }) {
  return (
    <div className="mb-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <p className="text-xs text-neutralCustom-500">Valor del inventario a su costo real</p>
        <p className="text-2xl font-semibold tabular-nums text-neutralCustom-800">
          {resumen ? pesos(resumen.valor_total) : "—"}
        </p>
      </div>
      <div role="group" aria-label="Filtrar productos" className="flex flex-wrap gap-2">
        {FILTROS.map(({ id, label, cuenta }) => {
          const activo = id === filtro;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={activo}
              onClick={() => onFiltro(id)}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 sm:min-h-9 ${
                activo
                  ? "border-brand-600 bg-brand-50 text-brand-600"
                  : "border-neutralCustom-200 bg-white text-neutralCustom-600 hover:bg-neutralCustom-50"
              }`}
            >
              {label}
              <span className="tabular-nums text-xs">{resumen ? resumen[cuenta].toLocaleString("es-CO") : "—"}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
