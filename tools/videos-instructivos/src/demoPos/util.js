/** Ayudantes del API simulado del POS (fechas de Colombia y calculo de la venta). */
export { codigoDemo, qrDian, uuid } from "../demo/util.js";

const FECHA_BOGOTA = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" });

/** Fecha de hoy en Colombia (aaaa-mm-dd). */
export const hoy = () => FECHA_BOGOTA.format(new Date());

export function sumarDias(fecha, dias) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Fecha y hora ISO de hoy en Colombia a las hh:mm. */
export const horaDeHoy = (hhmm) => `${hoy()}T${hhmm}:00-05:00`;
export const ahora = () => new Date().toISOString();

export const TARIFA_IMPUESTO = { iva_19: 19, iva_5: 5, iva_0: 0, inc_8: 8, excluido: 0 };
export const NOMBRE_IMPUESTO = {
  iva_19: "IVA 19 %",
  iva_5: "IVA 5 %",
  iva_0: "IVA 0 % (exento)",
  inc_8: "Impoconsumo 8 %",
  excluido: "Excluido de IVA",
};

// Mismo calculo de packages/utils/src/venta.js del POS (precio con impuestos incluidos).
const peso = (v) => Math.round(v + Number.EPSILON);
const centavos = (v) => Math.round((v + Number.EPSILON) * 100) / 100;

export function calcularLinea({ precio, cantidad, descuento = 0, tarifa = 0 }, descuentoGlobal = 0) {
  const bruto = peso(precio * cantidad);
  const total = peso(bruto * (1 - descuento / 100) * (1 - descuentoGlobal / 100));
  const subtotal = centavos(total / (1 + tarifa / 100));
  return { bruto, descuento: bruto - total, subtotal, impuesto: centavos(total - subtotal), total };
}

export const pagina = (lista, query, tamano = 25) => {
  const page = Number(query.get("page") || 1);
  const size = Number(query.get("size") || tamano);
  return { items: lista.slice((page - 1) * size, page * size), total: lista.length, page, size };
};

export const contiene = (texto, q) =>
  String(texto || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .includes(
      String(q || "")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase(),
    );

export const noEncontrado = (que) => ({ status: 404, body: { detail: `${que} no encontrado.` } });
export const sinContenido = () => ({ status: 204, body: undefined });
