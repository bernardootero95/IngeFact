/**
 * Los dos productos que se graban. Cada guion dice el suyo con
 * `producto: "pos"`; sin ese campo es IngeFact.
 *
 * - ingefact: apps/user de este repo, con el API simulado de src/demo/.
 * - pos: apps/pos del repo IngeFact-POS, copiado en salida/pos-app por
 *   `npm run preparar-pos` (ver prepararPos.js), con el API simulado de
 *   src/demoPos/.
 *
 * Los dos usan dominios inventados (.test): nunca hay un backend real detras.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as demoIngefact from "./datosDemo.js";
import * as demoPos from "./datosDemoPos.js";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const RAIZ_REPO = path.resolve(AQUI, "../../..");
export const DIR_POS = path.resolve(AQUI, "../salida/pos-app");

export const PRODUCTOS = {
  ingefact: {
    nombre: "apps/user (IngeFact)",
    marca: "IngeFact",
    dirApp: path.join(RAIZ_REPO, "apps/user"),
    puerto: 3101,
    apiUrl: "http://api.demo.test",
    inicio: "/dashboard",
    rutasDemo: demoIngefact.rutasDemo,
    scriptsIniciales: () => [],
    async login(page) {
      await page.getByLabel(/correo/i).fill(demoIngefact.USUARIO_DEMO.email);
      await page.locator("#login-password").fill("demo-demo");
      await page.getByRole("button", { name: /ingresar|iniciar/i }).click();
      await page.waitForURL(/\/dashboard/);
    },
  },
  pos: {
    nombre: "apps/pos (IngeFact POS)",
    marca: "IngeFact POS",
    dirApp: path.join(DIR_POS, "apps/pos"),
    puerto: 3111,
    apiUrl: "http://api-pos.demo.test",
    inicio: "/inicio",
    rutasDemo: demoPos.rutasDemo,
    scriptsIniciales: demoPos.scriptsIniciales,
    async login(page) {
      await page.locator("#login-email").fill(demoPos.USUARIO_DEMO.email);
      await page.locator("#login-password").fill("demo-demo-1");
      await page.getByRole("button", { name: /ingresar|iniciar/i }).click();
      await page.waitForURL(/\/(inicio|caja)/);
    },
  },
};

export const productoDe = (guion) => PRODUCTOS[guion.producto || "ingefact"];
export const urlApp = (producto) => `http://localhost:${producto.puerto}`;
