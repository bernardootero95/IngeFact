import { useCallback, useEffect, useState } from "react";
import { getExistencia } from "@ingefact/core-api";

/** Carga un producto con sus existencias. */
export function useExistencia(productoId) {
  const [producto, setProducto] = useState(null);
  const [error, setError] = useState(null);

  const cargar = useCallback(() => {
    setError(null);
    return getExistencia(productoId)
      .then(setProducto)
      .catch((err) => setError(err.message));
  }, [productoId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  return { producto, setProducto, error, cargar };
}
