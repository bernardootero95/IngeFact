import { useCallback, useState } from "react";
import { omitirPasoConfiguracion, restaurarPasoConfiguracion } from "@ingefact/core-api";

/**
 * Omitir / deshacer pasos del checklist de primeros pasos (se guarda por
 * empresa en el backend). `alCambiar(pasos_omitidos)` recibe la lista que
 * devuelve el backend después de cada cambio, para que la UI no quede
 * desfasada aunque falle un paso a mitad de "omitir varios".
 */
export function usePasosOmitidos(alCambiar) {
  // id del paso que se está guardando, "varios" para omitir en bloque, o null.
  const [guardando, setGuardando] = useState(null);
  const [error, setError] = useState(null);

  const ejecutar = useCallback(
    async (clave, ids, accion) => {
      setGuardando(clave);
      setError(null);
      try {
        for (const id of ids) {
          const { pasos_omitidos } = await accion(id);
          alCambiar(pasos_omitidos);
        }
      } catch (err) {
        setError(err?.message || "No se pudo guardar el cambio. Inténtalo de nuevo.");
      } finally {
        setGuardando(null);
      }
    },
    [alCambiar],
  );

  const omitir = useCallback((id) => ejecutar(id, [id], omitirPasoConfiguracion), [ejecutar]);
  const omitirVarios = useCallback((ids) => ejecutar("varios", ids, omitirPasoConfiguracion), [ejecutar]);
  const restaurar = useCallback((id) => ejecutar(id, [id], restaurarPasoConfiguracion), [ejecutar]);

  return { guardando, error, omitir, omitirVarios, restaurar };
}
