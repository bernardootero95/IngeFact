/** Guion de "Traslada mercancía entre sedes" (apps/landing/src/data/posGuides.ts). */
import { menu, tarjeta } from "../ayudasPos.js";

export default {
  slug: "pos-traslado",
  producto: "pos",
  titulo: "Traslada mercancía entre sedes",
  detalle: "De la bodega a una sede, sin descuadrar el inventario.",
  inicio: "/traslados",

  async grabar(d, page) {
    await d.paso(1, "Ve a Traslados → Nuevo traslado.");
    await d.clic(page.getByRole("link", { name: "Nuevo traslado" }).first(), { pausa: 1300 });

    await d.paso(2, "Elige la sede de origen y la de destino.");
    await d.seleccionar(page.locator("#tras-origen"), "Bodega central");
    await d.seleccionar(page.locator("#tras-destino"), "Norte");

    await d.paso(3, "Agrega los productos y las cantidades que vas a pasar.");
    const buscador = tarjeta(page, "Productos").getByRole("combobox");
    await d.escribir(buscador, "agua", { pausa: 900 });
    await d.clic(page.getByRole("option", { name: /Paca x24/ }), { pausa: 900 });
    await d.reemplazar(tarjeta(page, "Productos").getByLabel(/Cantidad de Agua sin gas 600 ml/), "3");
    await d.escribir(buscador, "café", { pausa: 900 });
    await d.clic(page.getByRole("option", { name: /Café molido 250 g/ }), { pausa: 900 });
    await d.reemplazar(tarjeta(page, "Productos").getByLabel(/Cantidad de Café molido 250 g/), "12");
    await d.resaltar(tarjeta(page, "Productos").locator("table"), 1600);

    await d.paso(4, "Presiona «Registrar traslado»: sale de una sede y entra a la otra en el mismo momento.");
    await d.clic(page.getByRole("button", { name: "Registrar traslado" }), { pausa: 1800 });

    await d.paso(5, "En Inventario ves las existencias de cada sede, y en el kardex todos los movimientos.");
    await d.clic(menu(page, "Inventario"), { pausa: 1500 });
    await d.resaltar(page.getByRole("table").first(), 1500);
    await d.clic(page.getByRole("link", { name: "Kardex" }).nth(1), { pausa: 1800 });
    await d.resaltar(page.getByRole("table").last(), 2000);
    await d.paso(null, null);
  },
};
