import io
from datetime import datetime, timezone

import pytest
from fastapi import HTTPException
from openpyxl import load_workbook

from src.application import documentos_alegra
from src.application.conciliacion_alegra_service import (
    ConciliacionAlegraService,
    acumular,
    meses_del_anio,
    rango_mes,
    ultimos_meses,
)
from src.application.configuracion_service import ConfiguracionService
from src.application.suscripcion_service import contar_documentos_alegra
from src.core.precio_paquete import costo_alegra_mes
from src.infrastructure.db.models import VentaPaquete
from tests.test_dashboard_service import (
    _crear_cliente,
    _crear_documento_soporte,
    _crear_empresa,
    _crear_factura,
    _crear_factura_recibida,
    _crear_nomina,
    _crear_nota_credito,
    _crear_proveedor,
)

# 15 de junio de 2026 a mediodia en Colombia.
JUNIO = datetime(2026, 6, 15, 17, 0, tzinfo=timezone.utc)
MAYO = datetime(2026, 5, 10, 17, 0, tzinfo=timezone.utc)


def _poblar(db_session):
    """Junio: 2 empresas, todos los tipos que cuentan y algunos que no."""
    a = _crear_empresa(db_session, razon_social="Alfa SAS", nit="900000001")
    b = _crear_empresa(db_session, razon_social="Beta SAS", nit="900000002")
    cliente = _crear_cliente(db_session, a.id)
    proveedor = _crear_proveedor(db_session, a.id)

    factura = _crear_factura(db_session, a.id, cliente.id, estado="aceptada", fecha_envio=JUNIO)
    factura.numero_completo = "SETP1"
    factura.cufe = "cufe-1"
    _crear_factura(db_session, a.id, cliente.id, estado="anulada", fecha_envio=JUNIO)
    _crear_factura(db_session, a.id, cliente.id, estado="rechazada", fecha_envio=JUNIO)  # no cuenta
    _crear_factura(db_session, a.id, cliente.id, estado="aceptada", fecha_envio=MAYO)  # otro mes
    _crear_nota_credito(db_session, a.id, cliente.id, factura.id, estado="aceptada", fecha_envio=JUNIO)
    _crear_documento_soporte(db_session, a.id, proveedor.id, estado="aceptado", fecha_envio=JUNIO)
    _crear_nomina(db_session, b.id, estado="anulada", fecha_envio=JUNIO, fecha_anulacion=JUNIO)
    _crear_factura_recibida(
        db_session,
        b.id,
        [
            ("030", "ACCEPTED", "ingefact", JUNIO),
            ("032", "ACCEPTED", "ingefact", JUNIO),
            ("033", "ACCEPTED", "dian", JUNIO),  # leido de la DIAN: no cuenta
            ("031", "REJECTED", "ingefact", JUNIO),  # rechazado: no cuenta
        ],
    )
    db_session.add(
        VentaPaquete(
            empresa_id=a.id,
            max_documentos=100,
            precio=150000,
            fecha_inicio=JUNIO.date(),
            fecha_fin=JUNIO.date(),
            creado=JUNIO,
        )
    )
    db_session.commit()
    return a, b


def test_rango_mes_en_hora_de_colombia():
    inicio, fin = rango_mes("2026-12")
    assert inicio.isoformat() == "2026-12-01T00:00:00-05:00"
    assert fin.year == 2026 and fin.month == 12 and fin.day == 31 and fin.hour == 23


@pytest.mark.parametrize("mes", ["2026-13", "2026-1", "junio", "", "2026-00"])
def test_rango_mes_rechaza_formatos_invalidos(mes):
    with pytest.raises(HTTPException) as error:
        rango_mes(mes)
    assert error.value.status_code == 422


def test_ultimos_meses_cruza_el_anio():
    hasta = datetime(2026, 2, 10, tzinfo=timezone.utc)
    assert ultimos_meses(4, hasta) == ["2025-11", "2025-12", "2026-01", "2026-02"]


