import uuid
from datetime import date, timedelta
from io import BytesIO

import pytest
from fastapi import HTTPException
from openpyxl import load_workbook
from pydantic import ValidationError

from src.application.cliente_service import ClienteService
from src.application.credito_service import CreditoService
from src.application.exportacion_service import ExportacionService
from src.application.factura_service import FacturaService
from src.application.nota_credito_service import NotaCreditoService
from src.application.reconciliacion_documentos import reconciliar_documentos_enviados
from src.core.security import create_access_token
from src.core.tiempo import hoy_colombia
from src.domain.credito import AbonoRequest, AnularAbonoRequest, AutorizarCreditoRequest
from src.domain.factura import ActualizarFacturaRequest, LineaFacturaRequest
from src.domain.nota_credito import CrearNotaCreditoRequest, LineaNotaCreditoRequest
from src.infrastructure.db.models import Cliente, CuentaCobrar, Suscripcion
from tests.test_inventario import _Alegra, _borrador, _producto, _usuario
from tests.test_inventario import _crear_empresa as _crear_empresa_base

HOY = hoy_colombia()
EN_UN_MES = HOY + timedelta(days=30)


def _crear_empresa(db, *args, control=True, **extra):
    empresa = _crear_empresa_base(db, *args, **extra)
    empresa.control_credito = control
    db.commit()
    return empresa


@pytest.fixture
def empresa(db_session):
    return _crear_empresa(db_session)


@pytest.fixture
def alegra():
    return _Alegra()


def _cliente(db, empresa):
    return db.query(Cliente).filter_by(empresa_id=empresa.id).one()


def _autorizar(db, empresa, cupo=100_000, plazo=30):
    return CreditoService(db).autorizar(
        empresa.id, _cliente(db, empresa).id, AutorizarCreditoRequest(activo=True, cupo=cupo, plazo_dias=plazo)
    )


def _fiar(db, alegra, empresa, producto, cantidad=1, vence=EN_UN_MES):
    """Cada producto vale 5.000 sin IVA."""
    borrador = _borrador(db, empresa, (producto, cantidad))
    return FacturaService(db, alegra).enviar(empresa.id, borrador.id, "2", "10", vence)


def _abonar(db, empresa, valor, **extra):
    datos = {"id": uuid.uuid4(), "valor": valor, "medio": "efectivo", "fecha": HOY} | extra
    return CreditoService(db).abonar(
        empresa.id, _cliente(db, empresa).id, AbonoRequest(**datos), _usuario(db, empresa).id
    )


def _detalle(db, empresa):
    return CreditoService(db).detalle(empresa.id, _cliente(db, empresa).id)


# --- Autorizar y vender ------------------------------------------------------


