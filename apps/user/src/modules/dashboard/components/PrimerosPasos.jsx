import { useState } from "react";
import { Button } from "@ingefact/ui";
import ChecklistConfiguracion from "./ChecklistConfiguracion";
import { configuracionCompleta, pasosOmitidos } from "../dashboardResumen";

/**
 * Muestra el checklist mientras quede algo pendiente. Con todo resuelto se
 * oculta; si hubo pasos omitidos deja una línea para revisarlos y deshacer.
 */
export default function PrimerosPasos({ pasos, ...acciones }) {
  const [abierto, setAbierto] = useState(false);
  const omitidos = pasosOmitidos(pasos).length;

  if (!configuracionCompleta(pasos) || abierto) {
    return (
      <div className="space-y-2">
        <ChecklistConfiguracion pasos={pasos} {...acciones} />
        {abierto && (
          <Button variant="link" onClick={() => setAbierto(false)}>
            Ocultar primeros pasos
          </Button>
        )}
      </div>
    );
  }
  if (omitidos === 0) return null;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-brand-lg border border-neutralCustom-100 bg-white px-6 py-3 shadow-sm"
    >
      <p className="text-sm text-neutralCustom-600">
        Primeros pasos listos. Omitiste {omitidos} {omitidos === 1 ? "paso" : "pasos"}.
      </p>
      <Button variant="link" onClick={() => setAbierto(true)}>
        Revisar pasos
      </Button>
    </div>
  );
}
