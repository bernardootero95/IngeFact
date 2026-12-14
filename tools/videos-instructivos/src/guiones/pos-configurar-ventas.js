/** Guion de "Configura el tiquete y las remisiones" (apps/landing/src/data/posGuides.ts). */
import { menu, tarjeta } from "../ayudasPos.js";

export default {
  slug: "pos-configurar-ventas",
  producto: "pos",
  titulo: "Configura el tiquete y las remisiones",
  detalle: "Lo que se imprime y qué documentos hace la caja.",
  inicio: "/inicio",

  async grabar(d, page) {
    await d.paso(1, "Ve a Configuración.");
    await d.clic(menu(page, "Configuración"), { pausa: 1400 });

    await d.paso(2, "Escribe el mensaje al pie del documento impreso, por ejemplo tu política de cambios.");
    await d.reemplazar(page.locator("#conf-mensaje"), "Gracias por tu compra. Cambios dentro de los 8 días con la factura. Domicilios al 608 277 0100.", { pausa: 900 });

    await d.paso(3, "Si lo necesitas, activa «Permitir remisiones»: ventas sin documento DIAN que no consumen tu plan.");
    await d.clic(page.getByText("Permitir remisiones", { exact: true }), { pausa: 1000 });
    await d.paso(3, "Lee el aviso legal y acéptalo antes de activarlas.");
    await d.resaltar(page.getByRole("note"), 2800);
    await d.clic(page.getByText("Leí el aviso y acepto la responsabilidad."), { pausa: 900 });

    await d.paso(4, "Guarda. El formato de impresión se elige en cada caja, en Sedes y cajas.");
    await d.clic(page.getByRole("button", { name: "Guardar", exact: true }), { pausa: 1600 });
    await d.resaltar(tarjeta(page, "Documento impreso").locator("p").first(), 2000);
    await d.paso(null, null);
  },
};
