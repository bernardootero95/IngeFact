import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { API_URL } from "./mockApi.js";

const RAIZ_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const PUERTO_APP = 3101;
export const APP_URL = `http://localhost:${PUERTO_APP}`;

/** Levanta `apps/user` con Vite apuntando al API simulado. Devuelve una
 * funcion para apagarlo. */
export async function levantarApp() {
  const proceso = spawn(
    `npx vite --port ${PUERTO_APP} --strictPort`,
    {
      cwd: path.join(RAIZ_REPO, "apps/user"),
      env: { ...process.env, VITE_API_URL: API_URL },
      shell: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let salida = "";
  proceso.stdout.on("data", (d) => (salida += d));
  proceso.stderr.on("data", (d) => (salida += d));

  const limite = Date.now() + 60_000;
  while (Date.now() < limite) {
    try {
      const resp = await fetch(APP_URL);
      if (resp.ok) return () => apagar(proceso);
    } catch {
      // todavia arrancando
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  apagar(proceso);
  throw new Error(`apps/user no arranco en ${APP_URL}:\n${salida}`);
}

function apagar(proceso) {
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(proceso.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    proceso.kill("SIGTERM");
  }
}
