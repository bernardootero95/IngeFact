import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { asignarProductosCompra } from "@ingefact/core-api";
import { dia, erroresAsignacion, hayErrores, numeroDe, opcionesDeProducto } from "../compras";
import AccionesCompra from "./AccionesCompra";
import LineaElectronica from "./LineaElectronica";
import TotalesFactura from "./TotalesFactura";
import { useBorradorTemporal } from "./useBorradorTemporal";
import { useGuardarCompra } from "./useGuardarCompra";
import { usePreciosAnteriores } from "./usePreciosAnteriores";

const TARJETA = "bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm";

const asignacionDe = (linea) => ({
  producto_id: linea.producto?.id ?? "",
  porEmpaque: String(linea.unidades_por_empaque),
  sinInventario: linea.sin_inventario,
});

function valoresIniciales(compra, recuperado, newProductoId) {
  const valores = recuperado?.valores ?? Object.fromEntries(compra.lineas.map((l) => [l.id, asignacionDe(l)]));
  if (!recuperado || !newProductoId) return valores;
  return { ...valores, [recuperado.destino]: { ...valores[recuperado.destino], producto_id: newProductoId } };
}

/** Compra leída de la DIAN: solo falta decir qué producto propio es cada línea. */
export default function CompraElectronicaForm({ compra, productos }) {
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const [recuperado, guardarTemporal] = useBorradorTemporal(pathname);
  const [valores, setValores] = useState(() => valoresIniciales(compra, recuperado, state?.newProductoId));
  const [revisado, setRevisado] = useState(false);
  const precios = usePreciosAnteriores(Object.values(valores).map((v) => v.producto_id), compra.fecha);
  const opciones = opcionesDeProducto(productos);
  const errores = Object.fromEntries(compra.lineas.map((l) => [l.id, erroresAsignacion(valores[l.id])]));
  const faltan = Object.values(errores).filter(hayErrores).length;
  // Un borrador se puede dejar a medias; lo escrito mal, no.
  const malEscritas = Object.values(errores).some((e) => e.porEmpaque);

  const cambiar = (id, cambios) => setValores((v) => ({ ...v, [id]: { ...v[id], ...cambios } }));
  const validar = () => {
    setRevisado(true);
    return faltan === 0;
  };
  const crearProducto = (linea) => {
    guardarTemporal({ valores, destino: linea.id });
    navigate("/products/new", {
      state: { returnTo: pathname, prefill: { nombre: linea.descripcion, codigo_barras: linea.codigo_barras ?? "" } },
    });
  };

  const { accion, error, ejecutar } = useGuardarCompra({
    idInicial: compra.id,
    guardar: (id) =>
      asignarProductosCompra(id, {
        notas: compra.notas,
        lineas: compra.lineas.map((l) => ({
          id: l.id,
          producto_id: valores[l.id].sinInventario ? null : valores[l.id].producto_id || null,
          unidades_por_empaque: valores[l.id].sinInventario ? 1 : Number(valores[l.id].porEmpaque),
          sin_inventario: valores[l.id].sinInventario,
        })),
      }),
  });

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <section aria-label="Factura" className={`${TARJETA} p-4 md:p-6`}>
        <p className="text-base font-semibold text-neutralCustom-800">{compra.proveedor_nombre}</p>
        <p className="text-sm text-neutralCustom-500">
          NIT {compra.proveedor_nit} · {numeroDe(compra)} · {dia(compra.fecha)}
        </p>
      </section>
      <section aria-labelledby="productos" className={TARJETA}>
        <div className="p-4 md:p-6 border-b border-neutralCustom-100">
          <h3 id="productos" className="text-base font-semibold text-neutralCustom-800">¿Qué producto tuyo es cada uno?</h3>
          <p className="mt-1 text-sm text-neutralCustom-500">
            Lo eliges una vez: en la próxima factura de este proveedor ya estará puesto.
          </p>
        </div>
        <ul className="divide-y divide-neutralCustom-100">
          {compra.lineas.map((linea) => (
            <LineaElectronica
              key={linea.id}
              linea={linea}
              valor={valores[linea.id]}
              errores={{
                producto_id: revisado ? errores[linea.id].producto_id : "",
                porEmpaque: errores[linea.id].porEmpaque,
              }}
              opciones={opciones}
              anterior={precios[valores[linea.id].producto_id]}
              ivaEnCosto={compra.iva_en_costo}
              onCambiar={(cambios) => cambiar(linea.id, cambios)}
              onCrearProducto={() => crearProducto(linea)}
            />
          ))}
        </ul>
        <div className="p-4 md:p-6 border-t border-neutralCustom-100">
          <TotalesFactura compra={compra} />
        </div>
      </section>
      <AccionesCompra
        accion={accion}
        error={error}
        aviso={revisado && faltan > 0 ? `Falta completar ${faltan === 1 ? "1 línea" : `${faltan} líneas`}.` : null}
        validar={validar}
        onGuardar={() => !malEscritas && ejecutar("guardar")}
        onConfirmar={() => ejecutar("confirmar")}
        onCancelar={() => navigate("/purchases")}
      />
    </div>
  );
}
