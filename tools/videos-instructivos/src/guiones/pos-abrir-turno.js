/** Guion de "Abre el turno de caja" (apps/landing/src/data/posGuides.ts). */
import { dialogo, menu } from "../ayudasPos.js";

export default {
  slug: "pos-abrir-turno",
  producto: "pos",
  titulo: "Abre el turno de caja",
  detalle: "Cuenta la base del cajón antes de la primera venta.",
  inicio: "/inicio",
  opciones: { sinTurno: true, sinCajaGuardada: true },

  async grabar(d, page) {
    await d.paso(1, "Entra a Caja. La primera vez en ese equipo, elige con qué caja va a vender.");
    await d.clic(menu(page, "Caja"), { pausa: 1300 });
    await d.clic(dialogo(page).getByRole("group", { name: "Principal" }).getByRole("button", { name: /Caja 1/ }), { pausa: 1300 });

    await d.paso(2, "Cuenta el efectivo con que arranca el cajón y escríbelo en «Base en efectivo».");
    await d.escribir(page.locator("#turno-base"), "200000", { pausa: 800 });

    await d.paso(3, "Presiona «Abrir turno»: la caja queda lista para vender.");
    await d.clic(page.getByRole("button", { name: "Abrir turno" }), { pausa: 1800 });
    await d.resaltar(page.getByRole("combobox", { name: "Producto (F2)" }), 1500);

    await d.paso(4, "Si sacas o metes efectivo durante el día, regístralo en «Efectivo» con su motivo y su valor.");
    await d.clic(page.getByRole("button", { name: "Efectivo", exact: true }), { pausa: 900 });
    await d.escribir(dialogo(page).locator("#mov-valor"), "30000");
    await d.escribir(dialogo(page).locator("#mov-motivo"), "Pago del domicilio de pan");
    await d.paso(4, "Las salidas de efectivo las autoriza un usuario con su PIN.");
    await d.seleccionar(dialogo(page).locator("#mov-aut-usuario"), { index: 1 });
    await d.escribir(dialogo(page).locator("#mov-aut-pin"), "1234");
    await d.clic(dialogo(page).getByRole("button", { name: "Registrar" }), { pausa: 1800 });
    await d.paso(null, null);
  },
};
