/**
 * Capa visual que se inyecta en la pagina grabada: cursor resaltado, onda de
 * clic, resaltado del elemento, subtitulo con numero de paso y tarjetas de
 * titulo. Colores, radio y fuente salen de packages/ui/tailwind.preset.js
 * (brand / neutralCustom, brand-lg 14px, Inter).
 *
 * Se instala con context.addInitScript(CAPA_VISUAL) y se maneja desde el
 * guion con window.__video.{subtitulo, tarjeta, ocultarTarjeta, resaltar, onda}.
 */
export const CAPA_VISUAL = `(() => {
  if (window.__video) return;
  const C = { brand400: "#3D9E3A", brand600: "#1E7A1B", brand800: "#114810", brand50: "#EAF5E9",
              n800: "#1A1C23", n500: "#6B6E7A" };
  const css = \`
    #__v-cursor { position: fixed; left: 0; top: 0; width: 26px; height: 26px; pointer-events: none;
      z-index: 2147483647; transform: translate(-200px, -200px); transition: transform 0s; }
    #__v-cursor .halo { position: absolute; left: -15px; top: -15px; width: 44px; height: 44px; border-radius: 50%;
      background: \${C.brand400}33; border: 2px solid \${C.brand400}88; }
    #__v-cursor svg { position: absolute; left: 0; top: 0; filter: drop-shadow(0 2px 3px rgba(0,0,0,.35)); }
    .__v-onda { position: fixed; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%;
      border: 3px solid \${C.brand400}; pointer-events: none; z-index: 2147483646;
      animation: __v-onda 450ms ease-out forwards; }
    @keyframes __v-onda { from { transform: scale(1); opacity: .95 } to { transform: scale(4.2); opacity: 0 } }
    .__v-resalte { position: fixed; pointer-events: none; z-index: 2147483645; border-radius: 12px;
      box-shadow: 0 0 0 3px \${C.brand400}, 0 0 0 9px \${C.brand400}33; transition: opacity 250ms ease; }
    /* Arriba, bajo el encabezado de la app (64px) y sobre el area de contenido
       (la barra lateral mide 256px): abajo lo tapan los controles del
       reproductor de la landing, y asi no cubre los botones del encabezado. */
    #__v-sub { position: fixed; left: 280px; top: 76px; width: 976px;
      transform: translateY(-12px); opacity: 0; transition: opacity 250ms ease, transform 250ms ease;
      z-index: 2147483644; pointer-events: none; display: flex; gap: 16px; align-items: center;
      background: \${C.n800}EB; color: #fff; border-radius: 14px; padding: 16px 24px;
      font: 600 22px/1.4 Inter, system-ui, sans-serif; box-shadow: 0 10px 30px rgba(0,0,0,.25); }
    #__v-sub.visible { opacity: 1; transform: none; }
    /* Plan B si lo que se senala esta pegado arriba y no se puede desplazar. */
    #__v-sub.abajo { top: auto; bottom: 24px; }
    #__v-sub .num { flex: none; width: 38px; height: 38px; border-radius: 50%; background: \${C.brand600};
      display: flex; align-items: center; justify-content: center; font-size: 18px; font-weight: 800; }
    #__v-tarjeta { position: fixed; inset: 0; z-index: 2147483647; display: flex; flex-direction: column;
      align-items: center; justify-content: center; text-align: center; gap: 18px; padding: 64px;
      background: radial-gradient(circle at 30% 20%, \${C.brand50}, #fff 60%);
      font-family: Inter, system-ui, sans-serif; opacity: 0; transition: opacity 400ms ease; pointer-events: none; }
    #__v-tarjeta.visible { opacity: 1; }
    #__v-tarjeta .marca { font-size: 28px; font-weight: 800; color: \${C.brand600}; letter-spacing: -.5px; }
    #__v-tarjeta .barra { width: 72px; height: 5px; border-radius: 3px; background: \${C.brand400}; }
    #__v-tarjeta h1 { margin: 0; font-size: 52px; line-height: 1.15; font-weight: 800; color: \${C.n800}; max-width: 960px; }
    #__v-tarjeta p { margin: 0; font-size: 24px; line-height: 1.45; color: \${C.n500}; max-width: 820px; }
  \`;

  function montar() {
    if (document.getElementById("__v-cursor")) return;
    const style = document.createElement("style");
    style.textContent = css;
    document.head.appendChild(style);
    const cursor = document.createElement("div");
    cursor.id = "__v-cursor";
    cursor.innerHTML = '<div class="halo"></div><svg width="26" height="26" viewBox="0 0 24 24">' +
      '<path d="M4 2 L4 19 L8.6 14.8 L11.6 21.4 L14.4 20.2 L11.4 13.7 L17.6 13.7 Z" fill="#fff" stroke="' + C.n800 + '" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.appendChild(cursor);
    const sub = document.createElement("div");
    sub.id = "__v-sub";
    sub.innerHTML = '<span class="num"></span><span class="texto"></span>';
    document.body.appendChild(sub);
    const tarjeta = document.createElement("div");
    tarjeta.id = "__v-tarjeta";
    document.body.appendChild(tarjeta);
    document.addEventListener("mousemove", (e) => {
      cursor.style.transform = "translate(" + e.clientX + "px," + e.clientY + "px)";
    }, true);
  }

  window.__video = {
    montar,
    subtitulo(numero, texto) {
      montar();
      const sub = document.getElementById("__v-sub");
      if (!texto) { sub.classList.remove("visible"); return; }
      const num = sub.querySelector(".num");
      num.textContent = numero ?? "";
      num.style.display = numero ? "flex" : "none";
      sub.querySelector(".texto").textContent = texto;
      sub.classList.add("visible");
    },
    subtituloAbajo(abajo) {
      document.getElementById("__v-sub")?.classList.toggle("abajo", Boolean(abajo));
    },
    tarjeta(titulo, detalle, marca) {
      montar();
      const t = document.getElementById("__v-tarjeta");
      t.innerHTML = '<div class="marca"></div><div class="barra"></div><h1></h1>' + (detalle ? "<p></p>" : "");
      t.querySelector(".marca").textContent = marca || "IngeFact";
      t.querySelector("h1").textContent = titulo;
      if (detalle) t.querySelector("p").textContent = detalle;
      t.classList.add("visible");
    },
    ocultarTarjeta() {
      document.getElementById("__v-tarjeta")?.classList.remove("visible");
    },
    onda(x, y) {
      const o = document.createElement("div");
      o.className = "__v-onda";
      o.style.left = x + "px";
      o.style.top = y + "px";
      document.body.appendChild(o);
      setTimeout(() => o.remove(), 500);
    },
    resaltar(rect, ms) {
      const r = document.createElement("div");
      r.className = "__v-resalte";
      const pad = 6;
      Object.assign(r.style, { left: rect.x - pad + "px", top: rect.y - pad + "px",
        width: rect.width + pad * 2 + "px", height: rect.height + pad * 2 + "px" });
      document.body.appendChild(r);
      setTimeout(() => { r.style.opacity = "0"; setTimeout(() => r.remove(), 300); }, ms);
    },
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", montar);
  else montar();
})();`;
