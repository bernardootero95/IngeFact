// Qué se puede hacer con cada paquete de una empresa y qué se le manda a la
// API. La pantalla solo presenta: el backend decide si es venta y si reinicia
// el conteo.
import { calcularPrecio } from "../pricing/pricingCalculator";

export const DOCUMENTOS = "documentos";
export const PUNTO_VENTA = "punto_venta";

export const NOMBRE_PRODUCTO = { [DOCUMENTOS]: "Documentos", [PUNTO_VENTA]: "Punto de venta" };

export const NUEVO = "nuevo";
export const RENOVACION = "renovacion";
export const AMPLIACION = "ampliacion";
export const CORRECCION = "correccion";
export const BOLSA = "bolsa";

export const ACCIONES = {
  [NUEVO]: { boton: "Vender paquete", titulo: "Vender paquete", ayuda: "Se activa de inmediato y se emite su factura." },
  [RENOVACION]: {
    boton: "Renovar",
    titulo: "Renovar",
    ayuda: "Paquete nuevo: el contador arranca en cero en este momento y se emite la factura.",
  },
  [AMPLIACION]: {
    boton: "Ampliar",
    titulo: "Ampliar",
    ayuda: "Más documentos en el paquete vigente: el contador sigue como va y se emite la factura.",
  },
  [CORRECCION]: {
    boton: "Corregir",
    titulo: "Corregir",
    ayuda: "Arreglar un dato mal escrito: no es una venta, no se factura y el contador no se reinicia.",
  },
  [BOLSA]: {
    boton: "Vender bolsa",
    titulo: "Vender bolsa de documentos",
    ayuda: "Se gasta solo cuando se agota el cupo del mes y no se vence mientras el plan siga activo.",
  },
};

/** Acciones que aplican hoy al paquete (null = la empresa no lo tiene). */
export function accionesDisponibles(producto, paquete) {
  if (!paquete) return [NUEVO];
  if (paquete.dias_para_vencer < 0) return [RENOVACION, CORRECCION];
  return [RENOVACION, AMPLIACION, ...(producto === PUNTO_VENTA ? [BOLSA] : []), CORRECCION];
}

export const esVenta = (accion) => accion !== CORRECCION;

const CAMPOS = {
  [DOCUMENTOS]: {
    [NUEVO]: ["maxDocumentos", "precio", "fechaInicio", "fechaFin"],
    [RENOVACION]: ["maxDocumentos", "precio", "fechaFin"],
    [AMPLIACION]: ["maxDocumentos", "precio", "fechaFin"],
    [CORRECCION]: ["maxDocumentos", "fechaInicio", "fechaFin"],
  },
  [PUNTO_VENTA]: {
    [NUEVO]: ["planId", "precio", "fechaInicio", "fechaFin"],
    [RENOVACION]: ["planId", "precio", "fechaFin"],
    [AMPLIACION]: ["planId", "precio"],
    [CORRECCION]: ["planId", "fechaInicio", "fechaFin"],
    [BOLSA]: ["bolsaId", "precio"],
  },
};

export const camposDe = (producto, accion) => CAMPOS[producto][accion];

export function hoyColombia(ahora = new Date()) {
  return ahora.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}

export function unAnioDespues(fecha) {
  const [anio, mes, dia] = fecha.split("-");
  // El 29 de febrero no existe el año siguiente.
  return `${Number(anio) + 1}-${mes}-${mes === "02" && dia === "29" ? "28" : dia}`;
}

