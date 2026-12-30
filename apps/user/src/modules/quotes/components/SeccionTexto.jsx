import { FieldError, fieldA11y } from "@ingefact/ui";

/** Tarjeta con un texto largo opcional y su contador. */
export default function SeccionTexto({ id, titulo, ayuda, placeholder, value, maximo, error, onChange }) {
  return (
    <div className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6">
      <div className="flex items-center justify-between mb-1.5">
        <label htmlFor={id} className="text-base font-semibold text-neutralCustom-800">
          {titulo} <span className="text-sm font-normal text-neutralCustom-500">(opcional)</span>
        </label>
        <span className="text-xs text-neutralCustom-500">
          {value.length}/{maximo}
        </span>
      </div>
      <p className="text-xs text-neutralCustom-500 mb-3">{ayuda}</p>
      <textarea
        id={id}
        rows={3}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`field w-full resize-y ${error ? "border-fiscal-danger field-invalid" : ""}`}
        {...fieldA11y(id, error)}
      />
      {error && <FieldError fieldId={id}>{error}</FieldError>}
    </div>
  );
}
