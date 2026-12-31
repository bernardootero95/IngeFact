import { DOCUMENTOS, ESTADO_PLAN, alertasPorVencer, estadoPlanDe, paqueteDe, soloPuntoVenta } from "../plan/planEstado";

const NOMBRES_MES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

export const formatoCOP = (valor) =>
  new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(valor ?? 0);

/** Nombre del mes anterior a `hoy` ("octubre"), para "vs. octubre". */
export function nombreMesAnterior(hoy = new Date()) {
  return NOMBRES_MES[(hoy.getMonth() + 11) % 12];
}

/**
 * Variacion del mes actual frente al anterior, en entero redondeado.
 * - null si el mes anterior fue 0 (no hay contra que comparar).
 * - tendencia: "sube" | "baja" | "igual".
 */
export function variacion(actual, anterior) {
  if (!anterior) return null;
  const porcentaje = Math.round(((actual - anterior) / anterior) * 100);
  const tendencia = porcentaje > 0 ? "sube" : porcentaje < 0 ? "baja" : "igual";
  return { porcentaje, tendencia };
}

export function textoVariacion(v, mesAnterior) {
  if (!v) return null;
  const signo = v.porcentaje > 0 ? "+" : "";
  return `${signo}${v.porcentaje} % vs. ${mesAnterior}`;
}

/**
 * Estado de la barra de consumo del plan.
 * tono: "normal" | "aviso" (por vencer) | "critico" (sin cupo o vencido).
 * Devuelve null sin plan.
 */
export function consumoPlan(empresa, producto = DOCUMENTOS) {
  const s = paqueteDe(empresa, producto);
  if (!s) return null;
  const estado = estadoPlanDe(empresa, producto);
  const usados = Math.min(s.documentos_usados, s.max_documentos);
  const porcentaje = s.max_documentos > 0 ? Math.round((usados / s.max_documentos) * 100) : 100;
  let tono = "normal";
  if (estado === ESTADO_PLAN.SIN_CUPO || estado === ESTADO_PLAN.VENCIDO) tono = "critico";
  else if (alertasPorVencer(empresa, producto)) tono = "aviso";
  return {
    usados: s.documentos_usados,
    max: s.max_documentos,
    disponibles: Math.max(s.max_documentos - s.documentos_usados, 0),
    porcentaje,
    diasParaVencer: s.dias_para_vencer,
    fechaFin: s.fecha_fin,
    plan: s.plan_nombre ?? null,
    renueva: s.mes_renueva ?? null,
    bolsas: s.bolsas_disponibles ?? 0,
    tono,
  };
}

export function textoDiasPlan(dias) {
  if (dias == null) return null;
  if (dias < 0) return "Plan vencido";
  if (dias === 0) return "Vence hoy";
  if (dias === 1) return "Vence mañana";
  return `Vence en ${dias} días`;
}

/**
 * Pasos de primeros pasos, en el orden en que se hacen. `kpis` viene de
 * /tenant/dashboard. Ningún paso bloquea a otro: se pueden hacer en cualquier
 * orden. Los `omitible` se pueden omitir (p. ej. una empresa que solo usa
 * aceptación de facturas recibidas); la habilitación no, porque sin ella
 * tampoco se pueden registrar eventos ante la DIAN.
 * Un paso hecho cuenta como hecho aunque se haya omitido antes.
 */
export function pasosConfiguracion(empresa, kpis) {
  const omitidos = new Set(kpis?.pasos_omitidos ?? []);
  const paso = (datos, omitible = true) => ({
    ...datos,
    omitible,
    omitido: omitible && !datos.hecho && omitidos.has(datos.id),
  });
  const conCaja = kpis?.resolucion_caja_configurada != null;
  const pasos = [
    paso(
      {
        id: "alegra",
        titulo: "Habilitar facturación electrónica",
        ayuda: "Completa la habilitación ante la DIAN. La necesitas también para aceptar facturas recibidas.",
        ruta: "/settings/habilitacion",
        hecho: Boolean(empresa?.id_alegra),
      },
      false,
    ),
    paso({
      id: "resolucion",
      titulo: "Configurar la resolución DIAN",
      ayuda: "Registra el prefijo y el rango autorizado.",
      ruta: "/settings/resolution",
      hecho: Boolean(kpis?.resolucion_configurada),
    }),
    conCaja &&
      paso({
        id: "resolucion_caja",
        titulo: "Configurar la resolución de Punto de venta",
        ayuda: "La caja factura con su propia resolución y prefijo.",
        ruta: "/settings/resolution?tab=punto-de-venta",
        hecho: kpis.resolucion_caja_configurada,
      }),
    paso({
      id: "cliente",
      titulo: "Registrar tu primer cliente",
      ayuda: "Los datos de a quién le vas a facturar.",
      ruta: "/customers/new",
      hecho: (kpis?.clientes_registrados ?? 0) > 0,
    }),
    paso({
      id: "producto",
      titulo: "Crear tu primer producto o servicio",
      ayuda: "Lo que vendes, con su precio e impuesto.",
      ruta: "/products/new",
      hecho: (kpis?.productos_registrados ?? 0) > 0,
    }),
    paso({
      id: "factura",
      titulo: "Emitir tu primera factura",
      ayuda: "Queda lista cuando la DIAN la acepta.",
      ruta: "/invoices/new",
      hecho: Boolean(kpis?.tiene_facturas),
    }),
  ].filter(Boolean);
  // Con solo Punto de venta no se factura desde la oficina.
  return soloPuntoVenta(empresa) ? pasos.filter(({ id }) => id !== "resolucion" && id !== "factura") : pasos;
}

/** Hecho u omitido: ya no queda pendiente. */
export const pasoResuelto = (paso) => paso.hecho || paso.omitido;

export const configuracionCompleta = (pasos) => pasos.every(pasoResuelto);

/** Pasos que aún se pueden omitir (pendientes y omitibles). */
export const pasosOmitiblesPendientes = (pasos) => pasos.filter((p) => p.omitible && !pasoResuelto(p));

export const pasosOmitidos = (pasos) => pasos.filter((p) => p.omitido);
