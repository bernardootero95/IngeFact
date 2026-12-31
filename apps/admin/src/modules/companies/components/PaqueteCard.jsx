import { Link } from "react-router-dom";
import { Button } from "@ingefact/ui";
import BarraUso from "../../../components/BarraUso";
import { formatoCop, formatoNumero } from "../../conciliacion/conciliacion";
import Margen from "../../puntoVenta/components/Margen";
import { MESES_PLAN, margenDocumentos, margenPuntoVenta } from "../../puntoVenta/margen";
import { ACCIONES, NOMBRE_PRODUCTO, PUNTO_VENTA, accionesDisponibles, vendidoEnElPeriodo } from "../cambioPlan";
import { formatoFecha, hoyIso, resumenPaquete, textoVencimiento } from "../companyRows";
import PlanBadge from "./PlanBadge";

const SIN_PAQUETE = {
  documentos: "Facturas, notas, documentos soporte, nómina y recepción en IngeFact.",
  punto_venta: "La caja, las compras y el inventario, con su propio cupo de cada mes.",
};

function Dato({ etiqueta, children }) {
  return (
    <div>
      <dt className="text-xs text-neutralCustom-500">{etiqueta}</dt>
      <dd className="mt-0.5 text-sm tabular-nums text-neutralCustom-800">{children}</dd>
    </div>
  );
}

function DatosPuntoVenta({ paquete }) {
  return (
    <>
      <Dato etiqueta="Bolsas disponibles">{formatoNumero(paquete.bolsas_disponibles)} documentos</Dato>
      <Dato etiqueta="El cupo se renueva">
        {paquete.mes_renueva ? formatoFecha(paquete.mes_renueva) : "Al renovar el plan"}
      </Dato>
      <Dato etiqueta="Incluye">
        {paquete.max_cajas} {paquete.max_cajas === 1 ? "caja" : "cajas"} · {paquete.max_sedes}{" "}
        {paquete.max_sedes === 1 ? "sede" : "sedes"}
      </Dato>
    </>
  );
}

/** Un paquete de la empresa: consumo, vigencia, margen y lo que se puede hacer con él. */
export default function PaqueteCard({ empresaId, producto, paquete, ventas, comision }) {
  const esPuntoVenta = producto === PUNTO_VENTA;
  const resumen = resumenPaquete(paquete, hoyIso());
  const vendido = paquete && vendidoEnElPeriodo(producto, paquete, ventas);
  const margen =
    paquete &&
    (esPuntoVenta
      ? margenPuntoVenta(vendido, paquete.max_documentos * MESES_PLAN, comision)
      : margenDocumentos(vendido, paquete.max_documentos, comision));

  return (
    <section
      aria-labelledby={`paquete-${producto}`}
      className="flex flex-col rounded-brand-lg border border-neutralCustom-100 p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 id={`paquete-${producto}`} className="text-base font-semibold text-neutralCustom-800">
            {NOMBRE_PRODUCTO[producto]}
          </h4>
          {paquete?.plan_nombre && <p className="text-sm text-neutralCustom-600">Plan {paquete.plan_nombre}</p>}
        </div>
        <PlanBadge estado={resumen.estado} />
      </div>

      {paquete ? (
        <>
          <p className="mb-1.5 mt-5 text-xs text-neutralCustom-500">
            {esPuntoVenta ? "Documentos de este mes" : "Documentos del paquete"}
          </p>
          <BarraUso usados={resumen.usados} maximo={resumen.maximo} umbral={esPuntoVenta ? 80 : 90} />
          <dl className="mb-5 mt-5 grid grid-cols-1 gap-4 border-t border-neutralCustom-100 pt-4 sm:grid-cols-2">
            <Dato etiqueta="Vigencia">
              {formatoFecha(paquete.fecha_inicio)} – {formatoFecha(paquete.fecha_fin)}
              <span
                className={`block text-xs ${
                  resumen.estado === "vencido"
                    ? "text-fiscal-danger"
                    : resumen.estado === "por_vencer"
                      ? "text-amber-700"
                      : "text-neutralCustom-500"
                }`}
              >
                {textoVencimiento(resumen.dias)}
              </span>
            </Dato>
            <Dato etiqueta="Cobrado por este periodo">
              {vendido === null ? "Sin registro" : formatoCop(vendido)}
              {margen != null && (
                <span className="block text-xs">
                  <Margen valor={margen} minimo={esPuntoVenta ? undefined : 0} />
                </span>
              )}
            </Dato>
            {esPuntoVenta && <DatosPuntoVenta paquete={paquete} />}
          </dl>
        </>
      ) : (
        <p className="my-5 text-sm text-neutralCustom-500">No lo tiene. {SIN_PAQUETE[producto]}</p>
      )}

      <div className="mt-auto flex flex-wrap gap-2">
        {accionesDisponibles(producto, paquete).map((accion, i) => (
          <Button
            key={accion}
            as={Link}
            to={`/admin/companies/${empresaId}/paquetes/${producto}/${accion}`}
            variant={i === 0 ? "primary" : "secondary"}
            size="sm"
          >
            {ACCIONES[accion].boton}
            <span className="sr-only"> de {NOMBRE_PRODUCTO[producto]}</span>
          </Button>
        ))}
      </div>
    </section>
  );
}
