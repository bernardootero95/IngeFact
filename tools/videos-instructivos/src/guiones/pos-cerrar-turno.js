/** Guion de "Cierra el turno y cuadra la caja" (apps/landing/src/data/posGuides.ts). */
import { dialogo, menu } from "../ayudasPos.js";

export default {
  slug: "pos-cerrar-turno",
  producto: "pos",
  titulo: "Cierra el turno y cuadra la caja",
  detalle: "Cuenta lo que recibiste en cada medio de pago.",
  inicio: "/caja",

  async grabar(d, page) {
    await d.paso(1, "Al final del día, en Caja, presiona «Cerrar turno».");
    await d.clic(page.getByRole("button", { name: "Cerrar turno" }), { pausa: 1100 });

    await d.paso(2, "Escribe lo contado en cada medio: el efectivo del cajón, los vouchers y las transferencias.");
    await d.resaltar(dialogo(page).getByRole("row", { name: /Efectivo/ }).locator("td").first(), 1800);
    await d.escribir(dialogo(page).locator("#conteo-efectivo"), "229500", { pausa: 900 });
    await d.resaltar(dialogo(page).locator("#conteo-tarjeta_debito"), 1100);

    await d.paso(3, "Revisa la diferencia contra lo esperado: aquí faltan $ 2.000 en efectivo.");
    await d.resaltar(dialogo(page).getByRole("row", { name: /Efectivo/ }).locator("td").last(), 1800);
    await d.paso(3, "Recuenta el cajón y corrige. Si todo coincide, verás «La caja cuadra».");
    await d.reemplazar(dialogo(page).locator("#conteo-efectivo"), "231500", { pausa: 800 });
    await d.resaltar(dialogo(page).getByText("La caja cuadra."), 1800);

    await d.paso(4, "Confirma el cierre. El turno queda guardado con su detalle en Turnos.");
    await d.clic(dialogo(page).getByRole("button", { name: "Cerrar turno" }), { pausa: 1600 });
    await d.clic(menu(page, "Turnos"), { pausa: 1500 });
    await d.clic(page.getByRole("link", { name: "#57" }), { pausa: 1600 });
    await d.resaltar(page.getByRole("table").first(), 2400);
    await d.paso(null, null);
  },
};
