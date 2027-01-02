// Logica pura de Creditos: textos y validaciones. Lo que debe cada cliente lo
// calcula el backend (application/saldos_credito.py).
import { fechaHoyColombia } from "@ingefact/utils";
import { pesos } from "../inventory/inventario";

export const FILTROS = [
  { id: "todos", label: "Todos" },
  { id: "deben", label: "Me deben" },
  { id: "vencidos", label: "Con deuda vencida" },
];

export const MEDIOS = [
  { value: "efectivo", label: "Efectivo" },
  { value: "transferencia", label: "Transferencia" },
  { value: "nequi", label: "Nequi" },
  { value: "daviplata", label: "Daviplata" },
  { value: "tarjeta_debito", label: "Tarjeta débito" },
  { value: "tarjeta_credito", label: "Tarjeta crédito" },
];

export const MAX_PLAZO_DIAS = 365;

/** Suma días a un día del calendario ("2027-01-31"), sin que la zona horaria lo corra. */
export function sumarDias(dia, dias) {
  const fecha = new Date(`${dia}T12:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() + Number(dias));
  return fecha.toISOString().slice(0, 10);
}

const esPositivo = (valor) => String(valor ?? "").trim() !== "" && Number.isFinite(Number(valor)) && Number(valor) > 0;
const masDeDosDecimales = (valor) => Number(Number(valor).toFixed(2)) !== Number(valor);

export function errorCupo(valor) {
  if (!esPositivo(valor)) return "Escribe hasta cuánto le fías, mayor a 0.";
  return masDeDosDecimales(valor) ? "El cupo admite hasta 2 decimales." : "";
}

export function errorPlazo(valor) {
  return esPositivo(valor) && Number.isInteger(Number(valor)) && Number(valor) <= MAX_PLAZO_DIAS
    ? ""
    : `Escribe los días, entre 1 y ${MAX_PLAZO_DIAS}.`;
}

export function errorAbono(valor, saldo) {
  if (!esPositivo(valor)) return "Escribe cuánto te pagó, mayor a 0.";
  if (masDeDosDecimales(valor)) return "El valor admite hasta 2 decimales.";
  // El IVA deja centavos: quien debe 23.999,99 puede pagar 24.000.
  return Number(valor) >= saldo + 1 ? `No puede ser más de lo que debe: ${pesos(saldo)}.` : "";
}

export function errorFechaAbono(valor, hoy = fechaHoyColombia()) {
  if (!valor) return "Elige la fecha.";
  return valor > hoy ? "La fecha no puede ser futura." : "";
}

export function textoVencimiento(diasVencida) {
  if (diasVencida <= 0) return "";
  return diasVencida === 1 ? "Vencida hace 1 día" : `Vencida hace ${diasVencida} días`;
}

/** Por qué no se le puede fiar `total`; null si alcanza. */
export function motivoSinCredito(credito, total) {
  if (!credito.activo) return `${credito.nombre} no tiene crédito autorizado.`;
  if (total <= credito.disponible) return null;
  return `Esta factura supera el crédito de ${credito.nombre}: le quedan ${pesos(credito.disponible)} de ${pesos(credito.cupo)}.`;
}
