import { PUNTO_VENTA, paqueteDe } from "../plan/planEstado";

/** El control de crédito viene con Punto de venta y cada empresa decide si lo usa. */
export const controlaCredito = (empresa) => Boolean(empresa?.control_credito && paqueteDe(empresa, PUNTO_VENTA));
