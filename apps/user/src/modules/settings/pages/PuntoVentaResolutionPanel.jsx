import { useCallback, useEffect, useMemo, useState } from "react";
import { getResolucionCaja, guardarResolucionCaja, listCajas, validarResolucionCaja } from "@ingefact/core-api";
import { Button, FormSkeleton } from "@ingefact/ui";
import ResolutionPanel from "./ResolutionPanel";

function ResolucionDeCaja({ caja, conNombre }) {
  const origen = useMemo(
    () => ({
      obtener: () => getResolucionCaja(caja.id),
      guardar: (payload) => guardarResolucionCaja(caja.id, payload),
      validar: () => validarResolucionCaja(caja.id),
    }),
    [caja.id],
  );
  return (
    <section aria-label={caja.nombre}>
      {conNombre && <h3 className="mb-3 text-base font-semibold text-neutralCustom-800">{caja.nombre}</h3>}
      <ResolutionPanel
        origen={origen}
        idBase={`caja-${caja.id}-`}
        avisoSinConfigurar="Tu Punto de venta usa su propia resolución de factura electrónica, distinta a la de IngeFact. Solicítala en la DIAN con otro prefijo: con él reconocerás las ventas de la caja."
      />
    </section>
  );
}

/** Resolución de cada caja de Punto de venta. */
export default function PuntoVentaResolutionPanel() {
  const [cajas, setCajas] = useState(null);
  const [error, setError] = useState(null);

  const cargar = useCallback(() => {
    setError(null);
    listCajas()
      .then(setCajas)
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  if (error) {
    return (
      <div className="flex max-w-2xl items-center justify-between gap-3 rounded-brand-md bg-red-50 p-4">
        <p role="alert" className="text-sm text-fiscal-danger">
          No se pudieron cargar las cajas: {error}
        </p>
        <Button onClick={cargar} variant="danger" size="sm">
          Reintentar
        </Button>
      </div>
    );
  }
  if (!cajas) return <FormSkeleton label="Cargando resolución de Punto de venta..." />;
  return (
    <div className="space-y-10">
      {cajas.map((caja) => (
        <ResolucionDeCaja key={caja.id} caja={caja} conNombre={cajas.length > 1} />
      ))}
    </div>
  );
}
