/** Guion de "Emitir un documento soporte". */
export default {
  slug: "documento-soporte",
  titulo: "Emitir un documento soporte",
  detalle: "Para compras a quien no está obligado a facturar.",
  inicio: "/dashboard",

  async grabar(d, page) {
    await d.paso(1, "Antes, registra en Configuración → Resoluciones DIAN la resolución de documento soporte.");
    await d.clic(page.getByRole("button", { name: "Configuración" }));
    await d.clic(page.getByRole("link", { name: "Resoluciones DIAN" }), { pausa: 1200 });
    await d.clic(page.getByRole("tab", { name: "Documento Soporte" }), { pausa: 1200 });
    await d.resaltar(page.locator("#ds_numero_resolucion"), 1200);

    await d.paso(2, "Registra al proveedor en Terceros → Proveedores con su NIT o cédula y su dirección.");
    await d.clic(page.getByRole("button", { name: "Terceros" }));
    await d.clic(page.getByRole("link", { name: "Proveedores", exact: true }), { pausa: 1200 });
    await d.resaltar(page.getByRole("button", { name: /Nuevo proveedor/ }).first(), 1200);

    await d.paso(3, "Ve a Documentos → Documento Soporte → Nuevo documento y elige el proveedor.");
    await d.clic(page.getByRole("button", { name: "Documentos" }));
    await d.clic(page.getByRole("link", { name: "Documento Soporte", exact: true }), { pausa: 1200 });
    await d.clic(page.getByRole("button", { name: /Nuevo documento/ }).first(), { pausa: 1200 });
    await d.elegir(page.getByPlaceholder("Selecciona un proveedor..."), "Jorge", /Jorge Enrique/);

    await d.paso(4, "Agrega los productos o servicios que le compraste.");
    await d.elegir(page.getByPlaceholder("Buscar producto..."), "harina", /Harina/);
    await d.reemplazar(page.getByRole("spinbutton").first(), "6");
    await d.clic(page.getByRole("button", { name: "Agregar" }), { pausa: 900 });
    await d.seleccionar(page.locator("#forma_pago"), { value: "1" });
    await d.seleccionar(page.locator("#metodo_pago"), { value: "10" });

    await d.paso(5, "Guárdalo como borrador o envíalo a la DIAN.");
    await d.resaltar(page.getByRole("button", { name: "Guardar borrador" }), 900);
    await d.clic(page.getByRole("button", { name: "Enviar a DIAN" }), { pausa: 2200 });

    await d.paso(6, "Ya aceptado, descarga el PDF o el XML, o envíalo por correo al proveedor.");
    await d.resaltar(page.getByRole("button", { name: "Ver PDF" }), 1200);
    await d.paso(null, null);
  },
};
