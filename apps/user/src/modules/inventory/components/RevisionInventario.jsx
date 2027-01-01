import { formatearCantidad } from "@ingefact/utils";
import { pesos } from "../inventario";

/** Lo que se va a cargar del Excel, antes de guardar. */
export default function RevisionInventario({ revision, nombreArchivo }) {
  const { nuevos, existentes, sin_llenar: sinLlenar, valor_total: valor } = revision;
  return (
    <div className="space-y-4">
      <div role="status">
        <p className="text-xs text-neutralCustom-500 truncate" title={nombreArchivo}>{nombreArchivo}</p>
        <p className="mt-1 text-base font-semibold text-neutralCustom-800">
          {nuevos.length > 0
            ? `${nuevos.length} ${nuevos.length === 1 ? "producto" : "productos"} por ${pesos(valor)}`
            : "No hay productos para cargar"}
        </p>
        {existentes > 0 && (
          <p className="mt-1 text-sm text-neutralCustom-600">
            {existentes === 1 ? "1 producto ya maneja" : `${existentes} productos ya manejan`} existencias y no se modifican.
          </p>
        )}
        {sinLlenar > 0 && (
          <p className="mt-1 text-sm text-neutralCustom-600">
            {sinLlenar === 1 ? "1 fila está" : `${sinLlenar} filas están`} sin llenar y se omiten.
          </p>
        )}
      </div>
      {nuevos.length > 0 && (
        <div
          className="max-h-80 overflow-auto border border-neutralCustom-100 rounded-brand-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          tabIndex={0}
          role="region"
          aria-label="Productos que se van a cargar"
        >
          <table className="w-full text-left text-sm text-neutralCustom-600">
            <thead className="sticky top-0 bg-neutralCustom-50 text-neutralCustom-500 text-xs uppercase border-b border-neutralCustom-100">
              <tr>
                <th scope="col" className="px-4 py-2 font-semibold">Producto</th>
                <th scope="col" className="px-4 py-2 font-semibold text-right">Existencia</th>
                <th scope="col" className="px-4 py-2 font-semibold text-right">Costo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutralCustom-100">
              {nuevos.map((p) => (
                <tr key={p.fila}>
                  <td className="px-4 py-2">
                    <span className="font-medium text-neutralCustom-800">{p.nombre}</span>
                    <span className="block text-xs text-neutralCustom-500">{p.codigo}</span>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatearCantidad(p.cantidad)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{pesos(p.costo_unitario)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
