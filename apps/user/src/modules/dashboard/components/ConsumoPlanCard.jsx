import { Button } from "@ingefact/ui";
import { WhatsAppIcon } from "../../plan/components/iconos";
import { DOCUMENTOS, PUNTO_VENTA, DIAS_AVISO_VENCIMIENTO, avisosDePlan, enlaceCompraPaquete, formatoFecha } from "../../plan/planEstado";
import { consumoPlan, textoDiasPlan } from "../dashboardResumen";

const BARRA_POR_TONO = {
  normal: "bg-brand-600",
  aviso: "bg-fiscal-warning",
  critico: "bg-fiscal-danger",
};

const TEXTO_DIAS_POR_TONO = {
  normal: "text-neutralCustom-600",
  aviso: "text-amber-700",
  critico: "text-fiscal-danger",
};

/** Consumo de un paquete, vencimiento y botón para renovar o comprar. */
export default function ConsumoPlanCard({ empresa, producto = DOCUMENTOS }) {
  const consumo = consumoPlan(empresa, producto);
  const esPuntoVenta = producto === PUNTO_VENTA;
  // Si hay algo que avisar de este paquete, el botón ofrece lo mismo que el aviso.
  const aviso = avisosDePlan(empresa).find((a) => a.producto === producto);
  const accionNormal = esPuntoVenta ? "Renovar plan" : "Renovar paquete";
  // La fecha se resalta solo si está cerca, no porque queden pocos documentos.
  const tonoDias = consumo?.diasParaVencer <= DIAS_AVISO_VENCIMIENTO ? consumo.tono : "normal";
  const tituloId = `consumo-${producto}`;

  return (
    <section
      aria-labelledby={tituloId}
      className="flex flex-col rounded-brand-lg border border-neutralCustom-100 bg-white p-6 shadow-sm"
    >
      <h3 id={tituloId} className="text-sm font-medium text-neutralCustom-500">
        {esPuntoVenta ? `Punto de venta${consumo.plan ? ` · Plan ${consumo.plan}` : ""}` : "Documentos de IngeFact"}
      </h3>

      {consumo ? (
        <>
          <p className="mt-2 text-3xl font-bold tabular-nums text-neutralCustom-800">
            {consumo.disponibles.toLocaleString("es-CO")}
            <span className="ml-2 text-base font-medium text-neutralCustom-500">{esPuntoVenta ? "disponibles este mes" : "documentos disponibles"}</span>
          </p>

          <div
            role="progressbar"
            aria-label={esPuntoVenta ? "Documentos usados este mes" : "Documentos usados del paquete"}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={consumo.porcentaje}
            className="mt-4 h-2 w-full overflow-hidden rounded-full bg-neutralCustom-100"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none ${BARRA_POR_TONO[consumo.tono]}`}
              style={{ width: `${consumo.porcentaje}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-neutralCustom-600 tabular-nums">
            {consumo.usados.toLocaleString("es-CO")} de {consumo.max.toLocaleString("es-CO")} usados (
            {consumo.porcentaje} %)
          </p>
          {esPuntoVenta && (
            <p className="mt-1 text-sm text-neutralCustom-600 tabular-nums">
              {consumo.bolsas > 0 && `${consumo.bolsas.toLocaleString("es-CO")} más en bolsas. `}
              {consumo.renueva && `El cupo se renueva el ${formatoFecha(consumo.renueva)}.`}
            </p>
          )}

          <p className={`mt-1 text-sm font-medium ${TEXTO_DIAS_POR_TONO[tonoDias]}`}>
            {textoDiasPlan(consumo.diasParaVencer)}
            <span className="font-normal text-neutralCustom-500"> · hasta el {formatoFecha(consumo.fechaFin)}</span>
          </p>
        </>
      ) : (
        <p className="mt-2 text-sm text-neutralCustom-600">
          No tienes un plan activo. Adquiere un paquete para empezar a facturar.
        </p>
      )}

      <div className="mt-auto pt-5">
        <Button
          as="a"
          href={aviso?.enlace ?? enlaceCompraPaquete(empresa, { renovar: Boolean(consumo), producto })}
          target="_blank"
          rel="noopener noreferrer"
          variant={consumo?.tono === "normal" ? "secondary" : "outline"}
          icon={WhatsAppIcon}
          fullWidth
        >
          {aviso?.accion ?? (consumo ? accionNormal : "Adquirir paquete")}
        </Button>
      </div>
    </section>
  );
}
