import { useState } from "react";
import { Button, FieldError, IconButton, TrashIcon, fieldA11y } from "@ingefact/ui";
import { formatearCantidad } from "@ingefact/utils";
import { pesos } from "../../inventory/inventario";
import { cuentaLinea, erroresLinea, faltanExistencias, vendeBajoCosto } from "../carrito";
import CampoDescuento from "./CampoDescuento";
import PrecioLinea from "./PrecioLinea";

const BOTON_CANTIDAD =
  "h-[38px] w-9 shrink-0 border border-neutralCustom-200 rounded-brand-md bg-white text-lg leading-none text-neutralCustom-700 hover:bg-neutralCustom-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400";

function Cantidad({ linea, error, onCambiar }) {
  const id = `cantidad-${linea.clave}`;
  const numero = Number(linea.cantidad) || 0;
  const sumar = (cuanto) => onCambiar({ cantidad: String(Number((numero + cuanto).toFixed(3))) });
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={BOTON_CANTIDAD} aria-label={`Quitar uno de ${linea.nombre}`} disabled={numero <= 1} onClick={() => sumar(-1)}>−</button>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min="0"
        step="any"
        aria-label={`Cantidad de ${linea.nombre}`}
        value={linea.cantidad}
        onFocus={(e) => e.target.select()}
        onChange={(e) => onCambiar({ cantidad: e.target.value })}
        className={`field w-16 px-1 text-center tabular-nums ${error ? "field-invalid" : ""}`}
        {...fieldA11y(id, error)}
      />
      <button type="button" className={BOTON_CANTIDAD} aria-label={`Agregar uno de ${linea.nombre}`} onClick={() => sumar(1)}>+</button>
    </div>
  );
}

export default function LineaCarrito({ linea, lineas, onCambiar, onQuitar, onProductoActualizado }) {
  const errores = erroresLinea(linea);
  const [abierta, setAbierta] = useState(Boolean(errores.precio));
  const { bruto, descuento, total } = cuentaLinea(linea);
  const faltan = faltanExistencias(linea, lineas);
  const editando = abierta || Boolean(errores.precio || errores.descuento);

  return (
    <li data-linea={linea.clave} className="p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-neutralCustom-800 break-words">{linea.nombre}</p>
          <p className="text-xs text-neutralCustom-500 tabular-nums">
            {errores.precio ? "Sin precio" : `${pesos(Number(linea.precio))} c/u`}
            {descuento > 0 && ` · descuento ${pesos(descuento)}`}
          </p>
        </div>
        <IconButton title={`Quitar ${linea.nombre}`} variant="danger" onClick={onQuitar}><TrashIcon className="h-4 w-4" /></IconButton>
      </div>
      <div className="flex items-center justify-between gap-2">
        <Cantidad linea={linea} error={errores.cantidad} onCambiar={onCambiar} />
        <div className="text-right">
          <p className="text-sm font-semibold text-neutralCustom-800 tabular-nums">{pesos(Math.max(total, 0))}</p>
          <Button variant="link" className="text-xs min-h-6" aria-expanded={editando} onClick={() => setAbierta(!editando)}>
            {editando ? "Ocultar" : "Precio y descuento"}
          </Button>
        </div>
      </div>
      <FieldError fieldId={`cantidad-${linea.clave}`}>{errores.cantidad}</FieldError>
      {editando && (
        <div className="grid grid-cols-2 gap-3 p-3 bg-neutralCustom-50 rounded-brand-md">
          <PrecioLinea linea={linea} onCambiar={onCambiar} onProductoActualizado={onProductoActualizado} />
          <CampoDescuento id={`descuento-${linea.clave}`} label="Descuento" descuento={linea.descuento}
            error={bruto > 0 ? errores.descuento : ""} onCambiar={(d) => onCambiar({ descuento: d })} />
        </div>
      )}
      {vendeBajoCosto(linea) && (
        <p className="text-xs text-amber-700">Queda por debajo de lo que te costó: {pesos(linea.costo)} cada uno con IVA.</p>
      )}
      {faltan && (
        <p className="text-xs text-amber-700">
          {linea.existencia > 0 ? `Solo hay ${formatearCantidad(linea.existencia)} en existencia.` : "No hay existencias."}
        </p>
      )}
    </li>
  );
}
