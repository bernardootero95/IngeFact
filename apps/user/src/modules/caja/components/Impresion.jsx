import { Button } from "@ingefact/ui";

/** Imprimir y con qué papel; se recuerda en este equipo. */
export default function Impresion({ impresion, onCambiar, conAlCobrar = false }) {
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => window.print()}>Imprimir</Button>
        <select aria-label="Ancho del papel" value={impresion.ancho} onChange={(e) => onCambiar({ ancho: e.target.value })} className="field">
          <option value="80">80 mm</option>
          <option value="58">58 mm</option>
        </select>
      </div>
      {conAlCobrar && (
        <label className="flex items-center gap-2 min-h-6 text-sm text-neutralCustom-600 cursor-pointer">
          <input type="checkbox" checked={impresion.alCobrar} onChange={(e) => onCambiar({ alCobrar: e.target.checked })} className="h-4 w-4 accent-brand-600" />
          Imprimir al cobrar
        </label>
      )}
    </div>
  );
}
