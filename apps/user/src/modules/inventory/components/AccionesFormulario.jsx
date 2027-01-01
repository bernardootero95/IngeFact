import { Button } from "@ingefact/ui";

export default function AccionesFormulario({ onCancelar, guardando, texto }) {
  return (
    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-4 border-t border-neutralCustom-100">
      <Button variant="ghost" onClick={onCancelar} disabled={guardando}>
        Cancelar
      </Button>
      <Button type="submit" variant="primary" loading={guardando}>
        {texto}
      </Button>
    </div>
  );
}
