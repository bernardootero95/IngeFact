import { useState } from "react";
import { autorizarCredito } from "@ingefact/core-api";
import { Button, ConfirmPopover, FormAlert } from "@ingefact/ui";
import CampoNumero from "../../inventory/components/CampoNumero";
import { errorCupo, errorPlazo } from "../creditos";

const VALIDAR = { cupo: errorCupo, plazo: errorPlazo };

/** Hasta cuánto y a cuántos días se le fía al cliente. */
export default function AutorizacionCredito({ credito, soloLectura, onGuardado }) {
  const [datos, setDatos] = useState({ cupo: String(credito.cupo ?? ""), plazo: String(credito.plazo_dias ?? "30") });
  const [errores, setErrores] = useState({});
  const [errorGuardar, setErrorGuardar] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const cambiar = (campo) => (valor) => {
    setDatos((d) => ({ ...d, [campo]: valor }));
    setErrores((e) => ({ ...e, [campo]: VALIDAR[campo](valor) }));
  };

  const enviar = async (payload, mensaje) => {
    setGuardando(true);
    setErrorGuardar(null);
    try {
      onGuardado(await autorizarCredito(credito.cliente_id, payload), mensaje);
    } catch (err) {
      setErrorGuardar(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const guardar = (e) => {
    e.preventDefault();
    const nuevos = { cupo: errorCupo(datos.cupo), plazo: errorPlazo(datos.plazo) };
    setErrores(nuevos);
    if (Object.values(nuevos).some(Boolean)) return;
    enviar({ activo: true, cupo: Number(datos.cupo), plazo_dias: Number(datos.plazo) }, "Crédito guardado.");
  };

  return (
    <form onSubmit={guardar} noValidate className="space-y-4">
      <FormAlert>{errorGuardar}</FormAlert>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <CampoNumero id="cupo" label="Cupo" prefijo="$" obligatorio value={datos.cupo} onChange={cambiar("cupo")}
          error={errores.cupo} ayuda="Lo máximo que te puede deber." disabled={soloLectura} />
        <CampoNumero id="plazo" label="Plazo en días" obligatorio value={datos.plazo} onChange={cambiar("plazo")}
          error={errores.plazo} ayuda="Con él se calcula el vencimiento." disabled={soloLectura} />
      </div>
      {!soloLectura && (
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          {credito.activo && (
            <ConfirmPopover
              message={`¿Dejar de venderle a crédito a ${credito.nombre}? Lo que ya te debe no cambia.`}
              confirmLabel="Quitar crédito"
              onConfirm={() => enviar({ activo: false }, "Crédito quitado.")}
            >
              {({ ask }) => <Button variant="danger" onClick={ask} disabled={guardando} className="w-full sm:w-auto">Quitar crédito</Button>}
            </ConfirmPopover>
          )}
          <Button type="submit" variant="primary" loading={guardando}>
            {credito.activo ? "Guardar" : "Autorizar crédito"}
          </Button>
        </div>
      )}
    </form>
  );
}
