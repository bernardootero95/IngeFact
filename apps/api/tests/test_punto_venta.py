import uuid
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi import HTTPException

from src.application.caja_service import CajaService
from src.application.cola_dian import ColaDian
from src.application.conteo_punto_venta import saldo_bolsas
from src.application.empresa_admin_service import EmpresaAdminService
from src.application.historial_empresa_service import HistorialEmpresaService
from src.application.punto_venta_admin_service import PuntoVentaAdminService, respuesta_punto_venta
from src.application.resolucion_dian_service import ResolucionDianService
from src.application.suscripcion_service import (
    contar_documentos_usados,
    documentos_disponibles,
    mensaje_plan_vencido,
    obtener_suscripcion_activa,
    revisar_alerta_cuota_por_empresa,
    verificar_cupo_disponible,
)
from src.application.tenant_actividad_service import TenantActividadService
from src.application.tenant_dashboard_service import TenantDashboardService
from src.application.turno_service import TurnoService
from src.application.venta_service import VentaService
from src.core.security import create_access_token
from src.core.tiempo import ZONA_HORARIA_COLOMBIA
from src.domain.caja import AbrirTurnoRequest, CrearVentaRequest
from src.domain.empresa import CambiarPlanRequest
from src.domain.facturacion_plan import descripcion_paquete
from src.domain.producto_suscripcion import PRODUCTO_DOCUMENTOS, PRODUCTO_PUNTO_VENTA
from src.domain.punto_venta import PlanPuntoVentaEmpresaRequest, VenderBolsaRequest
from src.domain.resolucion_dian import GuardarResolucionDianRequest
from src.infrastructure.db.models import (
    BolsaCatalogo,
    BolsaEmpresa,
    Cliente,
    Empresa,
    Factura,
    NotaCredito,
    PlanPuntoVenta,
    Producto,
    ResolucionDian,
    UsuarioAdmin,
    UsuarioEmpresa,
)
from tests.conftest import FakeEmailClient, HabilitadaEnDianMixin

INICIO = date(2027, 1, 15)
FIN = date(2028, 1, 14)


@pytest.fixture
def hoy(monkeypatch):
    """Fija el dia de hoy en los modulos que miran el calendario."""

    def fijar(dia: date):
        for modulo in ("conteo_punto_venta", "suscripcion_service", "punto_venta_admin_service"):
            monkeypatch.setattr(f"src.application.{modulo}.hoy_colombia", lambda: dia)
        monkeypatch.setattr("src.domain.empresa.hoy_colombia", lambda: dia)

    fijar(date(2027, 1, 20))
    return fijar


def _empresa(db, nit="900618467") -> Empresa:
    empresa = Empresa(
        razon_social="Tienda SAS", numero_identificacion=nit, digito_verificacion="4",
        correo_electronico=f"{nit}@example.com", estado="activo", id_alegra="alegra-1",
    )
    db.add(empresa)
    db.commit()
    return empresa


def _plan(db, nombre="Pequeña", documentos=5, precio=420000, **extra) -> PlanPuntoVenta:
    plan = PlanPuntoVenta(nombre=nombre, documentos_mes=documentos, precio_anual=precio, **extra)
    db.add(plan)
    db.commit()
    return plan


def _bolsa(db, cantidad=10, precio=20000, **extra) -> BolsaCatalogo:
    bolsa = BolsaCatalogo(nombre=f"Bolsa de {cantidad}", cantidad=cantidad, precio=precio, **extra)
    db.add(bolsa)
    db.commit()
    return bolsa


def _registrar(db, empresa, plan, tipo=None, **extra):
    data = {"tipo": tipo, "plan_id": plan.id, "fecha_inicio": INICIO, "fecha_fin": FIN, **extra}
    return PuntoVentaAdminService(db).registrar_plan(empresa.id, PlanPuntoVentaEmpresaRequest(**data))


def _vender_bolsa(db, empresa, bolsa, **extra):
    return PuntoVentaAdminService(db).vender_bolsa(empresa.id, VenderBolsaRequest(bolsa_id=bolsa.id, **extra))


def _cliente(db, empresa) -> Cliente:
    cliente = db.query(Cliente).filter_by(empresa_id=empresa.id).first()
    if cliente is None:
        cliente = Cliente(
            empresa_id=empresa.id, tipo_identificacion="13", numero_identificacion="222222222222",
            nombre="Consumidor final", correo_electronico="cf@example.com",
        )
        db.add(cliente)
        db.commit()
    return cliente


