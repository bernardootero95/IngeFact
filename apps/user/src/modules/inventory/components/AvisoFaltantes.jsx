import { useEffect, useState } from "react";
import { consultarFaltantesInventario } from "@ingefact/core-api";
import { formatearCantidad } from "@ingefact/utils";
import { useCurrentEmpresa } from "../../../context/useCurrentEmpresa";
import { PUNTO_VENTA, paqueteDe } from "../../plan/planEstado";
import { lineasParaConsultar } from "../inventario";

/**
 * Avisa en la factura lo que se pide y no alcanza. Si la consulta falla no
 * molesta: al enviar, el backend vuelve a revisar.
 */
export default function AvisoFaltantes({ lineas, facturaId }) {
  const { empresa } = useCurrentEmpresa();
  const activo = Boolean(paqueteDe(empresa, PUNTO_VENTA));
  const consulta = activo ? JSON.stringify(lineasParaConsultar(lineas)) : "[]";
  const [resultado, setResultado] = useState(null);

  useEffect(() => {
    if (consulta === "[]") {
      setResultado(null);
      return undefined;
    }
    let vigente = true;
    const espera = setTimeout(() => {
      consultarFaltantesInventario(JSON.parse(consulta), facturaId)
        .then((r) => vigente && setResultado(r))
        .catch(() => vigente && setResultado(null));
    }, 400);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [consulta, facturaId]);

  if (!resultado?.faltantes.length) return null;
  const { faltantes, bloquea } = resultado;
  return (
    <div
      role="status"
      className={`p-4 border text-sm rounded-brand-md ${
        bloquea ? "bg-red-50 border-fiscal-danger text-fiscal-danger" : "bg-amber-50 border-amber-300 text-amber-700"
      }`}
    >
      <p className="font-semibold">No hay existencias suficientes</p>
      <ul className="mt-1 list-disc list-inside">
        {faltantes.map((f) => (
          <li key={f.producto_id}>
            {f.nombre}: pides {formatearCantidad(f.pedida)} y hay {formatearCantidad(f.disponible)}.
          </li>
        ))}
      </ul>
      <p className="mt-1">
        {bloquea
          ? "Puedes guardar el borrador, pero no enviarlo hasta que haya existencias o cambies la cantidad."
          : "Puedes enviarla: la existencia quedará en negativo hasta que registres la entrada."}
      </p>
    </div>
  );
}
