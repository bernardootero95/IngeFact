import { ESTADOS_COTIZACION } from "../cotizaciones";

export default function EstadoCotizacionBadge({ estado }) {
  const { label, classes } = ESTADOS_COTIZACION[estado] || ESTADOS_COTIZACION.borrador;
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${classes}`}>{label}</span>
  );
}
