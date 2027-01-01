import { Button, FieldError, SearchableSelect } from "@ingefact/ui";
import { formatearCantidad } from "@ingefact/utils";
import CampoNumero from "../../inventory/components/CampoNumero";
import { pesos } from "../../inventory/inventario";
import { comparar } from "../compras";
import ComparacionPrecio from "./ComparacionPrecio";

/** Lo que dice la factura y a qué producto propio corresponde. */
export default function LineaElectronica({
  linea, valor, errores, opciones, anterior, ivaEnCosto, onCambiar, onCrearProducto,
}) {
  const id = (campo) => `linea-${linea.id}-${campo}`;
  const unidades = linea.cantidad * (Number(valor.porEmpaque) || 0);
  // El servidor reparte los descuentos de toda la factura: aquí solo se vuelve a dividir.
  const porUnidad = (v) => (unidades > 0 ? (v * linea.unidades) / unidades : 0);
  const precioUnitario = porUnidad(linea.precio_unitario);
  const costoUnitario = porUnidad(linea.costo_unitario);

  return (
    <li className="p-4 md:p-6 grid gap-4 xl:grid-cols-2">
      <div className="min-w-0">
        <p className="text-sm font-medium text-neutralCustom-800 break-words">{linea.descripcion}</p>
        <p className="text-xs text-neutralCustom-500">
          {[linea.codigo_proveedor && `Código ${linea.codigo_proveedor}`, linea.codigo_barras].filter(Boolean).join(" · ")}
        </p>
        <p className="mt-1 text-sm tabular-nums text-neutralCustom-600">
          {formatearCantidad(linea.cantidad)} × {pesos(linea.costo)} = {pesos(linea.subtotal)}
          {linea.iva > 0 && ` + ${pesos(linea.iva)} de IVA`}
          {linea.otros_impuestos > 0 && ` + ${pesos(linea.otros_impuestos)} de otros impuestos`}
        </p>
      </div>
      <div className="space-y-3">
        {!valor.sinInventario && (
          <>
            <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
              <div>
                <div className="flex items-baseline justify-between gap-3 mb-1">
                  <label htmlFor={id("producto")} className="whitespace-nowrap text-sm font-medium text-neutralCustom-600">
                    Tu producto <span className="text-fiscal-danger" aria-hidden="true">*</span>
                  </label>
                  <Button variant="link" className="text-xs" onClick={onCrearProducto}>
                    Crear producto
                  </Button>
                </div>
                <SearchableSelect
                  id={id("producto")}
                  options={opciones}
                  value={valor.producto_id}
                  onChange={(producto_id) => onCambiar({ producto_id })}
                  placeholder="Busca por nombre, código o barras..."
                  formatOption={(o) => o.value}
                  error={errores.producto_id}
                />
                <FieldError fieldId={id("producto")}>{errores.producto_id}</FieldError>
              </div>
              <CampoNumero id={id("empaque")} label="Unidades por caja" obligatorio value={valor.porEmpaque}
                onChange={(porEmpaque) => onCambiar({ porEmpaque })} error={errores.porEmpaque} ayuda="1 si viene suelto." />
            </div>
            {valor.producto_id && unidades > 0 && (
              <div>
                <p className="text-sm text-neutralCustom-800">
                  Entran <strong className="tabular-nums">{formatearCantidad(unidades)}</strong> a{" "}
                  <strong className="tabular-nums">{pesos(costoUnitario)}</strong> cada una
                  {linea.iva > 0 && (ivaEnCosto ? " con IVA" : " sin IVA")}
                </p>
                <ComparacionPrecio comparacion={comparar(anterior, { precioUnitario, costoUnitario })} />
              </div>
            )}
          </>
        )}
        <label className="flex items-center gap-2 text-sm text-neutralCustom-600">
          <input type="checkbox" checked={valor.sinInventario} onChange={(e) => onCambiar({ sinInventario: e.target.checked })}
            className="h-4 w-4 accent-brand-600" />
          No es mercancía (flete, servicio, gasto)
        </label>
      </div>
    </li>
  );
}
