/** Guion de "Aplicar un evento a varias facturas". */
export default {
  slug: "eventos-en-bloque",
  titulo: "Aplicar un evento a varias facturas",
  detalle: "Un solo envío para todas las facturas de un periodo.",
  inicio: "/dashboard",

  async grabar(d, page) {
    await d.paso(1, "Ve a Documentos → Facturas Recibidas → Eventos en bloque.");
    await d.clic(page.getByRole("button", { name: "Documentos" }));
    await d.clic(page.getByRole("link", { name: "Facturas Recibidas", exact: true }), { pausa: 1200 });
    await d.clic(page.getByRole("button", { name: "Eventos en bloque" }), { pausa: 1200 });

    await d.paso(2, "Elige el rango de fechas de emisión. El NIT del proveedor es opcional: vacío incluye a todos.");
    await d.fecha(page.locator("#fecha_desde"), "2026-11-01");
    await d.fecha(page.locator("#fecha_hasta"), "2026-12-07");
    await d.resaltar(page.locator("#proveedor_nit"), 1200);

    await d.paso(3, "Elige el evento: acuse, recibo de mercancía, aceptar o rechazar.");
    await d.clic(page.getByRole("radio", { name: "Acuse de recibo" }));

    await d.paso(4, "Escribe los datos de quien realiza el evento.");
    await d.seleccionar(page.locator("#generador-tipo_identificacion"), { value: "13" });
    await d.escribir(page.locator("#generador-numero_identificacion"), "1032456789");
    await d.escribir(page.locator("#generador-nombres"), "Laura");
    await d.escribir(page.locator("#generador-apellidos"), "Gómez");
    await d.escribir(page.locator("#generador-cargo"), "Contadora");

    await d.paso(5, "«Validar» te muestra cuántas facturas cumplen y cuántos documentos de tu paquete se usarán.");
    await d.clic(page.getByRole("button", { name: "Validar" }), { pausa: 1800 });

    await d.paso(6, "«Emitir», confirma la casilla y presiona «Sí, enviar». No cierres la página mientras avanza.");
    await d.clic(page.getByRole("button", { name: "Emitir" }), { pausa: 1400 });
    await d.clic(page.getByRole("checkbox"), { pausa: 600 });
    await d.clic(page.getByRole("button", { name: /Sí, enviar/ }), { pausa: 2600 });

    await d.paso(7, "Al terminar ves cuántos eventos se aplicaron y el motivo de los que fallaron.");
    await d.esperar(2200);
    await d.paso(null, null);
  },
};
