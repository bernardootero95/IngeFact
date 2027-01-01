import { useState } from "react";
import { cambiarExistenciaMinima } from "@ingefact/core-api";
import { Button } from "@ingefact/ui";
import { errorExistencia } from "../inventario";
import CampoNumero from "./CampoNumero";

/** Desde qué cantidad se avisa que el producto se está agotando. */
export default function ExistenciaMinima({ producto, onGuardado, onError, soloLectura }) {
  const guardada = producto.minima === null ? "" : String(producto.minima);
  const [valor, setValor] = useState(guardada);
  const [guardando, setGuardando] = useState(false);
  const error = errorExistencia(valor, { obligatoria: false });

  const guardar = async (e) => {
    e.preventDefault();
    if (error) return;
    setGuardando(true);
    try {
      onGuardado(await cambiarExistenciaMinima(producto.producto_id, valor === "" ? null : Number(valor)));
    } catch (err) {
      onError(err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={guardar} noValidate className="flex items-start gap-3">
      <div className="w-64">
        <CampoNumero id="minima" label="Avisar cuando queden" value={valor} onChange={setValor} error={error} disabled={soloLectura} />
      </div>
      {valor !== guardada && !error && !soloLectura && (
        <Button type="submit" loading={guardando} className="mt-6">
          Guardar
        </Button>
      )}
    </form>
  );
}