def test_detalle_cuenta_por_tipo_y_coincide_con_el_costo_del_dashboard(db_session):
    _poblar(db_session)
    inicio, fin = rango_mes("2026-06")

    por_tipo = documentos_alegra.contar_por_tipo(db_session, inicio, fin)

    assert por_tipo == {
        "factura": 2,
        "nota_credito": 1,
        "nota_debito": 0,
        "documento_soporte": 1,
        "nomina": 1,
        "nomina_anulacion": 1,
        "evento": 2,
    }
    # El conteo del costo de Alegra y el detalle de conciliacion son la misma definicion.
    assert contar_documentos_alegra(db_session, inicio, fin) == sum(por_tipo.values()) == 8
    assert len(documentos_alegra.listar(db_session, inicio, fin)) == 8


def test_detalle_agrupa_por_empresa_y_lista_documentos(db_session):
    _poblar(db_session)

    detalle = ConciliacionAlegraService(db_session).detalle("2026-06")

    assert [(e["razon_social"], e["total"]) for e in detalle["por_empresa"]] == [("Alfa SAS", 4), ("Beta SAS", 4)]
    factura = next(d for d in detalle["documentos"] if d["numero"] == "SETP1")
    assert factura["codigo_unico"] == "cufe-1" and factura["nit"] == "900000001"
    eventos = [d for d in detalle["documentos"] if d["tipo"] == "evento"]
    assert len(eventos) == 2 and all(d["razon_social"] == "Beta SAS" for d in eventos)


def test_resumen_sin_factura_de_alegra_usa_el_costo_estimado(db_session):
    _poblar(db_session)

    resumen = ConciliacionAlegraService(db_session).detalle("2026-06")["resumen"]

    assert resumen["documentos"] == 8
    assert resumen["paquetes_vendidos"] == 1 and resumen["ingresos_paquetes"] == 150000
    assert resumen["costo_alegra"] == resumen["costo_alegra_estimado"] == costo_alegra_mes(8)
    assert resumen["costo_alegra_es_real"] is False
    assert resumen["diferencia_documentos"] is None and resumen["diferencia_valor"] is None
    # Al cliente los eventos se cobran una vez por factura recibida.
    assert resumen["documentos_cobrados_clientes"] == 7


def test_guardar_lo_facturado_por_alegra_calcula_diferencias_y_usa_el_valor_real(db_session):
    _poblar(db_session)
    servicio = ConciliacionAlegraService(db_session)

    resumen = servicio.guardar(
        "2026-06", documentos_facturados=10, valor_facturado=130000, costo_servidor=None, notas="  factura FE-123  "
    )["resumen"]

    assert resumen["alegra_documentos_facturados"] == 10
    assert resumen["diferencia_documentos"] == 2
    assert resumen["diferencia_valor"] == 130000 - costo_alegra_mes(8)
    assert resumen["costo_alegra"] == 130000 and resumen["costo_alegra_es_real"] is True
    assert resumen["notas"] == "  factura FE-123  "  # el servicio guarda lo que recibe; el request limpia

    # Editar el mismo mes reemplaza la fila.
    resumen = servicio.guardar(
        "2026-06", documentos_facturados=None, valor_facturado=None, costo_servidor=None, notas=None
    )["resumen"]
    assert resumen["alegra_documentos_facturados"] is None and resumen["costo_alegra_es_real"] is False


def test_historico_devuelve_los_meses_pedidos_del_mas_viejo_al_actual(db_session):
    meses = ConciliacionAlegraService(db_session).historico(3)

    assert [m["mes"] for m in meses] == ultimos_meses(3)
    assert all(m["documentos"] == 0 for m in meses)


def test_excel_tiene_resumen_empresas_y_documentos(db_session):
    _poblar(db_session)

    contenido = ConciliacionAlegraService(db_session).libro_excel("2026-06")

    libro = load_workbook(io.BytesIO(contenido))
    assert libro.sheetnames == ["Resumen 2026-06", "Por empresa", "Documentos"]
    assert libro["Documentos"].max_row == 9  # encabezado + 8


