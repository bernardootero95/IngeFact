import base64
from io import BytesIO

import pytest
from fastapi import HTTPException
from openpyxl import Workbook, load_workbook

from src.application.cliente_service import ClienteService
from src.application.exportacion_service import ExportacionService
from src.application.importacion_clientes_service import ImportacionClientesService
from src.core.dependencies import CurrentTenant, get_current_tenant
from src.core.nit import nit_check_digit
from src.domain.importacion_clientes import (
    COLUMNAS_PLANTILLA,
    CatalogosCliente,
    interpretar_fila,
)
from src.domain.importacion_terceros import ArchivoTercerosRequest
from src.infrastructure.db.models import REFERENCE_TABLE_MODELS, Empresa
from src.main import app

CATALOGOS = {
    "tipos_identificacion": {"13": "Cédula de ciudadanía", "31": "NIT", "41": "Pasaporte"},
    "tipos_organizacion": {"1": "Persona Jurídica y asimiladas", "2": "Persona Natural y asimiladas"},
    "responsabilidades_fiscales": {"O-13": "Gran contribuyente", "R-99-PN": "No aplica – Otros *"},
    "tributos": {"01": "IVA", "ZZ": "Otro"},
}
DV = nit_check_digit("900123456")


def _crear_empresa(db_session, nit):
    empresa = Empresa(
        razon_social="Empresa Demo SAS",
        numero_identificacion=nit,
        digito_verificacion="4",
        correo_electronico="demo@example.com",
        estado="activo",
    )
    db_session.add(empresa)
    db_session.commit()
    return empresa


@pytest.fixture
def empresa(db_session):
    for tabla, opciones in CATALOGOS.items():
        for codigo, nombre in opciones.items():
            db_session.add(REFERENCE_TABLE_MODELS[tabla](code=codigo, value=nombre))
    return _crear_empresa(db_session, "900618467")


def _fila(**cambios):
    valores = {
        "tipo_identificacion": "31 - NIT",
        "numero_identificacion": "900123456",
        "nombre": "Cliente Uno SAS",
        "correo_electronico": "uno@example.com",
        "regimen_fiscal": "48 - Responsable de IVA",
        **cambios,
    }
    return [valores.get(campo) for campo in COLUMNAS_PLANTILLA]


def _request(libro):
    salida = BytesIO()
    libro.save(salida)
    return ArchivoTercerosRequest(
        nombre_archivo="clientes.xlsx", contenido_base64=base64.b64encode(salida.getvalue()).decode()
    )


def _archivo(*filas, encabezados=None):
    libro = Workbook()
    hoja = libro.active
    hoja.append(encabezados or list(COLUMNAS_PLANTILLA.values()))
    for fila in filas:
        hoja.append(fila)
    return _request(libro)


def _interpretar(**cambios):
    return interpretar_fila(dict(zip(COLUMNAS_PLANTILLA, _fila(**cambios))), CatalogosCliente(**CATALOGOS))


# --- Interpretacion de una fila ---------------------------------------------


@pytest.mark.parametrize(
    "numero", ["900123456", 900123456, 900123456.0, "900.123.456", f"900.123.456-{DV}", " 900 123 456 "]
)
def test_nit_se_limpia_y_calcula_dv(numero):
    _, cliente, errores = _interpretar(numero_identificacion=numero)
    assert errores == []
    assert (cliente.numero_identificacion, cliente.digito_verificacion) == ("900123456", DV)


def test_dv_que_no_corresponde_es_error():
    malo = str((int(DV) + 1) % 10)
    for cambios in ({"digito_verificacion": malo}, {"numero_identificacion": f"900123456-{malo}"}):
        _, cliente, errores = _interpretar(**cambios)
        assert cliente is None
        assert "no corresponde al NIT" in errores[0]


@pytest.mark.parametrize("tipo", ["13", 13, "CC", "C.C.", "cedula de ciudadania", "13 - Cédula de ciudadanía"])
def test_tipo_identificacion_acepta_codigo_nombre_y_abreviatura(tipo):
    _, cliente, _ = _interpretar(tipo_identificacion=tipo, numero_identificacion=1020304050)
    assert cliente.tipo_identificacion == "13"
    assert cliente.digito_verificacion is None


def test_tributo_que_excel_convirtio_en_numero():
    assert _interpretar(tributo=1)[1].tributo == "01"


def test_responsabilidad_fiscal_con_guiones_en_el_codigo():
    assert _interpretar(regimen="R-99-PN - No aplica – Otros *")[1].regimen == "R-99-PN"


def test_pasaporte_admite_letras_y_cedula_no():
    assert _interpretar(tipo_identificacion="41", numero_identificacion="AB12345")[1] is not None
    assert _interpretar(tipo_identificacion="13", numero_identificacion="AB12345")[1] is None


def test_reune_todos_los_errores_de_la_fila():
    _, cliente, errores = _interpretar(nombre=None, correo_electronico="sin-arroba", regimen_fiscal="77")
    assert cliente is None
    texto = " ".join(errores)
    assert "Falta nombre o razón social" in texto
    assert '"sin-arroba" no es válido' in texto
    assert '"77" no está en la lista' in texto


def test_texto_mas_largo_que_la_columna_es_error():
    assert "máximo 255" in _interpretar(nombre="x" * 256)[2][0]


# --- Servicio ---------------------------------------------------------------


def test_revisar_no_guarda(db_session, empresa):
    revision = ImportacionClientesService(db_session).revisar(empresa.id, _archivo(_fila()))
    assert [c.fila for c in revision.nuevos] == [2]
    assert ClienteService(db_session).contar(empresa.id) == 0


