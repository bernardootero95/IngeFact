import { useState } from "react";
import { configurarRemisiones } from "@ingefact/core-api";
import { Button, ConfirmPopover, FieldError, FormAlert, fieldA11y } from "@ingefact/ui";

/** Ventas de la caja que no van a la DIAN. Para activarlas hay que aceptar el aviso. */
export default function RemisionesCard({ config, soloLectura, onCambio }) {
  const [activando, setActivando] = useState(false);
  const [acepta, setAcepta] = useState(false);
  const [falta, setFalta] = useState("");
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const guardar = async (activas) => {
    setGuardando(true);
    setError(null);
    try {
      const nueva = await configurarRemisiones({ activas, versionAviso: activas ? config.version_aviso : null });
      setActivando(false);
      setAcepta(false);
      onCambio(nueva, activas ? "Remisiones activadas." : "Remisiones desactivadas.");
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const activar = (e) => {
    e.preventDefault();
    if (acepta) guardar(true);
    else setFalta("Para activarlas debes aceptar el aviso.");
  };

  const activas = config.remisiones_activas;
  return (
    <section aria-labelledby="remisiones" className="max-w-2xl bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h3 id="remisiones" className="flex items-center gap-2 text-base font-semibold text-neutralCustom-800">
            Remisiones
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${activas ? "bg-brand-50 text-brand-600" : "bg-neutralCustom-100 text-neutralCustom-600"}`}>
              {activas ? "Activas" : "Apagadas"}
            </span>
          </h3>
          <p className="mt-1 text-sm text-neutralCustom-600">
            Ventas de la caja sin factura electrónica. Descuentan inventario y suman al turno, no gastan tu cupo de
            documentos y después se pueden convertir en factura. En cada venta eliges qué documento entregar.
          </p>
        </div>
        {!activando && !soloLectura && (activas ? (
          <ConfirmPopover
            message="¿Desactivar las remisiones? Las que ya hiciste se conservan."
            confirmLabel="Desactivar"
            onConfirm={() => guardar(false)}
          >
            {({ ask }) => <Button variant="danger" onClick={ask} loading={guardando}>Desactivar</Button>}
          </ConfirmPopover>
        ) : (
          <Button onClick={() => setActivando(true)}>Activar</Button>
        ))}
      </div>
      <FormAlert>{error}</FormAlert>
      {activando && (
        <form onSubmit={activar} noValidate className="space-y-4">
          <div className="rounded-brand-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-700">
            <p className="font-semibold">Léelo antes de activarlas</p>
            <p className="mt-1">{config.aviso_remision}</p>
          </div>
          <div>
            <label className="flex items-start gap-2 text-sm text-neutralCustom-800">
              <input
                id="acepta"
                type="checkbox"
                checked={acepta}
                onChange={(e) => {
                  setAcepta(e.target.checked);
                  setFalta("");
                }}
                className="mt-0.5 h-4 w-4 accent-brand-600"
                {...fieldA11y("acepta", falta)}
              />
              Leí el aviso y lo acepto en nombre de mi empresa.
            </label>
            <FieldError fieldId="acepta">{falta}</FieldError>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <Button variant="ghost" onClick={() => setActivando(false)} disabled={guardando}>Cancelar</Button>
            <Button type="submit" variant="primary" loading={guardando}>Activar remisiones</Button>
          </div>
        </form>
      )}
    </section>
  );
}