def test_rutas_exigen_ser_admin(api_client):
    assert api_client.get("/api/v1/admin/conciliacion/historico").status_code in (401, 403)
    assert api_client.get("/api/v1/admin/conciliacion/2026-06").status_code in (401, 403)
    assert api_client.put("/api/v1/admin/conciliacion/2026-06", json={}).status_code in (401, 403)
    assert api_client.get("/api/v1/admin/conciliacion/2026-06/excel").status_code in (401, 403)


def test_antes_del_lanzamiento_no_se_estima_costo_de_servidor(db_session):
    resumen = ConciliacionAlegraService(db_session).detalle("2026-08")["resumen"]

    assert resumen["costo_servidor_estimado"] == 0
    assert resumen["costo_servidor_cop"] == 0 and resumen["costo_servidor_es_real"] is False


def test_desde_el_lanzamiento_se_estima_con_la_configuracion(db_session):
    config = ConfiguracionService(db_session).obtener()

    resumen = ConciliacionAlegraService(db_session).detalle("2026-09")["resumen"]

    assert resumen["costo_servidor_estimado"] == config["costo_servidor_usd"] * config["trm_usd_cop"]
    assert resumen["costo_servidor_cop"] == resumen["costo_servidor_estimado"]


def test_costo_real_del_servidor_reemplaza_el_estimado_y_entra_en_la_ganancia(db_session):
    servicio = ConciliacionAlegraService(db_session)
    sin_real = servicio.detalle("2026-10")["resumen"]

    resumen = servicio.guardar(
        "2026-10", documentos_facturados=None, valor_facturado=None, costo_servidor=40000, notas=None
    )["resumen"]

    assert resumen["costo_servidor_cop"] == 40000 and resumen["costo_servidor_es_real"] is True
    assert resumen["servidor_valor_facturado"] == 40000
    assert resumen["ganancia"] == sin_real["ganancia"] + sin_real["costo_servidor_cop"] - 40000


def test_meses_del_anio_llegan_hasta_el_mes_actual():
    hasta = datetime(2026, 3, 10, tzinfo=timezone.utc)
    assert meses_del_anio(2026, hasta) == ["2026-01", "2026-02", "2026-03"]
    assert len(meses_del_anio(2025, hasta)) == 12
    assert meses_del_anio(2027, hasta) == []


def test_acumulado_del_anio_suma_los_meses_y_solo_compara_los_conciliados(db_session):
    _poblar(db_session)  # junio: 8 documentos; mayo: 1 factura
    servicio = ConciliacionAlegraService(db_session)
    servicio.guardar("2026-06", documentos_facturados=10, valor_facturado=None, costo_servidor=None, notas=None)

    meses = servicio.historico_anual(2026)
    acumulado = acumular(meses)

    assert acumulado["documentos"] == sum(m["documentos"] for m in meses) == 9
    assert acumulado["por_tipo"]["factura"] == 3
    assert acumulado["ganancia"] == pytest.approx(sum(m["ganancia"] for m in meses))
    # Solo junio tiene factura de Alegra: 10 facturados contra 8 registrados.
    assert acumulado["meses_conciliados"] == 1
    assert acumulado["alegra_documentos_facturados"] == 10
    assert acumulado["diferencia_documentos"] == 2
    assert acumulado["alegra_valor_facturado"] is None


def test_acumulado_sin_meses():
    acumulado = acumular([])
    assert acumulado["documentos"] == 0 and acumulado["meses"] == 0
    assert acumulado["diferencia_documentos"] is None


def test_anios_disponibles_incluye_el_anio_de_una_factura_anterior_al_lanzamiento(db_session):
    servicio = ConciliacionAlegraService(db_session)
    servicio.guardar("2025-11", documentos_facturados=5, valor_facturado=None, costo_servidor=None, notas=None)

    anios = servicio.anios_disponibles()

    assert anios[0] == datetime.now().year and 2025 in anios and anios == sorted(anios, reverse=True)
