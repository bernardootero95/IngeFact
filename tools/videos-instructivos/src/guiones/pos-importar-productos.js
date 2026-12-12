/** Guion de "Importa tu catálogo desde Excel" (apps/landing/src/data/posGuides.ts). */
import { tarjeta } from "../ayudasPos.js";

export default {
  slug: "pos-importar-productos",
  producto: "pos",
  titulo: "Importa tu catálogo desde Excel",
  detalle: "Carga o actualiza muchos productos de una vez.",
  inicio: "/productos",

  async grabar(d, page) {
    await d.paso(1, "Ve a Productos → Importar productos.");
    await d.clic(page.getByRole("link", { name: "Importar productos" }).first(), { pausa: 1300 });

    await d.paso(2, "Descarga la plantilla de Excel y llénala con tus productos, uno por fila.");
    await d.clic(page.getByRole("button", { name: "Descargar plantilla" }), { pausa: 1400 });

    await d.paso(3, "Sube el archivo.");
    const archivo = page.locator("#archivo-productos");
    await d.resaltar(archivo, 900);
    // El selector de archivos del sistema no sale en la grabacion: se carga directo.
    await archivo.setInputFiles({ name: "catalogo-el-trebol.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("catalogo demo") });
    await d.esperar(1200);

    await d.paso(4, "Revisa el resultado: si una fila tiene un error, te dice qué corregir. Nada cambia hasta que confirmes.");
    await d.resaltar(tarjeta(page, "3. Revisa y confirma"), 2600);

    await d.paso(5, "Confirma la importación: los productos nuevos se crean y los que ya existían se actualizan.");
    await d.clic(page.getByRole("button", { name: /Importar 148 productos/ }), { pausa: 1600 });
    await d.resaltar(tarjeta(page, "Importación terminada"), 1800);
    await d.clic(page.getByRole("link", { name: "Ver productos" }), { pausa: 1800 });
    await d.paso(null, null);
  },
};
