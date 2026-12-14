/**
 * Uso: node src/explorar.js /dashboard /invoices/new ...
 *      node src/explorar.js --pos /inicio /caja ...   (app de IngeFact POS)
 * Abre cada ruta con sesion iniciada en el API simulado, guarda una captura
 * en salida/explorar/ y lista los endpoints que todavia no estan simulados.
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { crearMockApi } from "./mockApi.js";
import { PRODUCTOS, urlApp } from "./productos.js";
import { levantarApp } from "./servidorApp.js";

const args = process.argv.slice(2);
const producto = args.includes("--pos") ? PRODUCTOS.pos : PRODUCTOS.ingefact;
const rutas = args.filter((a) => a !== "--pos");
const destino = path.resolve("salida/explorar");
fs.mkdirSync(destino, { recursive: true });

const apagar = await levantarApp(producto);
const mock = crearMockApi(producto.rutasDemo(), producto.apiUrl);
const browser = await chromium.launch({ args: ["--lang=es-CO"] });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: "es-CO", timezoneId: "America/Bogota" });
  for (const script of producto.scriptsIniciales()) await context.addInitScript(script);
  await mock.instalar(context);
  const page = await context.newPage();
  page.on("console", (m) => m.type() === "error" && console.log("  [consola]", m.text().slice(0, 200)));
  page.on("pageerror", (e) => console.log("  [error]", e.message.slice(0, 300)));

  await page.goto(`${urlApp(producto)}/login`);
  await producto.login(page);

  for (const ruta of rutas) {
    await page.goto(`${urlApp(producto)}${ruta}`);
    await page.waitForTimeout(2500);
    const archivo = path.join(destino, `${ruta.replace(/[^\w]+/g, "_") || "raiz"}.png`);
    await page.screenshot({ path: archivo });
    console.log(`${ruta} -> ${archivo}`);
  }
} finally {
  await browser.close();
  apagar();
}
console.log("\nEndpoints sin simular:");
for (const f of [...mock.faltantes].sort()) console.log("  ", f);
