/** Guion de "Anular una factura". Parte del detalle de la factura FE44. */
export default {
  slug: "anular-documento",
  titulo: "Anular una factura",
  detalle: "Se genera sola una nota crédito por el 100%.",
  inicio: "/invoices/00000000-0000-4000-8000-000000000302",

  async grabar(d, page) {
    await d.paso(1, "En el detalle de una factura aceptada, usa el botón «Anular».");
    await d.clic(page.getByRole("button", { name: "Anular", exact: true }), { pausa: 1200 });

    await d.paso(2, "Confirma: IngeFact arma la nota crédito completa con el motivo oficial, sin formularios.");
    await d.clic(page.getByRole("button", { name: "Anular", exact: true }).last(), { pausa: 2200 });

    await d.paso(3, "Cuando la nota queda aceptada, la factura pasa a estado «Anulada».");
    await d.resaltar(page.getByText("FACTURA AFECTADA", { exact: false }).first(), 1200);
    await d.clic(page.getByRole("button", { name: /Ver factura/ }), { pausa: 1400 });
    await d.resaltar(page.getByText(/^Anulada$/).first(), 1800);

    await d.paso(4, "Si solo debes corregir una parte, usa mejor una nota crédito parcial.");
    await d.esperar(1600);
    await d.paso(null, null);
  },
};
