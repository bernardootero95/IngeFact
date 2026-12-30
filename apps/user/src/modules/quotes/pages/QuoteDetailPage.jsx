import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { getCotizacion } from "@ingefact/core-api";
import { FormSkeleton, ToastAlert } from "@ingefact/ui";
import { formatoFecha } from "../../plan/planEstado";
import AccionesCotizacion from "../components/AccionesCotizacion";
import DetalleLineas from "../components/DetalleLineas";
import EstadoCotizacionBadge from "../components/EstadoCotizacionBadge";
import PantallaCotizacion from "../components/PantallaCotizacion";

const SIN_AVISO = { message: null, type: "success" };

function Dato({ nombre, children }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-neutralCustom-500">{nombre}</dt>
      <dd className="font-medium text-neutralCustom-800 text-right break-words min-w-0">{children}</dd>
    </div>
  );
}

function Texto({ titulo, children }) {
  if (!children) return null;
  return (
    <div className="bg-neutralCustom-50 rounded-brand-md p-3 mt-4">
      <p className="text-xs text-neutralCustom-500">{titulo}</p>
      <p className="text-sm text-neutralCustom-700 whitespace-pre-line break-words">{children}</p>
    </div>
  );
}

export default function QuoteDetailPage() {
  const { id } = useParams();
  const [cotizacion, setCotizacion] = useState(null);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(SIN_AVISO);

  useEffect(() => {
    let activo = true;
    getCotizacion(id)
      .then((data) => activo && setCotizacion(data))
      .catch((e) => activo && setError(e.message));
    return () => {
      activo = false;
    };
  }, [id]);

  const numero = cotizacion?.numero_completo;
  return (
    <PantallaCotizacion ruta={numero || "Borrador"} titulo={`Cotización ${numero || "(borrador)"}`}>
      <div className="max-w-3xl mx-auto space-y-6">
        {error ? (
          <div role="alert" className="p-3 bg-red-50 border border-fiscal-danger text-fiscal-danger text-sm rounded-brand-md">
            {error}
          </div>
        ) : !cotizacion ? (
          <FormSkeleton label="Cargando..." />
        ) : (
          <>
            <section className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6">
              <div className="mb-4">
                <EstadoCotizacionBadge estado={cotizacion.estado} />
              </div>
              <AccionesCotizacion
                cotizacion={cotizacion}
                onCambio={setCotizacion}
                onAviso={(message, type = "success") => setAviso({ message, type })}
              />
            </section>

            <section className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6">
              <h3 className="text-sm font-semibold text-neutralCustom-800 mb-3">Información general</h3>
              <dl className="text-sm space-y-2">
                <Dato nombre="Cliente">{cotizacion.cliente_nombre}</Dato>
                <Dato nombre="Fecha">{formatoFecha(cotizacion.fecha)}</Dato>
                <Dato nombre="Válida hasta">{formatoFecha(cotizacion.valida_hasta)}</Dato>
                {cotizacion.factura && (
                  <Dato nombre="Factura">{cotizacion.factura.numero_completo || "En borrador"}</Dato>
                )}
              </dl>
              <Texto titulo="Condiciones">{cotizacion.condiciones}</Texto>
              <Texto titulo="Notas">{cotizacion.notas}</Texto>
            </section>

            <DetalleLineas cotizacion={cotizacion} />
          </>
        )}
      </div>
      <ToastAlert message={aviso.message} type={aviso.type} onClose={() => setAviso(SIN_AVISO)} />
    </PantallaCotizacion>
  );
}
