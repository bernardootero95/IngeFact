import { FieldError, fieldA11y } from "@ingefact/ui";

/** Campo numérico con su etiqueta, ayuda y error. */
export default function CampoNumero({ id, label, value, onChange, error, ayuda, obligatorio = false, prefijo, disabled }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-neutralCustom-600 mb-1">
        {label}{" "}
        {obligatorio ? (
          <>
            <span className="text-fiscal-danger" aria-hidden="true">*</span>
            <span className="sr-only"> (obligatorio)</span>
          </>
        ) : (
          <span className="font-normal text-neutralCustom-500">(opcional)</span>
        )}
      </label>
      <div className="relative">
        {prefijo && (
          <span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-neutralCustom-500">
            {prefijo}
          </span>
        )}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className={`field w-full ${prefijo ? "pl-7" : ""} ${error ? "border-fiscal-danger field-invalid" : ""}`}
          {...fieldA11y(id, error)}
        />
      </div>
      <FieldError fieldId={id}>{error}</FieldError>
      {ayuda && !error && <p className="mt-1 text-xs text-neutralCustom-500">{ayuda}</p>}
    </div>
  );
}
