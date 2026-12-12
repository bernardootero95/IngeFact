/** Guion de "Entra a IngeFact POS por primera vez" (apps/landing/src/data/posGuides.ts). */
import { menu, tarjeta } from "../ayudasPos.js";

export default {
  slug: "pos-primer-ingreso",
  producto: "pos",
  titulo: "Entra a IngeFact POS por primera vez",
  detalle: "Con la contraseña temporal que te enviamos.",
  sinLogin: true,
  opciones: { primerIngreso: true, tiendaNueva: true },

  async grabar(d, page) {
    await d.paso(1, "Nuestro equipo activa tu tienda y te envía tu usuario y una contraseña temporal.");
    await d.resaltar(page.getByRole("heading", { name: "Ingresar a tu empresa" }), 1400);

    await d.paso(2, "Entra a la aplicación del POS con tu correo y esa contraseña.");
    await d.escribir(page.locator("#login-email"), "andrea@eltrebol.example");
    await d.escribir(page.locator("#login-password"), "Temporal-4821");
    await d.clic(page.getByRole("button", { name: "Iniciar sesión" }), { pausa: 1500 });

    await d.paso(3, "En el primer ingreso cambias la contraseña temporal por una tuya.");
    await d.escribir(page.locator("#pw-actual"), "Temporal-4821");
    await d.escribir(page.locator("#pw-nueva"), "Trebol2026caja");
    await d.escribir(page.locator("#pw-confirmacion"), "Trebol2026caja");
    await d.clic(page.getByRole("button", { name: "Guardar contraseña" }), { pausa: 1800 });

    await d.paso(4, "Llegas al panel de Inicio: «Para empezar» te dice qué falta para facturar.");
    await d.resaltar(tarjeta(page, "Para empezar"), 2600);

    await d.paso(4, "Desde el menú lateral entras a Caja, Ventas, Productos, Sedes y cajas, Usuarios y lo demás.");
    await d.resaltar(menu(page, "Caja"), 900);
    await d.resaltar(menu(page, "Productos"), 900);
    await d.resaltar(menu(page, "Sedes y cajas"), 900);
    await d.resaltar(menu(page, "Usuarios"), 1100);

    await d.paso(5, "¿Olvidaste la contraseña? En la pantalla de ingreso pide un enlace para crear una nueva.");
    await d.clic(page.getByRole("button", { name: "Cerrar sesión" }), { pausa: 1400 });
    await d.resaltar(page.getByRole("link", { name: "¿Olvidaste tu contraseña?" }), 2200);
    await d.paso(null, null);
  },
};
