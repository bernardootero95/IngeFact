import { useCurrentEmpresa } from "../../../context/useCurrentEmpresa";
import { ESTADO_PLAN, PUNTO_VENTA, estadoPlanDe } from "../../plan/planEstado";

/** Con Punto de venta vencido el inventario se consulta, pero no se cambia. */
export function useSoloLectura() {
  const { empresa } = useCurrentEmpresa();
  return Boolean(empresa) && estadoPlanDe(empresa, PUNTO_VENTA) === ESTADO_PLAN.VENCIDO;
}
