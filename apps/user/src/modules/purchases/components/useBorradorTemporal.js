import { useEffect, useState } from "react";

const CLAVE = "ingefact:compra-sin-guardar";

/**
 * Lo escrito se guarda al salir a crear un producto o un proveedor, y se
 * recupera una sola vez al volver a la misma pantalla.
 */
export function useBorradorTemporal(pantalla) {
  const [recuperado] = useState(() => {
    try {
      const guardado = JSON.parse(sessionStorage.getItem(CLAVE));
      return guardado?.pantalla === pantalla ? guardado.datos : null;
    } catch {
      return null;
    }
  });
  useEffect(() => sessionStorage.removeItem(CLAVE), []);
  const guardar = (datos) => sessionStorage.setItem(CLAVE, JSON.stringify({ pantalla, datos }));
  return [recuperado, guardar];
}
