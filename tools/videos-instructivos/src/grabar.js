/**
 * Uso: npm run grabar -- emitir-factura [otro-slug ...]   (sin argumentos: todos)
 *
 * Graba cada guion de src/guiones/ contra la app de su producto (IngeFact o
 * IngeFact POS, ver productos.js) con el API simulado y deja
 * en apps/landing/public/videos/instructivos/ el <slug>.mp4 y su <slug>.jpg
 * (poster). Los videos crudos (.webm) quedan en salida/crudo/ (ignorado).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ffmpeg from "ffmpeg-static";
import { chromium } from "playwright";
import { CAPA_VISUAL } from "./capaVisual.js";
import { Director } from "./director.js";
import { crearMockApi } from "./mockApi.js";
import { productoDe, urlApp } from "./productos.js";
import { levantarApp } from "./servidorApp.js";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DIR_GUIONES = path.join(AQUI, "guiones");
const DIR_CRUDO = path.resolve(AQUI, "../salida/crudo");
const DIR_DESTINO = path.resolve(AQUI, "../../../apps/landing/public/videos/instructivos");
const TAMANO = { width: 1280, height: 720 };

async function cargarGuiones(slugs) {
  const disponibles = fs.readdirSync(DIR_GUIONES).filter((f) => f.endsWith(".js")).map((f) => f.replace(/\.js$/, ""));
  const elegidos = slugs.length ? slugs : disponibles;
  const faltan = elegidos.filter((s) => !disponibles.includes(s));
  if (faltan.length) throw new Error(`No hay guion para: ${faltan.join(", ")}. Disponibles: ${disponibles.join(", ")}`);
  return Promise.all(elegidos.map(async (s) => (await import(pathToFileURL(path.join(DIR_GUIONES, `${s}.js`)))).default));
}

async function grabarGuion(browser, guion) {
  const producto = productoDe(guion);
  const appUrl = urlApp(producto);
  const mock = crearMockApi(producto.rutasDemo(guion.opciones), producto.apiUrl);
  const context = await browser.newContext({
    viewport: TAMANO,
    locale: "es-CO",
    timezoneId: "America/Bogota",
    recordVideo: { dir: DIR_CRUDO, size: TAMANO },
  });
  await context.addInitScript(CAPA_VISUAL);
  for (const script of producto.scriptsIniciales(guion.opciones)) await context.addInitScript(script);
  await mock.instalar(context);

  const page = await context.newPage();
  const t0 = Date.now();
  const d = new Director(page, { marca: producto.marca });

  // Login tapado por la tarjeta de titulo: el video arranca en la tarjeta.
  await page.goto(`${appUrl}/login`);
  await page.waitForFunction(() => window.__video);
  await d.tarjeta(guion.titulo, guion.detalle);
  const inicio = (Date.now() - t0) / 1000 - 0.3;
  // `sinLogin`: el guion muestra el login (p. ej. el del primer ingreso).
  if (!guion.sinLogin) await producto.login(page);
  if (!guion.sinLogin && guion.inicio && guion.inicio !== producto.inicio) {
    await page.evaluate((ruta) => {
      history.pushState({}, "", ruta);
      dispatchEvent(new PopStateEvent("popstate"));
    }, guion.inicio);
  }
  await page.waitForLoadState("networkidle");
  await d.esperar(2200);
  await d.ocultarTarjeta();

  try {
    await guion.grabar(d, page);
  } catch (error) {
    const captura = path.resolve(DIR_CRUDO, `../error-${guion.slug}.png`);
    await page.screenshot({ path: captura }).catch(() => {});
    await context.close();
    console.error(`  Captura: ${captura}\n  Endpoints sin simular: ${[...mock.faltantes].join(", ") || "ninguno"}`);
    throw error;
  }

  await d.tarjeta("Así de fácil.", `Encuentra más guías en ingefact.com/instructivos${guion.producto === "pos" ? "#pos" : ""}`);
  await d.esperar(2600);
  const fin = (Date.now() - t0) / 1000;

  const video = page.video();
  await context.close();
  if (mock.faltantes.size) console.warn(`  [${guion.slug}] endpoints sin simular:`, [...mock.faltantes].join(", "));
  return { crudo: await video.path(), inicio, fin };
}

function convertir(slug, { crudo, inicio, fin }) {
  fs.mkdirSync(DIR_DESTINO, { recursive: true });
  const mp4 = path.join(DIR_DESTINO, `${slug}.mp4`);
  const jpg = path.join(DIR_DESTINO, `${slug}.jpg`);
  const duracion = (fin - inicio).toFixed(2);
  execFileSync(ffmpeg, [
    "-y", "-loglevel", "error", "-ss", inicio.toFixed(2), "-i", crudo, "-t", duracion,
    "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "24",
    "-movflags", "+faststart", "-an", mp4,
  ]);
  execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-ss", (inicio + 1.2).toFixed(2), "-i", crudo, "-frames:v", "1", "-q:v", "3", jpg]);
  const mb = (fs.statSync(mp4).size / 1024 / 1024).toFixed(1);
  console.log(`  ${slug}: ${duracion}s, ${mb} MB -> ${path.relative(process.cwd(), mp4)}`);
}

const guiones = await cargarGuiones(process.argv.slice(2));
fs.mkdirSync(DIR_CRUDO, { recursive: true });
// --lang: los campos de fecha nativos siguen el idioma del navegador, no el
// `locale` del contexto -- sin esto salen en formato mm/dd/aaaa.
const browser = await chromium.launch({ args: ["--lang=es-CO"] });
try {
  // Una app a la vez: se levanta la de cada producto solo si hay guiones suyos.
  for (const producto of [...new Set(guiones.map(productoDe))]) {
    const apagar = await levantarApp(producto);
    try {
      for (const guion of guiones.filter((g) => productoDe(g) === producto)) {
        console.log(`Grabando ${guion.slug}...`);
        convertir(guion.slug, await grabarGuion(browser, guion));
      }
    } finally {
      apagar();
    }
  }
} finally {
  await browser.close();
}
