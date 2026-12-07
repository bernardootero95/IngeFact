/** Guion de "Aceptar o reclamar una factura recibida". */
const CUFE = "8c1f4a7e2b9d06e3c5a1f8b7d4e2a9c6b3f0e7d1a5c8b2f9e6d3a0c7b4f1e8d5a2c9b6f3e0d7a4c1b8f5e2d9a6c3b0";

export default {
  slug: "aceptar-facturas-recibidas",
  titulo: "Aceptar o reclamar una factura recibida",
  detalle: "Registra los eventos RADIAN de tus compras.",
  inicio: "/dashboard",

  async grabar(d, page) {
    await d.paso(1, "Ve a Documentos → Facturas Recibidas → Agregar.");
    await d.clic(page.getByRole("button", { name: "Documentos" }));
    await d.clic(page.getByRole("link", { name: "Facturas Recibidas", exact: true }), { pausa: 1200 });
    await d.clic(page.getByRole("button", { name: "Agregar" }).first(), { pausa: 1200 });

    await d.paso(2, "Pega el CUFE de la factura: traemos de la DIAN el proveedor, el número y el valor.");
    const cufe = page.locator("#cufe");
    await d.clic(cufe, { pausa: 200 });
    await cufe.fill(CUFE.slice(0, -12));
    await d.escribir(cufe, CUFE.slice(-12));
    await d.clic(page.getByRole("button", { name: "Consultar" }), { pausa: 1400 });
    await d.resaltar(page.getByLabel("Resumen de la factura"), 1600);
    await d.clic(page.getByRole("button", { name: "Agregar" }).last(), { pausa: 1400 });

    await d.paso(3, "Abre la factura. En «Registrar evento» solo verás el siguiente evento posible.");
    await d.clic(page.getByRole("link", { name: /PL-3307/ }).first(), { pausa: 1400 });

    await d.paso(4, "Primero el acuse de recibo, con los datos de quien lo registra.");
    await d.clic(page.getByRole("radio", { name: "Acuse de recibo" }));
    await d.seleccionar(page.locator("#generador-tipo_identificacion"), { value: "13" });
    await d.escribir(page.locator("#generador-numero_identificacion"), "1032456789");
    await d.escribir(page.locator("#generador-nombres"), "Laura");
    await d.escribir(page.locator("#generador-apellidos"), "Gómez");
    await d.escribir(page.locator("#generador-cargo"), "Contadora");
    await d.clic(page.getByRole("button", { name: "Enviar a la DIAN" }), { pausa: 1600 });

    await d.paso(5, "Luego el recibo de la mercancía o servicio: tus datos ya quedan guardados.");
    await d.clic(page.getByRole("radio", { name: "Recibo de mercancía" }));
    await d.clic(page.getByRole("button", { name: "Enviar a la DIAN" }), { pausa: 1600 });

    await d.paso(6, "Al final, acepta la factura o recházala indicando el motivo del reclamo.");
    await d.resaltar(page.getByRole("radio", { name: "Rechazar factura" }), 1000);
    await d.clic(page.getByRole("radio", { name: "Aceptar factura" }));
    await d.clic(page.getByRole("button", { name: "Enviar a la DIAN" }), { pausa: 1600 });
    await d.resaltar(page.getByText("Historial de eventos", { exact: true }), 1800);
    await d.paso(null, null);
  },
};
