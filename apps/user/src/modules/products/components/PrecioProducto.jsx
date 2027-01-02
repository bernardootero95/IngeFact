import { FieldError, fieldA11y } from "@ingefact/ui";
import { pesos } from "../../inventory/inventario";

/** El precio, escrito como lo paga el cliente o antes de impuestos. */
export default function PrecioProducto({ precio, incluyeIva, impuesto, error, onPrecioChange, onIncluyeIvaChange }) {
  return (
    <div>
      <label htmlFor="precio" className="block text-sm font-medium text-neutralCustom-600 mb-1">
        {impuesto && !incluyeIva ? "Precio sin impuesto" : "Precio de venta"}{" "}
        <span className="text-fiscal-danger" aria-hidden="true">*</span><span className="sr-only"> (obligatorio)</span>
      </label>
      <input
        type="number"
        step="0.01"
        min="0"
        id="precio"
        name="precio"
        value={precio}
        onChange={onPrecioChange}
        className={`field w-full ${error ? "border-fiscal-danger field-invalid" : ""}`}
        placeholder="0.00"
        {...fieldA11y("precio", error)}
      />
      <FieldError fieldId="precio">{error}</FieldError>
      {impuesto && (
        <label className="mt-2 flex items-center gap-2 text-sm text-neutralCustom-600">
          <input
            type="checkbox"
            checked={incluyeIva}
            onChange={(e) => onIncluyeIvaChange(e.target.checked)}
            className="h-4 w-4 accent-brand-600"
          />
          Este precio ya incluye el impuesto
        </label>
      )}
    </div>
  );
}

export function DesglosePrecio({ resumen, impuesto }) {
  return (
    <p role="status" className="rounded-brand-md bg-neutralCustom-50 p-3 text-sm text-neutralCustom-600">
      El cliente paga{" "}
      <strong className="font-semibold tabular-nums text-neutralCustom-800">{pesos(resumen.total)}</strong>
      {resumen.impuesto > 0 && `: ${pesos(resumen.base)} más ${pesos(resumen.impuesto)} de ${impuesto.label}`}
    </p>
  );
}
