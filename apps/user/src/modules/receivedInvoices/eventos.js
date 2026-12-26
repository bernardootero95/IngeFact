// Acciones de evento en el orden RADIAN. El backend decide cuales estan
// habilitadas (`eventos_permitidos`); aqui solo vive la presentacion.
export const ACCIONES_EVENTO = [
  { tipo: "030", label: "Acuse de recibo", corto: "Acusar recibo", titulo: "Acuse de recibo de la factura" },
  { tipo: "032", label: "Recibo de mercancía", corto: "Recibir mercancía", titulo: "Recibo de la mercancía o servicio" },
  { tipo: "033", label: "Aceptar factura", corto: "Aceptar", titulo: "Aceptación expresa de la factura" },
  { tipo: "031", label: "Rechazar factura", corto: "Rechazar", titulo: "Reclamo (rechazo) de la factura", peligro: true },
];

export const ESTADO_BADGE = {
  sin_evento: "bg-neutralCustom-100 text-neutralCustom-600",
  factura_recibida: "bg-sky-50 text-sky-700",
  mercancia_recibida: "bg-fiscal-warning/10 text-amber-700",
  aceptada: "bg-brand-50 text-brand-600",
  aceptada_tacita: "bg-brand-50 text-brand-600",
  rechazada: "bg-fiscal-danger/10 text-fiscal-danger",
};

export const LEGAL_STATUS_BADGE = {
  ACCEPTED: "bg-brand-50 text-brand-600",
  ACCEPTED_WITH_OBSERVATIONS: "bg-fiscal-warning/10 text-amber-700",
  REJECTED: "bg-fiscal-danger/10 text-fiscal-danger",
};

const MOTIVO_DESHABILITADO = {
  "030": "Acuse de recibo: ya registrado",
  "032": "Recibo de mercancía: primero registra el acuse de recibo",
  "033": "Aceptar: primero registra el recibo de la mercancía",
  "031": "Rechazar: primero registra el recibo de la mercancía",
};

export const ESTADO_ACEPTADA_TACITA = "aceptada_tacita";

export function motivoDeshabilitado(tipo, estado) {
  if (estado === ESTADO_ACEPTADA_TACITA) return `${accionPorTipo(tipo).label}: la factura ya quedó aceptada tácitamente`;
  return MOTIVO_DESHABILITADO[tipo];
}

export function mensajeProcesoTerminado(estado, estadoLabel) {
  if (estado === ESTADO_ACEPTADA_TACITA) {
    return "Esta factura quedó aceptada tácitamente: pasaron los 3 días hábiles desde el recibo de la mercancía sin que se aceptara o rechazara. Ya no se puede aceptar ni rechazar ante la DIAN.";
  }
  return `El proceso de esta factura terminó: ${estadoLabel.toLowerCase()}.`;
}

export function accionPorTipo(tipo) {
  return ACCIONES_EVENTO.find((a) => a.tipo === tipo) || null;
}

// Solo devuelve el tipo pedido por URL si el backend lo permite ahora mismo.
export function tipoInicial(tipoSolicitado, eventosPermitidos) {
  if (tipoSolicitado && eventosPermitidos.includes(tipoSolicitado)) return tipoSolicitado;
  return eventosPermitidos.length === 1 ? eventosPermitidos[0] : "";
}

export function mensajeSincronizacion(nuevos) {
  if (nuevos <= 0) return "La factura ya estaba al día con la DIAN.";
  return nuevos === 1
    ? "Se trajo 1 evento que la factura ya tenía en la DIAN."
    : `Se trajeron ${nuevos} eventos que la factura ya tenía en la DIAN.`;
}

// La razon del rechazo suele ser un titulo generico ("Documento con errores en
// campos mandatorios."); la causa concreta viene en estas notificaciones.
export function detalleDian(notificaciones) {
  return (notificaciones || []).map((n) => (typeof n === "string" ? n : n?.message || JSON.stringify(n)));
}

export const formatCOP = (value) =>
  new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(value);
