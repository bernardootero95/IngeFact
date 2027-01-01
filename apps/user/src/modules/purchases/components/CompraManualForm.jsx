import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { actualizarCompra, crearCompra } from "@ingefact/core-api";
import { Button, FieldError, PlusIcon, SearchableSelect, fieldA11y } from "@ingefact/ui";
import { fechaHoyColombia } from "@ingefact/utils";
import { useCurrentEmpresa } from "../../../context/useCurrentEmpresa";
import {
  LINEA_VACIA, errorFecha, erroresLinea, hayErrores, ivaEsCosto, opcionesDeProducto, tarifaDe, totalizar,
} from "../compras";
import AccionesCompra from "./AccionesCompra";
import LineaManual from "./LineaManual";
import TotalesCompra from "./TotalesCompra";
import { useBorradorTemporal } from "./useBorradorTemporal";
import { useGuardarCompra } from "./useGuardarCompra";
import { usePreciosAnteriores } from "./usePreciosAnteriores";

const TARJETA = "bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm";
const nuevaLinea = (datos) => ({ clave: crypto.randomUUID(), ...LINEA_VACIA, ...datos });

function valoresDe(compra) {
  if (!compra) {
    return { proveedor_id: "", numero: "", fecha: fechaHoyColombia(), conIva: false, notas: "", lineas: [nuevaLinea()] };
  }
  return {
    proveedor_id: compra.proveedor_id ?? "",
    numero: compra.numero ?? "",
    fecha: compra.fecha,
    conIva: compra.costos_con_iva,
    notas: compra.notas ?? "",
    lineas: compra.lineas.map((l) =>
      nuevaLinea({
        producto_id: l.producto?.id ?? "",
        cantidad: String(l.cantidad),
        porEmpaque: String(l.unidades_por_empaque),
        costo: String(l.costo),
        tarifa: String(l.tarifa_iva),
      }),
    ),
  };
}

/** Lo que se habia escrito, con el producto o proveedor que se acaba de crear. */
function recuperar({ destino, ...valores }, { newProductoId, newProveedorId } = {}, productos) {
  if (newProveedorId) return { ...valores, proveedor_id: newProveedorId };
  if (!newProductoId) return valores;
  const tarifa = tarifaDe(productos.find((p) => p.id === newProductoId));
  return {
    ...valores,
    lineas: valores.lineas.map((l) => (l.clave === destino ? { ...l, producto_id: newProductoId, tarifa } : l)),
  };
}

const aPayload = (v) => ({
  proveedor_id: v.proveedor_id,
  numero: v.numero.trim() || null,
  fecha: v.fecha,
  costos_con_iva: v.conIva,
  notas: v.notas.trim() || null,
  lineas: v.lineas.map((l) => ({
    producto_id: l.producto_id,
    cantidad: Number(l.cantidad),
    unidades_por_empaque: Number(l.porEmpaque),
    costo: Number(l.costo),
    tarifa_iva: Number(l.tarifa),
  })),
});

