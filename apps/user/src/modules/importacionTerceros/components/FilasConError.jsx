import { conMayuscula } from "../importacionTerceros";

/** Filas del Excel que no se pueden importar y qué corregir en cada una. */
export default function FilasConError({ tipo, filas }) {
  if (filas.length === 0) return null;

  return (
    <section aria-labelledby="filas-con-error">
      <h3 id="filas-con-error" className="text-sm font-semibold text-neutralCustom-800">
        {filas.length === 1 ? "1 fila por corregir" : `${filas.length} filas por corregir`}
      </h3>
      <p className="mt-1 mb-3 text-xs text-neutralCustom-500">
        Corrígelas en tu Excel y vuelve a subirlo completo: los {tipo.plural} ya registrados no se repiten.
      </p>
      <div
        className="max-h-80 overflow-auto border border-neutralCustom-100 rounded-brand-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
        tabIndex={0}
        role="region"
        aria-labelledby="filas-con-error"
      >
        <table className="w-full text-left text-sm text-neutralCustom-600">
          <thead className="sticky top-0 bg-neutralCustom-50 text-neutralCustom-500 text-xs uppercase border-b border-neutralCustom-100">
            <tr>
              <th scope="col" className="px-4 py-2 font-semibold">Fila</th>
              <th scope="col" className="px-4 py-2 font-semibold">{conMayuscula(tipo.singular)}</th>
              <th scope="col" className="px-4 py-2 font-semibold">Qué corregir</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutralCustom-100">
            {filas.map((f) => (
              <tr key={f.fila} className="align-top">
                <td className="px-4 py-2 font-medium text-neutralCustom-800 tabular-nums">{f.fila}</td>
                <td className="px-4 py-2 break-words">
                  <span className="block text-neutralCustom-800">{f.nombre || "Sin nombre"}</span>
                  <span className="text-xs text-neutralCustom-500">{f.numero_identificacion}</span>
                </td>
                <td className="px-4 py-2 text-fiscal-danger">
                  <ul className="space-y-1">
                    {f.errores.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
