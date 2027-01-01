import { textoComparacion } from "../compras";

const TONO = { subio: "text-amber-700", bajo: "text-brand-600", igual: "text-neutralCustom-600" };
const SIMBOLO = { subio: "▲", bajo: "▼", igual: "=" };

/** Si el precio subió o bajó, y con qué se compara. */
export default function ComparacionPrecio({ comparacion }) {
  if (!comparacion) return null;
  const { cambio, sentido, antes } = textoComparacion(comparacion);
  return (
    <p className="text-xs text-neutralCustom-500">
      <span className={`font-semibold ${TONO[sentido]}`}>
        <span aria-hidden="true">{SIMBOLO[sentido]} </span>
        {cambio}
      </span>
      {`: ${antes}.`}
    </p>
  );
}
