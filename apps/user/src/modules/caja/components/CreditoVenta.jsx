import { FieldError, fieldA11y } from "@ingefact/ui";
import { fechaHoyColombia } from "@ingefact/utils";
import { sumarDias } from "../../credits/creditos";
import { pesos } from "../../inventory/inventario";
import { dia } from "../../purchases/compras";

/** Vender a crédito: con control, lo autorizado al cliente; sin control, solo hasta cuándo paga. */
export default function CreditoVenta({ activo, onActivo, controlCredito, credito, errorCredito, motivo, debe, vencimiento, onVencimiento, errorFecha }) {
  return (
    <div className="border border-neutralCustom-200 rounded-brand-md p-3 space-y-2">
      <label className="flex items-center gap-3 min-h-6 text-sm font-medium text-neutralCustom-800 cursor-pointer">
        <input type="checkbox" checked={activo} onChange={(e) => onActivo(e.target.checked)} className="h-5 w-5 accent-brand-600" />
        Venta a crédito
      </label>
      {activo && motivo && <p role="alert" className="text-sm text-fiscal-danger">{motivo}</p>}
      {activo && errorCredito && <p role="alert" className="text-sm text-fiscal-danger">No se pudo consultar el crédito: {errorCredito}</p>}
      {activo && !motivo && controlCredito && credito && (
        <p className="text-sm text-neutralCustom-600">
          Queda debiendo {pesos(debe)} hasta el {dia(sumarDias(fechaHoyColombia(), credito.plazo_dias))}. Le quedan {pesos(credito.disponible)} de {pesos(credito.cupo)}.
        </p>
      )}
      {activo && !motivo && !controlCredito && (
        <div>
          <label htmlFor="vencimiento" className="block text-sm text-neutralCustom-600 mb-1">Paga a más tardar el</label>
          <input id="vencimiento" type="date" min={fechaHoyColombia()} value={vencimiento} onChange={(e) => onVencimiento(e.target.value)}
            className={`field ${errorFecha ? "field-invalid" : ""}`} {...fieldA11y("vencimiento", errorFecha)} />
          <FieldError fieldId="vencimiento">{errorFecha}</FieldError>
        </div>
      )}
    </div>
  );
}
