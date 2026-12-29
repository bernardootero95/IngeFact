"""Lo propio de la importacion de proveedores: ubicacion, plantilla y rutas.
La lectura comun de filas y archivos se prueba en test_importacion_clientes."""

import base64
from io import BytesIO

import pytest
from fastapi import HTTPException
from openpyxl import Workbook, load_workbook

from src.application.documento_soporte_service import validar_proveedor_para_documento_soporte
from src.application.exportacion_service import ExportacionService
from src.application.importacion_proveedores_service import ImportacionProveedoresService
from src.application.proveedor_service import ProveedorService
from src.core.dependencies import CurrentTenant, get_current_tenant
from src.core.nit import nit_check_digit
from src.domain.importacion_proveedores import (
    COLUMNAS_PLANTILLA,
    ESQUEMA_PROVEEDORES,
    CatalogosProveedor,
    Municipio,
)
from src.domain.importacion_terceros import ArchivoTercerosRequest, interpretar_fila
from src.infrastructure.db.models import REFERENCE_TABLE_MODELS, Empresa
from src.main import app

LISTAS = {
    "tipos_identificacion": {"13": "Cédula de ciudadanía", "31": "NIT"},
    "tipos_organizacion": {"1": "Persona Jurídica y asimiladas", "2": "Persona Natural y asimiladas"},
    "departamentos": {"05": "Antioquia", "11": "Bogotá", "63": "Quindío"},
}
MUNICIPIOS = (
    Municipio("05001", "Medellín", "05"),
    Municipio("05059", "Armenia", "05"),
    Municipio("11001", "Bogotá, D.C.", "11"),
    Municipio("63001", "Armenia", "63"),
)
CATALOGOS = CatalogosProveedor(**LISTAS, municipios=MUNICIPIOS)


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
    for tabla, opciones in LISTAS.items():
        for codigo, nombre in opciones.items():
            db_session.add(REFERENCE_TABLE_MODELS[tabla](code=codigo, value=nombre))
    for m in MUNICIPIOS:
        db_session.add(
            REFERENCE_TABLE_MODELS["municipios"](code=m.codigo, value=m.nombre, department_code=m.departamento)
        )
    return _crear_empresa(db_session, "900618467")


def _fila(**cambios):
    valores = {
        "tipo_identificacion": "31 - NIT",
        "numero_identificacion": "900123456",
        "nombre": "Proveedor Uno SAS",
        "correo_electronico": "uno@example.com",
        **cambios,
    }
    return [valores.get(campo) for campo in COLUMNAS_PLANTILLA]


def _request(libro):
    salida = BytesIO()
    libro.save(salida)
    return ArchivoTercerosRequest(
        nombre_archivo="proveedores.xlsx", contenido_base64=base64.b64encode(salida.getvalue()).decode()
    )


def _archivo(*filas):
    libro = Workbook()
    libro.active.append(list(COLUMNAS_PLANTILLA.values()))
    for fila in filas:
        libro.active.append(fila)
    return _request(libro)


def _interpretar(**cambios):
    _, proveedor, errores = interpretar_fila(
        dict(zip(COLUMNAS_PLANTILLA, _fila(**cambios))), CATALOGOS, ESQUEMA_PROVEEDORES
    )
    return proveedor, errores


# --- Ubicacion --------------------------------------------------------------


def test_solo_los_datos_obligatorios():
    proveedor, errores = _interpretar()
    assert errores == []
    assert proveedor.digito_verificacion == nit_check_digit("900123456")
    assert (proveedor.departamento, proveedor.municipio, proveedor.direccion) == (None, None, None)


@pytest.mark.parametrize(
    ("departamento", "municipio", "esperado"),
    [
        ("05 - Antioquia", "05001 - Medellín (Antioquia)", ("05", "05001")),
        (None, "05001 - Medellín (Antioquia)", ("05", "05001")),
        (5, 5001, ("05", "05001")),
        ("antioquia", "MEDELLIN", ("05", "05001")),
        ("Quindío", "Armenia", ("63", "63001")),
        ("Bogotá D.C.", "Bogotá", ("11", "11001")),
        (None, "Bogota D.C.", ("11", "11001")),
        ("Antioquia", None, ("05", None)),
    ],
)
def test_ubicacion(departamento, municipio, esperado):
    proveedor, errores = _interpretar(departamento=departamento, municipio=municipio)
    assert errores == []
    assert (proveedor.departamento, proveedor.municipio) == esperado


@pytest.mark.parametrize(
    ("departamento", "municipio", "mensaje"),
    [
        (None, "Armenia", "Hay varios municipios"),
        ("Quindío", "Medellín", "no es de Quindío"),
        ("63", "05001", "no es de Quindío"),
        ("Narnia", "Medellín", 'Departamento: "Narnia" no está en la lista'),
        (None, "Macondo", 'Municipio: "Macondo" no está en la lista'),
    ],
)
def test_ubicacion_con_error(departamento, municipio, mensaje):
    proveedor, errores = _interpretar(departamento=departamento, municipio=municipio)
    assert proveedor is None
    assert len(errores) == 1 and mensaje in errores[0]


