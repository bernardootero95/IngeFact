import httpx
import pytest

from src.core import alegra_client
from src.core.alegra_client import AlegraClient

URL = "https://s3.example.com/factura.xml"


class _Respuestas:
    """Fake de httpx.get: devuelve/lanza en orden lo que se le da."""

    def __init__(self, *resultados):
        self._resultados = list(resultados)
        self.llamadas = 0

    def __call__(self, url, timeout):
        self.llamadas += 1
        resultado = self._resultados.pop(0)
        if isinstance(resultado, Exception):
            raise resultado
        return httpx.Response(resultado, content=b"<xml/>", request=httpx.Request("GET", url))


@pytest.fixture
def esperas(monkeypatch):
    registradas = []
    monkeypatch.setattr(alegra_client.time, "sleep", registradas.append)
    return registradas


def _parchear(monkeypatch, *resultados) -> _Respuestas:
    fake = _Respuestas(*resultados)
    monkeypatch.setattr(alegra_client.httpx, "get", fake)
    return fake


def test_descarga_al_primer_intento_sin_esperar(monkeypatch, esperas):
    fake = _parchear(monkeypatch, 200)

    assert AlegraClient.fetch_raw(URL) == b"<xml/>"
    assert fake.llamadas == 1
    assert esperas == []


def test_reintenta_tras_timeout_y_error_5xx(monkeypatch, esperas):
    fake = _parchear(monkeypatch, httpx.ReadTimeout("colgada"), 503, 200)

    assert AlegraClient.fetch_raw(URL) == b"<xml/>"
    assert fake.llamadas == 3
    assert esperas == [1.0, 2.0]


def test_agotados_los_intentos_propaga_el_ultimo_error(monkeypatch, esperas):
    fake = _parchear(monkeypatch, httpx.ConnectError("x"), httpx.ConnectError("y"), httpx.ReadTimeout("z"))

    with pytest.raises(httpx.ReadTimeout):
        AlegraClient.fetch_raw(URL)
    assert fake.llamadas == 3


def test_un_4xx_no_se_reintenta(monkeypatch, esperas):
    fake = _parchear(monkeypatch, 403)

    with pytest.raises(httpx.HTTPStatusError):
        AlegraClient.fetch_raw(URL)
    assert fake.llamadas == 1
    assert esperas == []