def _ventas(db, empresa, cantidad, cuando: datetime, *, en_caja=True, estado="aceptada") -> list[Factura]:
    caja = CajaService(db).listar(empresa.id)[0] if en_caja else None
    facturas = [
        Factura(
            empresa_id=empresa.id, cliente_id=_cliente(db, empresa).id, fecha=cuando.date(), estado=estado,
            fecha_envio=cuando, caja_id=caja.id if caja else None,
        )
        for _ in range(cantidad)
    ]
    db.add_all(facturas)
    db.commit()
    return facturas


def _co(anio, mes, dia, hora=12) -> datetime:
    return datetime(anio, mes, dia, hora, tzinfo=ZONA_HORARIA_COLOMBIA)


# --- Dos paquetes independientes ------------------------------------------------


def test_los_dos_paquetes_conviven_y_cada_uno_cuenta_lo_suyo(db_session, hoy):
    empresa = _empresa(db_session)
    EmpresaAdminService(db_session).registrar_plan(
        empresa.id, CambiarPlanRequest(max_documentos=100, fecha_inicio=INICIO, fecha_fin=FIN)
    )
    _registrar(db_session, empresa, _plan(db_session))
    _ventas(db_session, empresa, 2, _co(2027, 1, 18))
    (oficina,) = _ventas(db_session, empresa, 1, _co(2027, 1, 18), en_caja=False)
    de_caja = _ventas(db_session, empresa, 1, _co(2027, 1, 19))[0]
    # Las notas gastan el cupo del producto de su factura.
    for factura in (oficina, de_caja):
        db_session.add(
            NotaCredito(
                empresa_id=empresa.id, factura_id=factura.id, cliente_id=factura.cliente_id, fecha=INICIO,
                motivo_codigo="1", estado="aceptada", fecha_envio=_co(2027, 1, 19),
            )
        )
    db_session.commit()

    documentos = obtener_suscripcion_activa(db_session, empresa.id)
    punto_venta = obtener_suscripcion_activa(db_session, empresa.id, PRODUCTO_PUNTO_VENTA)
    assert contar_documentos_usados(db_session, documentos) == 2
    assert contar_documentos_usados(db_session, punto_venta) == 4

    detalle = EmpresaAdminService(db_session)
    respuesta = detalle.construir_respuesta_detalle(detalle.obtener(empresa.id))
    assert respuesta.suscripcion.max_documentos == 100
    assert respuesta.punto_venta.plan_nombre == "Pequeña"
    assert respuesta.punto_venta.documentos_usados == 4
    assert respuesta.punto_venta.mes_renueva == date(2027, 2, 15)


def test_solo_queda_restringida_si_vencieron_todos_sus_planes(db_session, hoy):
    empresa = _empresa(db_session)
    EmpresaAdminService(db_session).registrar_plan(
        empresa.id, CambiarPlanRequest(max_documentos=100, fecha_inicio=INICIO, fecha_fin=date(2027, 6, 1))
    )
    _registrar(db_session, empresa, _plan(db_session))

    hoy(date(2027, 7, 1))
    assert mensaje_plan_vencido(db_session, empresa.id) is None
    with pytest.raises(HTTPException) as exc:
        verificar_cupo_disponible(db_session, empresa.id)
    assert "venció" in exc.value.detail
    verificar_cupo_disponible(db_session, empresa.id, PRODUCTO_PUNTO_VENTA)

    hoy(date(2028, 2, 1))
    assert "14/01/2028" in mensaje_plan_vencido(db_session, empresa.id)


# --- Cupo mensual y bolsas ------------------------------------------------------


def test_el_cupo_se_renueva_cada_mes_y_no_se_acumula(db_session, hoy):
    empresa = _empresa(db_session)
    _registrar(db_session, empresa, _plan(db_session, documentos=5))
    _ventas(db_session, empresa, 5, _co(2027, 2, 14, 23))

    hoy(date(2027, 2, 14))
    with pytest.raises(HTTPException) as exc:
        verificar_cupo_disponible(db_session, empresa.id, PRODUCTO_PUNTO_VENTA)
    assert "15/02/2027" in exc.value.detail

    hoy(date(2027, 2, 15))
    assert documentos_disponibles(db_session, empresa.id, PRODUCTO_PUNTO_VENTA) == 5


