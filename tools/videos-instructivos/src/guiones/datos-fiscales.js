/** Guion de "Configura tus datos fiscales". */
export default {
  slug: "datos-fiscales",
  titulo: "Configura tus datos fiscales",
  detalle: "Revisa y completa los datos de tu empresa antes de facturar.",
  inicio: "/dashboard",

  async grabar(d, page) {
    await d.paso(1, "Ve a Configuración → Datos de la Empresa.");
    await d.clic(page.getByRole("button", { name: "Configuración" }));
    await d.clic(page.getByRole("link", { name: "Datos de la Empresa" }), { pausa: 1400 });

    await d.paso(2, "Puedes editar tú mismo el nombre comercial, el teléfono y la dirección.");
    await d.reemplazar(page.getByLabel("Nombre comercial"), "Panadería La Espiga");
    await d.reemplazar(page.getByLabel(/Teléfono/), "6015550199");
    await d.reemplazar(page.getByLabel("Dirección"), "Calle 45 # 12-30, local 2");

    await d.paso(3, "Guarda los cambios: se reflejan de inmediato en el menú y en tus documentos.");
    await d.clic(page.getByRole("button", { name: "Guardar" }).first(), { pausa: 1400 });

    await d.paso(4, "Tu NIT, razón social y correo son de solo lectura: los administra nuestro equipo.");
    await d.resaltar(page.getByText("Datos de la licencia", { exact: true }), 1600);
    await d.resaltar(page.locator("#razon_social_display"), 1200);
    await d.resaltar(page.locator("#nit_display"), 1000);
    await d.resaltar(page.locator("#correo_display"), 1000);
    await d.paso(null, null);
  },
};
