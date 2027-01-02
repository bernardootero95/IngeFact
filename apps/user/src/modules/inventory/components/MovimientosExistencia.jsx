import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listMovimientosInventario } from "@ingefact/core-api";
import { Pagination, TableSkeleton } from "@ingefact/ui";
import { formatearCantidad } from "@ingefact/utils";
import { cantidadConSigno, fechaHora, pesos, textoCostos } from "../inventario";
import { ErrorDeCarga } from "./Avisos";

const TH = "px-6 py-3 font-semibold";

function Movimiento({ m }) {
  const documento = m.compra_id
    ? `/purchases/${m.compra_id}`
    : m.venta_id
      ? `/caja/ventas/${m.venta_id}`
      : m.nota_credito_id
        ? `/credit-notes/${m.nota_credito_id}`
        : m.factura_id && `/invoices/${m.factura_id}`;
  const detalle = [m.nota, m.usuario].filter(Boolean).join(" · ");
  return (
    <tr className="align-top">
      <td className="px-6 py-4 whitespace-nowrap">{fechaHora(m.fecha)}</td>
      <td className="px-6 py-4">
        <span className="font-medium text-neutralCustom-800">{m.descripcion}</span>
        {documento && (
          <>
            {" "}
            <Link to={documento} className="text-brand-600 hover:underline">{m.documento}</Link>
          </>
        )}
        {detalle && <span className="block text-xs text-neutralCustom-500 break-words">{detalle}</span>}
      </td>
      <td className={`px-6 py-4 text-right font-medium tabular-nums whitespace-nowrap ${m.cantidad > 0 ? "text-brand-600" : "text-neutralCustom-800"}`}>
        {cantidadConSigno(m.cantidad)}
      </td>
      <td className="px-6 py-4 text-right tabular-nums">{formatearCantidad(m.saldo)}</td>
      <td className="px-6 py-4 text-right tabular-nums">
        {pesos(m.costo_total)}
        {m.costos.length > 0 && <span className="block text-xs text-neutralCustom-500">{textoCostos(m.costos)}</span>}
        {m.provisional && <span className="block text-xs text-amber-700">Costo provisional</span>}
      </td>
    </tr>
  );
}

/** Historial de entradas y salidas, de lo más reciente a lo más antiguo. */
export default function MovimientosExistencia({ productoId }) {
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);

  const cargar = useCallback(() => {
    setError(null);
    listMovimientosInventario(productoId, pagina)
      .then(setDatos)
      .catch((err) => setError(err.message));
  }, [productoId, pagina]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  if (error) return <ErrorDeCarga onReintentar={cargar}>No se pudo cargar el historial: {error}</ErrorDeCarga>;
  if (!datos) return <TableSkeleton columns={5} label="Cargando historial..." />;
  if (datos.items.length === 0) return <p className="p-6 text-sm text-neutralCustom-500">Aún no hay movimientos.</p>;

  const desde = (pagina - 1) * datos.por_pagina;
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm text-neutralCustom-600">
          <thead className="bg-neutralCustom-50 text-neutralCustom-500 text-xs uppercase border-b border-neutralCustom-100">
            <tr>
              <th scope="col" className={TH}>Fecha</th>
              <th scope="col" className={TH}>Movimiento</th>
              <th scope="col" className={`${TH} text-right`}>Cantidad</th>
              <th scope="col" className={`${TH} text-right`}>Quedan</th>
              <th scope="col" className={`${TH} text-right`}>Costo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutralCustom-100">
            {datos.items.map((m) => (
              <Movimiento key={m.id} m={m} />
            ))}
          </tbody>
        </table>
      </div>
      <Pagination
        page={pagina}
        totalPages={Math.ceil(datos.total / datos.por_pagina)}
        total={datos.total}
        from={desde + 1}
        to={desde + datos.items.length}
        pageSize={datos.por_pagina}
        onPage={setPagina}
      />
    </>
  );
}
