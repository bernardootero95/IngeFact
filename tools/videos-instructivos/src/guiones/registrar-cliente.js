/** Guion de "Registrar un cliente". */
export default {
  slug: "registrar-cliente",
  titulo: "Registrar un cliente",
  detalle: "Regístralo una vez y úsalo en todas tus facturas.",
  inicio: "/dashboard",

  async grabar(d, page) {
    await d.paso(1, "Ve a Terceros → Clientes → Nuevo cliente.");
    await d.clic(page.getByRole("button", { name: "Terceros" }));
    await d.clic(page.getByRole("link", { name: "Clientes", exact: true }), { pausa: 1200 });
    await d.clic(page.getByRole("button", { name: /Nuevo cliente/ }).first(), { pausa: 1200 });

    await d.paso(2, "Completa tipo y número de identificación, nombre y correo de facturación.");
    await d.seleccionar(page.locator("#tipo_identificacion"), { value: "13" });
    await d.escribir(page.locator("#numero_identificacion"), "52345678");
    await d.escribir(page.locator("#nombre"), "María Fernanda López");
    await d.escribir(page.locator("#correo_electronico"), "mafe.lopez@correo.example");

    await d.paso(3, "Indica el régimen fiscal y la responsabilidad tributaria.");
    await d.seleccionar(page.locator("#regimen_fiscal"), { value: "49" });
    await d.seleccionar(page.locator("#tipo_organizacion"), { value: "2" });
    await d.seleccionar(page.locator("#tributo"), { value: "" });

    await d.paso(4, "Si es empresa, «Consultar» trae su nombre y correo desde la DIAN (mira la siguiente guía).");
    await d.resaltar(page.getByRole("button", { name: "Consultar" }), 1600);

    await d.paso(5, "Guarda: el cliente ya está disponible en cualquier factura o nota.");
    await d.clic(page.getByRole("button", { name: "Guardar" }).last(), { pausa: 1800 });
    await d.paso(null, null);
  },
};
