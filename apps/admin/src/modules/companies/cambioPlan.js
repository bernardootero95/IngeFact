// Que se quiere hacer con el paquete de una empresa que ya tiene uno. La
// pantalla solo presenta; el backend decide si es venta y reinicia el conteo.

export const IGUAL = "igual";
export const RENOVACION = "renovacion";
export const AMPLIACION = "ampliacion";
export const CORRECCION = "correccion";

export const OPCIONES_CAMBIO = [
  { valor: IGUAL, titulo: "Dejarlo igual", ayuda: "No se toca el paquete actual." },
  {
    valor: RENOVACION,
    titulo: "Renovar",
    ayuda: "Paquete nuevo: el contador arranca en cero en este momento y se emite la factura.",
  },
  {
    valor: AMPLIACION,
    titulo: "Ampliar",
    ayuda: "Más documentos en el paquete vigente: el contador sigue como va y se emite la factura.",
  },
  {
    valor: CORRECCION,
    titulo: "Corregir",
    ayuda: "Arreglar un dato mal escrito: no es una venta, no se factura y el contador no se reinicia.",
  },
];

const CAMPOS_EDITABLES = {
  [IGUAL]: [],
  [RENOVACION]: ["maxDocumentos", "precioPaquete", "fechaFin"],
  [AMPLIACION]: ["maxDocumentos", "precioPaquete", "fechaFin"],
  [CORRECCION]: ["maxDocumentos", "fechaInicio", "fechaFin"],
};

/** `cambio` null = la empresa aun no tiene paquete: todo se puede llenar. */
export function esEditable(cambio, campo) {
  return cambio === null || CAMPOS_EDITABLES[cambio].includes(campo);
}

export function hoyColombia(ahora = new Date()) {
  return ahora.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}

export function unAnioDespues(fecha) {
  const [anio, mes, dia] = fecha.split("-");
  // El 29 de febrero no existe el año siguiente.
  return `${Number(anio) + 1}-${mes}-${mes === "02" && dia === "29" ? "28" : dia}`;
}

/** Valores del formulario al elegir una opcion: siempre parte del plan guardado. */
export function camposAlElegir(cambio, planActual, hoy = hoyColombia()) {
  const base = { ...planActual, precioPaquete: "" };
  return cambio === RENOVACION ? { ...base, fechaInicio: hoy, fechaFin: unAnioDespues(hoy) } : base;
}

export function errorAmpliacion(campo, valor, planActual) {
  if (campo === "maxDocumentos" && Number(valor) <= Number(planActual.maxDocumentos)) {
    return `Debe ser mayor a los ${planActual.maxDocumentos} actuales: escribe el total, no solo lo que se suma.`;
  }
  if (campo === "precioPaquete" && valor === "") return "Escribe cuánto se cobra por la ampliación (0 = sin factura).";
  return "";
}

/** Cuerpo de la peticion, o null si no hay que tocar el paquete. */
export function planPayload(cambio, form) {
  if (cambio === IGUAL) return null;
  return {
    ...(cambio && { tipo: cambio }),
    max_documentos: Number(form.maxDocumentos),
    fecha_inicio: form.fechaInicio,
    fecha_fin: form.fechaFin,
    // Vacío = el backend usa el precio de la calculadora.
    ...(cambio !== CORRECCION && form.precioPaquete !== "" && { precio: Number(form.precioPaquete) }),
  };
}
