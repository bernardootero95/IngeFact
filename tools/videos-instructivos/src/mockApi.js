/**
 * API simulado para las grabaciones: intercepta en el navegador todas las
 * llamadas de la app a su API (`apiUrl`, ver productos.js) y responde con
 * datos demo. Nada sale a la red -- ni al backend, ni a Alegra/DIAN, ni a
 * Resend -- y cada video se graba siempre igual.
 *
 * Una ruta es { method, path: RegExp, handler(ctx) => body | {status, body} }.
 * Para un archivo (p. ej. una plantilla de Excel) el handler devuelve
 * { status, archivo: Buffer, contentType }. Las rutas no registradas
 * responden 404 y quedan en `faltantes` para completarlas.
 */
export function crearMockApi(rutas, apiUrl) {
  const faltantes = new Set();

  async function atender(route) {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();

    if (method === "OPTIONS") {
      return route.fulfill({ status: 204, headers: corsHeaders() });
    }

    for (const ruta of rutas) {
      if (ruta.method !== method) continue;
      const match = url.pathname.match(ruta.path);
      if (!match) continue;
      const ctx = { params: match.groups || {}, query: url.searchParams, body: leerBody(request), headers: request.headers() };
      const resultado = await ruta.handler(ctx);
      if (resultado && typeof resultado === "object" && "archivo" in resultado) {
        return route.fulfill({
          status: resultado.status ?? 200,
          headers: { ...corsHeaders(), "Content-Type": resultado.contentType },
          body: resultado.archivo,
        });
      }
      const { status, body } =
        resultado && typeof resultado === "object" && "status" in resultado && "body" in resultado
          ? resultado
          : { status: 200, body: resultado };
      return route.fulfill({
        status,
        headers: { ...corsHeaders(), "Content-Type": "application/json" },
        body: body === undefined ? "" : JSON.stringify(body),
      });
    }

    faltantes.add(`${method} ${url.pathname}`);
    return route.fulfill({
      status: 404,
      headers: { ...corsHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ detail: "No simulado" }),
    });
  }

  return {
    faltantes,
    async instalar(context) {
      await context.route(`${apiUrl}/**`, atender);
    },
  };
}

function leerBody(request) {
  const raw = request.postData();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
  };
}
