import { useState } from "react";
import { cerrarTurno } from "@ingefact/core-api";
import { Button, ConfirmPopover, FormAlert } from "@ingefact/ui";
import CampoNumero from "../../inventory/components/CampoNumero";
import { pesos } from "../../inventory/inventario";
import { errorEfectivo } from "../turno";
import { textoDiferencia } from "../ventas";

export default function CierreForm({ turno, onCerrado }) {
  const [contado, setContado] = useState("");
  const [nota, setNota] = useState("");
  const [errorContado, setErrorContado] = useState("");
  const [error, setError] = useState(null);
  const [cerrando, setCerrando] = useState(false);
  const valido = !errorEfectivo(contado);
  const diferencia = valido ? Number(contado) - turno.efectivo_esperado : 0;

  const cerrar = async () => {
    setCerrando(true);
    setError(null);
    try {
      onCerrado(await cerrarTurno({ contado: Number(contado), nota: nota.trim() || null }));
    } catch (err) {
      setError(err.message);
      setCerrando(false);
    }
  };

  return (
    <div className="space-y-4">
      <CampoNumero id="contado" label="Efectivo contado" prefijo="$" obligatorio value={contado} error={errorContado}
        onChange={(v) => { setContado(v); setErrorContado(errorEfectivo(v)); }} />
      {valido && (
        <p role="status" className={`text-sm font-medium ${Math.abs(diferencia) < 0.005 ? "text-brand-700" : "text-amber-700"}`}>
          {textoDiferencia(diferencia, pesos)}
        </p>
      )}
      <div>
        <label htmlFor="nota" className="block text-sm font-medium text-neutralCustom-600 mb-1">
          Nota <span className="font-normal text-neutralCustom-500">(opcional)</span>
        </label>
        <input id="nota" maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} className="field w-full" />
      </div>
      <FormAlert>{error}</FormAlert>
      <ConfirmPopover message="¿Cerrar el turno? Después no se puede cambiar." confirmLabel="Cerrar turno" confirmVariant="primary" onConfirm={cerrar}>
        {({ ask }) => (
          <Button variant="primary" loading={cerrando}
            onClick={() => (valido ? ask() : setErrorContado(errorEfectivo(contado)))}>
            Cerrar turno
          </Button>
        )}
      </ConfirmPopover>
    </div>
  );
}