def test_la_bolsa_se_gasta_solo_cuando_se_agota_el_mes(db_session, hoy):
    empresa = _empresa(db_session)
    _registrar(db_session, empresa, _plan(db_session, documentos=5))
    suscripcion, venta = _vender_bolsa(db_session, empresa, _bolsa(db_session, 10))
    assert venta.es_bolsa and float(venta.precio) == 20000
    assert documentos_disponibles(db_session, empresa.id, PRODUCTO_PUNTO_VENTA) == 15

    _ventas(db_session, empresa, 8, _co(2027, 1, 20))
    assert saldo_bolsas(db_session, suscripcion) == 7
    assert respuesta_punto_venta(db_session, suscripcion).estado_plan == "vigente"

    # Al mes siguiente vuelve el cupo y la bolsa sigue donde iba.
    hoy(date(2027, 2, 20))
    assert documentos_disponibles(db_session, empresa.id, PRODUCTO_PUNTO_VENTA) == 12
    _ventas(db_session, empresa, 12, _co(2027, 2, 20))
    assert saldo_bolsas(db_session, suscripcion) == 0
    assert respuesta_punto_venta(db_session, suscripcion).estado_plan == "sin_cupo"


def test_ampliar_conserva_lo_gastado_antes_y_mide_el_mes_con_el_cupo_nuevo(db_session, hoy):
    empresa = _empresa(db_session)
    grande = _plan(db_session, "Mediana", 20, 1000000)
    _registrar(db_session, empresa, _plan(db_session, documentos=5))
    _vender_bolsa(db_session, empresa, _bolsa(db_session, 10))
    _ventas(db_session, empresa, 8, _co(2027, 1, 20))  # 3 de la bolsa en el primer mes
    hoy(date(2027, 2, 20))
    _ventas(db_session, empresa, 7, _co(2027, 2, 20))  # 2 mas en el segundo

    suscripcion, venta = _registrar(db_session, empresa, grande, "ampliacion")

    assert float(venta.precio) == 580000  # la diferencia entre los dos planes
    assert suscripcion.max_documentos == 20
    # El primer mes quedo liquidado; el segundo cabe entero en el cupo nuevo.
    assert db_session.query(BolsaEmpresa).one().consumida == 3
    assert saldo_bolsas(db_session, suscripcion) == 7
    assert documentos_disponibles(db_session, empresa.id, PRODUCTO_PUNTO_VENTA) == 20


def test_renovar_arranca_de_cero_y_conserva_el_saldo_de_las_bolsas(db_session, hoy, monkeypatch):
    empresa = _empresa(db_session)
    plan = _plan(db_session, documentos=5)
    _registrar(db_session, empresa, plan)
    _vender_bolsa(db_session, empresa, _bolsa(db_session, 10))
    _ventas(db_session, empresa, 9, _co(2027, 1, 20, 8))

    class _Reloj(datetime):
        @classmethod
        def now(cls, tz=None):
            return _co(2027, 1, 20, 13).astimezone(tz or timezone.utc)

    monkeypatch.setattr("src.application.punto_venta_admin_service.datetime", _Reloj)
    suscripcion, venta = _registrar(
        db_session, empresa, plan, "renovacion", fecha_inicio=date(2027, 1, 20), fecha_fin=date(2028, 1, 19)
    )

    assert float(venta.precio) == 420000
    assert contar_documentos_usados(db_session, suscripcion) == 0
    assert saldo_bolsas(db_session, suscripcion) == 6


def test_las_bolsas_mas_viejas_se_gastan_primero(db_session, hoy):
    empresa = _empresa(db_session)
    plan = _plan(db_session, documentos=5)
    _registrar(db_session, empresa, plan)
    _vender_bolsa(db_session, empresa, _bolsa(db_session, 4))
    _vender_bolsa(db_session, empresa, _bolsa(db_session, 10))
    _ventas(db_session, empresa, 11, _co(2027, 1, 20))
    hoy(date(2027, 2, 20))
    _registrar(db_session, empresa, _plan(db_session, "Mediana", 20), "ampliacion")
    assert [(b.cantidad, b.consumida) for b in db_session.query(BolsaEmpresa).order_by(BolsaEmpresa.creado)] == [
        (4, 4), (10, 2)
    ]


def test_lo_que_espera_a_la_dian_reserva_cupo(db_session, hoy):
    empresa = _empresa(db_session)
    _registrar(db_session, empresa, _plan(db_session, documentos=2))
    _ventas(db_session, empresa, 2, _co(2027, 1, 20), estado="enviada")
    with pytest.raises(HTTPException):
        verificar_cupo_disponible(db_session, empresa.id, PRODUCTO_PUNTO_VENTA)


