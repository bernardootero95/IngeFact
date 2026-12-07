/** Guion de "Crear una nota crédito". Parte del detalle de la factura FE44. */
export default {
  slug: "nota-credito",
  titulo: "Crear una nota crédito",
  detalle: "Ajusta una factura que ya aceptó la DIAN.",
  inicio: "/invoices/00000000-0000-4000-8000-000000000302",

  async grabar(d, page) {
    await d.paso(1, "Desde el detalle de una factura aceptada, usa el botón «Nota crédito».");
    await d.resaltar(page.getByText("Aceptada por la DIAN", { exact: true }).first(), 1200);
    await d.clic(page.getByRole("button", { name: "Nota crédito" }), { pausa: 1400 });

    await d.paso(2, "Selecciona el motivo, tomado del catálogo oficial de la DIAN.");
    await d.seleccionar(page.locator("#motivo"), "Devolución parcial de los bienes y/o no aceptación parcial del servicio");

    await d.paso(3, "Puede ser parcial: deja solo las líneas que devuelves y ajusta la cantidad.");
    const croissant = page.getByLabel("Incluir Croissant de mantequilla");
    if (await croissant.isChecked()) await d.clic(croissant);
    else await d.clic(page.getByLabel("Incluir Pan tajado integral x 500 g"));
    await d.reemplazar(page.getByLabel("Cantidad a acreditar de Pan tajado integral x 500 g"), "5");
    await d.resaltar(page.getByText("Total nota", { exact: true }).locator("xpath=../.."), 1600);

    await d.paso(4, "Guárdala como borrador o envíala directo a la DIAN.");
    await d.resaltar(page.getByRole("button", { name: "Guardar borrador" }), 1000);
    await d.clic(page.getByRole("button", { name: "Enviar a DIAN" }), { pausa: 2000 });

    await d.paso(5, "Puedes crear más notas parciales sobre la misma factura mientras quede saldo.");
    await d.esperar(1800);
    await d.paso(null, null);
  },
};
