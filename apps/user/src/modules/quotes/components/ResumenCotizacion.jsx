import { Button } from "@ingefact/ui";
import { calcularTotales } from "../../invoices/pages/InvoiceFormPage.validation";
import { formatCOP } from "../cotizaciones";

/** Totales y botones del formulario. `guardando`: null | "borrador" | "emitir". */
export default function ResumenCotizacion({ lineas, error, guardando, onCancelar, onGuardar, onEmitir }) {
  const totales = calcularTotales(lineas);
  const ocupado = Boolean(guardando);
  return (
    <div className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6">
      {error && (
        <div role="alert" className="mb-4 p-3 bg-red-50 border border-fiscal-danger text-fiscal-danger text-sm rounded-brand-md">
          {error}
        </div>
      )}
      <dl className="ml-auto mb-6 w-56 space-y-1 text-sm">
        <div className="flex justify-between text-neutralCustom-600">
          <dt>Subtotal</dt>
          <dd>{formatCOP(totales.subtotal)}</dd>
        </div>
        <div className="flex justify-between text-neutralCustom-600">
          <dt>Total impuestos</dt>
          <dd>{formatCOP(totales.totalImpuestos)}</dd>
        </div>
        <div className="flex justify-between font-bold text-neutralCustom-800 text-base border-t border-neutralCustom-100 pt-1">
          <dt>Total</dt>
          <dd>{formatCOP(totales.total)}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-3 justify-end">
        <Button variant="ghost" onClick={onCancelar} disabled={ocupado}>
          Cancelar
        </Button>
        <Button onClick={onGuardar} disabled={ocupado} loading={guardando === "borrador"}>
          Guardar borrador
        </Button>
        <Button variant="primary" onClick={onEmitir} disabled={ocupado} loading={guardando === "emitir"}>
          Guardar y emitir
        </Button>
      </div>
      <p className="mt-3 text-right text-xs text-neutralCustom-500">
        Al emitirla recibe su número y ya no se puede editar.
      </p>
    </div>
  );
}
