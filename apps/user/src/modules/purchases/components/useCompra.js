import { useCallback, useEffect, useState } from "react";
import { getCompra } from "@ingefact/core-api";

/** Carga una compra; sin `id`, es una nueva. */
export function useCompra(id) {
  const [compra, setCompra] = useState(null);
  const [error, setError] = useState(null);

  const cargar = useCallback(() => {
    if (!id) return;
    setError(null);
    getCompra(id)
      .then(setCompra)
      .catch((err) => setError(err.message));
  }, [id]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  return { compra, setCompra, error, cargar };
}
