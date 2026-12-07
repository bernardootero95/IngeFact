/** Guion de "Emitir un comprobante de nómina". */
export default {
  slug: "nomina-electronica",
  titulo: "Emitir un comprobante de nómina",
  detalle: "Transmite la nómina electrónica de tu empleado.",
  inicio: "/dashboard",

  async grabar(d, page) {
    await d.paso(1, "Primero registra al empleado en Terceros → Empleados → Nuevo empleado.");
    await d.clic(page.getByRole("button", { name: "Terceros" }));
    await d.clic(page.getByRole("link", { name: "Empleados", exact: true }), { pausa: 1200 });
    await d.resaltar(page.getByRole("button", { name: /Nuevo empleado/ }).first(), 1400);

    await d.paso(2, "Ve a Documentos → Nómina → Nuevo comprobante y elige el empleado: sus datos se copian solos.");
    await d.clic(page.getByRole("button", { name: "Documentos" }));
    await d.clic(page.getByRole("link", { name: "Nómina", exact: true }), { pausa: 1200 });
    await d.clic(page.getByRole("button", { name: /Nuevo comprobante/ }).first(), { pausa: 1200 });
    await d.elegir(page.getByPlaceholder("Selecciona un empleado..."), "Diana", /Diana/);

    await d.paso(3, "Indica el periodo, las fechas de liquidación y de pago, y el método de pago.");
    await d.seleccionar(page.locator("#periodo"), "Mensual");
    await d.fecha(page.locator("#fecha-inicio"), "2026-11-01");
    await d.fecha(page.locator("#fecha-fin"), "2026-11-30");
    await d.fecha(page.locator("#fecha-pago"), "2026-11-30");
    await d.seleccionar(page.locator("#metodo-pago"), { value: "47" });

    await d.paso(4, "Completa los devengados y las deducciones: salud y pensión se calculan con el sueldo.");
    await d.resaltar(page.locator("#sueldo-trabajado"), 1200);
    await d.clic(page.getByRole("checkbox", { name: "Auxilio de Transporte" }));
    await d.reemplazar(page.getByLabel("Auxilio de Transporte: Monto"), "200000");
    await d.resaltar(page.getByLabel("Salud - Deducción"), 1200);
    await d.resaltar(page.getByLabel("Pensión - Deducción"), 1000);

    await d.paso(5, "Guárdalo como borrador o envíalo a la DIAN.");
    await d.resaltar(page.getByRole("button", { name: "Guardar Borrador" }), 900);
    await d.clic(page.getByRole("button", { name: "Enviar a DIAN" }), { pausa: 2200 });

    await d.paso(6, "Ya aceptado, descarga el PDF o el XML, o envíalo por correo al empleado.");
    await d.resaltar(page.getByRole("button", { name: "Ver PDF" }), 1000);
    await d.resaltar(page.getByRole("button", { name: "Descargar XML" }), 1000);
    await d.paso(null, null);
  },
};