def test_avisa_una_vez_por_mes_al_80_por_ciento(db_session, hoy):
    empresa = _empresa(db_session)
    _registrar(db_session, empresa, _plan(db_session, documentos=5))
    correo = FakeEmailClient()
    _ventas(db_session, empresa, 3, _co(2027, 1, 20))
    revisar_alerta_cuota_por_empresa(db_session, empresa.id, correo)
    assert correo.sent == []

    _ventas(db_session, empresa, 1, _co(2027, 1, 20))
    revisar_alerta_cuota_por_empresa(db_session, empresa.id, correo)
    revisar_alerta_cuota_por_empresa(db_session, empresa.id, correo)
    assert len(correo.sent) == 1
    assert "15/02/2027" in correo.sent[0]["html"]

    hoy(date(2027, 2, 20))
    _ventas(db_session, empresa, 4, _co(2027, 2, 20))
    revisar_alerta_cuota_por_empresa(db_session, empresa.id, correo)
    assert len(correo.sent) == 2


# --- Reglas de venta ------------------------------------------------------------


def test_el_primer_plan_crea_la_caja_principal_una_sola_vez(db_session, hoy):
    empresa = _empresa(db_session)
    plan = _plan(db_session)
    _, venta = _registrar(db_session, empresa, plan, precio=300000)
    assert float(venta.precio) == 300000
    _registrar(db_session, empresa, plan, "renovacion")
    assert [c.nombre for c in CajaService(db_session).listar(empresa.id)] == ["Caja principal"]


@pytest.mark.parametrize(
    ("tipo", "documentos", "extra", "codigo"),
    [
        (None, 20, {}, 409),
        ("ampliacion", 5, {}, 422),
        ("ampliacion", 20, {"fecha_fin": date(2029, 1, 1)}, 422),
        ("renovacion", 5, {"fecha_inicio": date(2027, 3, 1)}, 422),
    ],
)
def test_rechaza_cambios_que_no_corresponden(db_session, hoy, tipo, documentos, extra, codigo):
    empresa = _empresa(db_session)
    _registrar(db_session, empresa, _plan(db_session, documentos=5))
    otro = _plan(db_session, "Otro", documentos)
    with pytest.raises(HTTPException) as exc:
        _registrar(db_session, empresa, otro, tipo, **extra)
    assert exc.value.status_code == codigo


def test_no_vende_planes_ni_bolsas_desactivados_ni_bolsas_sin_plan(db_session, hoy):
    empresa = _empresa(db_session)
    with pytest.raises(HTTPException):
        _registrar(db_session, empresa, _plan(db_session, activo=False))
    with pytest.raises(HTTPException):
        _vender_bolsa(db_session, empresa, _bolsa(db_session))
    _registrar(db_session, empresa, _plan(db_session, "Mediana"))
    with pytest.raises(HTTPException):
        _vender_bolsa(db_session, empresa, _bolsa(db_session, 7, activo=False))


def test_corregir_no_es_venta_y_queda_en_el_historial(db_session, hoy):
    empresa = _empresa(db_session)
    plan = _plan(db_session)
    _registrar(db_session, empresa, plan)
    _, venta = _registrar(db_session, empresa, plan, "correccion", fecha_fin=date(2028, 1, 31))
    assert venta is None
    # Reguardar lo mismo no ensucia el historial.
    _registrar(db_session, empresa, plan, "correccion", fecha_fin=date(2028, 1, 31))

    historial = HistorialEmpresaService(db_session).listar(empresa.id)
    assert [h.accion for h in historial] == ["plan_corregido", "plan_nuevo"]
    assert historial[0].detalle["antes"]["fecha_fin"] == "2028-01-14"
    assert historial[0].detalle["fecha_fin"] == "2028-01-31"
    assert historial[0].detalle["precio"] is None


def test_editar_el_catalogo_no_cambia_lo_vendido(db_session, hoy):
    empresa = _empresa(db_session)
    plan = _plan(db_session, documentos=5)
    suscripcion, venta = _registrar(db_session, empresa, plan)
    plan.documentos_mes, plan.precio_anual, plan.nombre = 1, 1, "Otra"
    db_session.commit()
    assert (suscripcion.max_documentos, suscripcion.plan_nombre) == (5, "Pequeña")
    assert float(venta.precio) == 420000
    assert descripcion_paquete(venta).endswith("Punto de venta Pequeña (5 documentos al mes)")


