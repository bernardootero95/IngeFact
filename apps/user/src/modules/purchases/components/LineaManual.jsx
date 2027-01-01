import { Button, FieldError, IconButton, SearchableSelect, TrashIcon, fieldA11y } from "@ingefact/ui";
import { formatearCantidad } from "@ingefact/utils";
import CampoNumero from "../../inventory/components/CampoNumero";
import { pesos } from "../../inventory/inventario";
import { TARIFAS_IVA, calcularLinea, comparar } from "../compras";
import ComparacionPrecio from "./ComparacionPrecio";

/** Un producto de la compra: cuánto se compró, a cómo y qué tal está el precio. */
export default function LineaManual({
  indice, linea, errores, opciones, cuentas, anterior, puedeQuitar, onCambiar, onProducto, onQuitar, onCrearProducto,
}) {
  const campo = (nombre) => `linea-${linea.clave}-${nombre}`;
  const porCaja = Number(linea.porEmpaque) > 0 && Number(linea.porEmpaque) !== 1;
  const resultado = calcularLinea(linea, cuentas);
  const tarifas = TARIFAS_IVA.includes(linea.tarifa) ? TARIFAS_IVA : [...TARIFAS_IVA, linea.tarifa];

  return (
    <li className="p-4 md:p-6 space-y-4">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-3 mb-1">
            <label htmlFor={campo("producto")} className="text-sm font-medium text-neutralCustom-600">
              Producto {indice + 1} <span className="text-fiscal-danger" aria-hidden="true">*</span>
            </label>
            <Button variant="link" className="text-xs" onClick={onCrearProducto}>
              Crear producto
            </Button>
          </div>
          <SearchableSelect
            id={campo("producto")}
            options={opciones}
            value={linea.producto_id}
            onChange={onProducto}
            placeholder="Busca por nombre, código o barras..."
            formatOption={(o) => o.value}
            error={errores.producto_id}
          />
          <FieldError fieldId={campo("producto")}>{errores.producto_id}</FieldError>
        </div>
        {puedeQuitar && (
          <div className="pt-6">
            <IconButton title={`Quitar producto ${indice + 1}`} variant="danger" onClick={onQuitar}>
              <TrashIcon />
            </IconButton>
          </div>
        )}
      </div>
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <CampoNumero id={campo("cantidad")} label={porCaja ? "Cajas o paquetes" : "Cantidad"} obligatorio
          value={linea.cantidad} onChange={(v) => onCambiar({ cantidad: v })} error={errores.cantidad} />
        <CampoNumero id={campo("empaque")} label="Unidades por caja" obligatorio value={linea.porEmpaque}
          onChange={(v) => onCambiar({ porEmpaque: v })} error={errores.porEmpaque} ayuda="1 si compras por unidad." />
        <CampoNumero id={campo("costo")} label={porCaja ? "Costo de cada caja" : "Costo por unidad"} obligatorio prefijo="$"
          value={linea.costo} onChange={(v) => onCambiar({ costo: v })} error={errores.costo}
          ayuda={cuentas.conIva ? "Con IVA." : "Sin IVA."} />
        <div>
          <label htmlFor={campo("iva")} className="block text-sm font-medium text-neutralCustom-600 mb-1">IVA</label>
          <select id={campo("iva")} value={linea.tarifa} onChange={(e) => onCambiar({ tarifa: e.target.value })}
            className="field w-full" {...fieldA11y(campo("iva"), "")}>
            {tarifas.map((t) => (
              <option key={t} value={t}>{t} %</option>
            ))}
          </select>
        </div>
      </div>
      {resultado.unidades > 0 && linea.costo !== "" && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <div>
            <p className="text-sm text-neutralCustom-800">
              Entran <strong className="tabular-nums">{formatearCantidad(resultado.unidades)}</strong> a{" "}
              <strong className="tabular-nums">{pesos(resultado.costoUnitario)}</strong> cada una
              {resultado.iva > 0 && (cuentas.ivaEnCosto ? " con IVA" : " sin IVA")}
            </p>
            <ComparacionPrecio comparacion={comparar(anterior, resultado)} />
          </div>
          <p className="text-sm tabular-nums text-neutralCustom-600">{pesos(resultado.subtotal + resultado.iva)}</p>
        </div>
      )}
    </li>
  );
}
