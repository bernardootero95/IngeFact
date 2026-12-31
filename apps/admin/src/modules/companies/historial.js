// Texto de cada movimiento del historial de la empresa.
import { formatoCop, formatoNumero } from "../conciliacion/conciliacion";
import { DOCUMENTOS, NOMBRE_PRODUCTO, PUNTO_VENTA } from "./cambioPlan";
import { formatoFecha } from "./companyRows";

const TITULOS = {
  plan_nuevo: "Vendió el paquete",
  plan_renovado: "Renovó el paquete",
  plan_ampliado: "Amplió el paquete",
  plan_corregido: "Corrigió el paquete",
  bolsa_vendida: "Vendió una bolsa",
  empresa_suspendida: "Suspendió la empresa",
  empresa_reactivada: "Reactivó la empresa",
};

export function tituloMovimiento({ accion, detalle }) {
  const titulo = TITULOS[accion] ?? accion;
  const producto = NOMBRE_PRODUCTO[detalle?.producto];
  return producto ? `${titulo} · ${producto}` : titulo;
}

const cupo = (d, producto) =>
  `${formatoNumero(d.max_documentos)} documentos${producto === PUNTO_VENTA ? " al mes" : ""}`;
const vigencia = (d) => `${formatoFecha(d.fecha_inicio)} – ${formatoFecha(d.fecha_fin)}`;

/** Lo que quedó y, si se corrigió o amplió, solo lo que era distinto antes. */
export function detalleMovimiento({ accion, detalle }) {
  if (!detalle?.max_documentos) return [];
  const { producto = DOCUMENTOS, antes, precio } = detalle;
  if (accion === "bolsa_vendida") return [[detalle.plan, precio != null && formatoCop(precio)].filter(Boolean).join(" · ")];

  const lineas = [
    [detalle.plan, cupo(detalle, producto), detalle.fecha_fin && vigencia(detalle), precio != null && formatoCop(precio)]
      .filter(Boolean)
      .join(" · "),
  ];
  if (antes) {
    const cambios = [
      antes.max_documentos !== detalle.max_documentos && cupo(antes, producto),
      (antes.fecha_inicio !== detalle.fecha_inicio || antes.fecha_fin !== detalle.fecha_fin) && vigencia(antes),
    ].filter(Boolean);
    if (cambios.length) lineas.push(`Antes: ${cambios.join(" · ")}`);
  }
  return lineas;
}
