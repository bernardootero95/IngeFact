import { Button } from "@ingefact/ui";
import PasoChecklist from "./PasoChecklist";
import { pasoResuelto, pasosOmitiblesPendientes } from "../dashboardResumen";

function Contador({ pasos }) {
  const resueltos = pasos.filter(pasoResuelto).length;
  const omitidos = pasos.filter((p) => p.omitido).length;
  return (
    <p className="text-sm text-neutralCustom-600 tabular-nums">
      {resueltos} de {pasos.length} pasos
      {omitidos > 0 && ` · ${omitidos} ${omitidos === 1 ? "omitido" : "omitidos"}`}
    </p>
  );
}

/** Atajo para quien no va a emitir: omite de una vez los pasos de facturación pendientes. */
function SoloAceptacion({ pendientes, ocupado, guardando, onOmitirVarios }) {
  if (pendientes.length < 2) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-brand-md bg-neutralCustom-50 px-3 py-2">
      <p className="text-sm text-neutralCustom-600">¿Solo vas a aceptar facturas recibidas? No necesitas estos pasos.</p>
      <Button
        variant="secondary"
        size="sm"
        loading={guardando}
        disabled={ocupado}
        onClick={() => onOmitirVarios(pendientes.map((p) => p.id))}
      >
        Omitir facturación
      </Button>
    </div>
  );
}

/**
 * Checklist de primeros pasos (ver pasosConfiguracion). Ningún paso bloquea
 * a otro; los omitibles se pueden omitir y deshacer.
 */
export default function ChecklistConfiguracion({ pasos, guardando, error, onOmitir, onOmitirVarios, onRestaurar }) {
  const ocupado = guardando !== null;

  return (
    <section
      aria-labelledby="checklist-titulo"
      className="rounded-brand-lg border border-neutralCustom-100 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 id="checklist-titulo" className="text-base font-semibold text-neutralCustom-800">
            Primeros pasos
          </h3>
          <p className="text-sm text-neutralCustom-500">Haz los que necesites, en el orden que quieras.</p>
        </div>
        <Contador pasos={pasos} />
      </div>

      {/* Quien tiene Punto de venta va a vender: no se le ofrece saltarse la facturación. */}
      {!pasos.some((p) => p.id === "resolucion_caja") && (
        <SoloAceptacion
          pendientes={pasosOmitiblesPendientes(pasos)}
          ocupado={ocupado}
          guardando={guardando === "varios"}
          onOmitirVarios={onOmitirVarios}
        />
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-fiscal-danger">
          {error}
        </p>
      )}

      <ol className="mt-4 divide-y divide-neutralCustom-100">
        {pasos.map((paso) => (
          <PasoChecklist
            key={paso.id}
            paso={paso}
            guardando={guardando === paso.id}
            ocupado={ocupado}
            onOmitir={onOmitir}
            onRestaurar={onRestaurar}
          />
        ))}
      </ol>
    </section>
  );
}
