import { formatoNumero } from "../modules/conciliacion/conciliacion";

/** Consumo de un cupo. En rojo desde `umbral` %: el mismo con el que se avisa al cliente. */
export default function BarraUso({ usados, maximo, etiqueta = "Documentos usados", umbral = 90, className = "" }) {
  const porcentaje = maximo > 0 ? Math.round((usados / maximo) * 100) : 0;
  const alerta = porcentaje >= umbral;
  return (
    <div className={className}>
      <div className="mb-1 flex justify-between gap-2 text-xs tabular-nums">
        <span className={alerta ? "font-semibold text-fiscal-danger" : "text-neutralCustom-700"}>
          {formatoNumero(usados)} / {formatoNumero(maximo)}
        </span>
        <span className="text-neutralCustom-500">{porcentaje}%</span>
      </div>
      <div
        className="h-1.5 w-full rounded-full bg-neutralCustom-100"
        role="progressbar"
        aria-label={etiqueta}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(porcentaje, 100)}
      >
        <div
          className={`h-1.5 rounded-full ${alerta ? "bg-fiscal-danger" : "bg-brand-500"}`}
          style={{ width: `${Math.min(porcentaje, 100)}%` }}
        />
      </div>
    </div>
  );
}
