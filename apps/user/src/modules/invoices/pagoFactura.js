// El estado de pago lo calcula el backend (domain/pago_factura.py) y es aparte
// del de la DIAN. Solo llega si la empresa controla el crédito.

export const ESTADO_PAGO = {
  pagada: { label: "Pagada", classes: "bg-brand-50 text-brand-600" },
  abonada: { label: "Abonada", classes: "bg-fiscal-info/10 text-fiscal-info", detalle: "Pagó una parte y aún no vence" },
  vigente: { label: "Vigente", classes: "bg-fiscal-info/10 text-fiscal-info", detalle: "Por cobrar y aún no vence" },
  vencida: { label: "Vencida", classes: "bg-fiscal-danger/10 text-fiscal-danger", detalle: "Ya pasó la fecha de pago" },
  anulada: { label: "Anulada", classes: "bg-neutralCustom-100 text-neutralCustom-600" },
  sin_seguimiento: {
    label: "Sin seguimiento",
    classes: "bg-amber-50 text-amber-700",
    detalle: "Se envió a crédito con el control de crédito apagado",
  },
};

export const FILTROS_PAGO = Object.entries(ESTADO_PAGO).map(([value, { label }]) => ({ value, label }));

/** Una factura anulada lo está con una nota crédito: ante la DIAN sigue aceptada. */
export const estadoDian = (estado) => (estado === "anulada" ? "aceptada" : estado);

export function filtrarPorEstados(facturas, { dian, pago }) {
  return facturas.filter((f) => (!dian || estadoDian(f.estado) === dian) && (!pago || f.pago?.estado === pago));
}
