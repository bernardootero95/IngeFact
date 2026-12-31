// Los dos formularios del catálogo (plan y bolsa) son iguales: solo cambian
// los campos, así que se describen aquí y los pinta CatalogoFormPage.
import {
  guardarBolsaPuntoVenta,
  guardarPlanPuntoVenta,
  listBolsasPuntoVenta,
  listPlanesPuntoVenta,
} from "@ingefact/core-api";
import { MESES_PLAN } from "./margen";

const nombre = { id: "nombre", etiqueta: "Nombre *", maxLength: 100, className: "md:col-span-2" };

export const PLAN = {
  tituloNuevo: "Nuevo plan",
  listar: listPlanesPuntoVenta,
  guardar: guardarPlanPuntoVenta,
  campos: [
    { ...nombre, placeholder: "Ej: Pequeña" },
    { id: "documentos_mes", etiqueta: "Documentos al mes *", type: "number", entero: true },
    { id: "precio_anual", etiqueta: "Precio al año (COP) *", type: "number" },
    { id: "max_cajas", etiqueta: "Cajas incluidas *", type: "number", entero: true, inicial: "1" },
    {
      id: "max_sedes",
      etiqueta: "Sedes incluidas *",
      type: "number",
      entero: true,
      inicial: "1",
      ayuda: "Hoy todas las empresas usan una caja y una sede.",
    },
    {
      id: "descripcion",
      etiqueta: "Descripción",
      multilinea: true,
      opcional: true,
      maxLength: 300,
      rows: 2,
      className: "md:col-span-2",
    },
  ],
  activo: "A la venta. Si lo apagas deja de ofrecerse; quien ya lo tiene lo conserva.",
  paraMargen: (f) => ({ precio: Number(f.precio_anual), documentos: Number(f.documentos_mes) * MESES_PLAN }),
};

export const BOLSA_CATALOGO = {
  tituloNuevo: "Nueva bolsa",
  listar: listBolsasPuntoVenta,
  guardar: guardarBolsaPuntoVenta,
  campos: [
    { ...nombre, placeholder: "Ej: Bolsa de 500 documentos" },
    { id: "cantidad", etiqueta: "Documentos *", type: "number", entero: true },
    { id: "precio", etiqueta: "Precio (COP) *", type: "number" },
  ],
  activo: "A la venta. Si la apagas deja de ofrecerse; quien ya la compró la conserva.",
  paraMargen: (f) => ({ precio: Number(f.precio), documentos: Number(f.cantidad) }),
};

export function valoresDe(config, item = null) {
  const valores = Object.fromEntries(
    config.campos.map(({ id, inicial = "" }) => [id, item ? String(item[id] ?? "") : inicial]),
  );
  return { ...valores, activo: item?.activo ?? true };
}

export function errorDe(campo, valor) {
  const texto = valor.trim();
  if (!texto) return campo.opcional ? "" : "Este dato es obligatorio.";
  if (campo.type !== "number") return "";
  if (campo.entero) return /^\d+$/.test(texto) && Number(texto) > 0 ? "" : "Debe ser un número entero mayor a 0.";
  return Number(texto) >= 0 ? "" : "Debe ser un valor positivo.";
}

export function payloadDe(config, form) {
  const valores = config.campos.map(({ id, type }) => [id, type === "number" ? Number(form[id]) : form[id].trim()]);
  return { ...Object.fromEntries(valores), activo: form.activo };
}
