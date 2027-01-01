/**
 * Estado comercial de los paquetes de la empresa tal como los calcula la API
 * (EmpresaDetailResponse.suscripcion y .punto_venta, ver domain/estado_plan.py).
 */
export const ESTADO_PLAN = {
  VIGENTE: "vigente",
  SIN_CUPO: "sin_cupo",
  VENCIDO: "vencido",
  SIN_PLAN: "sin_plan",
};

export const DOCUMENTOS = "documentos";
export const PUNTO_VENTA = "punto_venta";

// Mismo numero que la landing (apps/landing/src/lib/whatsapp.ts).
export const WHATSAPP_NUMERO = "573046402211";

/** El paquete de un producto, o null si la empresa no lo tiene. */
export function paqueteDe(empresa, producto) {
  return (producto === PUNTO_VENTA ? empresa?.punto_venta : empresa?.suscripcion) ?? null;
}

/** Productos que tiene la empresa, vigentes o no. */
export const productosDe = (empresa) => [DOCUMENTOS, PUNTO_VENTA].filter((p) => paqueteDe(empresa, p));

/** Solo compró Punto de venta: los pasos y resoluciones de la oficina no le aplican. */
export const soloPuntoVenta = (empresa) => Boolean(paqueteDe(empresa, PUNTO_VENTA)) && !paqueteDe(empresa, DOCUMENTOS);

export function estadoPlanDe(empresa, producto = DOCUMENTOS) {
  return paqueteDe(empresa, producto)?.estado_plan ?? ESTADO_PLAN.SIN_PLAN;
}

/** La app se cierra solo si todos sus paquetes vencieron (igual que la API: mensaje_plan_vencido). */
export function todoVencido(empresa) {
  const productos = productosDe(empresa);
  return productos.length > 0 && productos.every((p) => estadoPlanDe(empresa, p) === ESTADO_PLAN.VENCIDO);
}

export function enlaceWhatsApp(empresa, pedido) {
  const quien = empresa ? `${empresa.razon_social} (NIT ${empresa.numero_identificacion})` : "un cliente de IngeFact";
  return `https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(`Hola, soy ${quien}. Quiero ${pedido}.`)}`;
}

export function enlaceCompraPaquete(empresa, { renovar = false, producto = DOCUMENTOS } = {}) {
  if (producto === PUNTO_VENTA) {
    return enlaceWhatsApp(empresa, renovar ? "renovar mi plan de Punto de venta" : "comprar más documentos para mi Punto de venta");
  }
  return enlaceWhatsApp(empresa, `${renovar ? "renovar mi paquete" : "adquirir un nuevo paquete"} de documentos de IngeFact`);
}

// Mismos umbrales que el admin (30 dias, companyRows.js) y que los correos de
// alerta de cupo (90 % de Documentos y 80 % del mes, suscripcion_service.py).
export const DIAS_AVISO_VENCIMIENTO = 30;
export const FRACCION_AVISO = { [DOCUMENTOS]: 0.1, [PUNTO_VENTA]: 0.2 };

/**
 * Lo que esta por terminar de un paquete vigente (sin cupo y vencido tienen
 * sus propios avisos):
 * - fecha: vence en DIAS_AVISO_VENCIMIENTO dias o menos.
 * - documentos: le queda poco del paquete o, en Punto de venta, del cupo del
 *   mes (`bolsas` es lo que tiene ademas de ese cupo).
 * Devuelve null si no hay nada que avisar.
 */
export function alertasPorVencer(empresa, producto = DOCUMENTOS) {
  const s = paqueteDe(empresa, producto);
  if (!s || s.estado_plan !== ESTADO_PLAN.VIGENTE) return null;

  const dias = s.dias_para_vencer;
  const fecha = dias != null && dias <= DIAS_AVISO_VENCIMIENTO ? { dias, fechaFin: s.fecha_fin } : null;

  const restantes = Math.max(s.max_documentos - s.documentos_usados, 0);
  const umbral = Math.max(Math.ceil(s.max_documentos * FRACCION_AVISO[producto]), 1);
  const bolsas = s.bolsas_disponibles ?? 0;
  const documentos = restantes <= umbral ? { restantes, max: s.max_documentos, ...(bolsas > 0 && { bolsas }) } : null;

  return fecha || documentos ? { fecha, documentos } : null;
}

const cuantosDocumentos = (n) => (n === 1 ? "1 documento" : `${n.toLocaleString("es-CO")} documentos`);

export function textoVencimiento({ dias, fechaFin }) {
  if (dias <= 0) return `Tu plan vence hoy (${formatoFecha(fechaFin)}).`;
  if (dias === 1) return `Tu plan vence mañana (${formatoFecha(fechaFin)}).`;
  return `Tu plan vence en ${dias} días, el ${formatoFecha(fechaFin)}.`;
}

export function textoDocumentos({ restantes, max, bolsas = 0 }, producto = DOCUMENTOS) {
  const donde = producto === PUNTO_VENTA ? "para vender este mes" : "en tu paquete";
  if (restantes === 0) return `Agotaste los ${max.toLocaleString("es-CO")} de este mes y estás usando tus bolsas: te quedan ${cuantosDocumentos(bolsas)}.`;
  const enBolsas = bolsas > 0 ? ` Además tienes ${cuantosDocumentos(bolsas)} en bolsas.` : "";
  return `Te queda${restantes === 1 ? "" : "n"} ${cuantosDocumentos(restantes)} de ${max.toLocaleString("es-CO")} ${donde}.${enBolsas}`;
}

export function tituloPorVencer({ fecha, documentos }) {
  if (fecha && documentos) return "Tu plan está por terminar";
  return fecha ? "Tu plan vence pronto" : "Te quedan pocos documentos";
}

