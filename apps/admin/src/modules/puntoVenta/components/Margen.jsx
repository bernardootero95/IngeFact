import { MARGEN_MINIMO_PCT, formatoMargen } from "../margen";

/** Margen en texto; en rojo, y dicho con palabras, si no llega al mínimo. */
export default function Margen({ valor, minimo = MARGEN_MINIMO_PCT }) {
  if (valor === null) return <span className="text-neutralCustom-500">Margen —</span>;
  const cumple = Math.round(valor * 10) / 10 >= minimo;
  return (
    <span className={`tabular-nums ${cumple ? "text-brand-700" : "font-semibold text-fiscal-danger"}`}>
      Margen {formatoMargen(valor)}
      {!cumple && ` · por debajo del ${minimo} %`}
    </span>
  );
}
