/** Guion de "Crea usuarios y asigna roles" (apps/landing/src/data/posGuides.ts). */
import { dialogo } from "../ayudasPos.js";

export default {
  slug: "pos-usuarios-roles",
  producto: "pos",
  titulo: "Crea usuarios y asigna roles",
  detalle: "Cada persona de tu equipo con su usuario, su rol y sus cajas.",
  inicio: "/usuarios",

  async grabar(d, page) {
    await d.paso(1, "Ve a Usuarios → Nuevo usuario.");
    await d.clic(page.getByRole("button", { name: "Nuevo usuario" }), { pausa: 900 });

    await d.paso(2, "Escribe nombre, correo y contraseña, y elige el rol.");
    await d.escribir(page.locator("#u-nombre"), "Sofía Ramírez");
    await d.seleccionar(page.locator("#u-rol"), "Administrador", { pausa: 1400 });
    await d.seleccionar(page.locator("#u-rol"), "Auxiliar", { pausa: 1400 });
    await d.seleccionar(page.locator("#u-rol"), "Cajero", { pausa: 1200 });
    await d.escribir(page.locator("#u-email"), "sofia@eltrebol.example");
    await d.escribir(page.locator("#u-password"), "Caja2026sofi");

    await d.paso(3, "Si quieres, ponle un PIN: sirve para cambiar de cajero sin cerrar la sesión.");
    await d.escribir(page.locator("#u-pin"), "4826");
    await d.clic(page.getByRole("button", { name: "Crear usuario" }), { pausa: 1500 });

    await d.paso(4, "Asígnale sus cajas: sin cajas asignadas, un cajero no puede vender.");
    const fila = page.getByRole("row", { name: /Sofía Ramírez/ });
    await d.resaltar(fila.getByText("Sin cajas: no puede vender"), 1300);
    await d.clic(fila.getByRole("button", { name: "Asignar" }), { pausa: 900 });
    await d.clic(dialogo(page).getByText("Caja 2", { exact: true }), { pausa: 700 });
    await d.clic(dialogo(page).getByRole("button", { name: "Guardar" }), { pausa: 1500 });
    await d.resaltar(page.getByRole("row", { name: /Sofía Ramírez/ }), 1500);

    await d.paso(5, "Para quitarle el acceso a alguien, desactívalo: su historial de ventas se conserva.");
    await d.resaltar(page.getByRole("row", { name: /Luisa Torres/ }).getByRole("button", { name: "Desactivar" }), 2200);
    await d.paso(null, null);
  },
};
