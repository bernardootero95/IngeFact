/**
 * Acciones de alto nivel para escribir los guiones de los videos: mueven el
 * cursor de forma suave, resaltan lo que se toca y muestran el subtitulo del
 * paso. Cada accion deja una pausa corta para que se alcance a leer.
 */
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
// Franja de la pantalla donde un elemento del contenido se ve sin quedar bajo
// el subtitulo del video (arriba, ver capaVisual.js) ni pegado al pie, en px.
const ZONA_SEGURA = { arriba: 170, abajo: 60 };
const suavizar = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class Director {
  /** `marca`: el producto que firma las tarjetas (IngeFact o IngeFact POS). */
  constructor(page, { marca = "IngeFact" } = {}) {
    this.page = page;
    this.marca = marca;
    this.pos = { x: 640, y: 400 };
  }

  esperar(ms) {
    return esperar(ms);
  }

  /** Tarjeta a pantalla completa (inicio/cierre). Queda visible hasta ocultarTarjeta. */
  async tarjeta(titulo, detalle) {
    await this.page.evaluate(([t, d, m]) => window.__video.tarjeta(t, d, m), [titulo, detalle ?? null, this.marca]);
    await esperar(450);
  }

  async ocultarTarjeta() {
    await this.page.evaluate(() => window.__video.ocultarTarjeta());
    await esperar(500);
  }

  /** Subtitulo del paso; `texto` null lo oculta. Deja tiempo de lectura segun su largo. */
  async paso(numero, texto) {
    await this.page.evaluate(([n, t]) => window.__video.subtitulo(n, t), [numero ?? null, texto ?? null]);
    if (texto) await esperar(Math.min(4200, 1400 + texto.length * 28));
  }

  /** Si el elemento queda bajo el subtitulo o pegado al encabezado, desplaza
   * la pagina (con scroll suave, para que se vea en el video) hasta dejarlo
   * en la franja libre. */
  async encuadrar(locator) {
    await locator.waitFor({ state: "visible" });
    const desplazo = await locator.evaluate((el, [arriba, abajo]) => {
      const r = el.getBoundingClientRect();
      // Barra lateral: el subtitulo no la tapa, pero su menu tiene scroll propio.
      if (r.right <= 270) {
        let tope = 0;
        let fondo = innerHeight - 60;
        for (let p = el.parentElement; p; p = p.parentElement) {
          if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) {
            const c = p.getBoundingClientRect();
            tope = Math.max(tope, c.top);
            fondo = Math.min(fondo, c.bottom);
            break;
          }
        }
        if (r.top >= tope && r.bottom <= fondo) return false;
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        return true;
      }
      const libreAbajo = innerHeight - abajo;
      if (r.top >= arriba && r.bottom <= libreAbajo) return false;
      const centro = arriba + (libreAbajo - arriba) / 2;
      const contenedor = (() => {
        for (let p = el.parentElement; p; p = p.parentElement) {
          const s = getComputedStyle(p);
          if (/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight) return p;
        }
        return window;
      })();
      // Encabezado fijo de la app: no se desplaza con el contenido.
      for (let p = el; p; p = p.parentElement) {
        if (/(fixed|sticky)/.test(getComputedStyle(p).position)) return false;
      }
      if (contenedor === window && document.documentElement.scrollHeight <= innerHeight) return false;
      contenedor.scrollBy({ top: r.top + r.height / 2 - centro, behavior: "smooth" });
      return true;
    }, [ZONA_SEGURA.arriba, ZONA_SEGURA.abajo]);
    if (desplazo) await esperar(700);
    // Si sigue bajo el subtitulo (esta al principio del contenido y la pagina
    // ya no sube mas), el subtitulo baja mientras tanto.
    const tapado = await locator.evaluate(
      (el, arriba) => {
        const r = el.getBoundingClientRect();
        return r.right > 270 && r.bottom > 66 && r.top < arriba;
      },
      ZONA_SEGURA.arriba,
    );
    await this.page.evaluate((abajo) => window.__video.subtituloAbajo(abajo), tapado);
    if (tapado) await esperar(300);
  }

  async mover(locator) {
    await this.encuadrar(locator);
    const box = await locator.boundingBox();
    if (!box) throw new Error(`Elemento sin caja visible: ${locator}`);
    const destino = { x: box.x + Math.min(box.width / 2, 60), y: box.y + box.height / 2 };
    const distancia = Math.hypot(destino.x - this.pos.x, destino.y - this.pos.y);
    const pasos = Math.max(12, Math.round(distancia / 14));
    const origen = { ...this.pos };
    for (let i = 1; i <= pasos; i++) {
      const t = suavizar(i / pasos);
      await this.page.mouse.move(origen.x + (destino.x - origen.x) * t, origen.y + (destino.y - origen.y) * t);
      await esperar(12);
    }
    this.pos = destino;
    return box;
  }

  async resaltar(locator, ms = 1400) {
    const box = await this.mover(locator);
    await this.page.evaluate(([b, m]) => window.__video.resaltar(b, m), [box, ms]);
    await esperar(ms);
  }

  async clic(locator, { pausa = 700 } = {}) {
    const box = await this.mover(locator);
    await this.page.evaluate(([b]) => window.__video.resaltar(b, 500), [box]);
    await esperar(350);
    await this.page.evaluate(([x, y]) => window.__video.onda(x, y), [this.pos.x, this.pos.y]);
    await this.page.mouse.click(this.pos.x, this.pos.y);
    await esperar(pausa);
  }

  async escribir(locator, texto, { pausa = 500 } = {}) {
    await this.clic(locator, { pausa: 200 });
    await this.page.keyboard.type(texto, { delay: 70 });
    await esperar(pausa);
  }

  /** Campo con texto: lo vacia antes de escribir. */
  async reemplazar(locator, texto, opciones) {
    await this.clic(locator, { pausa: 150 });
    await this.page.keyboard.press("Control+A");
    await this.page.keyboard.type(texto, { delay: 70 });
    await esperar(opciones?.pausa ?? 500);
  }

  /** <select> nativo: su lista desplegable no sale en la grabacion, asi que
   * se senala el campo y se cambia el valor. */
  async seleccionar(locator, opcion, { pausa = 700 } = {}) {
    await this.clic(locator, { pausa: 150 });
    await this.page.keyboard.press("Escape");
    await locator.selectOption(typeof opcion === "string" ? { label: opcion } : opcion);
    await esperar(pausa);
  }

  /** Campo de fecha nativo; `iso` en formato aaaa-mm-dd. */
  async fecha(locator, iso, { pausa = 600 } = {}) {
    await this.clic(locator, { pausa: 150 });
    await locator.fill(iso);
    await esperar(pausa);
  }

  /** SearchableSelect de @ingefact/ui: escribe para filtrar y elige la opcion. */
  async elegir(combobox, busqueda, opcion) {
    await this.escribir(combobox, busqueda, { pausa: 600 });
    await this.clic(this.page.getByRole("option", { name: opcion }), { pausa: 800 });
  }
}
