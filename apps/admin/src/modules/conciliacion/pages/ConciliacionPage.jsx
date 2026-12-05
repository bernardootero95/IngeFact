import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  descargarExcelConciliacion,
  getDetalleConciliacion,
  getHistoricoConciliacion,
  guardarConciliacion,
} from "@ingefact/core-api";
import { Button, FormAlert, Skeleton, TableSkeleton, ToastAlert } from "@ingefact/ui";
import Sidebar from "../../../components/Sidebar";
import Footer from "../../../components/Footer";
import HistoricoTabla from "../components/HistoricoTabla";
import AcumuladoResumen from "../components/AcumuladoResumen";
import FacturaAlegraForm from "../components/FacturaAlegraForm";
import EmpresasTabla from "../components/EmpresasTabla";
import DocumentosTabla from "../components/DocumentosTabla";
import { esMesValido, formatoNumero, mesActualColombia, mesLargo } from "../conciliacion";

const MESES_HISTORICO = 12;
const ULTIMOS_12 = "12m";

const esPeriodoValido = (p) => p === ULTIMOS_12 || /^\d{4}$/.test(p ?? "");

function Tarjeta({ titulo, descripcion, accion, children, sinPadding = false }) {
  return (
    <section className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm">
      <div className="px-6 pt-5 pb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-medium text-neutralCustom-800">{titulo}</h3>
          {descripcion && <p className="text-xs text-neutralCustom-500 mt-0.5">{descripcion}</p>}
        </div>
        {accion}
      </div>
      <div className={sinPadding ? "" : "px-6 pb-6"}>{children}</div>
    </section>
  );
}

function guardarArchivo(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  URL.revokeObjectURL(url);
}

