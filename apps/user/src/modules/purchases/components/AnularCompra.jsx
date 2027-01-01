import { useState } from "react";
import { anularCompra } from "@ingefact/core-api";
import { Button, FieldError, FormAlert, fieldA11y } from "@ingefact/ui";

/** Anular saca del inventario lo que entró con la compra. */
export default function AnularCompra({ compraId, onAnulada }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const [errorGuardar, setErrorGuardar] = useState(null);
  const [guardando, setGuardando] = useState(false);

  if (!abierto) {
    return (
      <div className="flex justify-end">
        <Button variant="danger" onClick={() => setAbierto(true)}>Anular compra</Button>
      </div>
    );
  }

  const validar = (valor) => (valor.trim() ? "" : "Escribe por qué la anulas.");
  const anular = async (e) => {
    e.preventDefault();
    const falta = validar(motivo);
    setError(falta);
    if (falta) return;
    setGuardando(true);
    setErrorGuardar(null);
    try {
      onAnulada(await anularCompra(compraId, motivo.trim()));
    } catch (err) {
      setErrorGuardar(err.message);
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={anular} noValidate className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-4 md:p-6 space-y-4">
      <div>
        <h3 className="text-base font-semibold text-neutralCustom-800">Anular compra</h3>
        <p className="mt-1 text-sm text-neutralCustom-600">
          Lo que entró sale del inventario. Si ya vendiste una parte, su costo pasa al de tus otras entradas o queda
          provisional hasta la siguiente. No se puede deshacer.
        </p>
      </div>
      <FormAlert>{errorGuardar}</FormAlert>
      <div>
        <label htmlFor="motivo" className="block text-sm font-medium text-neutralCustom-600 mb-1">
          Motivo <span className="text-fiscal-danger" aria-hidden="true">*</span>
        </label>
        <input
          id="motivo"
          autoFocus
          maxLength={300}
          value={motivo}
          onChange={(e) => {
            setMotivo(e.target.value);
            setError(validar(e.target.value));
          }}
          className={`field w-full ${error ? "border-fiscal-danger field-invalid" : ""}`}
          {...fieldA11y("motivo", error)}
        />
        <FieldError fieldId="motivo">{error}</FieldError>
      </div>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
        <Button variant="ghost" onClick={() => setAbierto(false)} disabled={guardando}>Cancelar</Button>
        <Button type="submit" variant="danger-solid" loading={guardando}>Anular</Button>
      </div>
    </form>
  );
}
