/** En pos.ingefact.com se entra directo a la caja; en el resto, al inicio. */
export const rutaInicio = (host = window.location.hostname) => (host.startsWith("pos.") ? "/caja" : "/dashboard");
