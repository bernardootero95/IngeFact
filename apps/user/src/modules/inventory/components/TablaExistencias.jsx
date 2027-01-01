import { useNavigate } from "react-router-dom";
import { Button, ClickableRow } from "@ingefact/ui";
import { formatearCantidad } from "@ingefact/utils";
import { pesos } from "../inventario";
import NivelBadge from "./NivelBadge";

const TH = "px-6 py-3 font-semibold";

/** Productos de la página actual. `sinControl`: los que aún no manejan existencias. */
export default function TablaExistencias({ items, sinControl, soloLectura }) {
  const navigate = useNavigate();
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm text-neutralCustom-600">
        <thead className="bg-neutralCustom-50 text-neutralCustom-500 text-xs uppercase border-b border-neutralCustom-100">
          <tr>
            <th scope="col" className={TH}>Producto</th>
            {sinControl ? (
              <th scope="col" className={`${TH} text-right`}>Acciones</th>
            ) : (
              <>
                <th scope="col" className={`${TH} text-right`}>Existencia</th>
                <th scope="col" className={TH}>Estado</th>
                <th scope="col" className={`${TH} text-right whitespace-nowrap`}>Último costo</th>
                <th scope="col" className={`${TH} text-right`}>Valor</th>
              </>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutralCustom-100">
          {items.map((p) => (
            <ClickableRow
              key={p.producto_id}
              to={sinControl && !soloLectura ? `/inventory/${p.producto_id}/adjust` : `/inventory/${p.producto_id}`}
              className="hover:bg-neutralCustom-50 transition-colors"
            >
              <td className="px-6 py-4">
                <ClickableRow.Link
                  to={sinControl && !soloLectura ? `/inventory/${p.producto_id}/adjust` : `/inventory/${p.producto_id}`}
                  className="font-medium text-neutralCustom-800"
                >
                  {p.nombre}
                </ClickableRow.Link>
                <span className="block text-xs text-neutralCustom-500">{p.codigo}</span>
              </td>
              {sinControl ? (
                <td className="px-6 py-3 text-right">
                  <Button size="sm" disabled={soloLectura} onClick={() => navigate(`/inventory/${p.producto_id}/adjust`)}>
                    Empezar a contar
                  </Button>
                </td>
              ) : (
                <>
                  <td className="px-6 py-4 text-right font-medium tabular-nums text-neutralCustom-800">
                    {formatearCantidad(p.cantidad)}
                  </td>
                  <td className="px-6 py-4"><NivelBadge nivel={p.nivel} /></td>
                  <td className="px-6 py-4 text-right tabular-nums">{pesos(p.ultimo_costo)}</td>
                  <td className="px-6 py-4 text-right tabular-nums">{pesos(p.valor)}</td>
                </>
              )}
            </ClickableRow>
          ))}
        </tbody>
      </table>
    </div>
  );
}
