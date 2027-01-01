import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { confirmarCompra } from "@ingefact/core-api";

/** Guarda el borrador con `guardar` y, si se pide, entra la mercancía. */
export function useGuardarCompra({ idInicial, guardar }) {
  const navigate = useNavigate();
  const [id, setId] = useState(idInicial);
  const [accion, setAccion] = useState(null);
  const [error, setError] = useState(null);

  const ejecutar = async (nueva) => {
    setAccion(nueva);
    setError(null);
    try {
      const compra = await guardar(id);
      // Si la confirmación falla, el siguiente intento actualiza este borrador.
      setId(compra.id);
      if (nueva === "confirmar") await confirmarCompra(compra.id);
      navigate(nueva === "confirmar" ? `/purchases/${compra.id}` : "/purchases", { replace: true, state: { hecho: nueva } });
    } catch (err) {
      setError(err.message);
      setAccion(null);
    }
  };

  return { accion, error, ejecutar };
}
