/** Guion de "Registra una compra a un proveedor" (apps/landing/src/data/posGuides.ts). */
import { menu, tarjeta } from "../ayudasPos.js";

export default {
  slug: "pos-registrar-compra",
  producto: "pos",
  titulo: "Registra una compra a un proveedor",
  detalle: "La mercancía entra al inventario con su costo.",
  inicio: "/proveedores",

  async grabar(d, page) {
    await d.paso(1, "Si es un proveedor nuevo, créalo primero en Proveedores.");
    await d.resaltar(page.getByRole("button", { name: "Nuevo proveedor" }).first(), 1600);

    await d.paso(2, "Ve a Compras → Nueva compra y elige el proveedor.");
    await d.clic(menu(page, "Compras"), { pausa: 1200 });
    await d.clic(page.getByRole("link", { name: "Nueva compra" }).first(), { pausa: 1300 });
    await d.seleccionar(page.locator("#compra-proveedor_id"), "Bebidas del Norte S.A.S.");

    await d.paso(3, "Escribe el número y la fecha de su factura o remisión.");
    await d.escribir(page.locator("#compra-numero_factura"), "FV-20931");
    await d.resaltar(page.locator("#compra-fecha"), 1100);

    await d.paso(4, "Agrega los productos con su cantidad y su costo sin IVA, en la presentación en que llegan.");
    const buscador = page.getByPlaceholder("Escanea o busca por nombre o código");
    await d.escribir(buscador, "gaseosa", { pausa: 900 });
    await d.clic(page.getByRole("option", { name: /Paca x24/ }), { pausa: 900 });
    await d.reemplazar(page.locator("#compra-cant-0"), "10");
    await d.reemplazar(page.locator("#compra-costo-0"), "44800");
    await d.escribir(buscador, "agua", { pausa: 900 });
    await d.clic(page.getByRole("option", { name: /Paca x24/ }), { pausa: 900 });
    await d.reemplazar(page.locator("#compra-cant-1"), "5");
    await d.resaltar(tarjeta(page, "Productos").locator("tfoot"), 2000);

    await d.paso(5, "Si ya llegó, «Registrar compra» la entra al inventario. Si no, regístrala como pedido.");
    await d.resaltar(page.getByText("Es un pedido"), 1600);
    await d.clic(page.getByRole("button", { name: "Registrar compra" }), { pausa: 1800 });
    await d.resaltar(tarjeta(page, "Datos del pedido"), 1800);
    await d.paso(null, null);
  },
};
