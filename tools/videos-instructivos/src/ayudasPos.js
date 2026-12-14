/** Localizadores comunes de las pantallas de IngeFact POS, para los guiones pos-*. */

/** Tarjeta (<section> de @ingefact-pos/ui) por su titulo. */
export const tarjeta = (page, titulo) =>
  page.locator("section").filter({ has: page.getByRole("heading", { name: titulo, exact: true }) }).last();

/** El dialogo abierto (Dialogo.jsx). */
export const dialogo = (page) => page.getByRole("dialog").last();

/** Enlace del menu lateral. */
export const menu = (page, nombre) => page.getByRole("complementary", { name: "Menú principal" }).getByRole("link", { name: nombre, exact: true });
