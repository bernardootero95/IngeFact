import { useState, useEffect, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  getFactura,
  getCliente,
  eliminarBorradorFactura,
  obtenerUrlXmlFactura,
  obtenerRepresentacionPdfFactura,
  enviarFacturaPorCorreo,
  listNotasCredito,
  listNotasDebito,
  anularFactura,
  listPublicReferenceTable,
} from "@ingefact/core-api";
import { formatearCantidad } from "@ingefact/utils";
import { ToastAlert, Button, FormSkeleton, ConfirmPopover, ClickableRow } from "@ingefact/ui";
import Sidebar from "../../../components/Sidebar";
import Footer from "../../../components/Footer";
import EnviarCorreoPopover from "../../../components/EnviarCorreoPopover";
import { InfoEmisor, InfoReceptor } from "../../../components/InfoEmisorReceptor";
import { useCurrentEmpresa } from "../../../context/useCurrentEmpresa";
import PagoDeFactura from "../components/PagoDeFactura";
import { estadoDian } from "../pagoFactura";
import { abrirRepresentacion } from "../../../utils/representacionPdf";

const formatCOP = (value) =>
  new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(value);

const nombreCatalogo = (catalogo, code) => catalogo.find((item) => item.code === code)?.value || code;

const ESTADO_INFO = {
  borrador: { label: "Borrador", classes: "bg-neutralCustom-100 text-neutralCustom-600" },
  pendiente: { label: "Por enviar a la DIAN", classes: "bg-amber-50 text-amber-700" },
  enviada: { label: "Enviada a la DIAN", classes: "bg-fiscal-info/10 text-fiscal-info" },
  aceptada: { label: "Aceptada por la DIAN", classes: "bg-brand-50 text-brand-600" },
  rechazada: { label: "Rechazada por la DIAN", classes: "bg-fiscal-danger/10 text-fiscal-danger" },
  anulada: { label: "Anulada", classes: "bg-fiscal-danger/10 text-fiscal-danger" },
};

const NOTA_ESTADO_BADGE = {
  borrador: "bg-neutralCustom-100 text-neutralCustom-600",
  enviada: "bg-fiscal-info/10 text-fiscal-info",
  aceptada: "bg-brand-50 text-brand-600",
  rechazada: "bg-fiscal-danger/10 text-fiscal-danger",
};

const NOTA_ESTADO_LABEL = {
  borrador: "Borrador",
  enviada: "Enviada",
  aceptada: "Aceptada",
  rechazada: "Rechazada",
};

