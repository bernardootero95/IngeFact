const TIPOS = [
  { id: "factura", nombre: "Factura electrónica", detalle: "Se envía a la DIAN" },
  { id: "remision", nombre: "Remisión", detalle: "No es válida como factura" },
];

export default function SelectorTipo({ tipo, onCambiar, motivoSinFactura }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium text-neutralCustom-600 mb-2">Documento</legend>
      <div className="grid grid-cols-2 gap-2">
        {TIPOS.map(({ id, nombre, detalle }) => {
          const bloqueado = id === "factura" && Boolean(motivoSinFactura);
          return (
            <label key={id} className={`border rounded-brand-md p-3 focus-within:ring-2 focus-within:ring-brand-400 ${
              bloqueado ? "opacity-60 cursor-not-allowed border-neutralCustom-200"
                : tipo === id ? "cursor-pointer border-brand-600 bg-brand-50" : "cursor-pointer border-neutralCustom-200 hover:bg-neutralCustom-50"
            }`}>
              <input type="radio" name="tipo" value={id} checked={tipo === id} disabled={bloqueado} onChange={() => onCambiar(id)} className="sr-only" />
              <span className="block text-sm font-medium text-neutralCustom-800">{nombre}</span>
              <span className="block text-xs text-neutralCustom-600">{detalle}</span>
            </label>
          );
        })}
      </div>
      {motivoSinFactura && <p className="mt-2 text-xs text-amber-700">{motivoSinFactura}</p>}
    </fieldset>
  );
}
