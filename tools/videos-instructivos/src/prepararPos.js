/**
 * Uso: npm run preparar-pos
 *
 * Copia apps/pos y sus paquetes del repo IngeFact-POS en salida/pos-app (con
 * `git archive`, sin tocar el checkout de ese repo ni su rama) e instala sus
 * dependencias. Repetirlo trae la version mas reciente de la interfaz.
 *
 * - INGEFACT_POS_REPO: carpeta del repo (por defecto, IngeFact-POS al lado de
 *   la carpeta principal de este repo).
 * - INGEFACT_POS_REF: rama o commit (por defecto origin/main; hace fetch antes).
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DIR_POS, RAIZ_REPO } from "./productos.js";

function repoPos() {
  if (process.env.INGEFACT_POS_REPO) return path.resolve(process.env.INGEFACT_POS_REPO);
  // En un worktree, la carpeta principal es la del .git comun.
  const gitComun = execSync("git rev-parse --path-format=absolute --git-common-dir", { cwd: RAIZ_REPO, encoding: "utf8" }).trim();
  return path.resolve(path.dirname(gitComun), "../IngeFact-POS");
}

const repo = repoPos();
const ref = process.env.INGEFACT_POS_REF || "origin/main";
if (!fs.existsSync(path.join(repo, ".git"))) {
  throw new Error(`No encontre el repo de IngeFact-POS en ${repo}. Indica la ruta en INGEFACT_POS_REPO.`);
}

if (ref.startsWith("origin/")) execSync("git fetch --quiet origin", { cwd: repo, stdio: "inherit" });
const commit = execSync(`git rev-parse --short ${ref}`, { cwd: repo, encoding: "utf8" }).trim();
console.log(`IngeFact-POS ${ref} (${commit}) -> ${DIR_POS}`);

fs.rmSync(DIR_POS, { recursive: true, force: true });
fs.mkdirSync(DIR_POS, { recursive: true });
execSync(`git -C "${repo}" archive --format=tar ${ref} | tar -x -C "${DIR_POS}"`, { stdio: "inherit", shell: true });
fs.writeFileSync(path.join(DIR_POS, "VERSION-COPIADA.txt"), `${ref} ${commit}\n`);

execSync("npm ci --no-audit --no-fund --workspace=apps/pos --include-workspace-root", { cwd: DIR_POS, stdio: "inherit" });
console.log("Listo: npm run grabar -- pos-hacer-venta");
