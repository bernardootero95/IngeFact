import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { getCreditoCliente } from "@ingefact/core-api";
import { FormSkeleton, ToastAlert } from "@ingefact/ui";
import { ErrorDeCarga } from "../../inventory/components/Avisos";
import InventarioLayout from "../../inventory/components/InventarioLayout";
import { useSoloLectura } from "../../inventory/components/useSoloLectura";
import { pesos } from "../../inventory/inventario";
import AbonoForm from "../components/AbonoForm";
import AutorizacionCredito from "../components/AutorizacionCredito";
import AvisoCreditoVencido from "../components/AvisoCreditoVencido";
import CuentasPendientes from "../components/CuentasPendientes";
import ListaAbonos from "../components/ListaAbonos";

const TARJETA = "bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm overflow-hidden";
const TITULO = "text-base font-semibold text-neutralCustom-800";

function Dato({ label, alerta, children }) {
  return (
    <div>
      <dt className="text-sm text-neutralCustom-500">{label}</dt>
      <dd className={`text-lg font-semibold tabular-nums ${alerta ? "text-fiscal-danger" : "text-neutralCustom-800"}`}>{children}</dd>
    </div>
  );
}

function Resumen({ credito }) {
  return (
    <section aria-label="Resumen" className={`${TARJETA} p-6`}>
      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <Dato label="Debe">{pesos(credito.saldo)}</Dato>
        <Dato label="Vencido" alerta={credito.vencido > 0}>{pesos(credito.vencido)}</Dato>
        <Dato label="Le quedan">{credito.activo ? pesos(credito.disponible) : "Sin crédito"}</Dato>
      </dl>
      {credito.a_favor > 0 && (
        <p className="mt-4 text-sm text-amber-700">
          Tiene {pesos(credito.a_favor)} a favor: pagó facturas que después tuvieron nota crédito.
        </p>
      )}
    </section>
  );
}

export default function CreditClientPage() {
  const { clienteId } = useParams();
  const soloLectura = useSoloLectura();
  const [credito, setCredito] = useState(null);
  const [error, setError] = useState(null);
  const [mensaje, setMensaje] = useState(null);

  const cargar = useCallback(() => {
    setError(null);
    getCreditoCliente(clienteId).then(setCredito).catch((err) => setError(err.message));
  }, [clienteId]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const actualizar = (nuevo, texto) => {
    setCredito(nuevo);
    setMensaje(texto);
  };

  return (
    <InventarioLayout
      titulo={credito?.nombre ?? "Crédito"}
      subtitulo={credito?.identificacion}
      ruta={[{ label: "Créditos", to: "/credits" }]}
      actual="Cliente"
    >
      {soloLectura && <AvisoCreditoVencido />}
      {error ? (
        <ErrorDeCarga onReintentar={cargar}>No se pudo cargar el crédito: {error}</ErrorDeCarga>
      ) : !credito ? (
        <FormSkeleton label="Cargando crédito..." />
      ) : (
        <div className="max-w-4xl space-y-6">
          {(credito.activo || credito.saldo > 0 || credito.a_favor > 0) && <Resumen credito={credito} />}
          {credito.saldo > 0 && !soloLectura && (
            <section aria-labelledby="abonar" className={`${TARJETA} p-6`}>
              <h3 id="abonar" className={`${TITULO} mb-4`}>Registrar abono</h3>
              <AbonoForm key={credito.abonos.length} credito={credito} onRegistrado={actualizar} />
            </section>
          )}
          <section aria-labelledby="autorizacion" className={`${TARJETA} p-6`}>
            <h3 id="autorizacion" className={`${TITULO} mb-4`}>
              {credito.activo ? "Crédito autorizado" : "Autorizar crédito"}
            </h3>
            <AutorizacionCredito key={String(credito.activo)} credito={credito} soloLectura={soloLectura} onGuardado={actualizar} />
          </section>
          {(credito.activo || credito.saldo > 0) && (
            <section aria-labelledby="debe" className={TARJETA}>
              <h3 id="debe" className={`${TITULO} px-6 py-4`}>Facturas por cobrar</h3>
              <CuentasPendientes cuentas={credito.cuentas} />
            </section>
          )}
          {(credito.activo || credito.abonos.length > 0) && (
            <section aria-labelledby="abonos" className={TARJETA}>
              <h3 id="abonos" className={`${TITULO} px-6 py-4`}>Abonos</h3>
              <ListaAbonos abonos={credito.abonos} soloLectura={soloLectura} onAnulado={actualizar} />
            </section>
          )}
        </div>
      )}
      <ToastAlert message={mensaje} type="success" onClose={() => setMensaje(null)} />
    </InventarioLayout>
  );
}
