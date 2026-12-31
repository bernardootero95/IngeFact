import { DEFAULT_COSTOS, DEFAULT_PARAMS, calcularCosto } from "../pricing/pricingCalculator";

/** Reglas del precio de Punto de venta, en % del precio (la comisión sale de Configuración). */
export const MARGEN_MINIMO_PCT = 30;
export const SERVIDOR_PCT = 10;
export const SOPORTE_PCT = 10;
export const COMISION_PCT = DEFAULT_PARAMS.comisionPct;
export const COSTO_DOCUMENTO = DEFAULT_COSTOS.tramos[0].tarifa;
export const MESES_PLAN = 12;

/**
 * Margen de un plan o una bolsa si el cliente gasta todos sus documentos (el
 * peor caso). `documentos` son los de todo lo vendido: el cupo del mes por 12
 * en un plan anual.
 */
export function margenPuntoVenta(precio, documentos, comisionPct = COMISION_PCT) {
  if (!(precio > 0) || !(documentos > 0)) return null;
  return 100 - SERVIDOR_PCT - SOPORTE_PCT - comisionPct - ((documentos * COSTO_DOCUMENTO) / precio) * 100;
}

/** Precio desde el que se cumple el margen mínimo, redondeado al mil de arriba. */
export function precioMinimoPuntoVenta(documentos, comisionPct = COMISION_PCT) {
  const paraDocumentos = 100 - SERVIDOR_PCT - SOPORTE_PCT - comisionPct - MARGEN_MINIMO_PCT;
  if (paraDocumentos <= 0) return null;
  return Math.ceil((documentos * COSTO_DOCUMENTO) / (paraDocumentos / 100) / 1000) * 1000;
}

/** El mismo margen de la calculadora de Documentos: descuenta Alegra y comisión. */
export function margenDocumentos(precio, documentos, comisionPct = COMISION_PCT) {
  if (!(precio > 0) || !(documentos > 0)) return null;
  return 100 - comisionPct - (calcularCosto(documentos).costoAnual / precio) * 100;
}

export const formatoMargen = (pct) => `${pct.toLocaleString("es-CO", { maximumFractionDigits: 0 })} %`;
