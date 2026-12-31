import { useEffect, useState } from "react";
import { getConfiguracionNegocio } from "@ingefact/core-api";
import { COMISION_PCT } from "./margen";

/** Comisión de venta de Configuración; mientras carga (o si falla), la de siempre. */
export default function useComision() {
  const [comision, setComision] = useState(COMISION_PCT);
  useEffect(() => {
    let vigente = true;
    getConfiguracionNegocio()
      .then((config) => vigente && setComision(config.comision_paquetes_pct))
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, []);
  return comision;
}
