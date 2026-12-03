import { formatoNumero } from "../conciliacion";

/** Totales del mes por empresa, con una columna por tipo de documento que tenga movimiento. */
export default function EmpresasTabla({ empresas, nombres, tiposConMovimiento }) {
  if (empresas.length === 0) {
    return <p className="px-6 pb-6 text-sm text-neutralCustom-500">Ninguna empresa emitió documentos este mes.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-neutralCustom-50 text-xs uppercase text-neutralCustom-500">
          <tr>
            <th scope="col" className="px-6 py-3 text-left font-semibold">Empresa</th>
            {tiposConMovimiento.map((t) => (
              <th key={t} scope="col" className="px-4 py-3 text-right font-semibold">{nombres[t]}</th>
            ))}
            <th scope="col" className="px-6 py-3 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutralCustom-100 tabular-nums">
          {empresas.map((e) => (
            <tr key={e.empresa_id}>
              <th scope="row" className="px-6 py-3 text-left font-normal">
                <span className="block font-medium text-neutralCustom-800">{e.razon_social}</span>
                <span className="block text-xs text-neutralCustom-500">NIT {e.nit}</span>
              </th>
              {tiposConMovimiento.map((t) => (
                <td key={t} className="px-4 py-3 text-right text-neutralCustom-700">
                  {e.por_tipo[t] ? formatoNumero(e.por_tipo[t]) : <span className="text-neutralCustom-400">0</span>}
                </td>
              ))}
              <td className="px-6 py-3 text-right font-semibold text-neutralCustom-800">{formatoNumero(e.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
