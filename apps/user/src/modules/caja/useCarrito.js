import { useCallback, useEffect, useState } from "react";
import { carritoVacio } from "./carrito";

const claveDe = (empresaId) => `ingefact.caja.carrito.${empresaId}`;

function leer(clave) {
  try {
    const guardado = JSON.parse(localStorage.getItem(clave));
    if (guardado?.id && Array.isArray(guardado.lineas)) return { ...carritoVacio(), ...guardado };
  } catch {
    // Dañado o sin permiso de guardar: se empieza de cero.
  }
  return carritoVacio();
}

/** La venta en curso queda en el navegador: no se pierde al salir a crear un cliente ni si se va la luz. */
export function useCarrito(empresaId) {
  const clave = claveDe(empresaId);
  const [carrito, setCarrito] = useState(() => leer(clave));

  useEffect(() => {
    try {
      localStorage.setItem(clave, JSON.stringify(carrito));
    } catch {
      // Sin espacio o en modo privado: se sigue vendiendo, solo no queda guardado.
    }
  }, [clave, carrito]);

  const vaciar = useCallback(() => setCarrito(carritoVacio()), []);
  return { carrito, setCarrito, vaciar };
}
