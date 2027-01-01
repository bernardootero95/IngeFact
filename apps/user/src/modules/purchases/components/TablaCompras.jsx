import { ClickableRow } from "@ingefact/ui";
import { pesos } from "../../inventory/inventario";
import { dia, numeroDe } from "../compras";
import EstadoCompra from "./EstadoCompra";

const TH = "px-6 py-3 font-semibold";

export default function TablaCompras({ items, soloLectura }) {
  const ruta = (c) => (c.estado === "borrador" && !soloLectura ? `/purchases/${c.id}/edit` : `/purchases/${c.id}`);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm text-neutralCustom-600">
        <thead className="bg-neutralCustom-50 text-neutralCustom-500 text-xs uppercase border-b border-neutralCustom-100">
          <tr>
            <th scope="col" className={TH}>Proveedor</th>
            <th scope="col" className={TH}>Factura</th>
            <th scope="col" className={TH}>Fecha</th>
            <th scope="col" className={TH}>Estado</th>
            <th scope="col" className={`${TH} text-right`}>Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutralCustom-100">
          {items.map((c) => (
            <ClickableRow key={c.id} to={ruta(c)} className="hover:bg-neutralCustom-50 transition-colors">
              <td className="px-6 py-4">
                <ClickableRow.Link to={ruta(c)} className="font-medium text-neutralCustom-800">
                  {c.proveedor_nombre}
                </ClickableRow.Link>
                <span className="block text-xs text-neutralCustom-500">{c.proveedor_nit}</span>
              </td>
              <td className="px-6 py-4">
                {numeroDe(c)}
                {c.electronica && <span className="block text-xs text-neutralCustom-500">Leída de la DIAN</span>}
              </td>
              <td className="px-6 py-4 whitespace-nowrap">{dia(c.fecha)}</td>
              <td className="px-6 py-4"><EstadoCompra estado={c.estado} /></td>
              <td className="px-6 py-4 text-right font-medium tabular-nums text-neutralCustom-800">{pesos(c.total)}</td>
            </ClickableRow>
          ))}
        </tbody>
      </table>
    </div>
  );
}
