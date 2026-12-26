import { LEGAL_STATUS_BADGE, detalleDian } from "../eventos";

const LEGAL_STATUS_LABEL = {
  ACCEPTED: "Aceptado por la DIAN",
  ACCEPTED_WITH_OBSERVATIONS: "Aceptado con observaciones",
  REJECTED: "Rechazado por la DIAN",
};

function DetalleDian({ evento }) {
  const detalle = detalleDian(evento.notificaciones_dian);
  if (detalle.length === 0) return null;
  return (
    <div
      className={`mt-2 p-3 border text-sm rounded-brand-md break-words ${
        evento.legal_status === "REJECTED"
          ? "bg-red-50 border-fiscal-danger text-fiscal-danger"
          : "bg-amber-50 border-amber-300 text-amber-700"
      }`}
    >
      <p className="font-medium mb-1">Detalle de la DIAN</p>
      <ul className="list-disc list-inside space-y-0.5">
        {detalle.map((texto, index) => (
          <li key={index}>{texto}</li>
        ))}
      </ul>
    </div>
  );
}

export default function HistorialEventos({ eventos }) {
  if (eventos.length === 0) {
    return (
      <p className="text-sm text-neutralCustom-500 text-center py-6 border-2 border-dashed border-neutralCustom-200 rounded-brand-md">
        Esta factura aún no tiene eventos.
      </p>
    );
  }

  return (
    <ol className="space-y-3">
      {eventos.map((evento) => (
        <li key={evento.id} className="border border-neutralCustom-100 rounded-brand-md p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-neutralCustom-800">{evento.tipo_label}</span>
            <span className="text-xs text-neutralCustom-500">{new Date(evento.creado).toLocaleString("es-CO")}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                LEGAL_STATUS_BADGE[evento.legal_status] || "bg-neutralCustom-100 text-neutralCustom-600"
              }`}
            >
              {LEGAL_STATUS_LABEL[evento.legal_status] || evento.legal_status || "Sin respuesta de la DIAN"}
            </span>
            {evento.origen === "dian" && (
              <span
                className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border border-neutralCustom-200 text-neutralCustom-600"
                title="Se registró en otro software, en el portal de la DIAN o lo hizo el emisor. No descontó documentos de tu paquete."
              >
                Registrado fuera de IngeFact
              </span>
            )}
          </div>
          {evento.razon_rechazo && <p className="text-sm text-fiscal-danger mt-2">{evento.razon_rechazo}</p>}
          <DetalleDian evento={evento} />
          {evento.notas && <p className="text-xs text-neutralCustom-600 mt-2">{evento.notas}</p>}
          {evento.cude && <p className="text-xs text-neutralCustom-500 mt-1 font-mono break-all">CUDE: {evento.cude}</p>}
        </li>
      ))}
    </ol>
  );
}
