import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { listBolsasPuntoVenta, listPlanesPuntoVenta } from "@ingefact/core-api";
import { Button, PlusIcon, Skeleton, ToastAlert } from "@ingefact/ui";
import AdminLayout from "../../../components/AdminLayout";
import { formatoNumero } from "../../conciliacion/conciliacion";
import TarjetaCatalogo from "../components/TarjetaCatalogo";
import { MESES_PLAN, margenPuntoVenta } from "../margen";
import useComision from "../useComision";

const plural = (n, uno, varios) => `${formatoNumero(n)} ${n === 1 ? uno : varios}`;

function Seccion({ titulo, descripcion, accion, children }) {
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-neutralCustom-800">{titulo}</h3>
          <p className="text-sm text-neutralCustom-500">{descripcion}</p>
        </div>
        {accion}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{children}</div>
    </section>
  );
}

const Vacio = ({ children }) => (
  <p className="rounded-brand-lg border border-dashed border-neutralCustom-200 p-6 text-sm text-neutralCustom-500 md:col-span-2 xl:col-span-3">
    {children}
  </p>
);

export default function PlanesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const comision = useComision();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState({ message: null, type: "success" });

  const cargar = useCallback(() => {
    setError(null);
    Promise.all([listPlanesPuntoVenta(), listBolsasPuntoVenta()])
      .then(([planes, bolsas]) => setDatos({ planes, bolsas }))
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  useEffect(() => {
    if (location.state?.successMessage) {
      setToast({ message: location.state.successMessage, type: "success" });
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state, location.pathname, navigate]);

  return (
    <AdminLayout
      titulo="Planes de Punto de venta"
      descripcion="Lo que se le puede vender a una empresa. Cambiarlos no toca a quien ya compró."
      acciones={
        <Button as={Link} to="/admin/planes/nuevo" variant="primary" icon={PlusIcon}>
          Nuevo plan
        </Button>
      }
    >
      {error ? (
        <div className="p-12 text-center">
          <p role="alert" className="mb-3 text-sm text-fiscal-danger">
            No se pudieron cargar los planes: {error}
          </p>
          <Button onClick={cargar} variant="danger">
            Reintentar
          </Button>
        </div>
      ) : !datos ? (
        <div role="status" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <span className="sr-only">Cargando planes...</span>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-56" />
          ))}
        </div>
      ) : (
        <div className="space-y-10">
          <Seccion titulo="Planes anuales" descripcion="El cupo se renueva cada mes, contado desde el día de la compra.">
            {datos.planes.length === 0 && <Vacio>Aún no hay planes. Crea el primero con «Nuevo plan».</Vacio>}
            {datos.planes.map((plan) => (
              <TarjetaCatalogo
                key={plan.id}
                to={`/admin/planes/${plan.id}`}
                nombre={plan.nombre}
                precio={plan.precio_anual}
                periodo="al año"
                activo={plan.activo}
                margen={margenPuntoVenta(plan.precio_anual, plan.documentos_mes * MESES_PLAN, comision)}
                pie={plural(plan.clientes, "empresa", "empresas")}
              >
                <p>{formatoNumero(plan.documentos_mes)} documentos al mes</p>
                <p>
                  {plural(plan.max_cajas, "caja", "cajas")} · {plural(plan.max_sedes, "sede", "sedes")}
                </p>
                {plan.descripcion && <p className="text-neutralCustom-500">{plan.descripcion}</p>}
              </TarjetaCatalogo>
            ))}
          </Seccion>

          <Seccion
            titulo="Bolsas de documentos"
            descripcion="Para seguir vendiendo cuando se agota el cupo del mes. No se vencen mientras el plan siga activo."
            accion={
              <Button as={Link} to="/admin/planes/bolsas/nueva" variant="outline" icon={PlusIcon}>
                Nueva bolsa
              </Button>
            }
          >
            {datos.bolsas.length === 0 && <Vacio>Aún no hay bolsas. Crea la primera con «Nueva bolsa».</Vacio>}
            {datos.bolsas.map((bolsa) => (
              <TarjetaCatalogo
                key={bolsa.id}
                to={`/admin/planes/bolsas/${bolsa.id}`}
                nombre={bolsa.nombre}
                precio={bolsa.precio}
                activo={bolsa.activo}
                margen={margenPuntoVenta(bolsa.precio, bolsa.cantidad, comision)}
              >
                <p>{formatoNumero(bolsa.cantidad)} documentos</p>
              </TarjetaCatalogo>
            ))}
          </Seccion>
        </div>
      )}
      <ToastAlert {...toast} onClose={() => setToast({ message: null, type: "success" })} />
    </AdminLayout>
  );
}
