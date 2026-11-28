import base64
import io
import struct
import zlib
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from PIL import Image

from src.application.empresa_admin_service import EmpresaAdminService
from src.core.logo_empresa import MAX_BYTES_LOGO, MAX_LADO_LOGO_PX, decodificar_logo, render_logo_html
from src.core.pdf_render import escapado
from src.core.representacion_pdf_common import _render_nombres_emisor
from src.domain.empresa import ActualizarDatosContactoRequest, EmpresaDetailResponse
from src.infrastructure.db.models import Empresa

def _imagen(ancho: int, alto: int, formato: str = "PNG") -> bytes:
    salida = io.BytesIO()
    Image.new("RGB", (ancho, alto), "white").save(salida, formato)
    return salida.getvalue()


def _png_que_declara(ancho: int, alto: int) -> bytes:
    """Solo la cabecera de un PNG enorme: lo que importa es lo que declara,
    no lo que pesa (asi se arma la bomba sin gastar memoria en el test)."""

    def chunk(tipo: bytes, datos: bytes) -> bytes:
        return struct.pack(">I", len(datos)) + tipo + datos + struct.pack(">I", zlib.crc32(tipo + datos))

    ihdr = struct.pack(">IIBBBBB", ancho, alto, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(b"")) + chunk(b"IEND", b"")


PNG = _imagen(10, 10)


def _data_url(datos: bytes, mime: str = "image/png") -> str:
    return f"data:{mime};base64,{base64.b64encode(datos).decode()}"


def _crear_empresa(db_session, **overrides) -> Empresa:
    data = {
        "razon_social": "Empresa Demo SAS",
        "numero_identificacion": "900618467",
        "digito_verificacion": "4",
        "correo_electronico": "demo@example.com",
        "estado": "activo",
    }
    data.update(overrides)
    empresa = Empresa(**data)
    db_session.add(empresa)
    db_session.commit()
    db_session.refresh(empresa)
    return empresa


def test_decodificar_logo_png_valido():
    datos, mime = decodificar_logo(_data_url(PNG))
    assert datos == PNG and mime == "image/png"


def test_decodificar_logo_jpeg_en_el_limite():
    jpeg = _imagen(MAX_LADO_LOGO_PX, 50, "JPEG")
    assert decodificar_logo(_data_url(jpeg, "image/jpeg")) == (jpeg, "image/jpeg")


@pytest.mark.parametrize(
    "data_url",
    [
        _data_url(b"<svg xmlns='http://www.w3.org/2000/svg'/>", "image/svg+xml"),
        _data_url(b"GIF89a" + b"\x00" * 10, "image/png"),  # mime no coincide con la firma
        "data:image/png;base64,@@no-es-base64@@",
        _data_url(PNG + b"\x00" * MAX_BYTES_LOGO),
        _data_url(_imagen(MAX_LADO_LOGO_PX + 1, 10)),
        _data_url(_png_que_declara(20_000, 20_000)),  # bomba: Pillow ya la rechaza al abrir
        _data_url(_png_que_declara(5_000, 5_000)),  # bajo el umbral de Pillow, sobre el nuestro
        _data_url(b"\x89PNG\r\n\x1a\n" + b"\x00" * 32),  # firma correcta, cabecera rota
        _data_url(b"\x89PNG\r\n\x1a\n" + _imagen(10, 10, "JPEG")),  # firma PNG pegada a un JPEG
    ],
    ids=[
        "svg",
        "firma-no-coincide",
        "base64-invalido",
        "muy-pesado",
        "muy-ancho",
        "bomba",
        "muchos-pixeles",
        "cabecera-rota",
        "firma-pegada",
    ],
)
def test_decodificar_logo_rechaza_invalidos(data_url):
    with pytest.raises(ValueError):
        decodificar_logo(data_url)


def test_guardar_mostrar_y_eliminar_logo(db_session):
    empresa = _crear_empresa(db_session)
    servicio = EmpresaAdminService(db_session)

    with pytest.raises(HTTPException) as exc_info:
        servicio.actualizar_datos_contacto(empresa.id, ActualizarDatosContactoRequest(mostrar_logo=True))
    assert exc_info.value.status_code == 409

    servicio.guardar_logo(empresa.id, _data_url(PNG))
    actualizada = servicio.actualizar_datos_contacto(empresa.id, ActualizarDatosContactoRequest(mostrar_logo=True))
    respuesta = EmpresaDetailResponse.from_empresa(actualizada)
    assert respuesta.tiene_logo and respuesta.mostrar_logo
    assert 'class="logo"' in render_logo_html(actualizada)

    # Un PATCH que no manda mostrar_logo no lo apaga.
    sin_campo = servicio.actualizar_datos_contacto(empresa.id, ActualizarDatosContactoRequest(telefono="123"))
    assert sin_campo.mostrar_logo is True

    eliminada = servicio.eliminar_logo(empresa.id)
    assert eliminada.logo is None and eliminada.mostrar_logo is False
    assert render_logo_html(eliminada) == ""


def test_guardar_logo_invalido_responde_400(db_session):
    empresa = _crear_empresa(db_session)
    with pytest.raises(HTTPException) as exc_info:
        EmpresaAdminService(db_session).guardar_logo(empresa.id, _data_url(b"no es imagen"))
    assert exc_info.value.status_code == 400


def test_logo_guardado_antes_del_limite_no_se_imprime_si_es_enorme():
    """Logos que entraron antes de validar dimensiones: el PDF sale sin logo."""
    empresa = SimpleNamespace(mostrar_logo=True, logo=_png_que_declara(20_000, 20_000), logo_mime="image/png")
    assert render_logo_html(empresa) == ""


def test_logo_no_se_imprime_si_la_opcion_esta_apagada():
    empresa = SimpleNamespace(mostrar_logo=False, logo=PNG, logo_mime="image/png")
    assert render_logo_html(empresa) == ""


def test_nombre_comercial_va_arriba_de_la_razon_social():
    html = _render_nombres_emisor(escapado(SimpleNamespace(nombre_comercial="Tienda <Luz>", razon_social="Luz SAS")))
    assert html.index("Tienda &lt;Luz&gt;") < html.index("Luz SAS")
    assert "<strong>Tienda" in html


def test_sin_nombre_comercial_o_igual_solo_razon_social():
    for comercial in (None, "", "luz sas"):
        html = _render_nombres_emisor(SimpleNamespace(nombre_comercial=comercial, razon_social="Luz SAS"))
        assert html == "<p><strong>Luz SAS</strong></p>"
