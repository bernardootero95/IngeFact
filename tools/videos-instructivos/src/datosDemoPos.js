/**
 * Punto de entrada de los datos demo de IngeFact POS: empresa, usuario,
 * rutas del API simulado y scripts que se inyectan en la pagina. El detalle
 * vive en src/demoPos/ (estado.js, rutas.js, util.js).
 */
import { ID } from "./demoPos/estado.js";

export { EMPRESA_DEMO, USUARIO_DEMO } from "./demoPos/estado.js";
export { rutasDemo } from "./demoPos/rutas.js";

/**
 * Scripts que corren antes que la app en cada pagina.
 * - La impresion del navegador no existe en la grabacion: `window.print`
 *   solo avisa `afterprint`, como si hubiera impreso.
 * - Salvo `sinCajaGuardada`, el equipo ya tiene elegida la Caja 1 de la sede
 *   Principal (la app la refresca con /turnos/cajas al abrir la caja).
 * @param {object} [opciones] las del guion.
 */
export function scriptsIniciales({ sinCajaGuardada = false } = {}) {
  const scripts = [`window.print = () => setTimeout(() => dispatchEvent(new Event("afterprint")), 400);`];
  if (!sinCajaGuardada) {
    const caja = {
      id: ID.caja1,
      nombre: "Caja 1",
      sede: { id: ID.sedePrincipal, nombre: "Principal" },
      formato_impresion: "80",
      turno: null,
      resolucion_aviso: null,
      puede_facturar: true,
    };
    scripts.push(`if (!localStorage.getItem("ingefact-pos:caja")) localStorage.setItem("ingefact-pos:caja", ${JSON.stringify(JSON.stringify(caja))});`);
  }
  return scripts;
}
