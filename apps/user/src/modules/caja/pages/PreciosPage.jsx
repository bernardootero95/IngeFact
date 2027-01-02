import { useCallback } from "react";
import { Link } from "react-router-dom";
import { listCambiosPrecio } from "@ingefact/core-api";
import { fechaHora, pesos } from "../../inventory/inventario";
import ListaPaginada from "../components/ListaPaginada";
import Seccion from "../components/Seccion";

const COLUMNAS = [
  { titulo: "Fecha" }, { titulo: "Producto" }, { titulo: "Dónde" }, { titulo: "Antes", derecha: true }, { titulo: "Después", derecha: true }, { titulo: "Quién" },
];

/** Los precios que se cambiaron vendiendo. */
export default function PreciosPage() {
  const pedir = useCallback((pagina) => listCambiosPrecio(pagina), []);
  return (
    <Seccion titulo="Cambios de precio" subtitulo="Los precios que se cambiaron desde la caja, con IVA.">
      <ListaPaginada pedir={pedir} columnas={COLUMNAS} vacio="Nadie ha cambiado precios desde la caja.">
        {(c) => (
          <tr key={c.id}>
            <td className="px-4 py-3 whitespace-nowrap">{fechaHora(c.creado)}</td>
            <td className="px-4 py-3 font-medium text-neutralCustom-800">{c.producto}</td>
            <td className="px-4 py-3">
              {c.alcance === "producto" ? "En el producto" : (
                <>Solo en la venta <Link to={`/caja/ventas?buscar=${encodeURIComponent(c.venta)}`} className="text-brand-600 hover:underline">{c.venta}</Link></>
              )}
            </td>
            <td className="px-4 py-3 text-right tabular-nums">{pesos(c.anterior)}</td>
            <td className="px-4 py-3 text-right tabular-nums font-medium text-neutralCustom-800">{pesos(c.nuevo)}</td>
            <td className="px-4 py-3">{c.usuario ?? "—"}</td>
          </tr>
        )}
      </ListaPaginada>
    </Seccion>
  );
}
