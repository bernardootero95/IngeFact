import time
from collections.abc import Callable, Sequence
from typing import TypeVar

from src.core.alegra_client import AlegraApiError

T = TypeVar("T")

# Visto en produccion (Sentry INGEFACT-API-2, 2026-12-05): el GET de un
# documento que Alegra acaba de crear en el mismo request puede responder 403
# aunque el POST con el mismo token haya funcionado un instante antes. Unos
# segundos despues el mismo GET si responde.
STATUS_DOCUMENTO_AUN_NO_DISPONIBLE = frozenset({403, 404})
ESPERAS_DOCUMENTO_RECIEN_CREADO: tuple[float, ...] = (1.0, 2.0, 3.0)


def consultar_documento_recien_creado(
    consultar: Callable[[], T],
    esperas: Sequence[float] = ESPERAS_DOCUMENTO_RECIEN_CREADO,
    sleep: Callable[[float], None] | None = None,
) -> T:
    """Ejecuta `consultar` y, si Alegra responde 403/404, la reintenta tras
    cada espera de `esperas`. Cualquier otro error se propaga de inmediato; si
    se agotan los reintentos se propaga el ultimo AlegraApiError. `sleep` se
    resuelve en cada llamada para que los tests puedan parchear time.sleep."""
    sleep = sleep or time.sleep
    for espera in esperas:
        try:
            return consultar()
        except AlegraApiError as exc:
            if exc.status_code not in STATUS_DOCUMENTO_AUN_NO_DISPONIBLE:
                raise
        sleep(espera)
    return consultar()