# --- Resolucion y envio desde la caja -------------------------------------------


def _resolucion(prefijo) -> GuardarResolucionDianRequest:
    return GuardarResolucionDianRequest(
        numero_resolucion="18760000001", prefijo=prefijo, rango_minimo=1, rango_maximo=1000,
        fecha_inicio=date(2026, 1, 1), fecha_fin=date(2030, 1, 1), technical_key="clave",
    )


class _FakeAlegra(HabilitadaEnDianMixin):
    def __init__(self):
        self.payloads = []

    def create_invoice(self, payload, clave=None):
        self.payloads.append(payload)
        return {"invoice": {"id": "inv-1", "cufe": "c", "legalStatus": "ACCEPTED"}}


def test_la_caja_factura_con_su_propia_resolucion_y_cupo(db_session, hoy):
    empresa = _empresa(db_session)
    _registrar(db_session, empresa, _plan(db_session))
    caja = CajaService(db_session).listar(empresa.id)[0]
    alegra = _FakeAlegra()
    resoluciones = ResolucionDianService(db_session, alegra)
    resoluciones.guardar(empresa.id, _resolucion("FE"))
    with pytest.raises(HTTPException) as exc:
        resoluciones.guardar(empresa.id, _resolucion("FE"), caja.id)
    assert exc.value.status_code == 409
    resoluciones.guardar(empresa.id, _resolucion("PV"), caja.id)
    assert CajaService(db_session).listar(empresa.id)[0].resolucion_configurada

    producto = Producto(empresa_id=empresa.id, codigo="1", nombre="Arroz", precio=1000, unidad_medida="KGM")
    db_session.add(producto)
    db_session.commit()
    usuario = UsuarioEmpresa(empresa_id=empresa.id, email="u@example.com", nombre="Dueño", password_hash="x", estado="activo")
    db_session.add(usuario)
    db_session.commit()
    TurnoService(db_session).abrir(empresa.id, AbrirTurnoRequest(base=0), usuario.id)
    # No tiene paquete de Documentos: la venta usa el de Punto de venta.
    venta = VentaService(db_session, alegra).crear(
        empresa.id,
        CrearVentaRequest(
            id=uuid.uuid4(), tipo="factura", total=125, lineas=[{"producto_id": producto.id, "cantidad": 0.125}],
            pagos=[{"medio": "efectivo", "valor": 125}],
        ),
        usuario.id,
    )
    assert ColaDian(db_session, alegra).enviar(venta.factura_id) == "aceptada"
    enviada = db_session.get(Factura, venta.factura_id)

    assert enviada.numero_completo == "PV1"
    assert float(enviada.lineas[0].cantidad) == 0.125
    assert float(enviada.total) == 125
    assert resoluciones.obtener(empresa.id, caja.id).consecutivo_actual == 2
    assert resoluciones.obtener(empresa.id).consecutivo_actual == 1


# --- HTTP -----------------------------------------------------------------------


def _token_admin(db) -> dict:
    admin = UsuarioAdmin(email="staff@example.com", nombre="Staff", password_hash="x", rol="admin", estado="activo")
    db.add(admin)
    db.commit()
    return {"Authorization": f"Bearer {create_access_token(user_id=str(admin.id), user_type='admin', rol='admin')}"}


