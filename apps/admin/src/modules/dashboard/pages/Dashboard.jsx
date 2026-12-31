import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getDashboardKpis, getHistoricoConciliacion } from "@ingefact/core-api";
import { Button, Skeleton } from "@ingefact/ui";
import { useAuthStore } from "../../auth/store/authStore";
import Sidebar from "../../../components/Sidebar";
import Footer from "../../../components/Footer";
import KpiCard from "../components/KpiCard";
import HistoricoCard from "../components/HistoricoCard";
import { DesgloseGanancia, VentasMes } from "../components/FinanzasMes";
import { NOMBRE_PRODUCTO } from "../../companies/cambioPlan";
import { formatoCop, formatoNumero, mesActualColombia, mesLargo, variacion } from "../../conciliacion/conciliacion";

function ClienteAlertaList({ titulo, descripcion, clientes, emptyLabel, renderMetrica, onVerCliente }) {
  return (
    <div className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-base font-medium text-neutralCustom-800">{titulo}</h3>
        {clientes.length > 0 && (
          <span className="text-xs font-semibold rounded-full bg-amber-50 text-amber-700 px-2 py-0.5">
            {clientes.length}
          </span>
        )}
      </div>
      <p className="text-xs text-neutralCustom-500 mt-0.5 mb-4">{descripcion}</p>

      {clientes.length === 0 ? (
        <p className="text-sm text-neutralCustom-500">{emptyLabel}</p>
      ) : (
        <ul className="max-h-72 overflow-y-auto divide-y divide-neutralCustom-100 pr-1" tabIndex={0} aria-label={titulo}>
          {clientes.map((cliente) => (
            <li
              key={`${cliente.empresa_id}-${cliente.producto}`}
              className="py-3 flex items-center justify-between gap-3 first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-neutralCustom-800 truncate">{cliente.razon_social}</p>
                <p className="text-xs text-neutralCustom-500 mt-0.5">
                  {NOMBRE_PRODUCTO[cliente.producto]} · {renderMetrica(cliente)}
                </p>
              </div>
              <Button onClick={() => onVerCliente(cliente.empresa_id)} variant="link" size="sm" className="shrink-0">
                Gestionar
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function KpisSkeleton() {
  return (
    <div role="status" aria-busy="true" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <span className="sr-only">Cargando métricas...</span>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="bg-white p-5 border border-neutralCustom-100 rounded-brand-lg shadow-sm">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-7 w-2/3 mt-3" />
          <Skeleton className="h-3 w-3/4 mt-2" />
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { profile } = useAuthStore();
  const [kpis, setKpis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [historico, setHistorico] = useState({ meses: null, loading: true, error: null });

  const fetchKpis = useCallback(() => {
    setLoading(true);
    setError(null);
    getDashboardKpis()
      .then(setKpis)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const fetchHistorico = useCallback(() => {
    setHistorico((h) => ({ ...h, loading: true, error: null }));
    getHistoricoConciliacion(12)
      .then((data) => setHistorico({ meses: data.meses, loading: false, error: null }))
      .catch((err) => setHistorico({ meses: null, loading: false, error: err.message }));
  }, []);

  useEffect(() => {
    fetchKpis();
    fetchHistorico();
  }, [fetchKpis, fetchHistorico]);

  const meses = historico.meses ?? [];
  const actual = meses[meses.length - 1];
  const anterior = meses[meses.length - 2];
  const finanzas = kpis?.finanzas_mes;
  const enGanancia = (finanzas?.ganancia ?? 0) >= 0;
  const verCliente = (id) => navigate(`/admin/companies/${id}/edit?tab=paquetes`);

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-neutralCustom-50 font-sans">
      <Sidebar />

      <main className="relative flex-1 min-w-0 flex flex-col md:h-screen md:overflow-hidden">
        <header className="shrink-0 min-h-16 py-2 md:py-0 md:h-16 bg-white border-b border-neutralCustom-100 flex items-center justify-between gap-3 px-4 md:px-8">
          <div>
            <h2 className="text-lg font-medium text-neutralCustom-800">Resumen del sistema</h2>
            <p className="hidden sm:block text-xs text-neutralCustom-500">
              {mesLargo(mesActualColombia())} · clientes, documentos y finanzas.
            </p>
          </div>
          <div className="hidden sm:block text-sm text-neutralCustom-500">{profile?.email}</div>
        </header>

        <div className="p-4 md:p-8 space-y-6 flex-1 overflow-y-auto">
          {error && (
            <div className="p-4 bg-red-50 border border-fiscal-danger rounded-brand-lg flex items-center justify-between">
              <p className="text-sm text-fiscal-danger">No se pudieron cargar las métricas: {error}</p>
              <Button onClick={fetchKpis} variant="danger" size="sm" className="shrink-0 ml-4">
                Reintentar
              </Button>
            </div>
          )}

          {loading ? (
            <KpisSkeleton />
          ) : (
            kpis && (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <KpiCard
                  titulo="Empresas activas"
                  valor={formatoNumero(kpis.empresas_activas)}
                  detalle={`de ${formatoNumero(kpis.total_empresas)} registradas`}
                >
                  {kpis.empresas_con_error_alegra > 0 && (
                    <p className="text-xs font-medium text-fiscal-danger mt-1">
                      {kpis.empresas_con_error_alegra} con error en Alegra
                    </p>
                  )}
                </KpiCard>
                <KpiCard
                  titulo="Documentos emitidos (mes)"
                  valor={formatoNumero(kpis.documentos_emitidos_mes)}
                  variacion={actual && anterior ? variacion(actual.documentos, anterior.documentos) : null}
                  detalle={`${formatoNumero(kpis.documentos_cobrados_mes)} cobrados a clientes`}
                />
                <KpiCard
                  titulo="Costo de Alegra (mes)"
                  valor={formatoCop(finanzas?.costo_alegra)}
                  detalle={
                    actual?.costo_alegra_es_real
                      ? `Estimado · Alegra facturó ${formatoCop(actual.alegra_valor_facturado)}`
                      : "Estimado con las tarifas de Alegra"
                  }
                />
                <KpiCard
                  titulo={enGanancia ? "Ganancia del mes" : "Pérdida del mes"}
                  valor={formatoCop(Math.abs(finanzas?.ganancia ?? 0))}
                  tono={enGanancia ? "positivo" : "negativo"}
                  detalle={`Ingresos ${formatoCop(finanzas?.ingresos_paquetes)} en ${
                    finanzas?.ventas.length ?? 0
                  } paquetes`}
                />
              </div>
            )
          )}

          <HistoricoCard
            meses={historico.meses}
            loading={historico.loading}
            error={historico.error}
            onReintentar={fetchHistorico}
          />

          {!loading && finanzas && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <VentasMes finanzas={finanzas} />
              <DesgloseGanancia finanzas={finanzas} />
            </div>
          )}

          {!loading && kpis && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ClienteAlertaList
                titulo="Clientes próximos a vencer"
                descripcion="Plan a 30 días o menos de su fecha fin (o ya vencido)."
                clientes={kpis.clientes_proximos_a_vencer}
                emptyLabel="Ningún cliente vence pronto."
                onVerCliente={verCliente}
                renderMetrica={(c) =>
                  c.dias_para_vencer < 0
                    ? `Venció hace ${Math.abs(c.dias_para_vencer)} días (${c.fecha_fin_plan})`
                    : `Vence en ${c.dias_para_vencer} días (${c.fecha_fin_plan})`
                }
              />
              <ClienteAlertaList
                titulo="Clientes próximos a agotar su cupo"
                descripcion="Documentos: 90 % o más del paquete. Punto de venta: 80 % o más del cupo del mes."
                clientes={kpis.clientes_proximos_a_agotar_cupo}
                emptyLabel="Ningún cliente está cerca de su cupo."
                onVerCliente={verCliente}
                renderMetrica={(c) =>
                  `${formatoNumero(c.documentos_usados)} / ${formatoNumero(c.max_documentos)} documentos (${c.porcentaje_usado}%)`
                }
              />
            </div>
          )}
        </div>
        <Footer />
      </main>
    </div>
  );
}
