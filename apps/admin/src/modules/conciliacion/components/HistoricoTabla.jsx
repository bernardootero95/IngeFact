import EstadoBadge from "./EstadoBadge";
import { formatoCop, formatoNumero, mesLargo } from "../conciliacion";

function Diferencia({ valor, formato }) {
  if (valor === null || valor === undefined) return <span className="text-neutralCustom-500">—</span>;
  const color = valor === 0 ? "text-neutralCustom-800" : valor > 0 ? "text-fiscal-danger" : "text-fiscal-info";
  return (
    <span className={`font-medium ${color}`}>
      {valor > 0 ? "+" : ""}
      {formato(valor)}
    </span>
  );
}

/**
 * Un renglon por mes (del mas nuevo al mas viejo); clic en el mes abre su
 * detalle. Al pie, el acumulado del periodo: lo facturado por Alegra solo
 * suma los meses ya conciliados.
 */
export default function HistoricoTabla({ meses, acumulado, etiquetaAcumulado, seleccionado, onSeleccionar }) {
  const filas = [...meses].reverse();
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-neutralCustom-50 text-xs uppercase text-neutralCustom-500">
          <tr>
            <th scope="col" className="px-4 py-3 text-left font-semibold">Mes</th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">Emitidos IngeFact</th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">Facturados Alegra</th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">Diferencia</th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">Costo estimado</th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">Valor Alegra</th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">Servidor</th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">Ganancia</th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">Estado</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutralCustom-100 tabular-nums">
          {filas.map((m) => {
            const activo = m.mes === seleccionado;
            return (
              <tr
                key={m.mes}
                onClick={() => onSeleccionar(m.mes)}
                className={`cursor-pointer transition-colors ${activo ? "bg-brand-50" : "hover:bg-neutralCustom-50"}`}
              >
                <th scope="row" className="px-4 py-3 text-left font-medium text-neutralCustom-800 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onSeleccionar(m.mes)}
                    aria-current={activo ? "true" : undefined}
                    className="rounded-sm hover:text-brand-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                  >
                    {mesLargo(m.mes)}
                  </button>
                </th>
                <td className="px-4 py-3 text-right text-neutralCustom-800">{formatoNumero(m.documentos)}</td>
                <td className="px-4 py-3 text-right text-neutralCustom-800">
                  {m.alegra_documentos_facturados === null ? (
                    <span className="text-neutralCustom-500">—</span>
                  ) : (
                    formatoNumero(m.alegra_documentos_facturados)
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <Diferencia valor={m.diferencia_documentos} formato={formatoNumero} />
                </td>
                <td className="px-4 py-3 text-right text-neutralCustom-600">{formatoCop(m.costo_alegra_estimado)}</td>
                <td className="px-4 py-3 text-right text-neutralCustom-800">
                  {m.alegra_valor_facturado === null ? (
                    <span className="text-neutralCustom-500">—</span>
                  ) : (
                    formatoCop(m.alegra_valor_facturado)
                  )}
                </td>
                <td className="px-4 py-3 text-right text-neutralCustom-700">
                  {formatoCop(m.costo_servidor_cop)}
                  {!m.costo_servidor_es_real && m.costo_servidor_cop > 0 && (
                    <span className="block text-[11px] text-neutralCustom-500">estimado</span>
                  )}
                </td>
                <td className={`px-4 py-3 text-right font-medium ${m.ganancia >= 0 ? "text-brand-700" : "text-fiscal-danger"}`}>
                  {formatoCop(m.ganancia)}
                </td>
                <td className="px-4 py-3">
                  <EstadoBadge resumen={m} />
                </td>
              </tr>
            );
          })}
        </tbody>
        {acumulado && meses.length > 0 && (
          <tfoot className="border-t-2 border-neutralCustom-200 bg-neutralCustom-50 font-semibold tabular-nums">
            <tr>
              <th scope="row" className="px-4 py-3 text-left text-neutralCustom-800 whitespace-nowrap">
                {etiquetaAcumulado}
              </th>
              <td className="px-4 py-3 text-right text-neutralCustom-800">{formatoNumero(acumulado.documentos)}</td>
              <td className="px-4 py-3 text-right text-neutralCustom-800">
                {acumulado.alegra_documentos_facturados === null ? (
                  <span className="font-normal text-neutralCustom-500">—</span>
                ) : (
                  formatoNumero(acumulado.alegra_documentos_facturados)
                )}
              </td>
              <td className="px-4 py-3 text-right">
                <Diferencia valor={acumulado.diferencia_documentos} formato={formatoNumero} />
              </td>
              <td className="px-4 py-3 text-right text-neutralCustom-700">{formatoCop(acumulado.costo_alegra_estimado)}</td>
              <td className="px-4 py-3 text-right text-neutralCustom-800">
                {acumulado.alegra_valor_facturado === null ? (
                  <span className="font-normal text-neutralCustom-500">—</span>
                ) : (
                  formatoCop(acumulado.alegra_valor_facturado)
                )}
              </td>
              <td className="px-4 py-3 text-right text-neutralCustom-700">{formatoCop(acumulado.costo_servidor_cop)}</td>
              <td
                className={`px-4 py-3 text-right ${acumulado.ganancia >= 0 ? "text-brand-700" : "text-fiscal-danger"}`}
              >
                {formatoCop(acumulado.ganancia)}
              </td>
              <td className="px-4 py-3 text-xs font-normal text-neutralCustom-500 whitespace-nowrap">
                {acumulado.meses_conciliados} de {acumulado.meses} conciliados
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
