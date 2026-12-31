import { useCallback, useEffect, useState } from "react";
import { getTenantDashboardKpis } from "@ingefact/core-api";
import { SpinnerLoading, Button } from "@ingefact/ui";
import { useAuthStore } from "../../auth/store/authStore";
import { useCurrentEmpresa } from "../../../context/useCurrentEmpresa";
import Sidebar from "../../../components/Sidebar";
import Footer from "../../../components/Footer";
import AvisoPlanBanner from "../../plan/components/AvisoPlanBanner";
import { DOCUMENTOS, avisosDePlan, productosDe, soloPuntoVenta } from "../../plan/planEstado";
import KpiCard from "../components/KpiCard";
import ConsumoPlanCard from "../components/ConsumoPlanCard";
import AccesosRapidos from "../components/AccesosRapidos";
import PrimerosPasos from "../components/PrimerosPasos";
import AlertasPanel from "../components/AlertasPanel";
import UltimosDocumentos from "../components/UltimosDocumentos";
import { useDashboardActividad } from "../hooks/useDashboardActividad";
import { usePasosOmitidos } from "../hooks/usePasosOmitidos";
import { alertasDashboard } from "../dashboardActividad";
import {
  formatoCOP,
  nombreMesAnterior,
  pasosConfiguracion,
  textoVariacion,
  variacion,
} from "../dashboardResumen";

export default function Dashboard() {
  const { profile } = useAuthStore();
  const { empresa, loading: loadingEmpresa, refetch: refetchEmpresa } = useCurrentEmpresa();
  const [kpis, setKpis] = useState(null);
  const [loadingKpis, setLoadingKpis] = useState(true);
  const [kpisError, setKpisError] = useState(null);
  const { actividad, error: actividadError, reintentar: reintentarActividad } = useDashboardActividad();

  const fetchKpis = useCallback(() => {
    setLoadingKpis(true);
    setKpisError(null);
    getTenantDashboardKpis()
      .then(setKpis)
      .catch((err) => setKpisError(err.message))
      .finally(() => setLoadingKpis(false));
  }, []);

  useEffect(() => {
    fetchKpis();
  }, [fetchKpis]);

  const alCambiarOmitidos = useCallback(
    (pasos_omitidos) => setKpis((actual) => (actual ? { ...actual, pasos_omitidos } : actual)),
    [],
  );
  const pasosOmitidos = usePasosOmitidos(alCambiarOmitidos);

  // La empresa del contexto se carga una sola vez por sesión; sin esto
  // "Documentos disponibles" no reflejaba lo emitido después (facturas,
  // notas, eventos...) hasta recargar la página.
  useEffect(() => {
    refetchEmpresa().catch(() => {});
  }, [refetchEmpresa]);

  const loading = loadingEmpresa || loadingKpis;
  // Sin ningún paquete se muestra la tarjeta de Documentos, que invita a comprar.
  const productos = productosDe(empresa).length ? productosDe(empresa) : [DOCUMENTOS];
  const pasos = pasosConfiguracion(empresa, kpis);
  const mes = kpis?.facturacion_mes;
  const anterior = kpis?.facturacion_mes_anterior;
  const variacionTotal = variacion(mes?.total ?? 0, anterior?.total ?? 0);
  const variacionCantidad = variacion(mes?.cantidad ?? 0, anterior?.cantidad ?? 0);
  const mesAnterior = nombreMesAnterior();
  const detalleVariacion = (v) =>
    v
      ? { detalle: textoVariacion(v, mesAnterior), tendencia: v.tendencia }
      : { detalle: anterior ? `Sin facturas en ${mesAnterior}` : null };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-neutralCustom-50 font-sans">
      <Sidebar />

      <main className="relative flex-1 min-w-0 flex flex-col md:h-screen md:overflow-hidden">
        <header className="min-h-16 py-2 md:py-0 md:h-16 bg-white border-b border-neutralCustom-100 flex items-center justify-between gap-3 px-4 md:px-8 shrink-0">
          <h2 className="text-lg font-medium text-neutralCustom-800">
            Resumen Operativo
          </h2>
          <div className="text-sm text-neutralCustom-500">{profile?.email}</div>
        </header>

        <div className="p-4 md:p-8 space-y-8 flex-1 overflow-y-auto">
          {loading ? (
            <SpinnerLoading fullScreen={false} text="Cargando métricas..." />
          ) : (
            <>
              {avisosDePlan(empresa).map((aviso) => (
                <AvisoPlanBanner key={aviso.id} aviso={aviso} />
              ))}

              {kpisError && (
                <div className="p-4 bg-red-50 border border-fiscal-danger rounded-brand-lg flex items-center justify-between">
                  <p className="text-sm text-fiscal-danger">
                    No se pudieron cargar las métricas: {kpisError}
                  </p>
                  <Button
                    onClick={fetchKpis}
                    variant="danger"
                    size="sm"
                    className="shrink-0 ml-4"
                  >
                    Reintentar
                  </Button>
                </div>
              )}

              {kpis && (
                <PrimerosPasos
                  pasos={pasos}
                  guardando={pasosOmitidos.guardando}
                  error={pasosOmitidos.error}
                  onOmitir={pasosOmitidos.omitir}
                  onOmitirVarios={pasosOmitidos.omitirVarios}
                  onRestaurar={pasosOmitidos.restaurar}
                />
              )}

              {actividad && <AlertasPanel alertas={alertasDashboard(actividad.alertas)} />}

              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                <KpiCard
                  titulo="Facturado este mes"
                  valor={formatoCOP(mes?.total)}
                  destacado
                  {...detalleVariacion(variacionTotal)}
                />
                <KpiCard
                  titulo="Facturas aceptadas este mes"
                  valor={(mes?.cantidad ?? 0).toLocaleString("es-CO")}
                  {...detalleVariacion(variacionCantidad)}
                />
                <KpiCard
                  titulo="Clientes registrados"
                  valor={(kpis?.clientes_registrados ?? 0).toLocaleString("es-CO")}
                />
              </div>

              <div className={`grid grid-cols-1 gap-6 ${productos.length > 1 ? "md:grid-cols-2" : "lg:grid-cols-3"}`}>
                {productos.map((producto) => (
                  <ConsumoPlanCard key={producto} empresa={empresa} producto={producto} />
                ))}
                <div className={productos.length > 1 ? "md:col-span-2" : "lg:col-span-2"}>
                  <AccesosRapidos sinDocumentos={soloPuntoVenta(empresa)} />
                </div>
              </div>

              {actividadError ? (
                <div className="flex items-center justify-between gap-4 rounded-brand-lg border border-neutralCustom-100 bg-white p-4">
                  <p className="text-sm text-neutralCustom-600">
                    No se pudo cargar la actividad reciente: {actividadError}
                  </p>
                  <Button onClick={reintentarActividad} size="sm" className="shrink-0">
                    Reintentar
                  </Button>
                </div>
              ) : (
                actividad && <UltimosDocumentos documentos={actividad.ultimos_documentos} />
              )}
            </>
          )}
        </div>
        <Footer />
      </main>
    </div>
  );
}
