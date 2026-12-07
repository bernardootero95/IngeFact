/** Guion de "Emitir tu primera factura" (apps/landing/src/data/guides.ts). */
export default {
  slug: "emitir-factura",
  titulo: "Emitir tu primera factura",
  detalle: "Del cliente al envío ante la DIAN, en menos de un minuto.",
  inicio: "/dashboard",

  async grabar(d, page) {
    await d.paso(1, "Ve a Documentos → Facturas → Nueva factura.");
    await d.clic(page.getByRole("button", { name: "Documentos" }));
    await d.clic(page.getByRole("link", { name: "Facturas", exact: true }), { pausa: 1200 });
    await d.clic(page.getByRole("button", { name: "Nueva factura" }).first(), { pausa: 1200 });

    await d.paso(2, "Elige el cliente. Si no existe, créalo ahí mismo con «Nuevo cliente».");
    await d.resaltar(page.getByRole("button", { name: /Nuevo cliente/ }), 1100);
    await d.elegir(page.getByPlaceholder("Selecciona un cliente..."), "Monte", /Café Monteverde/);

    await d.paso(3, "Agrega los productos o servicios: el precio y el IVA se calculan solos.");
    await d.elegir(page.getByPlaceholder("Buscar producto..."), "pan", /Pan tajado integral/);
    await d.reemplazar(page.getByRole("spinbutton").first(), "30");
    await d.clic(page.getByRole("button", { name: "Agregar" }), { pausa: 900 });
    await d.elegir(page.getByPlaceholder("Buscar producto..."), "crois", /Croissant/);
    await d.reemplazar(page.getByRole("spinbutton").first(), "24");
    await d.clic(page.getByRole("button", { name: "Agregar" }), { pausa: 900 });

    await d.paso(3, "Si lo necesitas, ajusta el precio unitario de cualquier línea.");
    await d.resaltar(page.getByLabel(/Precio unitario de Pan tajado/), 1600);

    await d.paso(4, "Elige la forma y el método de pago, y revisa el resumen de totales.");
    const metodo = page.getByLabel(/Método de pago/);
    await d.mover(metodo);
    await metodo.selectOption({ label: "Transferencia Débito Bancaria" });
    await d.esperar(700);
    await d.resaltar(page.getByText("Total impuestos").locator("xpath=../.."), 2000);

    await d.paso(5, "«Guardar borrador» no gasta numeración. «Enviar a DIAN» la emite de verdad.");
    await d.resaltar(page.getByRole("button", { name: "Guardar borrador" }), 1300);
    await d.clic(page.getByRole("button", { name: "Enviar a DIAN" }), { pausa: 1800 });

    await d.paso(6, "¡Listo! La DIAN la aceptó y quedó con su CUFE.");
    await d.resaltar(page.getByText("Aceptada por la DIAN", { exact: true }).first(), 1300);
    await d.resaltar(page.getByText("CUFE", { exact: true }).locator(".."), 1800);

    await d.paso(7, "Desde aquí ves el PDF con QR, descargas el XML o la envías por correo.");
    await d.resaltar(page.getByRole("button", { name: "Ver PDF" }), 1300);
    await d.resaltar(page.getByRole("button", { name: "Descargar XML" }), 1200);
    await d.resaltar(page.getByRole("button", { name: "Enviar correo" }), 1400);
    await d.paso(null, null);
  },
};
