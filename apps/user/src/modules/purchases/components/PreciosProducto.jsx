import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getPreciosProducto } from "@ingefact/core-api";
import { Button, TableSkeleton } from "@ingefact/ui";
import { formatearCantidad } from "@ingefact/utils";
import { ErrorDeCarga } from "../../inventory/components/Avisos";
import { pesos } from "../../inventory/inventario";
import { dia } from "../compras";

const TH = "px-6 py-3 font-semibold";
const VISIBLES = 5;

function Tabla({ titulo, columnas, children }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm text-neutralCustom-600">
        <caption className="px-6 pb-2 text-left text-sm font-medium text-neutralCustom-800">{titulo}</caption>
        <thead className="bg-neutralCustom-50 text-neutralCustom-500 text-xs uppercase border-y border-neutralCustom-100">
          <tr>
            {columnas.map(([texto, derecha]) => (
              <th key={texto} scope="col" className={`${TH} ${derecha ? "text-right" : ""}`}>{texto}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutralCustom-100">{children}</tbody>
      </table>
    </div>
  );
}

/** A cómo lo vende cada proveedor y cómo ha cambiado el precio. */
export default function PreciosProducto({ productoId }) {
  const [precios, setPrecios] = useState(null);
  const [error, setError] = useState(null);
  const [todas, setTodas] = useState(false);

  const cargar = useCallback(() => {
    setError(null);
    getPreciosProducto(productoId)
      .then(setPrecios)
      .catch((err) => setError(err.message));
  }, [productoId]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  if (error) return <ErrorDeCarga onReintentar={cargar}>No se pudieron cargar los precios: {error}</ErrorDeCarga>;
  if (!precios) return <TableSkeleton columns={4} label="Cargando precios..." />;
  if (precios.compras.length === 0) {
    return <p className="px-6 pb-6 text-sm text-neutralCustom-500">Aún no has registrado compras de este producto.</p>;
  }
  const compras = todas ? precios.compras : precios.compras.slice(0, VISIBLES);
  return (
    <div className="space-y-6 pb-4">
      <Tabla titulo="Por proveedor" columnas={[["Proveedor"], ["Último precio", true], ["Menor precio", true], ["Compras", true]]}>
        {precios.proveedores.map((p) => (
          <tr key={p.proveedor_nit}>
            <td className="px-6 py-3">
              <span className="font-medium text-neutralCustom-800">{p.proveedor_nombre}</span>
              <span className="block text-xs text-neutralCustom-500">Última: {dia(p.ultima_fecha)}</span>
            </td>
            <td className="px-6 py-3 text-right tabular-nums">{pesos(p.ultimo_precio)}</td>
            <td className="px-6 py-3 text-right tabular-nums">{pesos(p.menor_precio)}</td>
            <td className="px-6 py-3 text-right tabular-nums">{p.compras}</td>
          </tr>
        ))}
      </Tabla>
      <Tabla titulo="Últimas compras" columnas={[["Fecha"], ["Factura"], ["Cantidad", true], ["Precio sin IVA", true]]}>
        {compras.map((c, i) => (
          <tr key={`${c.compra_id}-${i}`}>
            <td className="px-6 py-3 whitespace-nowrap">{dia(c.fecha)}</td>
            <td className="px-6 py-3">
              <Link to={`/purchases/${c.compra_id}`} className="text-brand-600 hover:underline">{c.numero ?? "Sin número"}</Link>
              <span className="block text-xs text-neutralCustom-500">{c.proveedor_nombre}</span>
            </td>
            <td className="px-6 py-3 text-right tabular-nums">{formatearCantidad(c.unidades)}</td>
            <td className="px-6 py-3 text-right tabular-nums">{pesos(c.precio_unitario)}</td>
          </tr>
        ))}
      </Tabla>
      {!todas && precios.compras.length > VISIBLES && (
        <div className="px-6">
          <Button size="sm" onClick={() => setTodas(true)}>Ver las {precios.compras.length}</Button>
        </div>
      )}
    </div>
  );
}
