import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { getEstadoCaja } from "@ingefact/core-api";
import { SpinnerLoading } from "@ingefact/ui";
import { useCurrentEmpresa } from "../../../context/useCurrentEmpresa";
import { ErrorDeCarga } from "../../inventory/components/Avisos";
import { PUNTO_VENTA, paqueteDe } from "../../plan/planEstado";
import { CajaContext } from "../CajaContext";
import { useCarrito } from "../useCarrito";
import SinPuntoVenta from "./SinPuntoVenta";

const SECCIONES = [
  { to: "/caja", label: "Vender", end: true },
  { to: "/caja/ventas", label: "Ventas" },
  { to: "/caja/turno", label: "Turno" },
  { to: "/caja/precios", label: "Precios" },
];

function Encabezado({ empresa, estado }) {
  return (
    <header className="print:hidden shrink-0 bg-white border-b border-neutralCustom-100 px-4 md:px-6 py-2 flex flex-wrap items-center gap-x-6 gap-y-1">
      <div className="min-w-0 mr-auto">
        <h1 className="text-base font-semibold text-neutralCustom-800 truncate">{estado?.caja ?? "Caja"}</h1>
        <p className="text-xs text-neutralCustom-500 truncate">{empresa.nombre_comercial || empresa.razon_social}</p>
      </div>
      <nav aria-label="Caja" className="order-last w-full sm:order-none sm:w-auto flex items-center gap-1 -mx-2 overflow-x-auto">
        {SECCIONES.map(({ to, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `inline-flex items-center gap-2 h-11 px-3 rounded-brand-md text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400 ${
                isActive ? "bg-brand-50 text-brand-700" : "text-neutralCustom-600 hover:bg-neutralCustom-100"
              }`
            }
          >
            {label}
            {to === "/caja/ventas" && estado?.por_corregir > 0 && (
              <span className="min-w-5 h-5 px-1.5 inline-flex items-center justify-center rounded-full bg-fiscal-danger text-white text-xs tabular-nums">
                {estado.por_corregir}
                <span className="sr-only"> por corregir</span>
              </span>
            )}
          </NavLink>
        ))}
      </nav>
      <Link to="/dashboard" className="inline-flex items-center h-11 text-sm text-neutralCustom-600 hover:text-brand-700 hover:underline underline-offset-2">
        Ir a la oficina
      </Link>
    </header>
  );
}

function Caja({ empresa }) {
  const { pathname } = useLocation();
  const [estado, setEstado] = useState(null);
  const [error, setError] = useState(null);
  const venta = useCarrito(empresa.id);

  const recargar = useCallback(
    () =>
      getEstadoCaja()
        .then((datos) => {
          setEstado(datos);
          setError(null);
        })
        .catch((err) => setError(err.message)),
    [],
  );
  // En cada sección: otro equipo pudo abrir o cerrar el turno, o la DIAN rechazar una factura.
  useEffect(() => {
    recargar();
  }, [recargar, pathname]);

  return (
    <CajaContext.Provider value={{ estado, recargar, ...venta }}>
      <div className="h-dvh flex flex-col bg-neutralCustom-50 font-sans print:h-auto print:block print:bg-white">
        <Encabezado empresa={empresa} estado={estado} />
        <main className="relative flex-1 min-h-0 overflow-y-auto print:overflow-visible">
          {estado ? (
            <Outlet />
          ) : error ? (
            <ErrorDeCarga onReintentar={recargar}>No se pudo abrir la caja: {error}</ErrorDeCarga>
          ) : (
            <SpinnerLoading text="Abriendo la caja..." />
          )}
        </main>
      </div>
    </CajaContext.Provider>
  );
}

/** Marco de la caja, a pantalla completa. Solo para empresas con el paquete de Punto de venta. */
export default function CajaLayout() {
  const { empresa, loading, refetch } = useCurrentEmpresa();
  if (!empresa) {
    if (loading) return <SpinnerLoading text="Abriendo la caja..." />;
    return <ErrorDeCarga onReintentar={() => refetch().catch(() => {})}>No se pudo abrir la caja.</ErrorDeCarga>;
  }
  if (!paqueteDe(empresa, PUNTO_VENTA)) return <SinPuntoVenta empresa={empresa} />;
  return <Caja key={empresa.id} empresa={empresa} />;
}
