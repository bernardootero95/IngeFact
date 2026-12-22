import { OPCIONES_CAMBIO } from "../cambioPlan";

/** Pregunta qué hacer con el paquete antes de habilitar sus campos. */
export default function CambioPlanSelector({ valor, onChange, disabled }) {
  return (
    <fieldset className="col-span-1 md:col-span-2" disabled={disabled}>
      <legend className="block text-sm font-medium text-neutralCustom-700 mb-2">¿Qué quieres hacer con el paquete?</legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {OPCIONES_CAMBIO.map((opcion) => (
          <label
            key={opcion.valor}
            className={`flex items-start gap-3 p-3 border rounded-brand-md cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-brand-500 ${
              valor === opcion.valor
                ? "border-brand-600 bg-brand-50"
                : "border-neutralCustom-200 bg-white hover:bg-neutralCustom-50"
            }`}
          >
            <input
              type="radio"
              name="cambio-plan"
              value={opcion.valor}
              checked={valor === opcion.valor}
              onChange={() => onChange(opcion.valor)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600"
            />
            <span>
              <span className="block text-sm font-medium text-neutralCustom-800">{opcion.titulo}</span>
              <span className="block text-xs text-neutralCustom-600 mt-0.5">{opcion.ayuda}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
