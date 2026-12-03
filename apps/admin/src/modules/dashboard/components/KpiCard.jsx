/** Indicador del encabezado del dashboard: titulo, valor, variacion opcional y detalle. */
export default function KpiCard({ titulo, valor, detalle, variacion = null, tono = "neutral", children }) {
  const colorValor = {
    neutral: "text-neutralCustom-800",
    positivo: "text-brand-700",
    negativo: "text-fiscal-danger",
  }[tono];
  return (
    <div className="bg-white p-5 border border-neutralCustom-100 rounded-brand-lg shadow-sm flex flex-col">
      <p className="text-sm font-medium text-neutralCustom-500">{titulo}</p>
      <div className="mt-2 flex items-baseline gap-2 flex-wrap">
        <p className={`text-2xl font-bold tabular-nums ${colorValor}`}>{valor}</p>
        {variacion !== null && (
          <span
            className={`text-xs font-semibold rounded-full px-2 py-0.5 ${
              variacion >= 0 ? "bg-brand-50 text-brand-700" : "bg-red-50 text-fiscal-danger"
            }`}
          >
            <span aria-hidden="true">{variacion >= 0 ? "▲" : "▼"}</span> {Math.abs(variacion)}%
            <span className="sr-only"> frente al mes anterior</span>
          </span>
        )}
      </div>
      {detalle && <p className="text-xs text-neutralCustom-500 mt-1">{detalle}</p>}
      {children}
    </div>
  );
}
