import { useEffect, useState } from "react";
import { consultarPreciosAnteriores } from "@ingefact/core-api";

const SIN_PRECIOS = {};

/** El último precio de cada producto elegido: { [producto_id]: anterior }. */
export function usePreciosAnteriores(productoIds, fecha) {
  const [precios, setPrecios] = useState(SIN_PRECIOS);
  const clave = [...new Set(productoIds.filter(Boolean))].sort().join(",");

  useEffect(() => {
    if (!clave || !fecha) return undefined;
    let vigente = true;
    consultarPreciosAnteriores(clave.split(","), fecha)
      .then((lista) => vigente && setPrecios(Object.fromEntries(lista.map((p) => [p.producto_id, p]))))
      // Es una ayuda: sin ella la compra se registra igual.
      .catch(() => vigente && setPrecios(SIN_PRECIOS));
    return () => {
      vigente = false;
    };
  }, [clave, fecha]);

  return precios;
}
