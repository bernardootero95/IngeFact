/** Formatos y reglas de la conciliacion con Alegra (sin React, con tests). */

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_LARGOS = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export const formatoCop = (valor) =>
  new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(valor ?? 0);

export const formatoNumero = (valor) => new Intl.NumberFormat("es-CO").format(valor ?? 0);

/** "2026-11" -> "nov 26" (ejes del grafico). */
export function mesCorto(mes) {
  const [anio, numero] = mes.split("-");
  return `${MESES[Number(numero) - 1]} ${anio.slice(2)}`;
}

/** "2026-11" -> "Noviembre 2026". */
export function mesLargo(mes) {
  const [anio, numero] = mes.split("-");
  return `${MESES_LARGOS[Number(numero) - 1]} ${anio}`;
}

/** Mes calendario actual en Colombia, "AAAA-MM" (no depende de la zona del navegador). */
export function mesActualColombia(ahora = new Date()) {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(ahora);
  const valor = (tipo) => partes.find((p) => p.type === tipo).value;
  return `${valor("year")}-${valor("month")}`;
}

export const esMesValido = (mes) => /^\d{4}-(0[1-9]|1[0-2])$/.test(mes ?? "");

/**
 * Estado de un mes frente a la factura de Alegra:
 * pendiente (aun no se escribio), cuadra, alegra_mas (Alegra cobra mas
 * documentos de los registrados) o alegra_menos.
 */
export function estadoConciliacion(resumen) {
  const diferencia = resumen?.diferencia_documentos;
  if (diferencia === null || diferencia === undefined) return "pendiente";
  if (diferencia === 0) return "cuadra";
  return diferencia > 0 ? "alegra_mas" : "alegra_menos";
}

export const ETIQUETA_ESTADO = {
  pendiente: "Pendiente",
  cuadra: "Cuadra",
  alegra_mas: "Alegra cobra más",
  alegra_menos: "Alegra cobra menos",
};

/** Variacion porcentual entre dos valores; null si no hay base para compararla. */
export function variacion(actual, anterior) {
  if (!anterior) return null;
  return Math.round(((actual - anterior) / Math.abs(anterior)) * 100);
}

const esPesosValido = (texto) => texto === "" || Number(texto) >= 0;
const MENSAJE_PESOS = "Escribe un valor en pesos, sin puntos ni signos.";

/** Valida los campos del formulario de la factura de Alegra. Devuelve {campo: mensaje}. */
export function validarFacturaAlegra({ documentos, valor, servidor, notas }) {
  const errores = {};
  const doc = String(documentos ?? "").trim();
  if (doc !== "" && !/^\d+$/.test(doc)) errores.documentos = "Escribe un número entero de documentos.";
  if (!esPesosValido(String(valor ?? "").trim())) errores.valor = MENSAJE_PESOS;
  if (!esPesosValido(String(servidor ?? "").trim())) errores.servidor = MENSAJE_PESOS;
  if ((notas ?? "").length > 1000) errores.notas = "Máximo 1000 caracteres.";
  return errores;
}

/** Cuerpo del PUT: vacio -> null. */
export function payloadFacturaAlegra({ documentos, valor, servidor, notas }) {
  const numeroONulo = (v) => {
    const texto = String(v ?? "").trim();
    return texto === "" ? null : Number(texto);
  };
  return {
    documentos_facturados: numeroONulo(documentos),
    valor_facturado: numeroONulo(valor),
    costo_servidor: numeroONulo(servidor),
    notas: (notas ?? "").trim() || null,
  };
}

/** Filtra documentos por tipo y por texto (numero, empresa, NIT o codigo unico), sin tildes. */
export function filtrarDocumentos(documentos, { tipo = "", texto = "" } = {}) {
  const normalizar = (s) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const buscado = normalizar(texto.trim());
  return documentos.filter((d) => {
    if (tipo && d.tipo !== tipo) return false;
    if (!buscado) return true;
    return [d.numero, d.razon_social, d.nit, d.codigo_unico].some((campo) => normalizar(campo).includes(buscado));
  });
}
