import { ESTADOS } from "../compras";

export default function EstadoCompra({ estado }) {
  const { label, classes } = ESTADOS[estado];
  return <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${classes}`}>{label}</span>;
}
