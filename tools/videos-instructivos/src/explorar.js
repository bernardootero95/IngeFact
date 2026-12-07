/**
 * Uso: node src/explorar.js /dashboard /invoices/new ...
 * Abre cada ruta con sesion iniciada en el API simulado, guarda una captura
 * en salida/explorar/ y lista los endpoints que todavia no estan simulados.
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { crearMockApi } from "./mockApi.js";
import { rutasDemo } from "./datosDemo.js";
import { APP_URL, levantarApp } from "./servidorApp.js";

const destino = path.resolve("salida/explorar");
fs.mkdirSync(destino, { recursive: true });

const apagar = await levantarApp();
const mock = crearMockApi(rutasDemo());
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await mock.instalar(context);
  const page = await context.newPage();
  page.on("console", (m) => m.type() === "error" && console.log("  [consola]", m.text().slice(0, 200)));

  await page.goto(`${APP_URL}/login`);
  await page.getByLabel(/correo/i).fill("demo@ingefact.com");
  await page.locator("#login-password").fill("demo-demo");
  await page.getByRole("button", { name: /ingresar|iniciar/i }).click();
  await page.waitForTimeout(2000);

  for (const ruta of process.argv.slice(2)) {
    await page.goto(`${APP_URL}${ruta}`);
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
