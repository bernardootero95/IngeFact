/** Guion de "Configurar tu resolución". Empresa todavía sin resolución. */
export default {
  slug: "configurar-resolucion",
  titulo: "Configurar tu resolución",
  detalle: "Registra el rango que te autorizó la DIAN.",
  inicio: "/dashboard",
  opciones: { sinResolucion: true },

  async grabar(d, page) {
    await d.paso(1, "Ve a Configuración → Resoluciones DIAN.");
    await d.clic(page.getByRole("button", { name: "Configuración" }));
    await d.clic(page.getByRole("link", { name: "Resoluciones DIAN" }), { pausa: 1400 });
    await d.resaltar(page.getByText(/Aún no has configurado/).first(), 1600);

    await d.paso(2, "Ingresa los datos exactos de tu resolución: número, prefijo y rango autorizado.");
    await d.escribir(page.locator("#numero_resolucion"), "18764000009876");
    await d.escribir(page.locator("#prefijo"), "FEV");
    await d.escribir(page.locator("#rango_minimo"), "1");
    await d.escribir(page.locator("#rango_maximo"), "10000");

    await d.paso(3, "Si ya está registrada ante la DIAN, «Importar» llena todo por ti, con fechas y clave técnica.");
    await d.clic(page.getByRole("button", { name: "Importar" }), { pausa: 1400 });
    await d.resaltar(page.locator("#fecha_inicio"), 1000);
    await d.resaltar(page.locator("#technical_key"), 1200);

    await d.paso(4, "Guarda los cambios: ya puedes enviar facturas a la DIAN.");
    await d.clic(page.getByRole("button", { name: "Guardar" }).last(), { pausa: 1600 });
    await d.resaltar(page.getByText("Resolución Activa", { exact: true }).first(), 2000);
    await d.paso(null, null);
  },
};
