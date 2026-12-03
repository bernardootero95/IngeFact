import { ETIQUETA_ESTADO, estadoConciliacion } from "../conciliacion";

const ESTILO = {
  pendiente: "bg-neutralCustom-100 text-neutralCustom-600",
  cuadra: "bg-brand-50 text-brand-700",
  alegra_mas: "bg-red-50 text-fiscal-danger",
  alegra_menos: "bg-blue-50 text-fiscal-info",
};

/** Cuadra / Alegra cobra mas / menos / Pendiente (texto, no solo color). */
export default function EstadoBadge({ resumen }) {
  const estado = estadoConciliacion(resumen);
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${ESTILO[estado]}`}>
      {ETIQUETA_ESTADO[estado]}
    </span>
  );
}
