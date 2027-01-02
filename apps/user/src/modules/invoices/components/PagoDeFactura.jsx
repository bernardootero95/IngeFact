import { useNavigate } from "react-router-dom";
import { Button } from "@ingefact/ui";
import { pesos } from "../../inventory/inventario";
import { dia } from "../../purchases/compras";
import { ESTADO_PAGO } from "../pagoFactura";
import EstadoPago from "./EstadoPago";

function Fila({ label, children }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-neutralCustom-500">{label}</dt>
      <dd className="font-medium tabular-nums text-neutralCustom-800">{children}</dd>
    </div>
  );
}

/** Cómo va el pago de la factura, aparte de lo que dijo la DIAN. */
export default function PagoDeFactura({ pago, clienteId }) {
  const navigate = useNavigate();
  const conCuenta = pago.valor !== null && pago.estado !== "anulada";
  const { detalle } = ESTADO_PAGO[pago.estado] ?? {};
  return (
    <section aria-labelledby="pago" className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 id="pago" className="text-sm font-semibold text-neutralCustom-800">Pago</h3>
        <EstadoPago pago={pago} />
      </div>
      {detalle && <p className="mb-3 text-sm text-neutralCustom-500">{detalle}.</p>}
      {conCuenta && (
        <>
          <dl className="text-sm space-y-2">
            <Fila label="Valor">{pesos(pago.valor)}</Fila>
            <Fila label="Abonado">{pesos(pago.abonado)}</Fila>
            <Fila label="Debe">{pesos(pago.saldo)}</Fila>
            <Fila label={pago.estado === "vencida" ? "Venció" : "Vence"}>{dia(pago.vencimiento)}</Fila>
          </dl>
          <Button className="mt-4 w-full sm:w-auto" onClick={() => navigate(`/credits/${clienteId}`)}>
            {pago.saldo > 0 ? "Registrar abono" : "Ver crédito del cliente"}
          </Button>
        </>
      )}
    </section>
  );
}
