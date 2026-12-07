/** Guion de "Consultar un NIT ante la DIAN". */
export default {
  slug: "consultar-nit",
  titulo: "Consultar un NIT ante la DIAN",
  detalle: "Autocompleta los datos de tu cliente desde su NIT.",
  inicio: "/customers/new",

  async grabar(d, page) {
    await d.paso(1, "En el formulario del cliente, escribe su número de identificación.");
    await d.seleccionar(page.locator("#tipo_identificacion"), { value: "31" });
    await d.escribir(page.locator("#numero_identificacion"), "900555444");

    await d.paso(2, "Presiona «Consultar».");
    await d.clic(page.getByRole("button", { name: "Consultar" }), { pausa: 1600 });

    await d.paso(3, "Si está registrado como adquiriente, IngeFact autocompleta el nombre y el correo.");
    await d.resaltar(page.locator("#nombre"), 1400);
    await d.resaltar(page.locator("#correo_electronico"), 1400);

    await d.paso(4, "Si no está registrado, te avisamos y completas los datos a mano.");
    await d.esperar(1000);

    await d.paso(5, "Revisa y ajusta los datos antes de guardar.");
    await d.reemplazar(page.locator("#telefono"), "6017778899");
    await d.clic(page.getByRole("button", { name: "Guardar" }).last(), { pausa: 1800 });
    await d.paso(null, null);
  },
};
