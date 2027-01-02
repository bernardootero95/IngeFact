import { ClickableRow } from "@ingefact/ui";
import { pesos } from "../../inventory/inventario";
import { dia } from "../../purchases/compras";

const TH = "px-6 py-3 font-semibold";
const NUMERO = "px-6 py-4 text-right tabular-nums";

export default function TablaCreditos({ items }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm text-neutralCustom-600">
        <thead className="bg-neutralCustom-50 text-neutralCustom-500 text-xs uppercase border-b border-neutralCustom-100">
          <tr>
            <th scope="col" className={TH}>Cliente</th>
            <th scope="col" className={`${TH} text-right`}>Debe</th>
            <th scope="col" className={`${TH} text-right`}>Vencido</th>
            <th scope="col" className={`${TH} text-right`}>Le quedan</th>
            <th scope="col" className={TH}>Próximo vencimiento</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutralCustom-100">
          {items.map((c) => (
            <ClickableRow key={c.cliente_id} to={`/credits/${c.cliente_id}`} className="hover:bg-neutralCustom-50 transition-colors">
              <td className="px-6 py-4">
                <ClickableRow.Link to={`/credits/${c.cliente_id}`} className="font-medium text-neutralCustom-800">
                  {c.nombre}
                </ClickableRow.Link>
                <span className="block text-xs text-neutralCustom-500">{c.identificacion}</span>
              </td>
              <td className={`${NUMERO} font-medium text-neutralCustom-800`}>{pesos(c.saldo)}</td>
              <td className={`${NUMERO} ${c.vencido > 0 ? "font-medium text-fiscal-danger" : ""}`}>{pesos(c.vencido)}</td>
              <td className={NUMERO}>{c.activo ? pesos(c.disponible) : "Sin crédito"}</td>
              <td className="px-6 py-4 whitespace-nowrap">{c.proximo_vencimiento ? dia(c.proximo_vencimiento) : "-"}</td>
            </ClickableRow>
          ))}
        </tbody>
      </table>
    </div>
  );
}
