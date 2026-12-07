/** Guion de "Inicia sesión por primera vez". */
export default {
  slug: "iniciar-sesion",
  titulo: "Inicia sesión por primera vez",
  detalle: "Entra con la contraseña temporal y crea la tuya.",
  sinLogin: true,
  opciones: { primerIngreso: true },

  async grabar(d, page) {
    await d.paso(1, "Cuando tu empresa queda activa, te llega un correo con tu usuario y una contraseña temporal.");
    await d.paso(2, "Entra a app.ingefact.com con esas credenciales.");
    await d.escribir(page.getByLabel(/correo/i), "demo@ingefact.com");
    await d.escribir(page.locator("#login-password"), "Temporal-2026");
    await d.clic(page.getByRole("button", { name: /ingresar|iniciar/i }), { pausa: 1600 });

    await d.paso(3, "En tu primer ingreso, cambia la contraseña temporal por una tuya.");
    const campos = page.locator('input[type="password"]');
    await d.escribir(campos.nth(0), "Temporal-2026");
    await d.escribir(campos.nth(1), "MiClaveSegura#2026");
    await d.escribir(campos.nth(2), "MiClaveSegura#2026");
    await d.clic(page.getByRole("button", { name: /cambiar|guardar|actualizar/i }).last(), { pausa: 1800 });

    await d.paso(4, "¡Listo! Desde ahora entras con tu correo y tu nueva contraseña.");
    await d.esperar(1500);
    await d.paso(null, null);
  },
};
