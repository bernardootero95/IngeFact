import { Link } from "react-router-dom";
import { pesos } from "../../inventory/inventario";
import { textoUnidades } from "../compras";
import ComparacionPrecio from "./ComparacionPrecio";

const TH = "px-4 md:px-6 py-3 font-semibold";
const TD = "px-4 md:px-6 py-4";

/** Lo comprado, con el costo de cada unidad y si subió o bajó. */
export default function LineasCompra({ lineas }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm text-neutralCustom-600">
        <thead className="bg-neutralCustom-50 text-neutralCustom-500 text-xs uppercase border-b border-neutralCustom-100">
          <tr>
            <th scope="col" className={TH}>Producto</th>
            <th scope="col" className={`${TH} text-right`}>Cantidad</th>
            <th scope="col" className={`${TH} text-right whitespace-nowrap`}>Costo por unidad</th>
            <th scope="col" className={`${TH} text-right`}>Subtotal</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutralCustom-100">
          {lineas.map((l) => (
            <tr key={l.id} className="align-top">
              <td className={`${TD} min-w-[14rem]`}>
                {l.producto?.maneja_existencias ? (
                  <Link to={`/inventory/${l.producto.id}`} className="font-medium text-brand-600 hover:underline">
                    {l.producto.nombre}
                  </Link>
                ) : (
                  <span className="font-medium text-neutralCustom-800">{l.producto?.nombre ?? l.descripcion}</span>
                )}
                {l.producto && l.descripcion !== l.producto.nombre && (
                  <span className="block text-xs text-neutralCustom-500">En la factura: {l.descripcion}</span>
                )}
                {l.sin_inventario && <span className="block text-xs text-neutralCustom-500">No es mercancía</span>}
                <ComparacionPrecio comparacion={l.comparacion} />
              </td>
              <td className={`${TD} text-right tabular-nums whitespace-nowrap`}>
                {textoUnidades(l.cantidad, l.unidades_por_empaque)}
              </td>
              <td className={`${TD} text-right tabular-nums`}>{pesos(l.costo_unitario)}</td>
              <td className={`${TD} text-right tabular-nums`}>{pesos(l.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