def test_http_admin_vende_y_consulta(api_client, db_session):
    empresa = _empresa(db_session)
    headers = _token_admin(db_session)
    base = "/api/v1/admin"
    plan = api_client.post(
        f"{base}/punto-venta/planes", headers=headers,
        json={"nombre": " Pequeña ", "documentos_mes": 600, "precio_anual": 420000},
    ).json()
    assert plan["nombre"] == "Pequeña"
    repetido = {"nombre": "Pequeña", "documentos_mes": 1, "precio_anual": 1}
    assert api_client.post(f"{base}/punto-venta/planes", headers=headers, json=repetido).status_code == 409
    assert api_client.get(f"{base}/punto-venta/planes").status_code == 401

    hoy = date.today()
    respuesta = api_client.patch(
        f"{base}/empresas/{empresa.id}/punto-venta", headers=headers,
        json={"plan_id": plan["id"], "fecha_inicio": str(hoy), "fecha_fin": str(hoy + timedelta(days=364))},
    )
    assert respuesta.status_code == 200
    assert respuesta.json()["documentos_disponibles"] == 600
    # Sin empresa facturadora la venta queda guardada con el motivo.
    assert respuesta.json()["factura"]["estado"] == "error"

    bolsa = api_client.post(
        f"{base}/punto-venta/bolsas", headers=headers, json={"nombre": "B500", "cantidad": 500, "precio": 20000}
    ).json()
    con_bolsa = api_client.post(f"{base}/empresas/{empresa.id}/bolsas", headers=headers, json={"bolsa_id": bolsa["id"]})
    assert con_bolsa.status_code == 201
    assert con_bolsa.json()["documentos_disponibles"] == 1100

    historial = api_client.get(f"{base}/empresas/{empresa.id}/historial", headers=headers).json()
    assert [(h["accion"], h["admin_email"]) for h in historial] == [
        ("bolsa_vendida", "staff@example.com"), ("plan_nuevo", "staff@example.com")
    ]
    ventas = api_client.get(f"{base}/empresas/{empresa.id}/ventas", headers=headers).json()
    assert [(v["producto"], v["es_bolsa"]) for v in ventas] == [("punto_venta", True), ("punto_venta", False)]
    assert api_client.get(f"{base}/punto-venta/planes", headers=headers).json()[0]["clientes"] == 1
    finanzas = api_client.get("/api/v1/admin/dashboard", headers=headers).json()["finanzas_mes"]
    assert (finanzas["ingresos_punto_venta"], finanzas["ingresos_documentos"]) == (440000, 0)


def test_http_una_empresa_no_ve_la_caja_de_otra(api_client, db_session):
    ajena, propia = _empresa(db_session), _empresa(db_session, "900123456")
    plan = _plan(db_session)
    PuntoVentaAdminService(db_session).registrar_plan(
        ajena.id, PlanPuntoVentaEmpresaRequest(plan_id=plan.id, fecha_inicio=date(2026, 1, 1), fecha_fin=date(2090, 1, 1))
    )
    usuario = UsuarioEmpresa(empresa_id=propia.id, email="p@example.com", nombre="P", password_hash="x", estado="activo")
    db_session.add(usuario)
    db_session.commit()
    headers = {"Authorization": f"Bearer {create_access_token(user_id=str(usuario.id), user_type='tenant', rol='admin')}"}
    caja = CajaService(db_session).listar(ajena.id)[0]

    assert api_client.get("/api/v1/tenant/cajas", headers=headers).json() == []
    ruta = f"/api/v1/tenant/cajas/{caja.id}/resolucion"
    assert api_client.get(ruta, headers=headers).status_code == 404
    cuerpo = _resolucion("PV").model_dump(mode="json")
    assert api_client.put(ruta, headers=headers, json=cuerpo).status_code == 404


def test_suspender_y_reactivar_quedan_en_el_historial(db_session):
    from src.domain.empresa import ActualizarEmpresaRequest

    empresa = _empresa(db_session)
    empresa.id_alegra = None
    db_session.commit()
    servicio = EmpresaAdminService(db_session)
    for estado in ("inactivo", "inactivo", "activo"):
        servicio.actualizar(empresa.id, ActualizarEmpresaRequest(razon_social="Tienda SAS", estado=estado))
    assert [h.accion for h in HistorialEmpresaService(db_session).listar(empresa.id)] == [
        "empresa_reactivada", "empresa_suspendida"
    ]


def test_el_inicio_pide_y_vigila_la_resolucion_de_la_caja(db_session):
    empresa = _empresa(db_session)
    kpis = lambda: TenantDashboardService(db_session).obtener(empresa.id, INICIO)  # noqa: E731
    assert kpis().resolucion_caja_configurada is None

    _registrar(db_session, empresa, _plan(db_session))
    assert kpis().resolucion_caja_configurada is False

    caja = CajaService(db_session).listar(empresa.id)[0]
    db_session.add(
        ResolucionDian(
            empresa_id=empresa.id, caja_id=caja.id, numero_resolucion="1", prefijo="PV", rango_minimo=1,
            rango_maximo=1000, fecha_inicio=INICIO, fecha_fin=INICIO + timedelta(days=5), technical_key="k",
            consecutivo_actual=1,
        )
    )
    db_session.commit()
    assert kpis().resolucion_caja_configurada is True
    alertas = TenantActividadService(db_session).obtener(empresa.id, INICIO).alertas.resoluciones
    assert [(a.tipo, a.prefijo) for a in alertas] == [("punto_venta", "PV")]