function avisoVencido(producto, s) {
  const cuando = `Venció el ${formatoFecha(s.fecha_fin)}.`;
  return producto === PUNTO_VENTA
    ? {
        titulo: "Tu plan de Punto de venta venció",
        textos: [`${cuando} No podrás vender en la caja, registrar compras ni ajustar tu inventario hasta que lo renueves; el resto de IngeFact sigue funcionando.`],
      }
    : {
        titulo: "Tu paquete de Documentos venció",
        textos: [
          `${cuando} No podrás emitir facturas, notas, documentos soporte, nómina ni eventos desde IngeFact hasta que lo renueves; tu Punto de venta sigue funcionando.`,
        ],
      };
}

function avisoSinCupo(producto, s) {
  const max = s.max_documentos.toLocaleString("es-CO");
  if (producto === PUNTO_VENTA) {
    const cuando = s.mes_renueva ? `, o hasta que el cupo se renueve el ${formatoFecha(s.mes_renueva)}` : "";
    return {
      titulo: "Se agotó tu cupo de Punto de venta",
      textos: [
        `Usaste los ${max} documentos de este mes. No podrás vender en la caja hasta que compres una bolsa o te pases a un plan mayor${cuando}.`,
      ],
    };
  }
  return {
    titulo: "Te quedaste sin documentos",
    textos: [
      `Usaste los ${max} documentos de tu paquete. Puedes seguir consultando tu información, pero no podrás emitir facturas, notas, documentos soporte, nómina ni eventos hasta que adquieras un nuevo paquete.`,
      `Tu plan sigue vigente hasta el ${formatoFecha(s.fecha_fin)}.`,
    ],
  };
}

function avisoPorVencer(producto, alertas) {
  const { fecha, documentos } = alertas;
  const titulo = tituloPorVencer(alertas);
  const textos = [fecha && textoVencimiento(fecha), documentos && textoDocumentos(documentos, producto)].filter(Boolean);
  if (producto === PUNTO_VENTA) return { titulo: `Punto de venta: ${titulo.charAt(0).toLowerCase()}${titulo.slice(1)}`, textos };
  const consecuencia = fecha
    ? "Al vencer el plan pierdes los documentos que no hayas usado."
    : "Cuando se acaben no podrás emitir documentos ante la DIAN.";
  return { titulo, textos: [...textos, `${consecuencia} Renueva a tiempo para seguir facturando sin interrupciones.`] };
}

const TONO_AVISO = { vencido: "danger", sin_cupo: "warning", por_vencer: "info" };

/**
 * Todo lo que hay que decirle a la empresa sobre sus paquetes, uno por
 * producto a lo sumo: {id, producto, tono, titulo, textos, accion, enlace}.
 * Lo usan el aviso al ingresar y los del inicio.
 */
export function avisosDePlan(empresa) {
  return productosDe(empresa).flatMap((producto) => {
    const s = paqueteDe(empresa, producto);
    const alertas = alertasPorVencer(empresa, producto);
    const casos = {
      [ESTADO_PLAN.VENCIDO]: () => ["vencido", avisoVencido(producto, s)],
      [ESTADO_PLAN.SIN_CUPO]: () => ["sin_cupo", avisoSinCupo(producto, s)],
    };
    const [tipo, aviso] = casos[s.estado_plan]?.() ?? (alertas ? ["por_vencer", avisoPorVencer(producto, alertas)] : []);
    if (!tipo) return [];
    // En Punto de venta, sin cupo o con poco se compra una bolsa; si el problema es la fecha, se renueva.
    const renovar = tipo === "vencido" || (tipo === "por_vencer" && (producto === DOCUMENTOS || Boolean(alertas.fecha)));
    const accion = renovar ? (producto === PUNTO_VENTA ? "Renovar plan" : "Renovar paquete") : producto === PUNTO_VENTA ? "Comprar documentos" : "Comprar paquete";
    return [
      { id: `${producto}:${tipo}`, producto, tono: TONO_AVISO[tipo], ...aviso, accion, enlace: enlaceCompraPaquete(empresa, { renovar, producto }) },
    ];
  });
}

/** "2026-10-06" -> "06/10/2026" sin pasar por Date (evita el corrimiento de zona). */
export function formatoFecha(iso) {
  if (!iso) return "";
  const [anio, mes, dia] = String(iso).slice(0, 10).split("-");
  return `${dia}/${mes}/${anio}`;
}

/**
 * El aviso de plan se muestra una vez por ingreso: se recuerda en
 * sessionStorage, que se limpia al cerrar la pestaña. Si el navegador no deja
 * usarlo (modo privado estricto), se muestra siempre.
 */
const CLAVE_AVISO = "ingefact_aviso_plan";

const storageDeSesion = () => globalThis.sessionStorage;

export function avisoPendiente(empresaId, estado, storage = storageDeSesion()) {
  try {
    return storage.getItem(CLAVE_AVISO) !== `${empresaId}:${estado}`;
  } catch {
    return true;
  }
}

export function marcarAvisoVisto(empresaId, estado, storage = storageDeSesion()) {
  try {
    storage.setItem(CLAVE_AVISO, `${empresaId}:${estado}`);
  } catch {
    // Sin storage el aviso vuelve a salir en la siguiente pantalla; no es grave.
  }
}

/** Documentos con CUFE/CUDE/CUDS/CUNE ya existen en la DIAN: tienen PDF y XML reales. */
export function tieneArchivosDian(documento) {
  return Boolean(documento.cufe || documento.cude || documento.cuds || documento.cune);
}
