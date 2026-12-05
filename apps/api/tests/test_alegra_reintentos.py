import pytest

from src.core.alegra_client import AlegraApiError, AlegraTransientError
from src.core.alegra_reintentos import consultar_documento_recien_creado


class _Consulta:
    """Falla con los errores dados, en orden, y despues responde `resultado`."""

    def __init__(self, errores: list[Exception], resultado: dict | None = None):
        self._errores = list(errores)
        self._resultado = resultado or {"ok": True}
        self.llamadas = 0

    def __call__(self) -> dict:
        self.llamadas += 1
        if self._errores:
            raise self._errores.pop(0)
        return self._resultado


def test_responde_al_primer_intento_sin_esperar():
    esperas = []
    consulta = _Consulta([])

    assert consultar_documento_recien_creado(consulta, sleep=esperas.append) == {"ok": True}
    assert consulta.llamadas == 1
    assert esperas == []


@pytest.mark.parametrize("status_code", [403, 404])
def test_reintenta_mientras_alegra_aun_no_tiene_el_documento(status_code):
    esperas = []
    consulta = _Consulta([AlegraApiError(status_code, {}), AlegraApiError(status_code, {})])

    resultado = consultar_documento_recien_creado(consulta, esperas=(1, 2, 3), sleep=esperas.append)

    assert resultado == {"ok": True}
    assert consulta.llamadas == 3
    assert esperas == [1, 2]


def test_agotados_los_reintentos_propaga_el_ultimo_error():
    esperas = []
    consulta = _Consulta([AlegraApiError(403, {"n": i}) for i in range(4)])

    with pytest.raises(AlegraApiError) as exc_info:
        consultar_documento_recien_creado(consulta, esperas=(1, 2, 3), sleep=esperas.append)

    assert exc_info.value.body == {"n": 3}
    assert consulta.llamadas == 4
    assert esperas == [1, 2, 3]


@pytest.mark.parametrize("error", [AlegraApiError(400, {}), AlegraApiError(401, {}), AlegraTransientError("caida")])
def test_otros_errores_no_se_reintentan(error):
    esperas = []
    consulta = _Consulta([error])

    with pytest.raises(type(error)):
        consultar_documento_recien_creado(consulta, sleep=esperas.append)

    assert consulta.llamadas == 1
    assert esperas == []
