// Textos de las ventas de la caja.
export const FILTROS_VENTA = [
  { id: "todas", label: "Todas" },
  { id: "factura", label: "Facturas" },
  { id: "remision", label: "Remisiones" },
  { id: "por_enviar", label: "Por confirmar" },
  { id: "por_corregir", label: "Por corregir" },
];

export const ESTADO_DIAN = {
  pendiente: { label: "Por enviar a la DIAN", classes: "bg-amber-50 text-amber-700" },
  enviada: { label: "En validación", classes: "bg-fiscal-info/10 text-fiscal-info" },
  aceptada: { label: "Aceptada por la DIAN", classes: "bg-brand-50 text-brand-700" },
  rechazada: { label: "Por corregir", classes: "bg-fiscal-danger/10 text-fiscal-danger" },
  anulada: { label: "Anulada", classes: "bg-neutralCustom-100 text-neutralCustom-600" },
};
export const SIN_DIAN = { label: "No va a la DIAN", classes: "bg-neutralCustom-100 text-neutralCustom-600" };

export const estadoDe = (venta) => ESTADO_DIAN[venta.estado_dian] ?? SIN_DIAN;
export const tipoDe = (venta) => (venta.tipo === "remision" ? "Remisión" : "Factura");

/** La DIAN aún no responde: la pantalla vuelve a preguntar sola. */
export const esperaDian = (venta) => ["pendiente", "enviada"].includes(venta?.estado_dian);

export function textoDiferencia(diferencia, pesos) {
  if (Math.abs(diferencia) < 0.005) return "La caja cuadra.";
  return diferencia > 0 ? `Sobran ${pesos(diferencia)}.` : `Faltan ${pesos(-diferencia)}.`;
}