export default function InvoiceDetailPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const { empresa } = useCurrentEmpresa();

  const [factura, setFactura] = useState(null);
  const [cliente, setCliente] = useState(null);
  const [notasCredito, setNotasCredito] = useState([]);
  const [notasDebito, setNotasDebito] = useState([]);
  const [formasPago, setFormasPago] = useState([]);
  const [metodosPago, setMetodosPago] = useState([]);
  const [tiposIdentificacion, setTiposIdentificacion] = useState([]);
  const [tiposOrganizacion, setTiposOrganizacion] = useState([]);
  const [responsabilidadesFiscales, setResponsabilidadesFiscales] = useState([]);
  const [tributos, setTributos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isDownloadingXml, setIsDownloadingXml] = useState(false);
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [isAnulando, setIsAnulando] = useState(false);
  const [toast, setToast] = useState({ message: null, type: "success" });

  const cargarFactura = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getFactura(id);
      const [
        clienteData,
        notas,
        notasDeb,
        formasPagoData,
        metodosPagoData,
        tiposIdData,
        tiposOrgData,
        respFiscalesData,
        tributosData,
      ] = await Promise.all([
        getCliente(data.cliente_id),
        listNotasCredito({ facturaId: id }),
        listNotasDebito({ facturaId: id }),
        listPublicReferenceTable("formas_pago"),
        listPublicReferenceTable("metodos_pago"),
        listPublicReferenceTable("tipos_identificacion"),
        listPublicReferenceTable("tipos_organizacion"),
        listPublicReferenceTable("responsabilidades_fiscales"),
        listPublicReferenceTable("tributos"),
      ]);
      setFactura(data);
      setCliente(clienteData);
      setNotasCredito(notas);
      setNotasDebito(notasDeb);
      setFormasPago(formasPagoData);
      setMetodosPago(metodosPagoData);
      setTiposIdentificacion(tiposIdData);
      setTiposOrganizacion(tiposOrgData);
      setResponsabilidadesFiscales(respFiscalesData);
      setTributos(tributosData);
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    cargarFactura();
  }, [cargarFactura]);

  const handleAnular = async () => {
    setIsAnulando(true);
    try {
      const nota = await anularFactura(id);
      navigate(`/credit-notes/${nota.id}`);
    } catch (error) {
      setToast({ message: error.message, type: "error" });
    } finally {
      setIsAnulando(false);
    }
  };

  const creditoAcumulado = notasCredito
    .filter((n) => n.estado === "aceptada")
    .reduce((total, n) => total + n.total, 0);

  const handleEliminar = async () => {
    setIsDeleting(true);
    try {
      await eliminarBorradorFactura(id);
      navigate("/invoices");
    } catch (error) {
      setToast({ message: error.message, type: "error" });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDescargarXml = async () => {
    setIsDownloadingXml(true);
    try {
      const { url } = await obtenerUrlXmlFactura(id);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (error) {
      setToast({ message: error.message, type: "error" });
    } finally {
      setIsDownloadingXml(false);
    }
  };

  const handleVerRepresentacion = async () => {
    setIsLoadingPdf(true);
    await abrirRepresentacion({
      tieneDocumentoValido: Boolean(factura.cufe),
      obtenerPdf: () => obtenerRepresentacionPdfFactura(id),
      navigate,
      rutaPreview: `/invoices/${id}/representacion`,
      onError: (message) => setToast({ message, type: "error" }),
    });
    setIsLoadingPdf(false);
  };

  // Con estado de pago aparte, aquí solo va lo que dijo la DIAN.
  const estadoInfo = ESTADO_INFO[factura?.pago ? estadoDian(factura.estado) : factura?.estado] || ESTADO_INFO.borrador;

  const historial = factura
    ? [
        { label: "Factura creada", fecha: factura.creado },
        factura.fecha_envio && { label: "Factura enviada a la DIAN", fecha: factura.fecha_envio },
        factura.fecha_respuesta &&
          (estadoDian(factura.estado) === "aceptada"
            ? { label: "Factura aceptada por la DIAN — CUFE generado", fecha: factura.fecha_respuesta }
            : { label: `Factura rechazada por la DIAN — ${factura.razon_rechazo}`, fecha: factura.fecha_respuesta }),
      ].filter(Boolean)
    : [];

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-neutralCustom-50 font-sans">
      <Sidebar />

      <main className="relative flex-1 min-w-0 flex flex-col md:h-screen md:overflow-hidden">
        <header className="min-h-16 py-2 md:py-0 md:h-16 bg-white border-b border-neutralCustom-100 flex items-center justify-between gap-3 px-4 md:px-8 shrink-0">
          <div>
            <div className="flex items-center gap-2 text-xs text-neutralCustom-500 mb-0.5">
              <Button onClick={() => navigate("/invoices")} variant="link">
                Facturas
              </Button>
              <span>/</span>
              <span>{factura?.numero_completo || "Borrador"}</span>
            </div>
            <h2 className="text-lg font-medium text-neutralCustom-800">
              Factura {factura?.numero_completo || "(borrador)"}
            </h2>
          </div>
        </header>

        <div className="p-4 md:p-8 flex-1 overflow-y-auto">
          {loading ? (
            <FormSkeleton label="Cargando..." />
          ) : loadError ? (
            <div role="alert" className="p-3 bg-red-50 border border-fiscal-danger text-fiscal-danger text-sm rounded-brand-md max-w-3xl mx-auto">
              {loadError}
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6">
                <div className="flex items-center justify-between mb-4">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold ${
                      estadoInfo.classes
                    }`}
                  >
                    <span className="h-2 w-2 rounded-full bg-current" aria-hidden="true" />
                    {estadoInfo.label}
                  </span>
                </div>

                {factura.cufe && (
                  <div className="bg-neutralCustom-50 rounded-brand-md p-3 flex items-center justify-between mb-4">
                    <div>
                      <p className="text-xs text-neutralCustom-500">CUFE</p>
                      <p className="text-xs font-mono text-neutralCustom-700 break-all">{factura.cufe}</p>
                    </div>
                    <Button
                      onClick={() => navigator.clipboard?.writeText(factura.cufe)}
                      variant="link"
                      className="shrink-0 ml-4 text-xs"
                    >
                      Copiar
                    </Button>
                  </div>
                )}

                {factura.notas && (
                  <div className="bg-neutralCustom-50 rounded-brand-md p-3 mb-4">
                    <p className="text-xs text-neutralCustom-500">Notas</p>
                    <p className="text-sm text-neutralCustom-700 whitespace-pre-line break-words">{factura.notas}</p>
                  </div>
                )}

                {factura.estado === "rechazada" && factura.razon_rechazo && (
                  <div role="alert" className="p-3 bg-red-50 border border-fiscal-danger text-fiscal-danger text-sm rounded-brand-md mb-2">
                    <p className="font-medium">{factura.razon_rechazo}</p>
                  </div>
                )}

                {factura.notificaciones_dian && factura.notificaciones_dian.length > 0 && (
                  <div
                    className={`p-3 border text-sm rounded-brand-md mb-4 ${
                      factura.estado === "rechazada"
                        ? "bg-red-50 border-fiscal-danger text-fiscal-danger"
                        : "bg-amber-50 border-amber-300 text-amber-700"
                    }`}
                  >
                    <p className="font-medium mb-1">Detalle de la DIAN</p>
                    <ul className="list-disc list-inside space-y-0.5">
                      {factura.notificaciones_dian.map((item, index) => (
                        <li key={index}>{typeof item === "string" ? item : item.message || JSON.stringify(item)}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex flex-wrap gap-3">
                  {factura.caja_id && (
                    <Button
                      onClick={() => navigate(`/caja/ventas?buscar=${encodeURIComponent(factura.numero_completo)}`)}
                      variant={factura.estado === "rechazada" ? "primary" : "secondary"}
                    >
                      {factura.estado === "rechazada" ? "Corregir en la caja" : "Ver en la caja"}
                    </Button>
                  )}
                  {!factura.caja_id && (factura.estado === "borrador" || factura.estado === "rechazada") && (
                    <>
                      <Button
                        onClick={() => navigate(`/invoices/${id}/edit`)}
                        variant="primary"
                        title="Continuar editando"
                      >
                        {factura.estado === "rechazada" ? "Corregir" : "Editar"}
                      </Button>
                      <ConfirmPopover
                        message="¿Eliminar este borrador de factura?"
                        confirmLabel="Eliminar"
                        onConfirm={handleEliminar}
                      >
                        {({ ask }) => (
                          <Button
                            onClick={ask}
                            variant="danger"
                            loading={isDeleting}
                          >
                            Eliminar
                          </Button>
                        )}
                      </ConfirmPopover>
                    </>
                  )}
                  <Button
                    onClick={handleVerRepresentacion}
                    loading={isLoadingPdf}
                    title={factura.cufe ? "Ver representación gráfica" : "Vista previa del borrador"}
                  >
                    {factura.cufe ? "Ver PDF" : "Vista previa"}
                  </Button>
                  {factura.cufe && (
                    <>
                      <Button
                        onClick={handleDescargarXml}
                        loading={isDownloadingXml}
                      >
                        Descargar XML
                      </Button>
                      {factura.estado === "aceptada" && (
                        <EnviarCorreoPopover
                          variant="button"
                          label="Enviar correo"
                          defaultEmail={cliente?.correo_electronico || ""}
                          onEnviar={(correo) => enviarFacturaPorCorreo(id, correo)}
                          onEnviado={(correo) =>
                            setToast({ message: `Factura enviada a ${correo}.`, type: "success" })
                          }
                        />
                      )}
                    </>
                  )}
                  {factura.estado === "aceptada" && (
                    <>
                      <Button
                        onClick={() => navigate(`/invoices/${id}/credit-notes/new`)}
                        variant="outline"
                        title="Crear nota crédito"
                      >
                        Nota crédito
                      </Button>
                      <Button
                        onClick={() => navigate(`/invoices/${id}/debit-notes/new`)}
                        variant="outline"
                        title="Crear nota débito"
                      >
                        Nota débito
                      </Button>
                      <ConfirmPopover
                        message="¿Anular esta factura? Se creará y enviará una Nota Crédito por el 100% del valor."
                        confirmLabel="Anular"
                        onConfirm={handleAnular}
                      >
                        {({ ask }) => (
                          <Button
                            onClick={ask}
                            variant="danger"
                            title="Anular factura"
                            loading={isAnulando}
                          >
                            Anular
                          </Button>
                        )}
                      </ConfirmPopover>
                    </>
                  )}
                </div>
              </div>

              {factura.pago && <PagoDeFactura pago={factura.pago} clienteId={factura.cliente_id} />}

              <div className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6">
                <h3 className="text-sm font-semibold text-neutralCustom-800 mb-3">Información general</h3>
                <dl className="text-sm space-y-2">
                  <div className="flex justify-between">
                    <dt className="text-neutralCustom-500">Fecha</dt>
                    <dd className="font-medium text-neutralCustom-800">{factura.fecha}</dd>
                  </div>
                  {factura.cotizacion && (
                    <div className="flex justify-between">
                      <dt className="text-neutralCustom-500">Cotización</dt>
                      <dd>
                        <Button variant="link" onClick={() => navigate(`/quotes/${factura.cotizacion.id}`)}>
                          {factura.cotizacion.numero_completo}
                        </Button>
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <dt className="text-neutralCustom-500">Forma de pago</dt>
                    <dd className="font-medium text-neutralCustom-800">
                      {factura.forma_pago ? nombreCatalogo(formasPago, factura.forma_pago) : "-"}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-neutralCustom-500">Método de pago</dt>
                    <dd className="font-medium text-neutralCustom-800">
                      {factura.metodo_pago ? nombreCatalogo(metodosPago, factura.metodo_pago) : "-"}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="space-y-6">
                <InfoEmisor
                  empresa={empresa}
                  tiposOrganizacion={tiposOrganizacion}
                  responsabilidadesFiscales={responsabilidadesFiscales}
                />
                <InfoReceptor
                  cliente={cliente}
                  tiposIdentificacion={tiposIdentificacion}
                  tiposOrganizacion={tiposOrganizacion}
                  responsabilidadesFiscales={responsabilidadesFiscales}
                  tributos={tributos}
                />
              </div>

              <div className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm overflow-hidden">
                <h3 className="text-sm font-semibold text-neutralCustom-800 px-6 pt-6 mb-3">Líneas</h3>
                <table className="w-full text-left text-sm text-neutralCustom-600">
                  <thead className="bg-neutralCustom-50 text-neutralCustom-500 text-xs uppercase border-y border-neutralCustom-100">
                    <tr>
                      <th scope="col" className="px-6 py-2.5 font-semibold">Descripción</th>
                      <th scope="col" className="px-6 py-2.5 text-right font-semibold">Cantidad</th>
                      <th scope="col" className="px-6 py-2.5 text-right font-semibold">Precio</th>
                      <th scope="col" className="px-6 py-2.5 text-right font-semibold">Impuesto</th>
                      <th scope="col" className="px-6 py-2.5 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutralCustom-100">
                    {factura.lineas.map((linea) => (
                      <tr key={linea.id}>
                        <td className="px-6 py-3">{linea.descripcion}</td>
                        <td className="px-6 py-3 text-right">{formatearCantidad(linea.cantidad)}</td>
                        <td className="px-6 py-3 text-right">{formatCOP(linea.precio_unitario)}</td>
                        <td className="px-6 py-3 text-right">{formatCOP(linea.impuesto_linea)}</td>
                        <td className="px-6 py-3 text-right font-medium text-neutralCustom-800">
                          {formatCOP(linea.total_linea)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex justify-end p-6">
                  <div className="w-56 space-y-1 text-sm">
                    <div className="flex justify-between text-neutralCustom-600">
                      <span>Subtotal</span>
                      <span>{formatCOP(factura.subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-neutralCustom-600">
                      <span>Total impuestos</span>
                      <span>{formatCOP(factura.total_impuestos)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-neutralCustom-800 text-base border-t border-neutralCustom-100 pt-1.5">
                      <span>Total</span>
                      <span>{formatCOP(factura.total)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {notasCredito.length > 0 && (
                <div className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6">
                  <h3 className="text-sm font-semibold text-neutralCustom-800 mb-3">Notas Crédito asociadas</h3>
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="text-xs text-neutralCustom-500 uppercase border-b border-neutralCustom-100">
                        <th scope="col" className="pb-2 font-semibold">Número</th>
                        <th scope="col" className="pb-2 font-semibold">Fecha</th>
                        <th scope="col" className="pb-2 font-semibold">Estado</th>
                        <th scope="col" className="pb-2 text-right font-semibold">Monto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutralCustom-100">
                      {notasCredito.map((n) => (
                        <ClickableRow key={n.id} to={`/credit-notes/${n.id}`}>
                          <td className="py-2.5 font-medium text-neutralCustom-800">
                            <ClickableRow.Link to={`/credit-notes/${n.id}`}>{n.numero_completo || "Sin enviar"}</ClickableRow.Link>
                          </td>
                          <td className="py-2.5">{n.fecha}</td>
                          <td className="py-2.5">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${
                                NOTA_ESTADO_BADGE[n.estado] || NOTA_ESTADO_BADGE.borrador
                              }`}
                            >
                              {NOTA_ESTADO_LABEL[n.estado] || n.estado}
                            </span>
                          </td>
                          <td className="py-2.5 text-right font-medium text-neutralCustom-800">
                            {formatCOP(n.total)}
                          </td>
                        </ClickableRow>
                      ))}
                    </tbody>
                  </table>
                  {factura.estado === "aceptada" && creditoAcumulado > 0 && (
                    <p className="text-xs text-neutralCustom-500 mt-3">
                      Crédito acumulado: {formatCOP(creditoAcumulado)} de {formatCOP(factura.total)} (
                      {Math.round((creditoAcumulado / factura.total) * 100)}%) — la factura sigue vigente.
                    </p>
                  )}
                </div>
              )}

              {notasDebito.length > 0 && (
                <div className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6">
                  <h3 className="text-sm font-semibold text-neutralCustom-800 mb-3">Notas Débito asociadas</h3>
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="text-xs text-neutralCustom-500 uppercase border-b border-neutralCustom-100">
                        <th scope="col" className="pb-2 font-semibold">Número</th>
                        <th scope="col" className="pb-2 font-semibold">Fecha</th>
                        <th scope="col" className="pb-2 font-semibold">Estado</th>
                        <th scope="col" className="pb-2 text-right font-semibold">Monto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutralCustom-100">
                      {notasDebito.map((n) => (
                        <ClickableRow key={n.id} to={`/debit-notes/${n.id}`}>
                          <td className="py-2.5 font-medium text-neutralCustom-800">
                            <ClickableRow.Link to={`/debit-notes/${n.id}`}>{n.numero_completo || "Sin enviar"}</ClickableRow.Link>
                          </td>
                          <td className="py-2.5">{n.fecha}</td>
                          <td className="py-2.5">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${
                                NOTA_ESTADO_BADGE[n.estado] || NOTA_ESTADO_BADGE.borrador
                              }`}
                            >
                              {NOTA_ESTADO_LABEL[n.estado] || n.estado}
                            </span>
                          </td>
                          <td className="py-2.5 text-right font-medium text-neutralCustom-800">
                            {formatCOP(n.total)}
                          </td>
                        </ClickableRow>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {historial.length > 0 && (
                <div className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6">
                  <h3 className="text-sm font-semibold text-neutralCustom-800 mb-4">Historial</h3>
                  <div className="space-y-4">
                    {historial.map((evento, index) => (
                      <div key={index} className="flex gap-3">
                        <div className="flex flex-col items-center">
                          <span
                            className={`w-2.5 h-2.5 rounded-full ${
                              index === historial.length - 1 ? "bg-brand-600" : "bg-brand-400"
                            }`}
                          />
                          {index < historial.length - 1 && <span className="w-px flex-1 bg-neutralCustom-200" />}
                        </div>
                        <div className="pb-1">
                          <p className="text-sm font-medium text-neutralCustom-800">{evento.label}</p>
                          <p className="text-xs text-neutralCustom-500">{new Date(evento.fecha).toLocaleString("es-CO")}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        <Footer />
      </main>

      <ToastAlert message={toast.message} type={toast.type} onClose={() => setToast({ message: null, type: "success" })} />
    </div>
  );
}