/** Registrar o corregir una compra escrita a mano. */
export default function CompraManualForm({ compra, productos, proveedores }) {
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const { empresa } = useCurrentEmpresa();
  const [recuperado, guardarTemporal] = useBorradorTemporal(pathname);
  const [valores, setValores] = useState(() => (recuperado ? recuperar(recuperado, state ?? {}, productos) : valoresDe(compra)));
  const [tocados, setTocados] = useState({});
  const [revisado, setRevisado] = useState(false);
  const { lineas } = valores;
  const precios = usePreciosAnteriores(lineas.map((l) => l.producto_id), valores.fecha);
  const cuentas = { conIva: valores.conIva, ivaEnCosto: ivaEsCosto(empresa) };
  const { subtotal, iva, total } = totalizar(lineas, cuentas);
  const opciones = opcionesDeProducto(productos);

  const errores = {
    proveedor_id: valores.proveedor_id ? "" : "Elige el proveedor.",
    fecha: errorFecha(valores.fecha),
  };
  const erroresDeLineas = lineas.map(erroresLinea);
  const valido = !hayErrores(errores) && !erroresDeLineas.some(hayErrores);
  // Un error se ve apenas se toca el campo; los que faltan, al intentar guardar.
  const visibles = (clave, todos) =>
    Object.fromEntries(Object.entries(todos).map(([c, e]) => [c, revisado || tocados[`${clave}.${c}`] ? e : ""]));
  const vista = visibles("compra", errores);

  const tocar = (clave, cambios) =>
    setTocados((t) => ({ ...t, ...Object.fromEntries(Object.keys(cambios).map((c) => [`${clave}.${c}`, true])) }));
  const cambiar = (cambios) => {
    setValores((v) => ({ ...v, ...cambios }));
    tocar("compra", cambios);
  };
  const cambiarLinea = (clave, cambios) => {
    setValores((v) => ({ ...v, lineas: v.lineas.map((l) => (l.clave === clave ? { ...l, ...cambios } : l)) }));
    tocar(clave, cambios);
  };
  const validar = () => {
    setRevisado(true);
    return valido;
  };
  const crearAparte = (ruta, destino) => {
    guardarTemporal({ ...valores, destino });
    navigate(ruta, { state: { returnTo: pathname } });
  };

  const { accion, error, ejecutar } = useGuardarCompra({
    idInicial: compra?.id,
    guardar: (id) => (id ? actualizarCompra(id, aPayload(valores)) : crearCompra(aPayload(valores))),
  });

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <section aria-labelledby="datos" className={`${TARJETA} p-4 md:p-6`}>
        <h3 id="datos" className="mb-4 text-base font-semibold text-neutralCustom-800">Factura del proveedor</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <div className="flex items-baseline justify-between gap-3 mb-1">
              <label htmlFor="proveedor" className="text-sm font-medium text-neutralCustom-600">
                Proveedor <span className="text-fiscal-danger" aria-hidden="true">*</span>
              </label>
              <Button variant="link" className="text-xs" onClick={() => crearAparte("/suppliers/new")}>
                Crear proveedor
              </Button>
            </div>
            <SearchableSelect
              id="proveedor"
              options={proveedores.map((p) => ({ code: p.id, value: `${p.nombre} · ${p.numero_identificacion}` }))}
              value={valores.proveedor_id}
              onChange={(proveedor_id) => cambiar({ proveedor_id })}
              placeholder="Busca por nombre o NIT..."
              formatOption={(o) => o.value}
              error={vista.proveedor_id}
            />
            <FieldError fieldId="proveedor">{vista.proveedor_id}</FieldError>
          </div>
          <div>
            <label htmlFor="numero" className="block text-sm font-medium text-neutralCustom-600 mb-1">
              Número <span className="font-normal text-neutralCustom-500">(opcional)</span>
            </label>
            <input id="numero" value={valores.numero} maxLength={50} onChange={(e) => cambiar({ numero: e.target.value })}
              className="field w-full" />
          </div>
          <div>
            <label htmlFor="fecha" className="block text-sm font-medium text-neutralCustom-600 mb-1">
              Fecha <span className="text-fiscal-danger" aria-hidden="true">*</span>
            </label>
            <input id="fecha" type="date" value={valores.fecha} max={fechaHoyColombia()}
              onChange={(e) => cambiar({ fecha: e.target.value })}
              className={`field w-full ${vista.fecha ? "border-fiscal-danger field-invalid" : ""}`}
              {...fieldA11y("fecha", vista.fecha)} />
            <FieldError fieldId="fecha">{vista.fecha}</FieldError>
          </div>
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm text-neutralCustom-600">
          <input type="checkbox" checked={valores.conIva} onChange={(e) => cambiar({ conIva: e.target.checked })}
            className="h-4 w-4 accent-brand-600" />
          Los costos que voy a escribir ya traen el IVA
        </label>
      </section>

      <section aria-labelledby="productos" className={TARJETA}>
        <h3 id="productos" className="px-4 md:px-6 pt-4 md:pt-6 text-base font-semibold text-neutralCustom-800">Productos</h3>
        <ul className="divide-y divide-neutralCustom-100">
          {lineas.map((linea, i) => (
            <LineaManual
              key={linea.clave}
              indice={i}
              linea={linea}
              errores={visibles(linea.clave, erroresDeLineas[i])}
              opciones={opciones}
              cuentas={cuentas}
              anterior={precios[linea.producto_id]}
              puedeQuitar={lineas.length > 1}
              onCambiar={(cambios) => cambiarLinea(linea.clave, cambios)}
              onProducto={(producto_id) =>
                cambiarLinea(linea.clave, { producto_id, tarifa: tarifaDe(productos.find((p) => p.id === producto_id)) })
              }
              onQuitar={() => setValores((v) => ({ ...v, lineas: v.lineas.filter((l) => l.clave !== linea.clave) }))}
              onCrearProducto={() => crearAparte("/products/new", linea.clave)}
            />
          ))}
        </ul>
        <div className="p-4 md:p-6 border-t border-neutralCustom-100 flex flex-col sm:flex-row gap-4 items-start">
          <Button icon={PlusIcon} onClick={() => setValores((v) => ({ ...v, lineas: [...v.lineas, nuevaLinea()] }))}>
            Agregar producto
          </Button>
          <TotalesCompra filas={[["Subtotal", subtotal], ["IVA", iva]]} total={total} />
        </div>
      </section>

      <section className={`${TARJETA} p-4 md:p-6`}>
        <label htmlFor="notas" className="block text-sm font-medium text-neutralCustom-600 mb-1">
          Notas <span className="font-normal text-neutralCustom-500">(opcional)</span>
        </label>
        <textarea id="notas" rows={2} maxLength={500} value={valores.notas} onChange={(e) => cambiar({ notas: e.target.value })}
          className="field w-full h-auto" />
      </section>

      <AccionesCompra
        accion={accion}
        error={error}
        aviso={revisado && !valido ? "Revisa los campos marcados." : null}
        validar={validar}
        onGuardar={() => validar() && ejecutar("guardar")}
        onConfirmar={() => ejecutar("confirmar")}
        onCancelar={() => navigate("/purchases")}
      />
    </div>
  );
}
