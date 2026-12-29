// Logica pura de la importacion de terceros (clientes, proveedores) desde
// Excel. La pantalla solo presenta; el backend decide que filas se importan.
// `tipo` trae los nombres para los textos: { singular, plural }.

export const MAX_MB_ARCHIVO = 5;

export function validarArchivo(tipo, file) {
  if (!file) return `Elige el archivo de ${tipo.plural}.`;
  if (!file.name.toLowerCase().endsWith(".xlsx")) {
    return "Sube un archivo de Excel (.xlsx). Si tienes un .xls o .csv, ábrelo en Excel y guárdalo como .xlsx.";
  }
  if (file.size > MAX_MB_ARCHIVO * 1024 * 1024) {
    return `El archivo pesa más de ${MAX_MB_ARCHIVO} MB. Divídelo en varios archivos.`;
  }
  return "";
}

export function conMayuscula(texto) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function contar(tipo, n) {
  return `${n} ${n === 1 ? tipo.singular : tipo.plural}`;
}

export function tituloRevision(tipo, { nuevos, con_error: conError }) {
  if (nuevos.length > 0) return `${contar(tipo, nuevos.length)} para importar`;
  return conError.length > 0
    ? "Ninguna fila se puede importar todavía"
    : `No hay ${tipo.plural} nuevos para importar`;
}

export function tituloResultado(tipo, importados) {
  if (importados === 0) return `No se importaron ${tipo.plural} nuevos`;
  return `${importados === 1 ? "Se importó" : "Se importaron"} ${contar(tipo, importados)}`;
}

export function textoExistentes(tipo, n) {
  if (n === 0) return "";
  return n === 1
    ? `1 ${tipo.singular} ya estaba registrado y no se modifica.`
    : `${n} ${tipo.plural} ya estaban registrados y no se modifican.`;
}
