import { ClickableRow } from "@ingefact/ui";
import { pesos } from "../../inventory/inventario";
import { dia } from "../../purchases/compras";
import { textoVencimiento } from "../creditos";

const TH = "px-6 py-3 font-semibold";
const rutaDe = (cuenta) => (cuenta.venta_id ? `/caja/ventas/${cuenta.venta_id}` : `/invoices/${cuenta.factura_id}`);
const NUMERO = "px-6 py-4 text-right tabular-nums";

export default function CuentasPendientes({ cuentas }) {
  if (cuentas.length === 0) {
    return <p className="px-6 pb-6 text-sm text-neutralCustom-500">No te debe nada.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm text-neutralCustom-600">
        <thead className="bg-neutralCustom-50 text-neutralCustom-500 text-xs uppercase border-y border-neutralCustom-100">
          <tr>
            <th scope="col" className={TH}>Documento</th>
            <th scope="col" className={TH}>Vence</th>
            <th scope="col" className={`${TH} text-right`}>Valor</th>
            <th scope="col" className={`${TH} text-right`}>Abonado</th>
            <th scope="col" className={`${TH} text-right`}>Debe</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutralCustom-100">
          {cuentas.map((c) => (
            <ClickableRow key={c.id} to={rutaDe(c)} className="hover:bg-neutralCustom-50 transition-colors">
              <td className="px-6 py-4">
                <ClickableRow.Link to={rutaDe(c)} className="font-medium text-neutralCustom-800">
                  {c.numero || "Sin número"}
                </ClickableRow.Link>
                <span className="block text-xs text-neutralCustom-500">{dia(c.fecha)}</span>
              </td>
              <td className="px-6 py-4 whitespace-nowrap">
                {dia(c.vencimiento)}
                {c.dias_vencida > 0 && <span className="block text-xs text-fiscal-danger">{textoVencimiento(c.dias_vencida)}</span>}
              </td>
              <td className={NUMERO}>{pesos(c.valor)}</td>
              <td className={NUMERO}>{pesos(c.abonado)}</td>
              <td className={`${NUMERO} font-medium text-neutralCustom-800`}>{pesos(c.saldo)}</td>
            </ClickableRow>
          ))}
        </tbody>
      </table>
    </div>
  );
}
