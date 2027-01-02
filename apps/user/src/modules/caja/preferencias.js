// Cómo imprime este equipo: cada caja tiene su impresora.
import { useState } from "react";

const CLAVE = "ingefact.caja.impresion";
const INICIAL = { ancho: "80", alCobrar: true };

function leer() {
  try {
    return { ...INICIAL, ...JSON.parse(localStorage.getItem(CLAVE)) };
  } catch {
    return INICIAL;
  }
}

export function useImpresion() {
  const [impresion, setImpresion] = useState(leer);
  const cambiar = (cambios) => {
    const nueva = { ...impresion, ...cambios };
    setImpresion(nueva);
    try {
      localStorage.setItem(CLAVE, JSON.stringify(nueva));
    } catch {
      // Sin permiso de guardar: vale solo mientras la pantalla esté abierta.
    }
  };
  return [impresion, cambiar];
}
