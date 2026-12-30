import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { duplicarCotizacion, eliminarCotizacion, listCotizaciones } from "@ingefact/core-api";
import {
  Button,
  ClickableRow,
  IconButton,
  Pagination,
  PencilIcon,
  PlusIcon,
  SortableTh,
  TableSkeleton,
  ToastAlert,
  useTableView,
} from "@ingefact/ui";
import Sidebar from "../../../components/Sidebar";
import Footer from "../../../components/Footer";
import DuplicarAccion from "../../../components/documentos/DuplicarAccion";
import EliminarBorradorAccion from "../../../components/documentos/EliminarBorradorAccion";
import FiltrosListado from "../../../components/documentos/FiltrosListado";
import useListadoDocumentos from "../../../hooks/useListadoDocumentos";
import { formatoFecha } from "../../plan/planEstado";
import EstadoCotizacionBadge from "../components/EstadoCotizacionBadge";
import LimiteCotizaciones from "../components/LimiteCotizaciones";
import { OPCIONES_ESTADO, accionesDe, formatCOP, mensajeEliminar } from "../cotizaciones";

const SIN_AVISO = { message: null, type: "success" };

export default function QuotesListPage() {
  const navigate = useNavigate();
  const listado = useListadoDocumentos(listCotizaciones, { searchKeys: ["numero_completo", "cliente_nombre", "fecha"] });
  const view = useTableView(listado.filtrados);
  const [aviso, setAviso] = useState(SIN_AVISO);

  const avisarSiFalla = async (accion) => {
    try {
      await accion();
    } catch (error) {
      setAviso({ message: error.message, type: "error" });
    }
  };
  const handleEliminar = (cotizacion) =>
    avisarSiFalla(async () => {
      await eliminarCotizacion(cotizacion.id);
      listado.quitar(cotizacion.id);
      setAviso({ message: "Cotización eliminada.", type: "success" });
    });
  const handleDuplicar = (cotizacion) =>
    avisarSiFalla(async () => {
      const copia = await duplicarCotizacion(cotizacion.id);
      navigate(`/quotes/${copia.id}/edit`);
    });

  const th = { sort: view.sort, onSort: view.toggleSort };
  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-neutralCustom-50 font-sans">
      <Sidebar />
      <main className="relative flex-1 min-w-0 flex flex-col md:h-screen md:overflow-hidden">
        <header className="min-h-16 py-2 md:py-0 md:h-16 bg-white border-b border-neutralCustom-100 flex items-center justify-between gap-3 px-4 md:px-8 shrink-0">
          <div>
            <h2 className="text-lg font-medium text-neutralCustom-800">Cotizaciones</h2>
            <p className="hidden sm:block text-xs text-neutralCustom-500">
              Envía propuestas a tus clientes y conviértelas en factura.
            </p>
          </div>
          <Button onClick={() => navigate("/quotes/new")} variant="primary" icon={PlusIcon}>
            Nueva cotización
          </Button>
        </header>

        <div className="p-4 md:p-8 flex-1 overflow-y-auto">
          <LimiteCotizaciones />
          <div className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm flex flex-col overflow-x-auto">
            <FiltrosListado
              search={listado.search}
              onSearch={listado.setSearch}
              placeholder="Buscar por número, cliente o fecha..."
              estado={listado.estado}
              onEstado={listado.setEstado}
              estados={OPCIONES_ESTADO}
            />
            {listado.loading ? (
              <TableSkeleton columns={7} label="Cargando cotizaciones..." />
            ) : listado.loadError ? (
              <div className="p-12 text-center">
                <p role="alert" className="text-sm text-fiscal-danger mb-3">
                  No se pudieron cargar las cotizaciones: {listado.loadError}
                </p>
                <Button onClick={listado.recargar} variant="danger">
                  Reintentar
                </Button>
              </div>
            ) : listado.filtrados.length > 0 ? (
              <>
                <table className="w-full text-left text-sm text-neutralCustom-600">
                  <thead className="bg-neutralCustom-50 text-neutralCustom-500 text-xs uppercase border-b border-neutralCustom-100">
                    <tr>
                      <SortableTh sortKey="numero_completo" {...th}>Número</SortableTh>
                      <SortableTh sortKey="cliente_nombre" {...th}>Cliente</SortableTh>
                      <SortableTh sortKey="fecha" {...th}>Fecha</SortableTh>
                      <SortableTh sortKey="valida_hasta" {...th}>Válida hasta</SortableTh>
                      <SortableTh sortKey="estado" {...th}>Estado</SortableTh>
                      <SortableTh sortKey="total" align="right" {...th}>Total</SortableTh>
                      <th scope="col" className="px-6 py-3 text-right font-semibold">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutralCustom-100">
                    {view.rows.map((c) => (
                      <ClickableRow key={c.id} to={`/quotes/${c.id}`}>
                        <td className="px-6 py-4 font-medium text-neutralCustom-800 whitespace-nowrap">
                          <ClickableRow.Link to={`/quotes/${c.id}`}>{c.numero_completo || "Sin emitir"}</ClickableRow.Link>
                        </td>
                        <td className="px-6 py-4">{c.cliente_nombre}</td>
                        <td className="px-6 py-4 whitespace-nowrap">{formatoFecha(c.fecha)}</td>
                        <td className="px-6 py-4 whitespace-nowrap">{formatoFecha(c.valida_hasta)}</td>
                        <td className="px-6 py-4">
                          <EstadoCotizacionBadge estado={c.estado} />
                        </td>
                        <td className="px-6 py-4 text-right font-medium text-neutralCustom-800">{formatCOP(c.total)}</td>
                        <td className="px-6 py-4">
                          <div className="flex items-center justify-end gap-1">
                            {accionesDe(c.estado).editar && (
                              <IconButton title="Continuar editando" onClick={() => navigate(`/quotes/${c.id}/edit`)}>
                                <PencilIcon />
                              </IconButton>
                            )}
                            <DuplicarAccion onDuplicar={() => handleDuplicar(c)} />
                            {accionesDe(c.estado).eliminar && (
                              <EliminarBorradorAccion
                                titulo="Eliminar cotización"
                                mensaje={mensajeEliminar(c.estado)}
                                onEliminar={() => handleEliminar(c)}
                              />
                            )}
                          </div>
                        </td>
                      </ClickableRow>
                    ))}
                  </tbody>
                </table>
                <Pagination {...view.pagination} />
              </>
            ) : (
              <div className="p-16 text-center">
                <h3 className="text-base font-bold text-neutralCustom-800 mb-1">
                  {listado.hayFiltros ? "No se encontraron cotizaciones" : "Aún no tienes cotizaciones"}
                </h3>
                <p className="text-sm text-neutralCustom-500 mb-6 max-w-sm mx-auto">
                  {listado.hayFiltros
                    ? "Prueba con otro filtro."
                    : "Crea la primera, envíala a tu cliente y conviértela en factura cuando la acepte."}
                </p>
                {!listado.hayFiltros && (
                  <Button onClick={() => navigate("/quotes/new")} variant="primary">
                    Nueva cotización
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
        <Footer />
      </main>
      <ToastAlert message={aviso.message} type={aviso.type} onClose={() => setAviso(SIN_AVISO)} />
    </div>
  );
}
