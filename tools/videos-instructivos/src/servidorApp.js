import { spawn } from "node:child_process";

/** Levanta con Vite la app de un producto (ver productos.js) apuntando a su
 * API simulado. Devuelve una funcion para apagarlo. */
export async function levantarApp({ nombre, dirApp, puerto, apiUrl }) {
  const url = `http://localhost:${puerto}`;
  const proceso = spawn(`npx vite --port ${puerto} --strictPort`, {
    cwd: dirApp,
    env: { ...process.env, VITE_API_URL: apiUrl },
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let salida = "";
  proceso.stdout.on("data", (d) => (salida += d));
  proceso.stderr.on("data", (d) => (salida += d));

  const limite = Date.now() + 60_000;
  while (Date.now() < limite) {
    try {
      const resp = await fetch(url);
      if (resp.ok) return () => apagar(proceso);
    } catch {
      // todavia arrancando
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  apagar(proceso);
  throw new Error(`${nombre} no arranco en ${url}:\n${salida}`);
}

function apagar(proceso) {
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(proceso.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    proceso.kill("SIGTERM");
  }
}
