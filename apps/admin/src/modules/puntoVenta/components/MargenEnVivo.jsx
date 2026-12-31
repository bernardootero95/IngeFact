import { formatoCop } from "../../conciliacion/conciliacion";
import {
  COSTO_DOCUMENTO,
  MARGEN_MINIMO_PCT,
  SERVIDOR_PCT,
  SOPORTE_PCT,
  formatoMargen,
  margenPuntoVenta,
  precioMinimoPuntoVenta,
} from "../margen";

function Fila({ etiqueta, valor }) {
  return (
    <div className="flex justify-between gap-3 py-2 text-sm">
      <dt className="text-neutralCustom-600">{etiqueta}</dt>
      <dd className="tabular-nums text-neutralCustom-800">{valor}</dd>
    </div>
  );
}

/** De dónde sale el margen del precio que se está escribiendo, si se gastan todos los documentos. */
export default function MargenEnVivo({ precio, documentos, comision }) {
  const margen = margenPuntoVenta(precio, documentos, comision);
  const minimo = precioMinimoPuntoVenta(documentos, comision);
  const cumple = margen !== null && Math.round(margen * 10) / 10 >= MARGEN_MINIMO_PCT;
  return (
    <section
      aria-labelledby="margen-titulo"
      className="rounded-brand-lg border border-neutralCustom-100 bg-white p-6 shadow-sm"
    >
      <h3 id="margen-titulo" className="text-sm font-semibold text-neutralCustom-800">
        Margen
      </h3>
      <p className="mt-0.5 text-xs text-neutralCustom-500">Si el cliente gasta todos sus documentos.</p>
      {margen === null ? (
        <p className="mt-4 text-sm text-neutralCustom-500">Escribe los documentos y el precio para calcularlo.</p>
      ) : (
        <div aria-live="polite">
          <dl className="mt-3 divide-y divide-neutralCustom-100">
            <Fila etiqueta={`Alegra ($${COSTO_DOCUMENTO} por documento)`} valor={formatoCop(documentos * COSTO_DOCUMENTO)} />
            <Fila etiqueta={`Servidor (${SERVIDOR_PCT} %)`} valor={formatoCop((precio * SERVIDOR_PCT) / 100)} />
            <Fila etiqueta={`Soporte (${SOPORTE_PCT} %)`} valor={formatoCop((precio * SOPORTE_PCT) / 100)} />
            <Fila etiqueta={`Comisión (${comision} %)`} valor={formatoCop((precio * comision) / 100)} />
            <Fila etiqueta="Queda" valor={formatoCop((precio * margen) / 100)} />
          </dl>
          <p
            className={`mt-3 rounded-brand-md px-3 py-2 text-sm ${
              cumple ? "bg-brand-50 text-brand-700" : "bg-fiscal-danger/10 text-fiscal-danger"
            }`}
          >
            {cumple
              ? `Margen del ${formatoMargen(margen)}: cumple el mínimo del ${MARGEN_MINIMO_PCT} %.`
              : `Margen del ${formatoMargen(margen)}: por debajo del mínimo del ${MARGEN_MINIMO_PCT} %.` +
                (minimo ? ` Desde ${formatoCop(minimo)} se cumple.` : "")}
          </p>
        </div>
      )}
    </section>
  );
}
