import { formatearCantidad } from "@ingefact/utils";
import { formatCOP } from "../cotizaciones";

const TH = "px-6 py-2.5 font-semibold";

export default function DetalleLineas({ cotizacion }) {
  return (
    <div className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm overflow-hidden">
      <h3 className="text-sm font-semibold text-neutralCustom-800 px-6 pt-6 mb-3">Productos y servicios</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm text-neutralCustom-600">
          <thead className="bg-neutralCustom-50 text-neutralCustom-500 text-xs uppercase border-y border-neutralCustom-100">
            <tr>
              <th scope="col" className={TH}>Descripción</th>
              <th scope="col" className={`${TH} text-right`}>Cantidad</th>
              <th scope="col" className={`${TH} text-right`}>Precio</th>
              <th scope="col" className={`${TH} text-right`}>Impuesto</th>
              <th scope="col" className={`${TH} text-right`}>Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutralCustom-100">
            {cotizacion.lineas.map((linea) => (
              <tr key={linea.id}>
                <td className="px-6 py-3">{linea.descripcion}</td>
                <td className="px-6 py-3 text-right">{formatearCantidad(linea.cantidad)}</td>
                <td className="px-6 py-3 text-right">{formatCOP(linea.precio_unitario)}</td>
                <td className="px-6 py-3 text-right">{formatCOP(linea.impuesto_linea)}</td>
                <td className="px-6 py-3 text-right font-medium text-neutralCustom-800">{formatCOP(linea.total_linea)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="ml-auto w-64 p-6 space-y-1.5 text-sm">
        <div className="flex justify-between text-neutralCustom-600">
          <dt>Subtotal</dt>
          <dd>{formatCOP(cotizacion.subtotal)}</dd>
        </div>
        <div className="flex justify-between text-neutralCustom-600">
          <dt>Total impuestos</dt>
          <dd>{formatCOP(cotizacion.total_impuestos)}</dd>
        </div>
        <div className="flex justify-between font-bold text-neutralCustom-800 text-base border-t border-neutralCustom-100 pt-1.5">
          <dt>Total</dt>
          <dd>{formatCOP(cotizacion.total)}</dd>
        </div>
      </dl>
    </div>
  );
}
