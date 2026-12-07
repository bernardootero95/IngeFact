/** Guion de "Entender tu consecutivo". */
export default {
  slug: "entender-consecutivo",
  titulo: "Entender tu consecutivo",
  detalle: "Cómo avanza el número de tus facturas.",
  inicio: "/settings/resolution",

  async grabar(d, page) {
    await d.paso(1, "El consecutivo arranca en el mínimo de tu rango y sube de a uno con cada factura enviada.");
    await d.resaltar(page.getByText(/Próximo número/).first(), 2200);
    await d.resaltar(page.getByText(/facturas emitidas/).first(), 1800);

    await d.paso(2, "Guardar un borrador no consume números: solo enviar la factura a la DIAN.");
    await d.esperar(1200);

    await d.paso(3, "Si vienes de otro proveedor, ajusta el «Consecutivo Actual» para seguir donde ibas.");
    await d.reemplazar(page.locator("#consecutivo_actual"), "120");
    await d.clic(page.getByRole("button", { name: "Guardar" }).last(), { pausa: 1600 });
    await d.resaltar(page.getByText(/Próximo número/).first(), 1800);

    await d.paso(4, "Una vez avanza no se puede retroceder, y al llegar al máximo necesitas una resolución nueva.");
    await d.resaltar(page.locator("#rango_maximo"), 2200);
    await d.paso(null, null);
  },
};
