import { useState } from "react";
import { anularAbono } from "@ingefact/core-api";
import { Button, FieldError, FormAlert, fieldA11y } from "@ingefact/ui";

const validar = (valor) => (valor.trim() ? "" : "Escribe por qué lo anulas.");

export default function AnularAbono({ abono, onCancelar, onAnulado }) {
  const id = `motivo-${abono.id}`;
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const [errorGuardar, setErrorGuardar] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const anular = async (e) => {
    e.preventDefault();
    const falta = validar(motivo);
    setError(falta);
    if (falta) return;
    setGuardando(true);
    setErrorGuardar(null);
    try {
      onAnulado(await anularAbono(abono.id, motivo.trim()), "Abono anulado: el cliente vuelve a deber ese valor.");
    } catch (err) {
      setErrorGuardar(err.message);
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={anular} noValidate className="mt-3 space-y-3">
      <FormAlert>{errorGuardar}</FormAlert>
      <div>
        <label htmlFor={id} className="block text-sm font-medium text-neutralCustom-600 mb-1">
          ¿Por qué lo anulas? <span className="text-fiscal-danger" aria-hidden="true">*</span>
        </label>
        <input
          id={id}
          autoFocus
          maxLength={300}
          value={motivo}
          onChange={(e) => {
            setMotivo(e.target.value);
            setError(validar(e.target.value));
          }}
          className={`field w-full ${error ? "border-fiscal-danger field-invalid" : ""}`}
          {...fieldA11y(id, error)}
        />
        <FieldError fieldId={id}>{error}</FieldError>
      </div>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
        <Button variant="ghost" onClick={onCancelar} disabled={guardando}>Cancelar</Button>
        <Button type="submit" variant="danger-solid" loading={guardando}>Anular abono</Button>
      </div>
    </form>
  );
}
