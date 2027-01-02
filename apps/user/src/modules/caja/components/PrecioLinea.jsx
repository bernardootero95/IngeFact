import { useState } from "react";
import { actualizarPrecioCaja } from "@ingefact/core-api";
import { Button, FieldError, fieldA11y } from "@ingefact/ui";
import { pesos } from "../../inventory/inventario";
import { erroresLinea } from "../carrito";

/** El precio cambiado vale para esta venta; con un botón queda también en el producto. */
export default function PrecioLinea({ linea, onCambiar, onProductoActualizado }) {
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const id = `precio-${linea.clave}`;
  const { precio: error } = erroresLinea(linea);
  const cambiado = !error && Number(linea.precio) !== linea.catalogo;

  const actualizar = async () => {
    setGuardando(true);
    setAviso(null);
    try {
      onProductoActualizado(await actualizarPrecioCaja(linea.producto_id, Number(linea.precio)));
      setAviso({ tipo: "ok", texto: "El producto quedó con este precio." });
    } catch (err) {
      setAviso({ tipo: "error", texto: err.message });
    }
    setGuardando(false);
  };

  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-neutralCustom-600 mb-1">Precio con IVA</label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min="0"
        step="any"
        value={linea.precio}
        onChange={(e) => { onCambiar({ precio: e.target.value }); setAviso(null); }}
        className={`field w-full text-right tabular-nums ${error ? "field-invalid" : ""}`}
        {...fieldA11y(id, error)}
      />
      <FieldError fieldId={id}>{error}</FieldError>
      {cambiado && (
        <div className="mt-1 text-xs text-neutralCustom-600">
          <p>Solo en esta venta. El producto vale {pesos(linea.catalogo)}.</p>
          <Button variant="link" className="min-h-6" loading={guardando} onClick={actualizar}>Actualizar el producto</Button>
        </div>
      )}
      {aviso && (
        <p role={aviso.tipo === "error" ? "alert" : "status"} className={`mt-1 text-xs ${aviso.tipo === "error" ? "text-fiscal-danger" : "text-brand-700"}`}>
          {aviso.texto}
        </p>
      )}
    </div>
  );
}
