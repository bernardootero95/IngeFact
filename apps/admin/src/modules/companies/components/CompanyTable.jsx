import { ClickableRow, Pagination, SortableTh, useTableView } from "@ingefact/ui";
import BarraUso from "../../../components/BarraUso";
import { DOCUMENTOS, PUNTO_VENTA } from "../cambioPlan";
import { formatoFecha, textoVencimiento } from "../companyRows";
import PlanBadge from "./PlanBadge";

const ESTADO_EMPRESA = {
  activo: { clase: "bg-brand-50 text-brand-700", label: "Activa" },
  inactivo: { clase: "bg-neutralCustom-100 text-neutralCustom-600", label: "Inactiva" },
  error_alegra: { clase: "bg-fiscal-danger/10 text-fiscal-danger", label: "Error en Alegra" },
};

const rutaEmpresa = (id) => `/admin/companies/${id}/edit`;

/** Estado, vencimiento y consumo de un paquete en una sola celda. */
function CeldaPaquete({ paquete, umbral }) {
  if (paquete.estado === "sin_plan") return <span className="text-neutralCustom-500">No lo tiene</span>;
  return (
    <div className="w-48">
      <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <PlanBadge estado={paquete.estado} />
        {paquete.plan && <span className="text-xs text-neutralCustom-600">{paquete.plan}</span>}
      </div>
      <BarraUso usados={paquete.usados} maximo={paquete.maximo} umbral={umbral} />
      <p
        title={`Último día: ${formatoFecha(paquete.fechaFin)}`}
        className={`mt-1 text-xs ${
          paquete.estado === "vencido"
            ? "text-fiscal-danger"
            : paquete.estado === "por_vencer"
              ? "text-amber-700"
              : "text-neutralCustom-500"
        }`}
      >
        {textoVencimiento(paquete.dias)}
      </p>
    </div>
  );
}

/** Tabla de empresas. Recibe las filas ya aplanadas y filtradas (companyRows.js). */
export default function CompanyTable({ filas, hayFiltros }) {
  const view = useTableView(filas, { initialSort: { key: "razon_social", dir: "asc" } });

  if (filas.length === 0) {
    return (
      <div className="flex h-56 flex-col items-center justify-center gap-1 px-4 text-center">
        <p className="text-sm font-medium text-neutralCustom-700">
          {hayFiltros ? "Ninguna empresa coincide con los filtros" : "No hay empresas registradas"}
        </p>
        <p className="text-xs text-neutralCustom-500">
          {hayFiltros ? "Prueba con otra búsqueda o limpia los filtros." : "Crea la primera con «Nueva empresa»."}
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm text-neutralCustom-600">
          <thead className="border-b border-neutralCustom-100 bg-neutralCustom-50 text-xs uppercase text-neutralCustom-500">
            <tr>
              <SortableTh sortKey="razon_social" sort={view.sort} onSort={view.toggleSort}>Empresa</SortableTh>
              <SortableTh sortKey="gravedad_documentos" sort={view.sort} onSort={view.toggleSort}>Documentos</SortableTh>
              <SortableTh sortKey="gravedad_punto_venta" sort={view.sort} onSort={view.toggleSort}>Punto de venta</SortableTh>
              <SortableTh sortKey="estado" sort={view.sort} onSort={view.toggleSort}>Estado</SortableTh>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutralCustom-100">
            {view.rows.map((fila) => {
              const estado = ESTADO_EMPRESA[fila.estado] || { clase: ESTADO_EMPRESA.inactivo.clase, label: fila.estado };
              return (
                <ClickableRow key={fila.id} to={rutaEmpresa(fila.id)}>
                  <td className="min-w-[220px] px-6 py-4">
                    <ClickableRow.Link to={rutaEmpresa(fila.id)} className="font-medium text-neutralCustom-800">
                      {fila.razon_social}
                    </ClickableRow.Link>
                    <p className="mt-0.5 font-mono text-xs text-neutralCustom-500">NIT {fila.nit}</p>
                  </td>
                  <td className="px-6 py-4">
                    <CeldaPaquete paquete={fila.paquetes[DOCUMENTOS]} umbral={90} />
                  </td>
                  <td className="px-6 py-4">
                    <CeldaPaquete paquete={fila.paquetes[PUNTO_VENTA]} umbral={80} />
                  </td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${estado.clase}`}>
                      {estado.label}
                    </span>
                  </td>
                </ClickableRow>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pagination {...view.pagination} />
    </>
  );
}
