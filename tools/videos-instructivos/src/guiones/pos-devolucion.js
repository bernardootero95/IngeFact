/** Guion de "Recibe una devolución" (apps/landing/src/data/posGuides.ts). */
import { dialogo, tarjeta } from "../ayudasPos.js";

export default {
  slug: "pos-devolucion",
  producto: "pos",
  titulo: "Recibe una devolución",
  detalle: "Con nota crédito ante la DIAN si la venta fue facturada.",
  inicio: "/ventas",

  async grabar(d, page) {
    await d.paso(1, "Ve a Ventas y abre la venta.");
    await d.esperar(600);
    await d.clic(page.getByRole("link", { name: "#1240" }), { pausa: 1500 });

    await d.paso(2, "Presiona «Devolver».");
    await d.clic(page.getByRole("button", { name: "Devolver" }), { pausa: 1000 });

    await d.paso(3, "Escribe cuánto se devuelve de cada producto: toda la venta o solo una parte.");
    await d.escribir(dialogo(page).getByLabel("Cantidad de Pan tajado 500 g que se devuelve"), "1", { pausa: 900 });
    await d.resaltar(dialogo(page).getByRole("button", { name: "Todo" }).first(), 1100);

    await d.paso(4, "Escribe el motivo y elige en qué medio se le devuelve el dinero al cliente.");
    await d.escribir(dialogo(page).locator("#dev-motivo"), "Producto vencido");
    await d.seleccionar(dialogo(page).locator("#dev-medio"), "Nequi");
    await d.paso(4, "La devolución la autoriza un usuario con su PIN, como el administrador.");
    await d.seleccionar(dialogo(page).locator("#dev-aut-usuario"), { index: 1 });
    await d.escribir(dialogo(page).locator("#dev-aut-pin"), "1234");

    await d.paso(5, "Confirma. Si la venta tenía factura electrónica, sale la nota crédito ante la DIAN.");
    await d.clic(dialogo(page).getByRole("button", { name: "Emitir nota crédito" }), { pausa: 1800 });

    await d.paso(6, "Se imprime el comprobante para el cliente, y la devolución queda en la venta.");
    await d.resaltar(tarjeta(page, "Devoluciones"), 2600);
    await d.paso(null, null);
  },
};
