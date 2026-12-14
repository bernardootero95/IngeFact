/** Guion de "Consulta tus reportes de ventas" (apps/landing/src/data/posGuides.ts). */
import { tarjeta } from "../ayudasPos.js";

export default {
  slug: "pos-reportes",
  producto: "pos",
  titulo: "Consulta tus reportes de ventas",
  detalle: "Por día, sede, caja, cajero y medio de pago.",
  inicio: "/reportes",

  async grabar(d, page) {
    await d.paso(1, "Ve a Reportes y elige el periodo. Con varias sedes o cajas, filtra por la que quieras.");
    await d.clic(page.getByRole("button", { name: "Este mes" }), { pausa: 1200 });
    await d.resaltar(page.locator("#rep-sede"), 900);
    await d.resaltar(page.locator("#rep-caja"), 900);

    await d.paso(2, "Revisa el resumen: ventas netas, devoluciones, ticket promedio y utilidad.");
    await d.resaltar(page.getByText("Ventas netas", { exact: true }).first().locator("xpath=ancestor::div[contains(@class,'grid')][1]"), 2400);

    await d.paso(3, "Consulta las ventas por día, por medio de pago, por cajero y el estado ante la DIAN.");
    await d.resaltar(tarjeta(page, "Ventas por día"), 1800);
    await d.resaltar(tarjeta(page, "Medios de pago"), 1500);
    await d.resaltar(tarjeta(page, "Documentos"), 1500);
    await d.resaltar(tarjeta(page, "Por cajero"), 1400);

    await d.paso(4, "Desde el plan Pro, revisa la utilidad por producto y por categoría.");
    await d.resaltar(tarjeta(page, "Productos"), 2000);
    await d.resaltar(tarjeta(page, "Categorías"), 1500);

    await d.paso(5, "Descarga el Excel con todas las hojas del reporte.");
    await d.clic(page.getByRole("button", { name: "Descargar Excel" }), { pausa: 1800 });
    await d.paso(null, null);
  },
};
