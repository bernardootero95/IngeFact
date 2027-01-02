import { useState } from "react";
import { configurarControlCredito } from "@ingefact/core-api";
import { Button, ConfirmPopover, FormAlert } from "@ingefact/ui";
import EstadoOpcion from "./EstadoOpcion";

/** Cupo, plazo y abonos por cliente. Apagado, las facturas a crédito solo se envían. */
export default function ControlCreditoCard({ config, soloLectura, onCambio }) {
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const guardar = async (activo) => {
    setGuardando(true);
    setError(null);
    try {
      onCambio(await configurarControlCredito(activo), activo ? "Control de crédito activado." : "Control de crédito desactivado.");
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const activo = config.control_credito;
  return (
    <section aria-labelledby="control-credito" className="max-w-2xl bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h3 id="control-credito" className="flex items-center gap-2 text-base font-semibold text-neutralCustom-800">
            Control de crédito
            <EstadoOpcion activa={activo} textos={["Activo", "Apagado"]} />
          </h3>
          <p className="mt-1 text-sm text-neutralCustom-600">
            Lleva la cuenta de lo que te deben: cupo y plazo por cliente, abonos, y si cada factura está pagada, vigente o
            vencida. Para vender a crédito hay que autorizar antes al cliente. Apagado, las facturas a crédito se envían sin
            revisar nada de esto.
          </p>
        </div>
        {!soloLectura && (activo ? (
          <ConfirmPopover
            message="¿Desactivar el control de crédito? Los cupos, las deudas y los abonos se conservan, pero lo que factures mientras esté apagado no entra en la cuenta."
            confirmLabel="Desactivar"
            onConfirm={() => guardar(false)}
          >
            {({ ask }) => <Button variant="danger" onClick={ask} loading={guardando}>Desactivar</Button>}
          </ConfirmPopover>
        ) : (
          <Button onClick={() => guardar(true)} loading={guardando}>Activar</Button>
        ))}
      </div>
      <FormAlert>{error}</FormAlert>
    </section>
  );
}