def test_direccion_mas_larga_que_la_columna_es_error():
    assert "máximo 300" in _interpretar(direccion="x" * 301)[1][0]


# --- Servicio ---------------------------------------------------------------


def test_revisar_no_guarda(db_session, empresa):
    revision = ImportacionProveedoresService(db_session).revisar(empresa.id, _archivo(_fila()))
    assert [p.fila for p in revision.nuevos] == [2]
    assert ProveedorService(db_session).contar(empresa.id) == 0


def test_importa_validos_omite_existentes_y_reporta_errores(db_session, empresa):
    servicio = ImportacionProveedoresService(db_session)
    servicio.importar(empresa.id, _archivo(_fila()))

    resultado = servicio.importar(
        empresa.id,
        _archivo(
            _fila(nombre="Nombre distinto"),
            _fila(numero_identificacion="900111222", municipio="Macondo"),
            _fila(numero_identificacion="900333444"),
        ),
    )

    assert (resultado.importados, resultado.existentes) == (1, 1)
    assert [e.fila for e in resultado.con_error] == [3]
    proveedores = {p.numero_identificacion: p.nombre for p in ProveedorService(db_session).listar(empresa.id)}
    assert proveedores == {"900123456": "Proveedor Uno SAS", "900333444": "Proveedor Uno SAS"}


def test_no_mezcla_empresas_y_permite_reimportar_eliminados(db_session, empresa):
    otra = _crear_empresa(db_session, "900618468")
    servicio = ImportacionProveedoresService(db_session)
    servicio.importar(empresa.id, _archivo(_fila()))
    assert servicio.importar(otra.id, _archivo(_fila())).importados == 1

    ProveedorService(db_session).eliminar(empresa.id, ProveedorService(db_session).listar(empresa.id)[0].id)
    assert servicio.importar(empresa.id, _archivo(_fila())).importados == 1


def test_registro_simultaneo_se_omite_sin_fallar(db_session, empresa, monkeypatch):
    servicio = ImportacionProveedoresService(db_session)
    servicio.importar(empresa.id, _archivo(_fila()))
    monkeypatch.setattr(servicio, "_numeros_registrados", lambda _empresa_id: set())
    resultado = servicio.importar(empresa.id, _archivo(_fila(), _fila(numero_identificacion="900333444")))
    assert (resultado.importados, resultado.existentes) == (1, 1)


def test_acepta_la_hoja_proveedores_de_la_exportacion(db_session, empresa):
    servicio = ImportacionProveedoresService(db_session)
    servicio.importar(empresa.id, _archivo(_fila(municipio="05001", direccion="Cra 1 # 2-3")))
    libro = load_workbook(BytesIO(ExportacionService(db_session).libro_excel(empresa.id)))
    otra = _crear_empresa(db_session, "900618468")

    assert servicio.importar(otra.id, _request(libro)).importados == 1
    copia = ProveedorService(db_session).listar(otra.id)[0]
    assert (copia.departamento, copia.municipio, copia.direccion) == ("05", "05001", "Cra 1 # 2-3")


def test_archivo_sin_filas_habla_de_proveedores(db_session, empresa):
    with pytest.raises(HTTPException) as exc_info:
        ImportacionProveedoresService(db_session).revisar(empresa.id, _archivo())
    assert "no tiene proveedores" in exc_info.value.detail


# --- Plantilla y rutas ------------------------------------------------------


def test_plantilla_con_el_ejemplo_sirve_para_documento_soporte(db_session, empresa):
    servicio = ImportacionProveedoresService(db_session)
    libro = load_workbook(BytesIO(servicio.plantilla()))
    assert libro.sheetnames == ["Proveedores", "Instrucciones", "Listas"]
    assert len(libro["Proveedores"].data_validations.dataValidation) == 4

    libro["Proveedores"].append([servicio.ejemplo.get(campo) for campo in COLUMNAS_PLANTILLA])
    resultado = servicio.importar(empresa.id, _request(libro))

    assert (resultado.importados, resultado.con_error) == (1, [])
    validar_proveedor_para_documento_soporte(ProveedorService(db_session).listar(empresa.id)[0])


def test_rutas(api_client, empresa):
    app.dependency_overrides[get_current_tenant] = lambda: CurrentTenant(
        id=empresa.id, email="t@example.com", empresa_id=empresa.id
    )
    base = "/api/v1/tenant/proveedores/importacion"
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
    assert api_client.get("/api/v1/tenant/proveedores/importacion/plantilla").status_code in (401, 403)
