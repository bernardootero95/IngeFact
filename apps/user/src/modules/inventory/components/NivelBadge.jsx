import { NIVEL } from "../inventario";

export default function NivelBadge({ nivel }) {
  const { label, classes } = NIVEL[nivel];
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${classes}`}>{label}</span>
  );
}
