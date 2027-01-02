import { FieldError, fieldA11y } from "@ingefact/ui";

/** Un descuento en pesos o en porcentaje. */
export default function CampoDescuento({ id, label, descuento, error, onCambiar }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-neutralCustom-600 mb-1">{label}</label>
      <div className="flex gap-1">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          placeholder="0"
          value={descuento.valor}
          onChange={(e) => onCambiar({ ...descuento, valor: e.target.value })}
          className={`field w-full min-w-0 text-right tabular-nums ${error ? "field-invalid" : ""}`}
          {...fieldA11y(id, error)}
        />
        <select
          aria-label={`${label}: en pesos o porcentaje`}
          value={descuento.tipo}
          onChange={(e) => onCambiar({ ...descuento, tipo: e.target.value })}
          className="field px-2"
        >
          <option value="$">$</option>
          <option value="%">%</option>
        </select>
      </div>
      <FieldError fieldId={id}>{error}</FieldError>
    </div>
  );
}
