import { FieldError, fieldA11y } from "@ingefact/ui";

export default function CampoValidaHasta({ value, min, error, onChange }) {
  return (
    <div>
      <label htmlFor="valida_hasta" className="block text-sm font-medium text-neutralCustom-800 mb-1.5">
        Válida hasta <span className="text-fiscal-danger" aria-hidden="true">*</span>
        <span className="sr-only"> (obligatorio)</span>
      </label>
      <input
        type="date"
        id="valida_hasta"
        value={value}
        min={min}
        onChange={(e) => onChange(e.target.value)}
        className={`field w-full ${error ? "border-fiscal-danger field-invalid" : ""}`}
        {...fieldA11y("valida_hasta", error)}
      />
      {error && <FieldError fieldId="valida_hasta">{error}</FieldError>}
    </div>
  );
}
