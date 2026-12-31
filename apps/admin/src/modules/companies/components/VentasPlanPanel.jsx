import { useState } from "react";
import { facturarVentaEmpresa } from "@ingefact/core-api";
import { Button, RefreshIcon } from "@ingefact/ui";
import { ESTADO_FACTURA } from "../facturaPlan";
import { NOMBRE_PRODUCTO, PUNTO_VENTA } from "../cambioPlan";
import { formatoFecha } from "../companyRows";

const formatCOP = (valor) =>
  new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(valor);

function descripcion(venta) {
  const documentos = `${venta.max_documentos.toLocaleString("es-CO")} documentos`;
  if (venta.es_bolsa) return venta.nombre ?? `Bolsa de ${documentos}`;
  if (venta.producto !== PUNTO_VENTA) return documentos;
  return `${venta.nombre ? `Plan ${venta.nombre} · ` : ""}${documentos} al mes`;
}

const SE_PUEDE_REINTENTAR = ["error", "sin_factura"];

/**
 * Historial de paquetes vendidos a la empresa con el estado de su factura
 * electronica automatica. Si una no salio, permite reintentarla (la API no
 * emite otra si ya salio).
 */
export default function VentasPlanPanel({ empresaId, ventas, onActualizada, onMensaje }) {
  const [reintentando, setReintentando] = useState(null);

  const reintentar = async (venta) => {
    setReintentando(venta.id);
    try {
      const actualizada = await facturarVentaEmpresa(empresaId, venta.id);
      onActualizada(actualizada);
      const { estado, numero, error: motivo } = actualizada.factura;
      onMensaje?.(
        estado === "error"
          ? { message: `La factura no se emitió: ${motivo}`, type: "error" }
          : { message: numero ? `Factura ${numero} emitida.` : "Factura procesada.", type: "success" },
      );
    } catch (err) {
      onMensaje?.({ message: err.message, type: "error" });
    } finally {
      setReintentando(null);
    }
  };

  return (
    <section aria-labelledby="ventas-plan-titulo" className="mt-8">
      <div className="mb-3 border-b border-neutralCustom-100 pb-2">
        <h4 id="ventas-plan-titulo" className="text-sm font-semibold text-neutralCustom-800">
          Paquetes vendidos y facturas
        </h4>
        <p className="text-xs text-neutralCustom-500">Cada paquete nuevo se factura automáticamente de contado.</p>
      </div>

      {ventas.length === 0 ? (
        <p className="text-sm text-neutralCustom-500">Aún no hay paquetes vendidos a esta empresa.</p>
      ) : (
        <ul className="divide-y divide-neutralCustom-100 rounded-brand-md border border-neutralCustom-100">
          {ventas.map((venta) => {
            const estado = ESTADO_FACTURA[venta.factura.estado] || ESTADO_FACTURA.sin_factura;
            return (
              <li key={venta.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-neutralCustom-800">
                    {descripcion(venta)} · {formatCOP(venta.precio)}
                  </p>
                  <p className="text-xs text-neutralCustom-500 tabular-nums">
                    {NOMBRE_PRODUCTO[venta.producto]} ·{" "}
                    {venta.es_bolsa
                      ? `Vendida el ${formatoFecha(venta.fecha_inicio)}`
                      : `Vigencia ${formatoFecha(venta.fecha_inicio)} – ${formatoFecha(venta.fecha_fin)}`}
                  </p>
                  {venta.factura.estado === "error" && venta.factura.error && (
                    <p className="mt-1 text-xs text-fiscal-danger">{venta.factura.error}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${estado.clase}`}>
                    {venta.factura.numero ? `${estado.label} · ${venta.factura.numero}` : estado.label}
                  </span>
                  {SE_PUEDE_REINTENTAR.includes(venta.factura.estado) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      icon={RefreshIcon}
                      loading={reintentando === venta.id}
                      disabled={reintentando !== null}
                      onClick={() => reintentar(venta)}
                    >
                      {venta.factura.estado === "error" ? "Reintentar" : "Facturar"}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
