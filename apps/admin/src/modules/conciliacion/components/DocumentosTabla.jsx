import { useMemo, useState } from "react";
import { Pagination, useTableView } from "@ingefact/ui";
import { filtrarDocumentos } from "../conciliacion";

const formatoFechaHora = (iso) =>
  new Date(iso).toLocaleString("es-CO", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Bogota",
  });

/** Cada documento que cuenta para Alegra en el mes, con busqueda y filtro por tipo. */
export default function DocumentosTabla({ documentos, nombres, tiposConMovimiento }) {
  const [texto, setTexto] = useState("");
  const [tipo, setTipo] = useState("");
  const filtrados = useMemo(
    () => filtrarDocumentos(documentos, { tipo, texto }).map((d, i) => ({ ...d, id: `${d.tipo}-${d.codigo_unico ?? i}-${i}` })),
    [documentos, tipo, texto],
  );
  const { rows, pagination } = useTableView(filtrados, { pageSize: 25 });

  return (
    <>
      <div className="px-6 pb-4 flex flex-col sm:flex-row gap-3">
        <div className="flex-1">
          <label htmlFor="buscar-documento" className="sr-only">Buscar documento</label>
          <input
            id="buscar-documento"
            type="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Buscar por número, empresa, NIT o CUFE"
            className="field w-full"
          />
        </div>
        <div>
          <label htmlFor="filtro-tipo" className="sr-only">Tipo de documento</label>
          <select id="filtro-tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} className="field w-full sm:w-56">
            <option value="">Todos los tipos</option>
            {tiposConMovimiento.map((t) => (
              <option key={t} value={t}>{nombres[t]}</option>
            ))}
          </select>
        </div>
      </div>

      <p className="sr-only" aria-live="polite">{filtrados.length} documentos</p>

      {filtrados.length === 0 ? (
        <p className="px-6 pb-6 text-sm text-neutralCustom-500">
          {documentos.length === 0 ? "No hay documentos en este mes." : "Ningún documento coincide con la búsqueda."}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-neutralCustom-50 text-xs uppercase text-neutralCustom-500">
              <tr>
                <th scope="col" className="px-6 py-3 text-left font-semibold">Enviado</th>
                <th scope="col" className="px-4 py-3 text-left font-semibold">Tipo</th>
                <th scope="col" className="px-4 py-3 text-left font-semibold">Número</th>
                <th scope="col" className="px-4 py-3 text-left font-semibold">Empresa</th>
                <th scope="col" className="px-6 py-3 text-left font-semibold">CUFE / CUDE / CUNE</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutralCustom-100">
              {rows.map((d) => (
                <tr key={d.id}>
                  <td className="px-6 py-3 whitespace-nowrap text-neutralCustom-700 tabular-nums">{formatoFechaHora(d.fecha)}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-neutralCustom-700">{nombres[d.tipo]}</td>
                  <td className="px-4 py-3 whitespace-nowrap font-medium text-neutralCustom-800">{d.numero ?? "—"}</td>
                  <td className="px-4 py-3">
                    <span className="block text-neutralCustom-800">{d.razon_social}</span>
                    <span className="block text-xs text-neutralCustom-500">NIT {d.nit}</span>
                  </td>
                  <td className="px-6 py-3 max-w-[16rem]">
                    <span className="block truncate font-mono text-xs text-neutralCustom-600" title={d.codigo_unico ?? ""}>
                      {d.codigo_unico ?? "—"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination {...pagination} />
    </>
  );
}
