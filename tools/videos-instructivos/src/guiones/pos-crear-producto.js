/** Guion de "Crea un producto" (apps/landing/src/data/posGuides.ts). */
export default {
  slug: "pos-crear-producto",
  producto: "pos",
  titulo: "Crea un producto",
  detalle: "Precio con impuestos incluidos, código de barras y presentaciones.",
  inicio: "/productos",

  async grabar(d, page) {
    await d.paso(1, "Ve a Productos → Nuevo producto.");
    await d.clic(page.getByRole("link", { name: "Nuevo producto" }).first(), { pausa: 1300 });

    await d.paso(2, "Escribe el código interno y el nombre.");
    await d.escribir(page.locator("#p-codigo"), "CER330");
    await d.escribir(page.locator("#p-nombre"), "Cerveza lata 330 ml");

    await d.paso(2, "Escribe el precio con impuestos incluidos y elige el impuesto: IVA 19 %, 5 % o 0 %, INC 8 % o excluido.");
    await d.escribir(page.locator("#p-precio"), "3500");
    await d.seleccionar(page.locator("#p-impuesto"), "IVA 19 %", { pausa: 900 });
    await d.resaltar(page.getByText(/Base:/).locator(".."), 1600);

    await d.paso(3, "Elige la unidad y marca «Se vende en fracciones» si lo vendes por peso o medida.");
    await d.resaltar(page.locator("#p-unidad"), 1000);
    await d.resaltar(page.getByText("Se vende en fracciones", { exact: true }), 1200);

    await d.paso(4, "Elige la categoría y escanea el código de barras del empaque.");
    await d.seleccionar(page.locator("#p-categoria"), "Bebidas");
    await d.escribir(page.locator("#p-barras"), "7709990000161");
    await page.keyboard.press("Enter");
    await d.esperar(700);

    await d.paso(5, "Si también lo vendes por paquete, agrega una presentación con cuántas unidades trae, su precio y su código.");
    await d.clic(page.getByRole("button", { name: "Agregar presentación" }), { pausa: 600 });
    await d.escribir(page.locator("#pres-nombre-0"), "Six-pack");
    await d.escribir(page.locator("#pres-factor-0"), "6");
    await d.escribir(page.locator("#pres-precio-0"), "19800");
    await d.escribir(page.locator("#pres-barras-0"), "7709990000178");
    await page.keyboard.press("Enter");
    await d.esperar(600);

    await d.paso(6, "Presiona «Crear producto».");
    await d.clic(page.getByRole("button", { name: "Crear producto" }), { pausa: 1600 });
    await d.resaltar(page.getByRole("row", { name: /Cerveza lata 330 ml/ }), 2000);
    await d.paso(null, null);
  },
};
