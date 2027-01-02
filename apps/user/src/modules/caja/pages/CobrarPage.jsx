import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { crearVenta, getCreditoCliente } from "@ingefact/core-api";
import { Button, FormAlert } from "@ingefact/ui";
import { pesos } from "../../inventory/inventario";
import { useCaja } from "../CajaContext";
import {
  EFECTIVO, armarVenta, cuentaCarrito, errorCarrito, errorVencimiento, motivoSinCreditoCaja, resolverPagos,
} from "../carrito";
import ClienteVenta from "../components/ClienteVenta";
import CreditoVenta from "../components/CreditoVenta";
import PagosVenta from "../components/PagosVenta";
import SelectorTipo from "../components/SelectorTipo";

const PRECIO_CAMBIO = "El total cambió";

/** Lo que el cliente puede deber, solo si se le va a vender a crédito. */
function useCredito(clienteId, consultar) {
  const [respuesta, setRespuesta] = useState({});
  useEffect(() => {
    if (!consultar || !clienteId) return undefined;
    let vigente = true;
    getCreditoCliente(clienteId)
      .then((credito) => vigente && setRespuesta({ clienteId, credito }))
      .catch((err) => vigente && setRespuesta({ clienteId, error: err.message }));
    return () => {
      vigente = false;
    };
  }, [clienteId, consultar]);
  return respuesta.clienteId === clienteId ? respuesta : {};
}

function Cobrar() {
  const navigate = useNavigate();
  const { estado, carrito, setCarrito } = useCaja();
  const [tipo, setTipo] = useState(estado.motivo_sin_factura && estado.remisiones_activas ? "remision" : "factura");
  const [pagos, setPagos] = useState([{ medio: EFECTIVO, valor: "" }]);
  const [aCredito, setACredito] = useState(false);
  const [vencimiento, setVencimiento] = useState("");
  const [intentado, setIntentado] = useState(false);
  const [error, setError] = useState(null);
  const [cobrando, setCobrando] = useState(false);

  const { total, descuentos } = cuentaCarrito(carrito);
  const cobro = resolverPagos(pagos, total, aCredito);
  const conControl = estado.control_credito;
  const { credito, error: errorCredito } = useCredito(carrito.cliente?.id, aCredito && conControl);
  const sinCredito = aCredito
    ? motivoSinCreditoCaja({ cliente: carrito.cliente, tipo, controlCredito: conControl, credito, debe: cobro.debe })
    : "";
  const errorFecha = aCredito && !conControl ? errorVencimiento(vencimiento) : "";
  const consultando = aCredito && conControl && Boolean(carrito.cliente) && !credito;
  const sinFactura = tipo === "factura" ? estado.motivo_sin_factura : null;
  const impedimento = sinFactura || sinCredito || cobro.error;

  const cambiarCredito = (activo) => {
    setACredito(activo);
    setPagos(activo ? [] : [{ medio: EFECTIVO, valor: "" }]);
  };

  const cobrar = async (e) => {
    e.preventDefault();
    setIntentado(true);
    if (impedimento || errorFecha || consultando || cobrando) return;
    setCobrando(true);
    setError(null);
    try {
      const venta = await crearVenta(armarVenta(carrito, { tipo, pagos: cobro.pagos, aCredito, vencimiento }));
      // El carrito lo vacía la pantalla de la venta: sin él, esta devuelve a Vender.
      navigate(`/caja/ventas/${venta.id}`, { replace: true, state: { nueva: true } });
    } catch (err) {
      if (err.message.startsWith(PRECIO_CAMBIO)) navigate("/caja", { replace: true, state: { aviso: err.message } });
      else {
        // Sin respuesta no se sabe si quedó: cobrar otra vez la misma venta no la duplica.
        setError(err.status ? err.message : "No hubo respuesta. Revisa la conexión y cobra de nuevo: la venta no se repite.");
        setCobrando(false);
      }
    }
  };

  return (
    <form onSubmit={cobrar} noValidate onKeyDown={(e) => e.key === "Escape" && !e.defaultPrevented && e.target.id !== "buscar-cliente" && navigate("/caja")}
      className="max-w-5xl mx-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_20rem] gap-6 items-start">
      <div className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-4 md:p-6 space-y-6">
        <h2 className="text-lg font-semibold text-neutralCustom-800">Cobrar</h2>
        {(estado.remisiones_activas || estado.motivo_sin_factura) && (
          estado.remisiones_activas
            ? <SelectorTipo tipo={tipo} onCambiar={setTipo} motivoSinFactura={estado.motivo_sin_factura} />
            : <FormAlert>{estado.motivo_sin_factura}</FormAlert>
        )}
        <ClienteVenta cliente={carrito.cliente} volverA="/caja" onCambiar={(cliente) => setCarrito((c) => ({ ...c, cliente }))} />
        <PagosVenta pagos={pagos} setPagos={setPagos} total={total} aCredito={aCredito} resueltos={cobro.pagos} />
        <CreditoVenta activo={aCredito} onActivo={cambiarCredito} controlCredito={conControl} credito={credito} errorCredito={errorCredito}
          motivo={sinCredito} debe={cobro.debe} vencimiento={vencimiento} onVencimiento={setVencimiento}
          errorFecha={intentado || vencimiento ? errorFecha : ""} />
      </div>
      <aside aria-label="Resumen del cobro" className="lg:sticky lg:top-6 bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-4 md:p-6 space-y-4">
        <dl className="space-y-2 text-sm text-neutralCustom-600">
          {descuentos > 0 && <div className="flex justify-between"><dt>Descuentos</dt><dd className="tabular-nums">−{pesos(descuentos)}</dd></div>}
          <div className="flex justify-between items-baseline">
            <dt>Total</dt><dd className="text-3xl font-semibold text-neutralCustom-800 tabular-nums">{pesos(total)}</dd>
          </div>
          <div className="flex justify-between"><dt>Recibe</dt><dd className="tabular-nums">{pesos(cobro.recibido)}</dd></div>
          {aCredito && <div className="flex justify-between"><dt>Queda debiendo</dt><dd className="font-semibold text-neutralCustom-800 tabular-nums">{pesos(cobro.debe)}</dd></div>}
        </dl>
        {!aCredito && (
          <div aria-live="polite" className="flex justify-between items-baseline p-3 rounded-brand-md bg-brand-50 text-brand-800">
            <span className="text-sm font-medium">Cambio</span>
            <span className="text-2xl font-semibold tabular-nums">{pesos(cobro.cambio)}</span>
          </div>
        )}
        {cobro.error && <p className="text-sm text-fiscal-danger">{cobro.error}</p>}
        <FormAlert>{error}</FormAlert>
        <Button type="submit" variant="primary" size="lg" fullWidth loading={cobrando} disabled={Boolean(impedimento) || consultando} className="text-base">
          {tipo === "factura" ? "Facturar" : "Registrar remisión"}
        </Button>
        <Button fullWidth variant="ghost" disabled={cobrando} onClick={() => navigate("/caja")}>Volver a la venta</Button>
      </aside>
    </form>
  );
}

export default function CobrarPage() {
  const { estado, carrito } = useCaja();
  const listo = estado.turno && !estado.motivo_sin_venta && !errorCarrito(carrito, { bloqueaSinExistencias: estado.bloquea_sin_existencias });
  return listo ? <Cobrar /> : <Navigate to="/caja" replace />;
}
