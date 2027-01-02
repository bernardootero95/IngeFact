/**
 * Qué decir cuando falla el inicio de sesión. Solo el 401 habla de las
 * credenciales: con demasiados intentos, sin conexión o con la empresa
 * suspendida, culpar a la contraseña manda a cambiar una clave correcta.
 */
export function mensajeErrorIngreso(err) {
  // fetch lanza TypeError, sin `status`, cuando no hubo respuesta del servidor.
  if (err instanceof TypeError) return "No hay conexión con IngeFact. Revisa tu internet e intenta de nuevo.";

  switch (err?.status) {
    case 401:
      return "Correo o contraseña incorrectos.";
    case 403:
      return err.message;
    case 429:
      return "Demasiados intentos seguidos. Espera un minuto y vuelve a intentar.";
    default:
      return "No se pudo iniciar sesión. Intenta de nuevo en unos minutos.";
  }
}