export default function ConciliacionPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const mesParam = searchParams.get("mes");
  const mes = esMesValido(mesParam) ? mesParam : mesActualColombia();
  const periodoParam = searchParams.get("periodo");
  const periodo = esPeriodoValido(periodoParam) ? periodoParam : ULTIMOS_12;
  const etiquetaPeriodo = periodo === ULTIMOS_12 ? "Últimos 12 meses" : `Acumulado ${periodo}`;

  const [historico, setHistorico] = useState({
    meses: null,
    acumulado: null,
    anios: [],
    nombres: {},
    loading: true,
    error: null,
  });
  const [detalle, setDetalle] = useState({ datos: null, loading: true, error: null });
  const [descargando, setDescargando] = useState(false);
  const [toast, setToast] = useState(null);
  const contenidoRef = useRef(null);

  const cargarHistorico = useCallback(() => {
    setHistorico((h) => ({ ...h, loading: true, error: null }));
    const opciones = periodo === ULTIMOS_12 ? {} : { anio: Number(periodo) };
    getHistoricoConciliacion(MESES_HISTORICO, opciones)
      .then((data) =>
        setHistorico({
          meses: data.meses,
          acumulado: data.acumulado,
          anios: data.anios_disponibles,
          nombres: data.nombres_tipo,
          loading: false,
          error: null,
        }),
      )
      .catch((err) => setHistorico((h) => ({ ...h, loading: false, error: err.message })));
  }, [periodo]);

  // Cambiar mes o periodo conserva el otro parametro de la URL.
  const actualizarUrl = (cambios) => setSearchParams({ mes, periodo, ...cambios });

  const cargarDetalle = useCallback(() => {
    setDetalle((d) => ({ ...d, loading: true, error: null }));
    getDetalleConciliacion(mes)
      .then((datos) => setDetalle({ datos, loading: false, error: null }))
      .catch((err) => setDetalle({ datos: null, loading: false, error: err.message }));
  }, [mes]);

  useEffect(() => {
    cargarHistorico();
  }, [cargarHistorico]);

  useEffect(() => {
    cargarDetalle();
  }, [cargarDetalle]);

  const seleccionarMes = (nuevo) => {
    actualizarUrl({ mes: nuevo });
    // Solo se desplaza el contenedor con scroll. scrollIntoView tambien movia
    // el <main> (overflow-hidden) cuando el mes tenia poco contenido, y el
    // footer quedaba subido tapando parte de la pagina.
    const contenedor = contenidoRef.current;
    const destino = document.getElementById("detalle-mes");
    if (contenedor && destino) {
      const top = destino.getBoundingClientRect().top - contenedor.getBoundingClientRect().top + contenedor.scrollTop - 16;
      contenedor.scrollTo({ top, behavior: "smooth" });
    }
  };

  const guardar = async (payload) => {
    const datos = await guardarConciliacion(mes, payload);
    setDetalle({ datos, loading: false, error: null });
    setToast({ message: `Conciliación de ${mesLargo(mes)} guardada.`, type: "success" });
    cargarHistorico();
  };

  const descargar = async () => {
    setDescargando(true);
    try {
      guardarArchivo(await descargarExcelConciliacion(mes), `ingefact-conciliacion-alegra-${mes}.xlsx`);
    } catch (err) {
      setToast({ message: err.message, type: "error" });
    } finally {
      setDescargando(false);
    }
  };

  const datos = detalle.datos;
  const nombres = datos?.nombres_tipo ?? historico.nombres;
  const tiposConMovimiento = datos
    ? Object.keys(datos.resumen.por_tipo).filter((t) => datos.resumen.por_tipo[t] > 0)
    : [];

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-neutralCustom-50 font-sans">
      <Sidebar />

      <main className="relative flex-1 min-w-0 flex flex-col md:h-screen md:overflow-hidden">
        <header className="shrink-0 min-h-16 py-2 md:py-0 md:h-16 bg-white border-b border-neutralCustom-100 flex items-center px-4 md:px-8">
          <div>
            <h2 className="text-lg font-medium text-neutralCustom-800">Histórico y conciliación con Alegra</h2>
            <p className="hidden sm:block text-xs text-neutralCustom-500">
              Compara lo que IngeFact registra como emitido con lo que te factura Alegra cada mes.
            </p>
          </div>
        </header>

        <div ref={contenidoRef} className="p-4 md:p-8 space-y-6 flex-1 overflow-y-auto">
          <Tarjeta
            titulo="Histórico mensual"
            descripcion="Escoge un mes para ver su detalle y anotar la factura de Alegra. Diferencia = Alegra − IngeFact."
            sinPadding
            accion={
              <div>
                <label htmlFor="selector-periodo" className="sr-only">Periodo</label>
                <select
                  id="selector-periodo"
                  value={periodo}
                  onChange={(e) => actualizarUrl({ periodo: e.target.value })}
                  className="field"
                >
                  <option value={ULTIMOS_12}>Últimos 12 meses</option>
                  {historico.anios.map((anio) => (
                    <option key={anio} value={String(anio)}>Año {anio}</option>
                  ))}
                </select>
              </div>
            }
          >
            {historico.error ? (
              <div className="px-6 pb-6">
                <FormAlert>No se pudo cargar el histórico: {historico.error}</FormAlert>
              </div>
            ) : historico.loading ? (
              <TableSkeleton rows={6} columns={6} label="Cargando histórico..." />
            ) : (
              <>
                {historico.acumulado && <AcumuladoResumen acumulado={historico.acumulado} titulo={etiquetaPeriodo} />}
                <HistoricoTabla
                  meses={historico.meses ?? []}
                  acumulado={historico.acumulado}
                  etiquetaAcumulado={periodo === ULTIMOS_12 ? "Total 12 meses" : `Total ${periodo}`}
                  seleccionado={mes}
                  onSeleccionar={seleccionarMes}
                />
              </>
            )}
          </Tarjeta>

          <div id="detalle-mes" className="scroll-mt-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-neutralCustom-500">Detalle del mes</p>
              <h3 className="text-xl font-semibold text-neutralCustom-800">{mesLargo(mes)}</h3>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="selector-mes" className="sr-only">Mes</label>
              <input
                id="selector-mes"
                type="month"
                value={mes}
                max={mesActualColombia()}
                onChange={(e) => esMesValido(e.target.value) && actualizarUrl({ mes: e.target.value })}
                className="field"
              />
              <Button onClick={descargar} disabled={descargando || !datos}>
                {descargando ? "Descargando..." : "Descargar Excel"}
              </Button>
            </div>
          </div>

          {detalle.error && (
            <div className="flex items-center justify-between gap-3 p-4 bg-red-50 border border-fiscal-danger rounded-brand-lg">
              <p className="text-sm text-fiscal-danger">No se pudo cargar el detalle: {detalle.error}</p>
              <Button onClick={cargarDetalle} variant="danger" size="sm">Reintentar</Button>
            </div>
          )}

          {detalle.loading && !datos ? (
            <div role="status" aria-busy="true" className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <span className="sr-only">Cargando detalle...</span>
              <Skeleton className="h-64" />
              <Skeleton className="h-64" />
            </div>
          ) : (
            datos && (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
                  <div className="lg:col-span-2">
                    <Tarjeta
                      titulo="Lo que registra IngeFact"
                      descripcion="Documentos aceptados por la DIAN y enviados este mes, contados como los cobra Alegra."
                    >
                      <dl className="divide-y divide-neutralCustom-100 text-sm">
                        {Object.entries(datos.resumen.por_tipo).map(([tipo, total]) => (
                          <div key={tipo} className="flex justify-between gap-3 py-2">
                            <dt className={total ? "text-neutralCustom-700" : "text-neutralCustom-500"}>{nombres[tipo]}</dt>
                            <dd className={`tabular-nums ${total ? "font-medium text-neutralCustom-800" : "text-neutralCustom-500"}`}>
                              {formatoNumero(total)}
                            </dd>
                          </div>
                        ))}
                        <div className="flex justify-between gap-3 pt-3">
                          <dt className="font-semibold text-neutralCustom-800">Total</dt>
                          <dd className="font-bold text-neutralCustom-800 tabular-nums">
                            {formatoNumero(datos.resumen.documentos)}
                          </dd>
                        </div>
                      </dl>
                      <p className="mt-3 text-xs text-neutralCustom-500">
                        A los clientes se les cobraron {formatoNumero(datos.resumen.documentos_cobrados_clientes)}: los
                        eventos de una factura recibida cuentan una sola vez para ellos, pero Alegra cobra cada evento.
                      </p>
                    </Tarjeta>
                  </div>
                  <div className="lg:col-span-3">
                    <Tarjeta
                      titulo="Factura de Alegra y servidor"
                      descripcion="Escribe lo que te cobró Alegra y lo que pagaste por el servidor este mes."
                    >
                      <FacturaAlegraForm key={datos.resumen.mes} resumen={datos.resumen} onGuardar={guardar} />
                    </Tarjeta>
                  </div>
                </div>

                <Tarjeta
                  titulo="Por empresa"
                  descripcion={`${datos.por_empresa.length} ${datos.por_empresa.length === 1 ? "empresa emitió" : "empresas emitieron"} documentos en ${mesLargo(mes)}.`}
                  sinPadding
                >
                  <EmpresasTabla empresas={datos.por_empresa} nombres={nombres} tiposConMovimiento={tiposConMovimiento} />
                </Tarjeta>

                <Tarjeta
                  titulo="Documentos del mes"
                  descripcion="Uno por renglón, en orden de envío. Úsalo para cruzarlo con el detalle de consumo de Alegra."
                  sinPadding
                >
                  <DocumentosTabla
                    documentos={datos.documentos}
                    nombres={nombres}
                    tiposConMovimiento={tiposConMovimiento}
                  />
                </Tarjeta>
              </>
            )
          )}
        </div>
        <Footer />
      </main>

      {toast && <ToastAlert message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