def test_sin_credito_autorizado_solo_se_factura_de_contado(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    with pytest.raises(HTTPException) as exc:
        _fiar(db_session, alegra, empresa, producto)
    assert exc.value.status_code == 409 and "no tiene crédito autorizado" in exc.value.detail
    assert alegra.emitidos == 0
    contado = FacturaService(db_session, alegra).enviar(
        empresa.id, _borrador(db_session, empresa, (producto, 1)).id, "1", "10"
    )
    assert contado.estado == "aceptada"
    assert db_session.query(CuentaCobrar).count() == 0


def test_la_factura_a_credito_queda_debiendose_y_respeta_el_cupo(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    _autorizar(db_session, empresa, cupo=12_000)
    _fiar(db_session, alegra, empresa, producto, 2)
    detalle = _detalle(db_session, empresa)
    assert (detalle.saldo, detalle.disponible, detalle.vencido) == (10_000, 2_000, 0)
    assert detalle.cuentas[0].vencimiento == EN_UN_MES
    with pytest.raises(HTTPException) as exc:
        _fiar(db_session, alegra, empresa, producto)
    assert "le quedan $2.000 de $12.000" in exc.value.detail
    assert alegra.emitidos == 1


def test_sin_punto_de_venta_el_credito_de_siempre_no_cambia(db_session, alegra):
    empresa = _crear_empresa(db_session, punto_venta=False)
    assert _fiar(db_session, alegra, empresa, _producto(db_session, empresa)).estado == "aceptada"
    assert db_session.query(CuentaCobrar).count() == 0


def test_con_el_plan_vencido_no_se_bloquea_la_factura_pero_se_anota(db_session, alegra):
    empresa = _crear_empresa(db_session, vence=date(2026, 6, 1))
    _fiar(db_session, alegra, empresa, _producto(db_session, empresa))
    assert _detalle(db_session, empresa).saldo == 5_000
    with pytest.raises(HTTPException) as exc:
        _abonar(db_session, empresa, 1_000)
    assert exc.value.status_code == 409
    with pytest.raises(HTTPException):
        _autorizar(db_session, empresa)


def test_la_rechazada_no_se_debe_y_corregida_se_debe_por_su_nuevo_valor(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    _autorizar(db_session, empresa)
    alegra.estado = "REJECTED"
    factura = _fiar(db_session, alegra, empresa, producto, 2)
    assert factura.estado == "rechazada"
    assert _detalle(db_session, empresa).saldo == 0

    alegra.estado = "ACCEPTED"
    servicio = FacturaService(db_session, alegra)
    corregida = ActualizarFacturaRequest(
        cliente_id=factura.cliente_id, fecha=HOY, lineas=[LineaFacturaRequest(producto_id=producto.id, cantidad=3)]
    )
    servicio.actualizar_borrador(empresa.id, factura.id, corregida)
    assert _detalle(db_session, empresa).saldo == 0
    servicio.enviar(empresa.id, factura.id, "2", "10", EN_UN_MES)
    assert _detalle(db_session, empresa).saldo == 15_000
    assert db_session.query(CuentaCobrar).count() == 1


def test_rechazada_a_credito_y_reenviada_de_contado_no_deja_deuda(db_session, empresa, alegra):
    _autorizar(db_session, empresa)
    alegra.estado = "REJECTED"
    factura = _fiar(db_session, alegra, empresa, _producto(db_session, empresa))
    alegra.estado = "ACCEPTED"
    FacturaService(db_session, alegra).enviar(empresa.id, factura.id, "1", "10")
    assert _detalle(db_session, empresa).saldo == 0
    assert db_session.query(CuentaCobrar).count() == 0


def test_mientras_la_dian_responde_ya_cuenta_para_el_cupo(db_session, empresa, alegra):
    _autorizar(db_session, empresa)
    alegra.estado = "PENDING"
    factura = _fiar(db_session, alegra, empresa, _producto(db_session, empresa))
    assert factura.estado == "enviada"
    assert _detalle(db_session, empresa).saldo == 5_000
    alegra.estado = "REJECTED"
    reconciliar_documentos_enviados(db_session, alegra_client=alegra, antiguedad=timedelta(0))
    assert _detalle(db_session, empresa).saldo == 0


def test_autorizar_exige_cupo_y_plazo_y_no_admite_consumidor_final(db_session, empresa):
    for datos in ({"cupo": 1000}, {"plazo_dias": 30}, {"cupo": 0, "plazo_dias": 30}, {"cupo": 1, "plazo_dias": 0},
                  {"cupo": "NaN", "plazo_dias": 30}):
        with pytest.raises(ValidationError):
            AutorizarCreditoRequest(activo=True, **datos)
    _cliente(db_session, empresa).numero_identificacion = "222222222222"
    db_session.commit()
    with pytest.raises(HTTPException) as exc:
        _autorizar(db_session, empresa)
    assert "consumidor final" in exc.value.detail


def test_quitar_el_credito_conserva_la_deuda_y_los_abonos(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    _autorizar(db_session, empresa)
    _fiar(db_session, alegra, empresa, producto)
    cliente = _cliente(db_session, empresa)
    detalle = CreditoService(db_session).autorizar(empresa.id, cliente.id, AutorizarCreditoRequest(activo=False))
    assert (detalle.activo, detalle.cupo, detalle.disponible, detalle.saldo) == (False, 100_000, None, 5_000)
    with pytest.raises(HTTPException):
        _fiar(db_session, alegra, empresa, producto)
    assert _abonar(db_session, empresa, 5_000).saldo == 0


# --- Abonos y notas ----------------------------------------------------------


def test_el_abono_paga_primero_lo_que_vence_primero(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    _autorizar(db_session, empresa)
    _fiar(db_session, alegra, empresa, producto, 2, vence=EN_UN_MES)
    _fiar(db_session, alegra, empresa, producto, 1, vence=HOY - timedelta(days=3))
    antes = _detalle(db_session, empresa)
    assert (antes.saldo, antes.vencido, antes.cuentas[0].dias_vencida) == (15_000, 5_000, 3)

    despues = _abonar(db_session, empresa, 7_000, medio="nequi", nota="  ")
    assert (despues.saldo, despues.vencido) == (8_000, 0)
    assert [(c.valor, c.abonado, c.saldo) for c in despues.cuentas] == [(10_000, 2_000, 8_000)]
    abono = despues.abonos[0]
    assert (abono.medio_nombre, abono.nota, abono.usuario) == ("Nequi", None, "Dueño")
    assert [x.valor for x in abono.aplicaciones] == [5_000, 2_000]


def test_no_se_abona_mas_de_lo_que_debe_ni_dos_veces_el_mismo(db_session, empresa, alegra):
    _autorizar(db_session, empresa)
    with pytest.raises(HTTPException) as exc:
        _abonar(db_session, empresa, 1)
    assert "no te debe nada" in exc.value.detail
    _fiar(db_session, alegra, empresa, _producto(db_session, empresa))
    with pytest.raises(HTTPException) as exc:
        _abonar(db_session, empresa, 5_002)
    assert "supera lo que debe: $5.000" in exc.value.detail
    clave = uuid.uuid4()
    _abonar(db_session, empresa, 2_000, id=clave)
    repetido = _abonar(db_session, empresa, 2_000, id=clave)
    assert repetido.saldo == 3_000 and len(repetido.abonos) == 1


def test_pagar_en_pesos_cerrados_salda_los_centavos_del_iva(db_session, empresa, alegra):
    _autorizar(db_session, empresa)
    producto = _producto(db_session, empresa, precio=10084.03, tributo="01", tarifa_impuesto=19)
    _fiar(db_session, alegra, empresa, producto, 2)
    assert _detalle(db_session, empresa).saldo == 23_999.99
    with pytest.raises(HTTPException):
        _abonar(db_session, empresa, 24_001)
    detalle = _abonar(db_session, empresa, 24_000)
    assert (detalle.saldo, detalle.a_favor, detalle.abonos[0].valor) == (0, 0, 23_999.99)


def test_anular_un_abono_devuelve_la_deuda(db_session, empresa, alegra):
    _autorizar(db_session, empresa)
    _fiar(db_session, alegra, empresa, _producto(db_session, empresa))
    abono = _abonar(db_session, empresa, 5_000).abonos[0]
    servicio = CreditoService(db_session)
    detalle = servicio.anular_abono(empresa.id, abono.id, AnularAbonoRequest(motivo="Error"))
    assert detalle.saldo == 5_000
    assert detalle.abonos[0].anulado and detalle.abonos[0].motivo_anulacion == "Error"
    with pytest.raises(HTTPException):
        servicio.anular_abono(empresa.id, abono.id, AnularAbonoRequest(motivo="Otra vez"))


def test_la_nota_credito_baja_la_deuda_y_lo_pagado_de_mas_queda_a_favor(db_session, empresa, alegra):
    _autorizar(db_session, empresa)
    factura = _fiar(db_session, alegra, empresa, _producto(db_session, empresa), 2)
    _abonar(db_session, empresa, 7_000)
    notas = NotaCreditoService(db_session, alegra)
    nota = notas.crear_borrador(
        empresa.id,
        factura.id,
        CrearNotaCreditoRequest(
            fecha=HOY, motivo_codigo="1",
            lineas=[LineaNotaCreditoRequest(factura_linea_id=factura.lineas[0].id, cantidad=1)],
        ),
    )
    assert _detalle(db_session, empresa).saldo == 3_000
    notas.enviar(empresa.id, nota.id)
    detalle = _detalle(db_session, empresa)
    assert (detalle.saldo, detalle.a_favor, detalle.cuentas) == (0, 2_000, [])


def test_abono_valida_valor_fecha_y_medio():
    bien = {"id": uuid.uuid4(), "valor": 1, "medio": "efectivo", "fecha": HOY}
    AbonoRequest(**bien)
    for malo in ({"valor": 0}, {"valor": "0.001"}, {"valor": "NaN"}, {"medio": "cheque"},
                 {"fecha": HOY + timedelta(days=1)}):
        with pytest.raises(ValidationError):
            AbonoRequest(**(bien | malo))


# --- Lista, clientes y aislamiento -------------------------------------------


def test_lista_con_totales_y_filtros(db_session, empresa, alegra):
    servicio = CreditoService(db_session)
    assert servicio.listar(empresa.id).total == 0
    _autorizar(db_session, empresa)
    assert servicio.listar(empresa.id).total == 1
    assert servicio.listar(empresa.id, filtro="deben").total == 0
    _fiar(db_session, alegra, empresa, _producto(db_session, empresa), vence=HOY - timedelta(days=1))
    lista = servicio.listar(empresa.id, filtro="vencidos", search="clien")
    assert (lista.total, lista.saldo, lista.vencido) == (1, 5_000, 5_000)
    assert lista.items[0].proximo_vencimiento == HOY - timedelta(days=1)
    assert servicio.listar(empresa.id, search="nadie").items == []


def test_no_se_elimina_un_cliente_que_debe(db_session, empresa, alegra):
    _autorizar(db_session, empresa)
    _fiar(db_session, alegra, empresa, _producto(db_session, empresa))
    cliente = _cliente(db_session, empresa)
    with pytest.raises(HTTPException) as exc:
        ClienteService(db_session).eliminar(empresa.id, cliente.id)
    assert "te debe dinero" in exc.value.detail
    _abonar(db_session, empresa, 5_000)
    ClienteService(db_session).eliminar(empresa.id, cliente.id)


def _cabecera(db, empresa):
    token = create_access_token(user_id=str(_usuario(db, empresa).id), user_type="tenant", rol="tenant")
    return {"Authorization": f"Bearer {token}"}


def test_rutas_otra_empresa_no_ve_ni_toca(api_client, db_session, empresa, alegra):
    _autorizar(db_session, empresa)
    _fiar(db_session, alegra, empresa, _producto(db_session, empresa))
    abono = _abonar(db_session, empresa, 1_000).abonos[0]
    ajena = _crear_empresa(db_session, nit="800111222")
    cabecera, ruta = _cabecera(db_session, ajena), f"/api/v1/tenant/creditos/clientes/{_cliente(db_session, empresa).id}"
    cuerpo = {"id": str(uuid.uuid4()), "valor": 1, "medio": "efectivo", "fecha": str(HOY)}
    assert api_client.get(ruta, headers=cabecera).status_code == 404
    assert api_client.post(f"{ruta}/abonos", json=cuerpo, headers=cabecera).status_code == 404
    anular = f"/api/v1/tenant/creditos/abonos/{abono.id}/anular"
    assert api_client.post(anular, json={"motivo": "x"}, headers=cabecera).status_code == 404
    assert api_client.get("/api/v1/tenant/creditos", headers=cabecera).json()["total"] == 0
    # La misma clave de un abono ajeno no lo muestra ni lo cambia.
    propia = f"/api/v1/tenant/creditos/clientes/{_cliente(db_session, ajena).id}/abonos"
    assert api_client.post(propia, json=cuerpo | {"id": str(abono.id)}, headers=cabecera).status_code == 409

    respuesta = api_client.post(f"{ruta}/abonos", json=cuerpo, headers=_cabecera(db_session, empresa))
    assert respuesta.status_code == 201 and respuesta.json()["saldo"] == 3_999


def test_rutas_sin_paquete_no_entran(api_client, db_session):
    cabecera = _cabecera(db_session, _crear_empresa(db_session, punto_venta=False))
    for ruta in ("creditos", "punto-venta/configuracion"):
        assert api_client.get(f"/api/v1/tenant/{ruta}", headers=cabecera).status_code == 403


def test_exporta_cuentas_y_abonos(db_session, empresa, alegra):
    _autorizar(db_session, empresa)
    _fiar(db_session, alegra, empresa, _producto(db_session, empresa))
    _abonar(db_session, empresa, 1_000)
    libro = load_workbook(BytesIO(ExportacionService(db_session).libro_excel(empresa.id)))
    assert [c.value for c in libro["Cuentas por cobrar"][2]][5:] == [5_000, 1_000, 4_000, "Abonada"]
    assert libro["Abonos"]["E2"].value == "Efectivo"


# --- Control apagado y estado de pago ----------------------------------------


def _configurar(api_client, db, empresa, activo):
    return api_client.put(
        "/api/v1/tenant/punto-venta/control-credito", json={"activo": activo}, headers=_cabecera(db, empresa)
    )


def test_con_el_control_apagado_las_facturas_a_credito_solo_se_envian(api_client, db_session, alegra):
    empresa = _crear_empresa(db_session, control=False)
    factura = _fiar(db_session, alegra, empresa, _producto(db_session, empresa))
    assert factura.estado == "aceptada"
    assert db_session.query(CuentaCobrar).count() == 0
    ruta, cabecera = f"/api/v1/tenant/facturas/{factura.id}", _cabecera(db_session, empresa)
    assert api_client.get(ruta, headers=cabecera).json()["pago"] is None
    for cambio in (lambda: _autorizar(db_session, empresa), lambda: _abonar(db_session, empresa, 1)):
        with pytest.raises(HTTPException) as exc:
            cambio()
        assert "apagado" in exc.value.detail

    # Al activarlo, de las que ya se habian enviado no se sabe si las pagaron.
    assert _configurar(api_client, db_session, empresa, True).json()["control_credito"] is True
    assert api_client.get("/api/v1/tenant/empresa", headers=cabecera).json()["control_credito"] is True
    assert api_client.get(ruta, headers=cabecera).json()["pago"]["estado"] == "sin_seguimiento"


def test_apagar_el_control_conserva_la_deuda(api_client, db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    _autorizar(db_session, empresa, cupo=5_000)
    _fiar(db_session, alegra, empresa, producto)
    _configurar(api_client, db_session, empresa, False)
    _fiar(db_session, alegra, empresa, producto)
    _configurar(api_client, db_session, empresa, True)
    assert _detalle(db_session, empresa).saldo == 5_000


def test_el_control_solo_se_cambia_con_el_plan_vigente(api_client, db_session):
    vencida = _crear_empresa(db_session, vence=date(2026, 6, 1), control=False)
    assert _configurar(api_client, db_session, vencida, True).status_code == 409
    sin_paquete = _crear_empresa(db_session, nit="800111222", punto_venta=False)
    assert _configurar(api_client, db_session, sin_paquete, True).status_code == 403


def test_el_estado_de_pago_es_aparte_del_de_la_dian(api_client, db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    _autorizar(db_session, empresa)
    cabecera = _cabecera(db_session, empresa)

    def pagos():
        filas = api_client.get("/api/v1/tenant/facturas", headers=cabecera).json()
        return {f["id"]: (f["estado"], f["pago"] and f["pago"]["estado"]) for f in filas}

    borrador = _borrador(db_session, empresa, (producto, 1))
    contado = _borrador(db_session, empresa, (producto, 1))
    FacturaService(db_session, alegra).enviar(empresa.id, contado.id, "1", "10")
    vencida = _fiar(db_session, alegra, empresa, producto, vence=HOY - timedelta(days=1))
    vigente = _fiar(db_session, alegra, empresa, producto, vence=HOY)
    otra = _fiar(db_session, alegra, empresa, producto, 2, vence=EN_UN_MES)
    alegra.estado = "REJECTED"
    rechazada = _fiar(db_session, alegra, empresa, producto)
    alegra.estado = "ACCEPTED"
    assert pagos() == {
        str(borrador.id): ("borrador", None),
        str(contado.id): ("aceptada", "pagada"),
        str(vencida.id): ("aceptada", "vencida"),
        str(vigente.id): ("aceptada", "vigente"),
        str(otra.id): ("aceptada", "vigente"),
        str(rechazada.id): ("rechazada", None),
    }

    _abonar(db_session, empresa, 12_000)
    assert [pagos()[str(f.id)][1] for f in (vencida, vigente, otra)] == ["pagada", "pagada", "abonada"]
    pago = api_client.get(f"/api/v1/tenant/facturas/{otra.id}", headers=cabecera).json()["pago"]
    assert (pago["valor"], pago["abonado"], pago["saldo"], pago["vencimiento"]) == (10_000, 2_000, 8_000, str(EN_UN_MES))

    NotaCreditoService(db_session, alegra).anular_factura(empresa.id, otra.id)
    assert pagos()[str(otra.id)] == ("anulada", "anulada")


# --- Remisiones --------------------------------------------------------------


def test_activar_remisiones_exige_aceptar_el_aviso_y_deja_constancia(api_client, db_session, empresa):
    from src.infrastructure.db.models import AceptacionLegal

    cabecera = _cabecera(db_session, empresa)
    config = api_client.get("/api/v1/tenant/punto-venta/configuracion", headers=cabecera).json()
    assert config["remisiones_activas"] is False and "no es una factura" in config["aviso_remision"]
    ruta = "/api/v1/tenant/punto-venta/remisiones"
    assert api_client.put(ruta, json={"activas": True}, headers=cabecera).status_code == 409
    activar = {"activas": True, "version_aviso": config["version_aviso"]}
    assert api_client.put(ruta, json=activar, headers=cabecera).json()["remisiones_activas"] is True
    api_client.put(ruta, json=activar, headers=cabecera)
    assert db_session.query(AceptacionLegal).filter_by(empresa_id=empresa.id).count() == 1
    assert api_client.put(ruta, json={"activas": False}, headers=cabecera).json()["remisiones_activas"] is False

    db_session.query(Suscripcion).filter_by(empresa_id=empresa.id, producto="punto_venta").one().fecha_fin = date(2026, 6, 1)
    db_session.commit()
    assert api_client.put(ruta, json=activar, headers=cabecera).status_code == 409
