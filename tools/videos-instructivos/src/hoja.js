/**
 * Uso: npm run hoja -- emitir-factura [otro-slug ...]
 * Hoja de 12 fotogramas repartidos a lo largo de cada video, en
 * salida/hoja-<slug>.png, para revisarlo sin verlo entero.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ffmpeg from "ffmpeg-static";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DIR_VIDEOS = path.resolve(AQUI, "../../../apps/landing/public/videos/instructivos");

/** ffmpeg sin salida termina con error, pero deja la duracion en stderr. */
function duracionSegundos(mp4) {
  let info = "";
  try {
    execFileSync(ffmpeg, ["-hide_banner", "-i", mp4], { stdio: "pipe" });
  } catch (error) {
    info = String(error.stderr);
  }
  const [, h, m, s] = /Duration: (\d+):(\d+):([\d.]+)/.exec(info);
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

for (const slug of process.argv.slice(2)) {
  const mp4 = path.join(DIR_VIDEOS, `${slug}.mp4`);
  const salida = path.resolve(AQUI, `../salida/hoja-${slug}.png`);
  const fps = `12/${duracionSegundos(mp4).toFixed(2)}`;
  execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-i", mp4, "-vf", `fps=${fps},scale=640:-1,tile=3x4`, "-frames:v", "1", salida]);
  console.log(`${slug}: ${salida}`);
}
