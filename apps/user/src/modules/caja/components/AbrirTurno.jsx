import { useState } from "react";
import { abrirTurno } from "@ingefact/core-api";
import { Button, FormAlert } from "@ingefact/ui";
import CampoNumero from "../../inventory/components/CampoNumero";
import { useCaja } from "../CajaContext";
import { errorEfectivo } from "../turno";

/** Antes de vender se dice con cuánto efectivo arranca la caja. */
export default function AbrirTurno() {
  const { estado, recargar } = useCaja();
  const [base, setBase] = useState("");
  const [errorBase, setErrorBase] = useState("");
  const [error, setError] = useState(null);
  const [abriendo, setAbriendo] = useState(false);

  const abrir = async (e) => {
    e.preventDefault();
    const invalido = errorEfectivo(base);
    setErrorBase(invalido);
    if (invalido) return;
    setAbriendo(true);
    setError(null);
    try {
      await abrirTurno(Number(base));
    } catch (err) {
      setError(err.message);
    }
    setAbriendo(false);
    recargar();
  };

  return (
    <form onSubmit={abrir} noValidate className="w-[calc(100%-2rem)] max-w-md mx-auto my-8 md:my-16 bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6 space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-neutralCustom-800">La caja está cerrada</h2>
        <p className="mt-1 text-sm text-neutralCustom-600">Cuenta el efectivo con el que empiezas y abre el turno para vender.</p>
      </div>
      <FormAlert>{error ?? estado.motivo_sin_venta}</FormAlert>
      <CampoNumero id="base" label="Efectivo en la caja" prefijo="$" obligatorio value={base} error={errorBase}
        disabled={Boolean(estado.motivo_sin_venta)} ayuda="Si empiezas sin efectivo, escribe 0."
        onChange={(v) => { setBase(v); setErrorBase(errorEfectivo(v)); }} />
      <Button type="submit" variant="primary" size="lg" fullWidth loading={abriendo} disabled={Boolean(estado.motivo_sin_venta)}>
        Abrir turno
      </Button>
    </form>
  );
}