function diaAnterior(fecha) {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Último día por defecto. Los planes de Punto de venta terminan el día antes
 * de cumplir el año (12 cupos exactos) y, al renovar antes de tiempo,
 * conservan los días que les quedaban.
 */
export function fechaFinSugerida(producto, inicio, paquete = null) {
  if (producto === DOCUMENTOS) return unAnioDespues(inicio);
  if (paquete && paquete.fecha_fin >= inicio) return unAnioDespues(paquete.fecha_fin);
  return diaAnterior(unAnioDespues(inicio));
}

/** Valores con los que abre el formulario: siempre parte del paquete guardado. */
export function valoresIniciales(producto, accion, paquete, hoy = hoyColombia()) {
  const nuevoPeriodo = accion === NUEVO || accion === RENOVACION;
  return {
    maxDocumentos: paquete ? String(paquete.max_documentos) : "",
    // Al ampliar hay que elegir otro plan: el actual no sirve.
    planId: accion === AMPLIACION ? "" : (paquete?.plan_id ?? ""),
    bolsaId: "",
    precio: "",
    fechaInicio: nuevoPeriodo ? hoy : (paquete?.fecha_inicio ?? hoy),
    fechaFin: nuevoPeriodo
      ? fechaFinSugerida(producto, hoy, accion === RENOVACION ? paquete : null)
      : (paquete?.fecha_fin ?? ""),
  };
}

/** Planes que se pueden elegir: los que están a la venta y, al corregir, también el que ya tiene. */
export function planesElegibles(planes, accion, paquete) {
  if (accion === AMPLIACION) return planes.filter((p) => p.activo && p.documentos_mes > paquete.max_documentos);
  if (accion === CORRECCION) return planes.filter((p) => p.activo || p.id === paquete.plan_id);
  return planes.filter((p) => p.activo);
}

/**
 * Precio de lista de lo elegido, o null si no hay uno. En Punto de venta la
 * ampliación propone la diferencia entre los dos planes; en Documentos no hay
 * regla para ampliar: lo escribe el admin.
 */
export function precioSugerido({ producto, accion, valores, planes = [], bolsas = [], paquete = null }) {
  if (accion === BOLSA) return bolsas.find((b) => b.id === valores.bolsaId)?.precio ?? null;
  if (producto === DOCUMENTOS) {
    if (accion === AMPLIACION || !(Number(valores.maxDocumentos) > 0)) return null;
    return calcularPrecio(Number(valores.maxDocumentos)).precio;
  }
  const plan = planes.find((p) => p.id === valores.planId);
  if (!plan) return null;
  if (accion !== AMPLIACION) return plan.precio_anual;
  const actual = planes.find((p) => p.id === paquete?.plan_id);
  return Math.max(plan.precio_anual - (actual?.precio_anual ?? 0), 0);
}

/** Precio con el que se va a facturar: el escrito o, si se dejó vacío, el de lista. */
export const precioFinal = (valores, sugerido) => (valores.precio === "" ? sugerido : Number(valores.precio));

function errorCampo(campo, valores, { producto, accion, paquete, sugerido, hoy }) {
  const valor = valores[campo];
  switch (campo) {
    case "maxDocumentos":
      if (valor === "") return "Escribe cuántos documentos incluye.";
      if (!/^\d+$/.test(valor) || Number(valor) <= 0) return "Debe ser un número entero mayor a 0.";
      if (accion === AMPLIACION && Number(valor) <= paquete.max_documentos)
        return `Debe ser mayor a los ${paquete.max_documentos} actuales: escribe el total, no solo lo que se suma.`;
      return "";
    case "planId":
      return valor ? "" : "Elige un plan.";
    case "bolsaId":
      return valor ? "" : "Elige una bolsa.";
    case "precio":
      // En Punto de venta el precio sale del plan o la bolsa: mientras falte, el error es ese.
      if (valor === "") return sugerido === null && producto === DOCUMENTOS ? "Escribe cuánto se cobra (0 = sin factura)." : "";
      return Number(valor) >= 0 ? "" : "Debe ser un valor positivo.";
    case "fechaInicio":
      if (!valor) return "Elige la fecha de inicio.";
      return accion === RENOVACION && valor > hoy ? "La renovación no puede iniciar en una fecha futura." : "";
    case "fechaFin":
      if (!valor) return "Elige la fecha final.";
      return valor <= valores.fechaInicio ? "Debe ser posterior al inicio." : "";
    default:
      return "";
  }
}

/** Errores de los campos que se ven, solo los que tienen. */
export function erroresDe(producto, accion, valores, { paquete = null, sugerido = null, hoy = hoyColombia() } = {}) {
  const contexto = { producto, accion, paquete, sugerido, hoy };
  return Object.fromEntries(
    camposDe(producto, accion)
      .map((campo) => [campo, errorCampo(campo, valores, contexto)])
      .filter(([, error]) => error),
  );
}

/** Cuerpo de la petición. Una venta siempre lleva el precio que se confirmó en pantalla. */
export function payloadCambio(producto, accion, valores, sugerido) {
  const precio = esVenta(accion) ? { precio: precioFinal(valores, sugerido) } : {};
  if (accion === BOLSA) return { bolsa_id: valores.bolsaId, ...precio };
  return {
    ...(accion !== NUEVO && { tipo: accion }),
    ...(producto === DOCUMENTOS ? { max_documentos: Number(valores.maxDocumentos) } : { plan_id: valores.planId }),
    fecha_inicio: valores.fechaInicio,
    fecha_fin: valores.fechaFin,
    ...precio,
  };
}

/**
 * Lo que se ha cobrado por el periodo vigente del paquete (la venta y sus
 * ampliaciones, sin bolsas); null si no quedó registrado.
 */
export function vendidoEnElPeriodo(producto, paquete, ventas) {
  const delPeriodo = ventas.filter(
    (v) => v.producto === producto && !v.es_bolsa && v.fecha_inicio === paquete.fecha_inicio,
  );
  return delPeriodo.length ? delPeriodo.reduce((suma, v) => suma + v.precio, 0) : null;
}
