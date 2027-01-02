/** Título, filtros y contenido de las pantallas de consulta de la caja. */
export default function Seccion({ titulo, subtitulo, acciones, children }) {
  return (
    <div className="print:hidden max-w-6xl mx-auto p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-neutralCustom-800">{titulo}</h2>
          {subtitulo && <p className="text-sm text-neutralCustom-500">{subtitulo}</p>}
        </div>
        {acciones}
      </div>
      {children}
    </div>
  );
}