def test_importa_validos_omite_existentes_y_reporta_errores(db_session, empresa):
    servicio = ImportacionClientesService(db_session)
    servicio.importar(empresa.id, _archivo(_fila()))
    archivo = _archivo(
        _fila(nombre="Nombre distinto"),
        _fila(numero_identificacion="900111222", correo_electronico="malo"),
        _fila(numero_identificacion="900333444"),
        _fila(numero_identificacion="900333444"),
    )

    resultado = servicio.importar(empresa.id, archivo)

    assert (resultado.importados, resultado.existentes) == (1, 1)
    assert [(e.fila, e.numero_identificacion) for e in resultado.con_error] == [(3, "900111222"), (5, "900333444")]
    assert "fila 4" in resultado.con_error[1].errores[0]
    clientes = {c.numero_identificacion: c for c in ClienteService(db_session).listar(empresa.id)}
    assert set(clientes) == {"900123456", "900333444"}
    assert clientes["900123456"].nombre == "Cliente Uno SAS"
    assert clientes["900333444"].estado == "activo"


def test_repetido_se_importa_si_la_primera_fila_tenia_error(db_session, empresa):
    archivo = _archivo(_fila(correo_electronico="malo"), _fila())
    assert ImportacionClientesService(db_session).importar(empresa.id, archivo).importados == 1


def test_no_mezcla_empresas_y_permite_reimportar_eliminados(db_session, empresa):
    otra = _crear_empresa(db_session, "900618468")
    servicio = ImportacionClientesService(db_session)
    servicio.importar(empresa.id, _archivo(_fila()))
    assert servicio.importar(otra.id, _archivo(_fila())).importados == 1

    cliente = ClienteService(db_session).listar(empresa.id)[0]
    ClienteService(db_session).eliminar(empresa.id, cliente.id)
    assert servicio.importar(empresa.id, _archivo(_fila())).importados == 1


def test_registro_simultaneo_se_omite_sin_fallar(db_session, empresa, monkeypatch):
    servicio = ImportacionClientesService(db_session)
    servicio.importar(empresa.id, _archivo(_fila()))
    monkeypatch.setattr(servicio, "_numeros_registrados", lambda _empresa_id: set())
    resultado = servicio.importar(empresa.id, _archivo(_fila(), _fila(numero_identificacion="900333444")))
    assert (resultado.importados, resultado.existentes) == (1, 1)


def test_importa_mas_de_un_lote(db_session, empresa):
    filas = [_fila(numero_identificacion=str(900000000 + i)) for i in range(1100)]
    assert ImportacionClientesService(db_session).importar(empresa.id, _archivo(*filas)).importados == 1100


def test_acepta_la_hoja_clientes_de_la_exportacion(db_session, empresa):
    servicio = ImportacionClientesService(db_session)
    servicio.importar(empresa.id, _archivo(_fila(tributo="01")))
    libro = load_workbook(BytesIO(ExportacionService(db_session).libro_excel(empresa.id)))
    otra = _crear_empresa(db_session, "900618468")

    assert servicio.importar(otra.id, _request(libro)).importados == 1
    assert ClienteService(db_session).listar(otra.id)[0].tributo == "01"


@pytest.mark.parametrize(
    ("archivo", "mensaje"),
    [
        (lambda: _archivo(), "no tiene clientes"),
        (lambda: _archivo(["a"], encabezados=["Otra cosa"]), "faltan columnas"),
        (
            lambda: ArchivoTercerosRequest(
                nombre_archivo="a.xlsx", contenido_base64=base64.b64encode(b"no es excel").decode()
            ),
            "no es un Excel válido",
        ),
        (lambda: ArchivoTercerosRequest(nombre_archivo="a.xlsx", contenido_base64="%%%"), "No se pudo leer"),
        (lambda: _archivo(*[_fila()] * 2001), "más de 2000"),
    ],
)
def test_archivos_que_no_sirven(db_session, empresa, archivo, mensaje):
    with pytest.raises(HTTPException) as exc_info:
        ImportacionClientesService(db_session).revisar(empresa.id, archivo())
    assert exc_info.value.status_code == 422
    assert mensaje in exc_info.value.detail


# --- Plantilla y rutas ------------------------------------------------------


def test_plantilla_llenada_se_importa(db_session, empresa):
    servicio = ImportacionClientesService(db_session)
    libro = load_workbook(BytesIO(servicio.plantilla()))
    assert libro.sheetnames == ["Clientes", "Instrucciones", "Listas"]
    assert libro["Listas"]["A3"].value == "31 - NIT"
    assert len(libro["Clientes"].data_validations.dataValidation) == 5

    libro["Clientes"].append(_fila(tipo_organizacion="1 - Persona Jurídica y asimiladas"))
    assert servicio.importar(empresa.id, _request(libro)).importados == 1


def test_rutas(api_client, empresa):
    app.dependency_overrides[get_current_tenant] = lambda: CurrentTenant(
        id=empresa.id, email="t@example.com", empresa_id=empresa.id
    )
    base = "/api/v1/tenant/clientes/importacion"
    cuerpo = _archivo(_fila()).model_dump()
    try:
        plantilla = api_client.get(f"{base}/plantilla")
        revision = api_client.post(f"{base}/revision", json=cuerpo)
        importacion = api_client.post(base, json=cuerpo)
    finally:
        app.dependency_overrides.pop(get_current_tenant)

    assert plantilla.status_code == 200 and plantilla.content[:2] == b"PK"
    assert revision.status_code == 200 and len(revision.json()["nuevos"]) == 1
    assert importacion.status_code == 200 and importacion.json()["importados"] == 1


def test_rutas_exigen_sesion(api_client):
    assert api_client.get("/api/v1/tenant/clientes/importacion/plantilla").status_code in (401, 403)
