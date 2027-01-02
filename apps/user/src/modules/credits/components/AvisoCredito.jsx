import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getCreditoCliente } from "@ingefact/core-api";
import { useCurrentEmpresa } from "../../../context/useCurrentEmpresa";
import { ESTADO_PLAN, PUNTO_VENTA, estadoPlanDe } from "../../plan/planEstado";
import { pesos } from "../../inventory/inventario";
import { controlaCredito } from "../control";
import { motivoSinCredito } from "../creditos";

/**
 * Al facturar a crédito, cuánto más se le puede fiar al cliente. Solo con
 * el control de crédito activo y el plan vigente: si no, la factura solo se envía.
 */
export default function AvisoCredito({ clienteId, total, onPlazo }) {
  const { empresa } = useCurrentEmpresa();
  const [credito, setCredito] = useState(null);
  const controla =
    controlaCredito(empresa) && estadoPlanDe(empresa, PUNTO_VENTA) !== ESTADO_PLAN.VENCIDO;

  useEffect(() => {
    if (!controla) return undefined;
    let vigente = true;
    // Es un aviso: si falla la consulta, el servidor igual revisa al enviar.
    const consultar = () => getCreditoCliente(clienteId).then((c) => vigente && setCredito(c), () => {});
    consultar();
    // El crédito se autoriza en otra pestaña: al volver se consulta de nuevo.
    window.addEventListener("focus", consultar);
    return () => {
      vigente = false;
      window.removeEventListener("focus", consultar);
    };
  }, [controla, clienteId]);

  const plazo = credito?.activo ? credito.plazo_dias : null;
  useEffect(() => {
    if (plazo) onPlazo(plazo);
  }, [plazo, onPlazo]);

  if (!credito) return null;
  const motivo = motivoSinCredito(credito, total);
  if (!motivo) {
    return (
      <p role="status" className="p-4 bg-white border border-neutralCustom-100 text-sm text-neutralCustom-600 rounded-brand-lg shadow-sm">
        A {credito.nombre} le quedan{" "}
        <strong className="font-semibold text-neutralCustom-800">{pesos(credito.disponible)}</strong> de crédito. Hoy te
        debe {pesos(credito.saldo)}.
        {credito.vencido > 0 && <span className="text-amber-700"> {pesos(credito.vencido)} ya están vencidos.</span>}
      </p>
    );
  }
  return (
    <div role="alert" className="p-4 bg-amber-50 border border-amber-300 text-sm text-amber-700 rounded-brand-lg">
      <p className="font-semibold">{motivo}</p>
      <p className="mt-1">
        Puedes guardar el borrador, pero para enviarla cobra de contado o{" "}
        <Link to={`/credits/${clienteId}`} target="_blank" className="font-semibold underline">
          {credito.activo ? "revisa su crédito" : "autorízale crédito"}
        </Link>
        .
      </p>
    </div>
  );
}
