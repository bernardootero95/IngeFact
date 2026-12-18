// Logica pura de la importacion de clientes. La pantalla solo presenta; el
// backend decide que filas se importan.

export const MAX_MB_ARCHIVO = 5;

export function validarArchivoClientes(file) {
  if (!file) return "Elige el archivo de clientes.";
  if (!file.name.toLowerCase().endsWith(".xlsx")) {
    return "Sube un archivo de Excel (.xlsx). Si tienes un .xls o .csv, ábrelo en Excel y guárdalo como .xlsx.";
  }
  if (file.size > MAX_MB_ARCHIVO * 1024 * 1024) {
    return `El archivo pesa más de ${MAX_MB_ARCHIVO} MB. Divídelo en varios archivos.`;
  }
  return "";
}

export function contarClientes(n) {
  return `${n} ${n === 1 ? "cliente" : "clientes"}`;
}

export function tituloRevision({ nuevos, con_error: conError }) {
  if (nuevos.length > 0) return `${contarClientes(nuevos.length)} para importar`;
  return conError.length > 0 ? "Ninguna fila se puede importar todavía" : "No hay clientes nuevos para importar";
}

export function tituloResultado(importados) {
  if (importados === 0) return "No se importaron clientes nuevos";
  return importados === 1 ? "Se importó 1 cliente" : `Se importaron ${importados} clientes`;
}

export function textoExistentes(n) {
  if (n === 0) return "";
  return n === 1
    ? "1 cliente ya estaba registrado y no se modifica."
    : `${n} clientes ya estaban registrados y no se modifican.`;
}
