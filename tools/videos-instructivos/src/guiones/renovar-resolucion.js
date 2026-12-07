/** Guion de "Renovar una resolución vencida". La resolución FE ya venció. */
export default {
  slug: "renovar-resolucion",
  titulo: "Renovar una resolución vencida",
  detalle: "Actualiza IngeFact con tu nueva resolución.",
  inicio: "/dashboard",
  opciones: { resolucionVencida: true },

  async grabar(d, page) {
    await d.paso(1, "La renovación se tramita ante la DIAN. Cuando tengas la nueva, ve a Configuración → Resoluciones DIAN.");
    await d.clic(page.getByRole("button", { name: "Configuración" }));
    await d.clic(page.getByRole("link", { name: "Resoluciones DIAN" }), { pausa: 1400 });
    await d.resaltar(page.getByText(/Vence:/).first(), 2000);

    await d.paso(2, "Usa «Importar» y elige la resolución nueva, o actualiza los datos a mano.");
    await d.clic(page.getByRole("button", { name: "Importar" }), { pausa: 1400 });
    await d.resaltar(page.getByText(/Elige cuál importar/).first(), 1400);
    await d.clic(page.getByRole("button", { name: "Usar esta" }).last(), { pausa: 1200 });

    await d.paso(3, "Revisa número, prefijo, rango y fechas, y reinicia el consecutivo en el mínimo del rango nuevo.");
    await d.resaltar(page.locator("#numero_resolucion"), 1000);
    await d.resaltar(page.locator("#prefijo"), 900);
    await d.resaltar(page.locator("#fecha_fin"), 1000);
    await d.reemplazar(page.locator("#consecutivo_actual"), "1");

    await d.paso(4, "Guarda: tus facturas anteriores no cambian y las nuevas usan la resolución actualizada.");
    await d.clic(page.getByRole("button", { name: "Guardar" }).last(), { pausa: 1600 });
    await d.resaltar(page.getByText("Resolución Activa", { exact: true }).first(), 2000);
    await d.paso(null, null);
  },
};
