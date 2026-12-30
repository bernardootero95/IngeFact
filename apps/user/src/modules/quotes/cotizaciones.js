/** Estados que calcula la API (domain/cotizacion.py, estado_visible). */
export const ESTADOS_COTIZACION = {
  borrador: { label: "Borrador", classes: "bg-neutralCustom-100 text-neutralCustom-600" },
  emitida: { label: "Emitida", classes: "bg-fiscal-info/10 text-fiscal-info" },
  aceptada: { label: "Aceptada", classes: "bg-brand-50 text-brand-600" },
  rechazada: { label: "Rechazada", classes: "bg-fiscal-danger/10 text-fiscal-danger" },
  vencida: { label: "Vencida", classes: "bg-amber-50 text-amber-900" },
  facturada: { label: "Facturada", classes: "bg-brand-50 text-brand-600" },
};

export const OPCIONES_ESTADO = Object.entries(ESTADOS_COTIZACION).map(([value, { label }]) => ({ value, label }));

/** Que se puede hacer con una cotizacion en cada estado (la API lo vuelve a validar). */
export function accionesDe(estado) {
  const esBorrador = estado === "borrador";
  const sinRespuesta = estado === "emitida" || estado === "vencida";
  return {
    editar: esBorrador,
    emitir: esBorrador,
    compartir: !esBorrador,
    responder: sinRespuesta,
    deshacerRespuesta: estado === "aceptada" || estado === "rechazada",
    facturar: sinRespuesta || estado === "aceptada",
    eliminar: estado !== "facturada",
  };
}

export function mensajeEliminar(estado) {
  return estado === "borrador"
    ? "¿Eliminar este borrador de cotización?"
    : "¿Eliminar esta cotización? Seguirá contando en el límite de tu plan.";
}

export const formatCOP = (value) =>
  new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(value);

/** "2026-12-29" + 15 -> "2027-01-13", sin depender de la zona horaria. */
export function sumarDias(iso, dias) {
  const fecha = new Date(`${iso}T00:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
}
