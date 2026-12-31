import { detalleMovimiento, tituloMovimiento } from "../historial";

const fechaHora = (iso) =>
  new Date(iso).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });

/** Quién hizo cada cambio en los paquetes de la empresa, y cuándo. */
export default function HistorialPanel({ movimientos }) {
  return (
    <section aria-labelledby="historial-titulo" className="mt-8">
      <h4
        id="historial-titulo"
        className="mb-3 border-b border-neutralCustom-100 pb-2 text-sm font-semibold text-neutralCustom-800"
      >
        Historial de cambios
      </h4>
      {movimientos.length === 0 ? (
        <p className="text-sm text-neutralCustom-500">Los cambios que se hagan desde ahora quedan registrados aquí.</p>
      ) : (
        <ol
          tabIndex={0}
          aria-label="Historial de cambios"
          className="max-h-96 divide-y divide-neutralCustom-100 overflow-y-auto rounded-brand-md border border-neutralCustom-100"
        >
          {movimientos.map((m) => (
            <li key={m.id} className="p-4">
              <p className="text-sm font-medium text-neutralCustom-800">{tituloMovimiento(m)}</p>
              {detalleMovimiento(m).map((linea) => (
                <p key={linea} className="mt-0.5 text-xs tabular-nums text-neutralCustom-600">
                  {linea}
                </p>
              ))}
              <p className="mt-1 text-xs text-neutralCustom-500">
                {fechaHora(m.creado)}
                {m.admin_email && ` · ${m.admin_email}`}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
