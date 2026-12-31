import { filterItems } from "@ingefact/ui";
import { DOCUMENTOS, NOMBRE_PRODUCTO, PUNTO_VENTA } from "./cambioPlan";

/** Mismo umbral que el dashboard (DIAS_ALERTA_VENCIMIENTO_PLAN en la API). */
export const DIAS_POR_VENCER = 30;

export const ESTADOS_PLAN = [
  { value: "vigente", label: "Vigentes" },
  { value: "por_vencer", label: "Por vencer" },
  { value: "vencido", label: "Vencidas" },
  { value: "agotado", label: "Cupo agotado" },
  { value: "sin_plan", label: "Sin plan" },
];

export const PRODUCTOS = [DOCUMENTOS, PUNTO_VENTA].map((value) => ({ value, label: NOMBRE_PRODUCTO[value] }));

export const ESTADOS_EMPRESA = [
  { value: "activo", label: "Activa" },
  { value: "inactivo", label: "Inactiva" },
  { value: "error_alegra", label: "Error en Alegra" },
];

// Orden de gravedad: al ordenar por "Plan" las que requieren accion van primero.
const GRAVEDAD_PLAN = { vencido: 0, agotado: 1, por_vencer: 2, sin_plan: 3, vigente: 4 };

const MS_DIA = 24 * 60 * 60 * 1000;

/** Fecha "AAAA-MM-DD" de hoy en la zona del navegador. */
export const hoyIso = (fecha = new Date()) =>
  `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}-${String(fecha.getDate()).padStart(2, "0")}`;

const diasEntre = (desdeIso, hastaIso) => Math.round((Date.parse(hastaIso) - Date.parse(desdeIso)) / MS_DIA);

/** "2026-10-06" -> "06/10/2026". */
export const formatoFecha = (iso) => (iso ? iso.split("-").reverse().join("/") : "");

export function textoVencimiento(dias) {
  if (dias === null) return "";
  if (dias === 0) return "Vence hoy";
  const cuantos = `${Math.abs(dias)} ${Math.abs(dias) === 1 ? "día" : "días"}`;
  return dias < 0 ? `Venció hace ${cuantos}` : `Vence en ${cuantos}`;
}

export function estadoPlan(sub, hoy) {
  if (!sub) return { estado: "sin_plan", dias: null };
  const dias = diasEntre(hoy, sub.fecha_fin);
  if (dias < 0) return { estado: "vencido", dias };
  // Punto de venta: con bolsas puede seguir vendiendo aunque agote el mes.
  const disponibles = sub.documentos_disponibles ?? sub.max_documentos - sub.documentos_usados;
  if (disponibles <= 0) return { estado: "agotado", dias };
  if (dias <= DIAS_POR_VENCER) return { estado: "por_vencer", dias };
  return { estado: "vigente", dias };
}

/** Un paquete listo para mostrar: su estado, sus días y su consumo. */
export function resumenPaquete(sub, hoy) {
  const { estado, dias } = estadoPlan(sub, hoy);
  const tieneCupo = sub && sub.max_documentos > 0;
  return {
    estado,
    dias,
    usados: sub?.documentos_usados ?? null,
    maximo: sub?.max_documentos ?? null,
    porcentaje: tieneCupo ? Math.round((sub.documentos_usados / sub.max_documentos) * 100) : null,
    plan: sub?.plan_nombre ?? null,
    fechaFin: sub?.fecha_fin ?? null,
  };
}

/**
 * Aplana una empresa de la API en una fila con claves directas, para que la
 * tabla pueda ordenar por cualquier columna (useTableView ordena por clave).
 */
export function aFilaEmpresa(company, hoy = hoyIso()) {
  const documentos = resumenPaquete(company.suscripcion, hoy);
  const puntoVenta = resumenPaquete(company.punto_venta, hoy);
  return {
    ...company,
    nit: `${company.numero_identificacion}-${company.digito_verificacion}`,
    paquetes: { [DOCUMENTOS]: documentos, [PUNTO_VENTA]: puntoVenta },
    gravedad_documentos: GRAVEDAD_PLAN[documentos.estado],
    gravedad_punto_venta: GRAVEDAD_PLAN[puntoVenta.estado],
  };
}

/** "Sin plan" es no tener ninguno; los demás estados, tenerlo en alguno de los paquetes que se miran. */
function tieneEstado(fila, estado, producto) {
  const estados = producto ? [fila.paquetes[producto].estado] : Object.values(fila.paquetes).map((p) => p.estado);
  return estado === "sin_plan" ? estados.every((e) => e === estado) : estados.includes(estado);
}

/** Cuenta filas por estado de plan, para las pestañas de filtro. */
export function contarPorPlan(filas, producto = "") {
  return Object.fromEntries(
    ESTADOS_PLAN.map(({ value }) => [value, filas.filter((f) => tieneEstado(f, value, producto)).length]),
  );
}

const CLAVES_BUSQUEDA = ["razon_social", "nombre_comercial", "numero_identificacion", "correo_electronico"];

export function filtrarEmpresas(filas, { search = "", plan = "", estado = "", producto = "" } = {}) {
  const porPlan = plan ? filas.filter((f) => tieneEstado(f, plan, producto)) : filas;
  const porEstado = estado ? porPlan.filter((f) => f.estado === estado) : porPlan;
  return filterItems(porEstado, CLAVES_BUSQUEDA, search);
}
