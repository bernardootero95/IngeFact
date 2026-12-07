/** Guion de "Conoce tu panel principal". */
const texto = (page, t) => page.getByText(t, { exact: true }).first();

export default {
  slug: "panel-principal",
  titulo: "Conoce tu panel principal",
  detalle: "Lo que ves apenas inicias sesión.",
  inicio: "/dashboard",

  async grabar(d, page) {
    await d.paso(1, "Arriba ves lo facturado este mes, las facturas aceptadas y tus clientes.");
    await d.resaltar(texto(page, "Facturado este mes"), 1500);
    await d.resaltar(texto(page, "Facturas aceptadas este mes"), 1200);
    await d.resaltar(texto(page, "Clientes registrados"), 1200);

    await d.paso(2, "«Tu plan» te dice cuántos documentos te quedan y hasta cuándo está vigente.");
    await d.resaltar(texto(page, "Tu plan"), 2400);

    await d.paso(3, "Los accesos rápidos te llevan a lo que más usas.");
    await d.resaltar(texto(page, "Accesos rápidos"), 2000);

    await d.paso(4, "Más abajo están tus últimos documentos y lo que requiere tu atención.");
    await d.resaltar(texto(page, "Últimos documentos"), 2200);

    await d.paso(5, "Desde el menú lateral llegas a Documentos, Terceros, Catálogo y Configuración.");
    await d.clic(page.getByRole("button", { name: "Documentos" }), { pausa: 900 });
    await d.clic(page.getByRole("button", { name: "Terceros" }), { pausa: 900 });
    await d.resaltar(page.getByRole("link", { name: "Catálogo" }), 1000);
    await d.clic(page.getByRole("button", { name: "Configuración" }), { pausa: 1200 });
    await d.paso(null, null);
  },
};
