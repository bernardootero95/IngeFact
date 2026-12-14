/** Guion de "Configura tus sedes, cajas y resolución" (apps/landing/src/data/posGuides.ts). */
import { dialogo, tarjeta } from "../ayudasPos.js";

export default {
  slug: "pos-sedes-cajas-resolucion",
  producto: "pos",
  titulo: "Configura tus sedes, cajas y resolución",
  detalle: "Cada caja factura con su propia resolución de la DIAN.",
  inicio: "/sedes",
  opciones: { soloPrincipal: true },

  async grabar(d, page) {
    await d.paso(1, "En Sedes y cajas ves tus sedes, sus cajas y cuántas te permite tu plan.");
    await d.resaltar(tarjeta(page, "Uso de tu plan"), 2200);

    await d.paso(2, "Para abrir otro punto de venta usa «Nueva sede o bodega»: nombre, dirección y teléfono.");
    await d.clic(page.getByRole("button", { name: "Nueva sede o bodega" }), { pausa: 900 });
    await d.escribir(page.locator("#sede-nueva-nombre"), "Norte");
    await d.escribir(page.locator("#sede-nueva-direccion"), "Carrera 5 # 80-12");
    await d.escribir(page.locator("#sede-nueva-telefono"), "6082770200");
    await d.paso(2, "Se crea con su primera caja.");
    await d.resaltar(page.getByText("Crear con su primera caja"), 1300);
    await d.clic(page.getByRole("button", { name: "Crear sede" }), { pausa: 1500 });

    await d.paso(3, "Dentro de una sede, «Agregar caja» crea otra caja.");
    await d.clic(tarjeta(page, "Principal").getByRole("button", { name: "Agregar caja" }), { pausa: 1500 });

    await d.paso(4, "Cada caja necesita su resolución. Ábrela y usa «Traer de la DIAN».");
    await d.clic(tarjeta(page, "Norte").getByRole("button", { name: "Configurar resolución" }), { pausa: 1000 });
    await d.clic(dialogo(page).getByRole("button", { name: "Traer de la DIAN" }), { pausa: 1300 });
    await d.paso(4, "Elige la que autorizó la DIAN para esta caja; las que ya usa otra caja no se pueden elegir.");
    await d.clic(dialogo(page).getByRole("button", { name: /Resolución 18764000012003/ }), { pausa: 1200 });
    await d.resaltar(dialogo(page).locator("#res-numero"), 900);
    await d.resaltar(dialogo(page).locator("#res-clave"), 1100);

    await d.paso(5, "Si ya facturaste con ella en otro sistema, indica el próximo número. Luego «Guardar resolución».");
    await d.escribir(dialogo(page).locator("#res-siguiente"), "1");
    await d.clic(dialogo(page).getByRole("button", { name: "Guardar resolución" }), { pausa: 1600 });
    await d.resaltar(tarjeta(page, "Norte").getByText(/Resolución 18764000012003/), 1800);

    await d.paso(6, "Elige el formato de impresión de la caja: tiquete de 80 o 58 mm, media carta o carta.");
    await d.seleccionar(tarjeta(page, "Norte").getByLabel("Formato de impresión de Caja 1"), "Tiquete 58 mm", { pausa: 1500 });
    await d.paso(null, null);
  },
};
