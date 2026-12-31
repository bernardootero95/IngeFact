import { FieldError, fieldErrorId } from "@ingefact/ui";

/** Elegir una opción con precio: radios nativos con forma de tarjeta. */
export default function SelectorTarjetas({ id, leyenda, opciones, valor, onCambio, error, vacio }) {
  return (
    <fieldset aria-describedby={error ? fieldErrorId(id) : undefined}>
      <legend className="mb-2 text-sm font-medium text-neutralCustom-700">{leyenda}</legend>
      {opciones.length === 0 ? (
        <p className="rounded-brand-md bg-neutralCustom-50 p-4 text-sm text-neutralCustom-600">{vacio}</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {opciones.map((opcion, i) => (
            <label
              key={opcion.id}
              className={`cursor-pointer rounded-brand-md border p-4 transition-colors focus-within:ring-2 focus-within:ring-brand-400 ${
                valor === opcion.id
                  ? "border-brand-600 bg-brand-50/60"
                  : `bg-white hover:border-brand-400 ${error ? "border-fiscal-danger" : "border-neutralCustom-200"}`
              }`}
            >
              <span className="flex items-start gap-2">
                <input
                  id={i === 0 ? id : undefined}
                  type="radio"
                  name={id}
                  checked={valor === opcion.id}
                  onChange={() => onCambio(opcion.id)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600"
                />
                <span className="text-sm font-semibold text-neutralCustom-800">{opcion.titulo}</span>
              </span>
              <span className="mt-1 block text-xs text-neutralCustom-600">{opcion.detalle}</span>
              <span className="mt-2 block text-base font-semibold tabular-nums text-neutralCustom-800">{opcion.precio}</span>
            </label>
          ))}
        </div>
      )}
      <FieldError fieldId={id}>{error}</FieldError>
    </fieldset>
  );
}
