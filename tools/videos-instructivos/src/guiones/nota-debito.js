/** Guion de "Crear una nota débito". Parte del detalle de la factura FE44. */
export default {
  slug: "nota-debito",
  titulo: "Crear una nota débito",
  detalle: "Cobra un cargo adicional sobre una factura emitida.",
  inicio: "/invoices/00000000-0000-4000-8000-000000000302",

  async grabar(d, page) {
    await d.paso(1, "Igual que la nota crédito, se crea desde el detalle de una factura aceptada.");
    await d.clic(page.getByRole("button", { name: "Nota débito" }), { pausa: 1400 });

    await d.paso(2, "Selecciona el motivo del catálogo oficial de la DIAN.");
    await d.seleccionar(page.locator("#motivo"), "Gastos por cobrar");

    await d.paso(3, "Elige las líneas del cargo adicional y la cantidad a cobrar.");
    const croissant = page.getByLabel("Incluir Croissant de mantequilla");
    if (await croissant.isChecked()) await d.clic(croissant);
    else await d.clic(page.getByLabel("Incluir Pan tajado integral x 500 g"));
    await d.reemplazar(page.getByLabel("Cantidad de Pan tajado integral x 500 g"), "4");
    await d.resaltar(page.getByText("Total nota", { exact: true }).locator("xpath=../.."), 1600);

    await d.paso(4, "Guárdala como borrador o envíala a la DIAN.");
    await d.resaltar(page.getByRole("button", { name: "Guardar borrador" }), 1000);
    await d.clic(page.getByRole("button", { name: "Enviar a DIAN" }), { pausa: 2000 });
    await d.esperar(1400);
    await d.paso(null, null);
  },
};
