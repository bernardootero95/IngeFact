import { conMayuscula, textoExistentes, tituloRevision } from "../importacionTerceros";
import FilasConError from "./FilasConError";

/** Lo que salió de leer el Excel, antes de guardar: nuevos, existentes y errores. */
export default function RevisionArchivo({ tipo, revision, nombreArchivo }) {
  const { total_filas: totalFilas, nuevos, existentes, con_error: conError } = revision;

  return (
    <div className="space-y-6">
      <div role="status">
        <p className="text-xs text-neutralCustom-500 truncate" title={nombreArchivo}>
          {nombreArchivo} · {totalFilas} {totalFilas === 1 ? "fila" : "filas"}
        </p>
        <p className="mt-1 text-base font-semibold text-neutralCustom-800">{tituloRevision(tipo, revision)}</p>
        {existentes > 0 && <p className="mt-1 text-sm text-neutralCustom-600">{textoExistentes(tipo, existentes)}</p>}
      </div>

      <FilasConError tipo={tipo} filas={conError} />

      {nuevos.length > 0 && (
        <div
          className="max-h-80 overflow-auto border border-neutralCustom-100 rounded-brand-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          tabIndex={0}
          role="region"
          aria-label={`${conMayuscula(tipo.plural)} que se van a importar`}
        >
          <table className="w-full text-left text-sm text-neutralCustom-600">
            <thead className="sticky top-0 bg-neutralCustom-50 text-neutralCustom-500 text-xs uppercase border-b border-neutralCustom-100">
              <tr>
                <th scope="col" className="px-4 py-2 font-semibold">Identificación</th>
                <th scope="col" className="px-4 py-2 font-semibold">Nombre</th>
                <th scope="col" className="px-4 py-2 font-semibold">Correo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutralCustom-100">
              {nuevos.map((t) => (
                <tr key={t.fila}>
                  <td className="px-4 py-2 whitespace-nowrap tabular-nums">{t.numero_identificacion}</td>
                  <td className="px-4 py-2 font-medium text-neutralCustom-800">{t.nombre}</td>
                  <td className="px-4 py-2">{t.correo_electronico}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
