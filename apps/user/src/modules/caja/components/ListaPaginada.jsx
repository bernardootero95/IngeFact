import { useCallback, useEffect, useRef, useState } from "react";
import { Pagination, TableSkeleton } from "@ingefact/ui";
import { ErrorDeCarga } from "../../inventory/components/Avisos";
import { TARJETA } from "../estilos";

/** Tabla que pide sus páginas al servidor. `pedir(pagina)` debe ser estable (useCallback). */
export default function ListaPaginada({ pedir, columnas, vacio, children }) {
  const [pagina, setPagina] = useState({ pedir, numero: 1 });
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const turno = useRef(0);
  // Otro filtro empieza por la primera página.
  const numero = pagina.pedir === pedir ? pagina.numero : 1;

  const cargar = useCallback(() => {
    const mio = ++turno.current;
    setError(null);
    pedir(numero)
      .then((r) => mio === turno.current && setDatos(r))
      .catch((err) => mio === turno.current && setError(err.message));
  }, [pedir, numero]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const desde = datos ? (datos.pagina - 1) * datos.por_pagina : 0;
  return (
    <div className={TARJETA}>
      {error ? (
        <ErrorDeCarga onReintentar={cargar}>No se pudo cargar: {error}</ErrorDeCarga>
      ) : !datos ? (
        <TableSkeleton columns={columnas.length} label="Cargando..." />
      ) : datos.items.length === 0 ? (
        <p className="p-12 text-center text-sm text-neutralCustom-500">{vacio}</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-neutralCustom-600">
              <thead className="bg-neutralCustom-50 text-neutralCustom-500 text-xs uppercase border-b border-neutralCustom-100">
                <tr>
                  {columnas.map(({ titulo, derecha }) => (
                    <th key={titulo} scope="col" className={`px-4 py-3 font-semibold ${derecha ? "text-right" : ""}`}>{titulo}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutralCustom-100">{datos.items.map(children)}</tbody>
            </table>
          </div>
          <Pagination page={datos.pagina} totalPages={Math.ceil(datos.total / datos.por_pagina)} total={datos.total} from={desde + 1}
            to={desde + datos.items.length} pageSize={datos.por_pagina} onPage={(n) => setPagina({ pedir, numero: n })} />
        </>
      )}
    </div>
  );
}
