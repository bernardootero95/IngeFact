import { useState } from "react";

/**
 * Grafico de barras verticales sin librerias, para pocas decenas de puntos.
 * Admite negativos (barras hacia abajo desde la linea de cero). Cada barra
 * es un boton con su etiqueta y valor: con teclado o mouse muestra el dato
 * arriba del grafico (zona aria-live).
 *
 * data: [{ key, label, value, detail?, muted? }]
 */
export default function BarChart({ data, formatValue, title, height = 200, positiveClass, negativeClass }) {
  const [activa, setActiva] = useState(null);
  const valores = data.map((d) => d.value);
  const maximo = Math.max(0, ...valores);
  const minimo = Math.min(0, ...valores);
  const rango = maximo - minimo || 1;
  const alturaPositiva = (maximo / rango) * 100;
  const punto = data.find((d) => d.key === activa) ?? data[data.length - 1];

  return (
    <figure className="m-0">
      <div className="min-h-[2.75rem] mb-3" aria-live="polite">
        {punto && (
          <>
            <p className="text-xs text-neutralCustom-500">{punto.label}</p>
            <p className="text-lg font-semibold text-neutralCustom-800 tabular-nums">
              {formatValue(punto.value)}
              {punto.detail && <span className="ml-2 text-xs font-normal text-neutralCustom-500">{punto.detail}</span>}
            </p>
          </>
        )}
      </div>

      <div className="relative" style={{ height }} role="group" aria-label={title}>
        {minimo < 0 && (
          <div
            aria-hidden="true"
            className="absolute inset-x-0 border-t border-dashed border-neutralCustom-300"
            style={{ top: `${alturaPositiva}%` }}
          />
        )}
        <div className="absolute inset-0 flex items-stretch gap-1 sm:gap-2">
          {data.map((d) => {
            const negativo = d.value < 0;
            const alto = (Math.abs(d.value) / rango) * 100;
            const seleccionada = d.key === punto?.key;
            const color = negativo
              ? negativeClass ?? "bg-fiscal-danger/70"
              : d.muted
                ? "bg-brand-200"
                : positiveClass ?? "bg-brand-500";
            return (
              <button
                key={d.key}
                type="button"
                onMouseEnter={() => setActiva(d.key)}
                onFocus={() => setActiva(d.key)}
                onClick={() => setActiva(d.key)}
                aria-label={`${d.label}: ${formatValue(d.value)}`}
                className="group relative flex-1 min-w-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
              >
                <span
                  className={`absolute inset-x-[12%] rounded-t-[3px] transition-opacity ${color} ${
                    negativo ? "rounded-t-none rounded-b-[3px]" : ""
                  } ${seleccionada ? "opacity-100" : "opacity-80 group-hover:opacity-100"}`}
                  style={
                    negativo
                      ? { top: `${alturaPositiva}%`, height: `${alto}%` }
                      : { bottom: `${100 - alturaPositiva}%`, height: `${Math.max(alto, d.value > 0 ? 1 : 0)}%` }
                  }
                />
                {seleccionada && <span className="absolute inset-0 rounded-sm bg-neutralCustom-800/5" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-2 flex gap-1 sm:gap-2" aria-hidden="true">
        {data.map((d, i) => (
          <span
            key={d.key}
            className={`flex-1 min-w-0 text-center text-[11px] leading-tight text-neutralCustom-500 truncate ${
              // En pantallas angostas solo uno de cada dos meses lleva etiqueta.
              i % 2 === (data.length - 1) % 2 ? "" : "invisible sm:visible"
            }`}
          >
            {d.shortLabel ?? d.label}
          </span>
        ))}
      </div>

    </figure>
  );
}
