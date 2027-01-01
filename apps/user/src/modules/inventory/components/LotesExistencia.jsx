import { formatearCantidad } from "@ingefact/utils";
import { fecha, pesos } from "../inventario";

/** De qué entradas es lo que hay hoy, en el orden en que va a salir. */
export default function LotesExistencia({ lotes }) {
  if (lotes.length === 0) return <p className="text-sm text-neutralCustom-500">No hay unidades disponibles.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm text-neutralCustom-600">
        <thead className="text-xs uppercase text-neutralCustom-500 border-b border-neutralCustom-100">
          <tr>
            <th scope="col" className="py-2 pr-4 font-semibold">Entró</th>
            <th scope="col" className="py-2 pr-4 font-semibold text-right">Quedan</th>
            <th scope="col" className="py-2 font-semibold text-right">Costo por unidad</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutralCustom-100">
          {lotes.map((l) => (
            <tr key={l.id}>
              <td className="py-3 pr-4">
                <span className="text-neutralCustom-800">{fecha(l.fecha)}</span>
                <span className="block text-xs text-neutralCustom-500">{l.origen}</span>
              </td>
              <td className="py-3 pr-4 text-right tabular-nums">
                <span className="font-medium text-neutralCustom-800">{formatearCantidad(l.cantidad)}</span>
                <span className="text-xs text-neutralCustom-500"> de {formatearCantidad(l.cantidad_inicial)}</span>
              </td>
              <td className="py-3 text-right tabular-nums">{pesos(l.costo_unitario)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
