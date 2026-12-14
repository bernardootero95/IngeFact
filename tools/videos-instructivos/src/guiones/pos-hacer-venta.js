/** Guion de "Haz una venta y cobra" (apps/landing/src/data/posGuides.ts). */
import { dialogo } from "../ayudasPos.js";

export default {
  slug: "pos-hacer-venta",
  producto: "pos",
  titulo: "Haz una venta y cobra",
  detalle: "Escanea, cobra e imprime el tiquete.",
  inicio: "/caja",

  async grabar(d, page) {
    const buscador = page.getByRole("combobox", { name: "Producto (F2)" });

    await d.paso(1, "Escanea el código del producto: cada lectura lo agrega a la venta.");
    await d.escribir(buscador, "7709990000048");
    await page.keyboard.press("Enter");
    await d.esperar(900);
    await page.keyboard.type("7709990000048", { delay: 25 });
    await page.keyboard.press("Enter");
    await d.esperar(1000);
    await d.paso(1, "O búscalo por nombre (F2) y elígelo de la lista.");
    await d.escribir(buscador, "arroz", { pausa: 900 });
    await d.clic(page.getByRole("option", { name: /Arroz blanco 500 g/ }), { pausa: 1000 });

    await d.paso(2, "Ajusta cantidades o quita productos de la lista si hace falta.");
    await d.reemplazar(page.getByLabel("Cantidad de Arroz blanco 500 g"), "3", { pausa: 900 });
    await d.resaltar(page.getByRole("button", { name: "Quitar Arroz blanco 500 g" }), 1100);
    await d.paso(2, "Con F7 aplicas un descuento a toda la venta.");
    await page.keyboard.press("F7");
    await d.esperar(700);
    await d.escribir(dialogo(page).locator("#caja-desc-global"), "5");
    await d.clic(dialogo(page).getByRole("button", { name: "Aplicar" }), { pausa: 1200 });

    await d.paso(3, "La venta va a consumidor final. Con F4 identificas al cliente o lo creas ahí mismo.");
    await page.keyboard.press("F4");
    await d.esperar(700);
    await d.escribir(dialogo(page).locator("#caja-cliente-buscar"), "Medina", { pausa: 900 });
    await d.resaltar(dialogo(page).getByRole("button", { name: "Crear cliente" }), 1000);
    await d.clic(dialogo(page).getByRole("button", { name: /Jorge Medina/ }), { pausa: 1200 });

    await d.paso(4, "Presiona F8 para cobrar. Elige el medio de pago: efectivo, tarjeta, transferencia, Nequi o Daviplata.");
    await page.keyboard.press("F8");
    await d.esperar(900);
    await d.resaltar(dialogo(page).locator("#pago-medio-0"), 1400);
    await d.paso(4, "Si el cliente paga con dos medios, agrega otro pago.");
    await d.resaltar(dialogo(page).getByRole("button", { name: "+ Otro medio de pago" }), 1600);
    await d.paso(5, "Escribe o elige el valor recibido: la pantalla te muestra el cambio.");
    await d.clic(dialogo(page).getByRole("button", { name: /50\.000/ }), { pausa: 900 });
    await d.resaltar(dialogo(page).getByRole("status"), 1600);
    await d.clic(dialogo(page).getByRole("button", { name: "Registrar venta (Enter)" }), { pausa: 1200 });

    await d.paso(6, "La factura se envía a la DIAN en segundo plano.");
    await page.getByText("Factura aceptada por la DIAN.").waitFor({ timeout: 15000 });
    await d.resaltar(page.getByText("Factura aceptada por la DIAN."), 1600);
    await d.paso(6, "Imprime el tiquete con P y empieza la siguiente venta con Enter.");
    await d.resaltar(dialogo(page).getByRole("button", { name: "Imprimir (P)" }), 1200);
    await page.keyboard.press("p");
    await d.esperar(900);
    await d.clic(dialogo(page).getByRole("button", { name: "Nueva venta (Enter)" }), { pausa: 1400 });
    await d.paso(null, null);
  },
};
