import { useState } from "react";
import { Link } from "react-router-dom";
import { Skeleton } from "@ingefact/ui";
import BarChart from "../../../components/BarChart";
import { formatoCop, formatoNumero, mesCorto, mesLargo } from "../../conciliacion/conciliacion";

const VISTAS = {
  documentos: {
    etiqueta: "Documentos",
    titulo: "Documentos emitidos por mes",
    valor: (m) => m.documentos,
    formato: (v) => `${formatoNumero(v)} documentos`,
    detalle: (m) => `${formatoNumero(m.documentos_cobrados_clientes)} cobrados a clientes`,
  },
  ganancia: {
    etiqueta: "Ganancia",
    titulo: "Ganancia o pérdida por mes",
    valor: (m) => m.ganancia,
    formato: formatoCop,
    detalle: (m) => `Ingresos ${formatoCop(m.ingresos_paquetes)} · Alegra ${formatoCop(m.costo_alegra)}`,
  },
  costo: {
    etiqueta: "Costo Alegra",
    titulo: "Costo de Alegra por mes",
    valor: (m) => m.costo_alegra,
    formato: formatoCop,
    detalle: (m) => (m.costo_alegra_es_real ? "Según factura de Alegra" : "Estimado con las tarifas"),
  },
};

export default function HistoricoCard({ meses, loading, error, onReintentar }) {
  const [vista, setVista] = useState("documentos");
  const config = VISTAS[vista];
  const datos = (meses ?? []).map((m, i, todos) => ({
    key: m.mes,
    label: mesLargo(m.mes),
    shortLabel: mesCorto(m.mes),
    value: config.valor(m),
    detail: config.detalle(m),
    // El mes en curso aun no termina: se pinta mas claro.
    muted: i === todos.length - 1,
  }));

  return (
    <section
      className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6"
      aria-labelledby="historico-titulo"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 id="historico-titulo" className="text-base font-medium text-neutralCustom-800">
            Últimos 12 meses
          </h3>
          <p className="text-xs text-neutralCustom-500 mt-0.5">El mes en curso se muestra más claro: aún no cierra.</p>
        </div>
        <div role="group" aria-label="Qué mostrar" className="inline-flex rounded-brand-md bg-neutralCustom-100 p-0.5">
          {Object.entries(VISTAS).map(([clave, v]) => (
            <button
              key={clave}
              type="button"
              aria-pressed={vista === clave}
              onClick={() => setVista(clave)}
              className={`h-8 px-3 text-sm rounded-[8px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${
                vista === clave
                  ? "bg-white text-neutralCustom-800 font-medium shadow-sm"
                  : "text-neutralCustom-600 hover:text-neutralCustom-800"
              }`}
            >
              {v.etiqueta}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="flex items-center justify-between gap-3 rounded-brand-md bg-red-50 p-4">
          <p className="text-sm text-fiscal-danger">No se pudo cargar el histórico: {error}</p>
          <button type="button" onClick={onReintentar} className="text-sm font-medium text-fiscal-danger underline">
            Reintentar
          </button>
        </div>
      ) : loading ? (
        <div role="status" aria-busy="true">
          <span className="sr-only">Cargando histórico...</span>
          <Skeleton className="h-11 w-48 mb-3" />
          <Skeleton className="h-[200px] w-full" />
        </div>
      ) : (
        <BarChart data={datos} formatValue={config.formato} title={config.titulo} />
      )}

      <div className="mt-5 pt-4 border-t border-neutralCustom-100 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-neutralCustom-500">
          Compara mes a mes lo emitido con lo que factura Alegra y baja el detalle en Excel.
        </p>
        <Link
          to="/admin/conciliacion"
          target="_blank"
          rel="noopener"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline underline-offset-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
        >
          Abrir histórico y conciliación
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5h5v5M19 5l-8 8M10 5H6a1 1 0 00-1 1v12a1 1 0 001 1h12a1 1 0 001-1v-4" />
          </svg>
          <span className="sr-only">(se abre en otra pestaña)</span>
        </Link>
      </div>
    </section>
  );
}
