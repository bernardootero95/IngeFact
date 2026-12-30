import threading
from datetime import timedelta

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.orm import sessionmaker

from src.application.cotizacion_limite import limite_cotizaciones
from src.application.cotizacion_service import CotizacionService
from src.application.factura_service import FacturaService
from src.core.cotizacion_pdf import construir_html_cotizacion
from src.core.security import create_access_token
from src.core.tiempo import ahora_colombia, hoy_colombia
from src.domain.cotizacion import CotizacionResponse, GuardarCotizacionRequest, estado_visible
from src.domain.factura import FacturaResponse
from src.infrastructure.db.models import Cotizacion, UsuarioEmpresa
from tests.test_factura_service import _crear_cliente, _crear_empresa, _crear_producto, _crear_suscripcion


@pytest.fixture
def datos(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    return empresa, cliente, producto


def _payload(cliente, producto, **overrides) -> GuardarCotizacionRequest:
    hoy = hoy_colombia()
    data = {
        "cliente_id": cliente.id,
        "fecha": hoy,
        "valida_hasta": hoy + timedelta(days=15),
        "lineas": [{"producto_id": producto.id, "cantidad": 2, "precio_unitario": 90000}],
        "notas": "Entrega en obra",
        "condiciones": "50 % de anticipo",
    }
    data.update(overrides)
    return GuardarCotizacionRequest(**data)


def _emitida(db_session, datos, **overrides) -> Cotizacion:
    empresa, cliente, producto = datos
    servicio = CotizacionService(db_session)
    return servicio.emitir(empresa.id, servicio.crear(empresa.id, _payload(cliente, producto, **overrides)).id)


def _codigo(exc_info) -> int:
    return exc_info.value.status_code


def test_crear_calcula_totales_y_no_asigna_numero(db_session, datos):
    empresa, cliente, producto = datos
    cotizacion = CotizacionService(db_session).crear(empresa.id, _payload(cliente, producto))
    assert (cotizacion.estado, cotizacion.numero_completo) == ("borrador", None)
    assert (float(cotizacion.subtotal), float(cotizacion.total_impuestos), float(cotizacion.total)) == (
        180000, 34200, 214200,
    )


def test_validez_anterior_a_la_fecha_no_se_acepta(datos):
    _, cliente, producto = datos
    with pytest.raises(ValidationError):
        _payload(cliente, producto, valida_hasta=hoy_colombia() - timedelta(days=1))


def test_no_se_ve_ni_se_toca_desde_otra_empresa(db_session, datos):
    _crear_suscripcion(db_session, datos[0].id)
    cotizacion = _emitida(db_session, datos)
    otra = _crear_empresa(db_session, numero_identificacion="900618468", id_alegra="otra")
    servicio = CotizacionService(db_session)
    for accion in (servicio.obtener, servicio.eliminar, servicio.duplicar, servicio.facturar, servicio.generar_pdf):
        with pytest.raises(HTTPException) as exc:
            accion(otra.id, cotizacion.id)
        assert _codigo(exc) == 404
    assert servicio.listar(otra.id) == []


def test_emitir_numera_en_orden_y_bloquea_la_edicion(db_session, datos):
    empresa, cliente, producto = datos
    _crear_suscripcion(db_session, empresa.id)
    primera, segunda = _emitida(db_session, datos), _emitida(db_session, datos)
    assert (primera.numero_completo, segunda.numero_completo) == ("COT-1", "COT-2")
    servicio = CotizacionService(db_session)
    with pytest.raises(HTTPException) as exc:
        servicio.actualizar(empresa.id, primera.id, _payload(cliente, producto))
    assert _codigo(exc) == 409
    with pytest.raises(HTTPException) as exc:
        servicio.emitir(empresa.id, primera.id)
    assert _codigo(exc) == 409
    # El intento fallido no gasto numero.
    assert _emitida(db_session, datos).numero_completo == "COT-3"


def test_sin_plan_no_se_puede_emitir(db_session, datos):
    with pytest.raises(HTTPException) as exc:
        _emitida(db_session, datos)
    assert _codigo(exc) == 409


def test_no_emite_con_validez_pasada(db_session, datos):
    empresa, *_ = datos
    _crear_suscripcion(db_session, empresa.id)
    hoy = hoy_colombia()
    with pytest.raises(HTTPException) as exc:
        _emitida(db_session, datos, fecha=hoy - timedelta(days=9), valida_hasta=hoy - timedelta(days=1))
    assert _codigo(exc) == 409


def test_limite_es_el_doble_del_paquete_y_los_borradores_no_cuentan(db_session, datos):
    empresa, cliente, producto = datos
    _crear_suscripcion(db_session, empresa.id, max_documentos=1)
    servicio = CotizacionService(db_session)
    for _ in range(3):
        servicio.crear(empresa.id, _payload(cliente, producto))
    assert limite_cotizaciones(db_session, empresa.id).model_dump() == {"maximo": 2, "usadas": 0, "disponibles": 2}
    _emitida(db_session, datos)
    _emitida(db_session, datos)
    with pytest.raises(HTTPException) as exc:
        _emitida(db_session, datos)
    assert _codigo(exc) == 409
    assert "2 cotizaciones" in exc.value.detail


def test_eliminar_una_emitida_no_devuelve_cupo(db_session, datos):
    empresa, *_ = datos
    _crear_suscripcion(db_session, empresa.id)
    cotizacion = _emitida(db_session, datos)
    CotizacionService(db_session).eliminar(empresa.id, cotizacion.id)
    assert limite_cotizaciones(db_session, empresa.id).usadas == 1


def test_el_cupo_se_libera_cuando_la_factura_llega_a_la_dian(db_session, datos):
    empresa, *_ = datos
    _crear_suscripcion(db_session, empresa.id)
    cotizacion = _emitida(db_session, datos)
    factura = CotizacionService(db_session).facturar(empresa.id, cotizacion.id)
    assert limite_cotizaciones(db_session, empresa.id).usadas == 1
    for estado, usadas in (("rechazada", 1), ("enviada", 0), ("aceptada", 0), ("anulada", 0)):
        factura.estado = estado
        db_session.commit()
        assert limite_cotizaciones(db_session, empresa.id).usadas == usadas


def test_renovar_reinicia_el_contador(db_session, datos):
    empresa, *_ = datos
    suscripcion = _crear_suscripcion(db_session, empresa.id)
    _emitida(db_session, datos)
    suscripcion.inicio_conteo = ahora_colombia()
    db_session.commit()
    assert limite_cotizaciones(db_session, empresa.id).usadas == 0


def test_facturar_conserva_lo_ofrecido_aunque_cambie_el_catalogo(db_session, datos):
    empresa, _, producto = datos
    _crear_suscripcion(db_session, empresa.id)
    cotizacion = _emitida(db_session, datos)
    producto.precio, producto.tarifa_impuesto, producto.nombre = 500000, 5, "Otro nombre"
    db_session.commit()

    factura = CotizacionService(db_session).facturar(empresa.id, cotizacion.id)

    assert factura.estado == "borrador"
    assert float(factura.total) == 214200
    assert factura.lineas[0].descripcion == "Producto de prueba"
    assert factura.notas == "Entrega en obra"
    assert factura.fecha == hoy_colombia()
    assert FacturaResponse.from_model(factura).cotizacion.numero_completo == "COT-1"
    respuesta = CotizacionResponse.from_model(
        CotizacionService(db_session).obtener(empresa.id, cotizacion.id), hoy_colombia()
    )
    assert (respuesta.estado, respuesta.factura.id) == ("facturada", str(factura.id))


def test_una_cotizacion_genera_una_sola_factura_salvo_que_se_borre_el_borrador(db_session, datos):
    empresa, *_ = datos
    _crear_suscripcion(db_session, empresa.id)
    servicio = CotizacionService(db_session)
    cotizacion = _emitida(db_session, datos)
    factura = servicio.facturar(empresa.id, cotizacion.id)
    for accion in (servicio.facturar, servicio.eliminar):
        with pytest.raises(HTTPException) as exc:
            accion(empresa.id, cotizacion.id)
        assert _codigo(exc) == 409

    FacturaService(db_session).eliminar_borrador(empresa.id, factura.id)

    assert estado_visible(servicio.obtener(empresa.id, cotizacion.id), hoy_colombia()) == "aceptada"
    assert servicio.facturar(empresa.id, cotizacion.id).id != factura.id


def test_no_factura_borrador_ni_rechazada_pero_si_vencida(db_session, datos):
    empresa, cliente, producto = datos
    _crear_suscripcion(db_session, empresa.id)
    servicio = CotizacionService(db_session)
    borrador = servicio.crear(empresa.id, _payload(cliente, producto))
    rechazada = servicio.responder(empresa.id, _emitida(db_session, datos).id, "rechazada")
    for cotizacion in (borrador, rechazada):
        with pytest.raises(HTTPException) as exc:
            servicio.facturar(empresa.id, cotizacion.id)
        assert _codigo(exc) == 409

    vencida = _emitida(db_session, datos)
    vencida.fecha = vencida.valida_hasta = hoy_colombia() - timedelta(days=1)
    db_session.commit()
    assert estado_visible(vencida, hoy_colombia()) == "vencida"
    assert servicio.facturar(empresa.id, vencida.id).estado == "borrador"


def test_duplicar_conserva_precio_y_dias_de_validez(db_session, datos):
    empresa, *_ = datos
    _crear_suscripcion(db_session, empresa.id)
    copia = CotizacionService(db_session).duplicar(empresa.id, _emitida(db_session, datos).id)
    assert (copia.estado, copia.numero_completo) == ("borrador", None)
    assert float(copia.lineas[0].precio_unitario) == 90000
    assert (copia.valida_hasta - copia.fecha).days == 15


def test_correo_lleva_solo_el_pdf(db_session, datos, monkeypatch, fake_email_client):
    empresa, *_ = datos
    _crear_suscripcion(db_session, empresa.id)
    monkeypatch.setattr("src.application.cotizacion_service.EmailClient", lambda: fake_email_client)
    CotizacionService(db_session).enviar_por_correo(empresa.id, _emitida(db_session, datos).id)
    enviado = fake_email_client.sent[0]
    assert enviado["to"] == "cliente@example.com"
    assert [a["filename"] for a in enviado["attachments"]] == ["COT-1.pdf"]


def test_un_borrador_no_se_descarga_ni_se_envia(db_session, datos):
    empresa, cliente, producto = datos
    servicio = CotizacionService(db_session)
    borrador = servicio.crear(empresa.id, _payload(cliente, producto))
    for accion in (servicio.generar_pdf, servicio.enviar_por_correo):
        with pytest.raises(HTTPException) as exc:
            accion(empresa.id, borrador.id)
        assert _codigo(exc) == 409


def test_pdf_escapa_el_texto_y_aclara_que_no_es_factura(db_session, datos):
    _crear_suscripcion(db_session, datos[0].id)
    html = construir_html_cotizacion(db_session, _emitida(db_session, datos, condiciones="<script>x</script>"))
    assert "<script>" not in html and "&lt;script&gt;" in html
    assert "No es una factura" in html
    assert "COT-1" in html


def test_emisiones_simultaneas_no_superan_el_limite(db_session, datos):
    empresa, cliente, producto = datos
    _crear_suscripcion(db_session, empresa.id, max_documentos=1)
    empresa_id = empresa.id
    ids = [CotizacionService(db_session).crear(empresa_id, _payload(cliente, producto)).id for _ in range(5)]
    db_session.commit()
    Sesion = sessionmaker(bind=db_session.get_bind())
    barrera, resultados = threading.Barrier(5), []

    def emitir(cotizacion_id):
        with Sesion() as db:
            barrera.wait()
            try:
                resultados.append(CotizacionService(db).emitir(empresa_id, cotizacion_id).numero_completo)
            except HTTPException as exc:
                resultados.append(exc.status_code)

    hilos = [threading.Thread(target=emitir, args=(i,)) for i in ids]
    [h.start() for h in hilos]
    [h.join(30) for h in hilos]
    assert sorted(map(str, resultados)) == ["409", "409", "409", "COT-1", "COT-2"]


def test_flujo_http(db_session, api_client, datos):
    empresa, cliente, producto = datos
    _crear_suscripcion(db_session, empresa.id, max_documentos=5)
    usuario = UsuarioEmpresa(
        empresa_id=empresa.id, nombre="Ana", email="ana@example.com", password_hash="x", debe_cambiar_password=False
    )
    db_session.add(usuario)
    db_session.commit()
    token = create_access_token(user_id=str(usuario.id), user_type="tenant", rol="tenant", empresa_id=str(empresa.id))
    base, headers = "/api/v1/tenant/cotizaciones", {"Authorization": f"Bearer {token}"}

    assert api_client.get(base).status_code in (401, 403)
    creada = api_client.post(base, headers=headers, json=_payload(cliente, producto).model_dump(mode="json"))
    assert creada.status_code == 201, creada.text
    ruta = f"{base}/{creada.json()['id']}"
    assert api_client.post(f"{ruta}/emitir", headers=headers).json()["estado"] == "emitida"
    assert api_client.get(f"{base}/limite", headers=headers).json() == {"maximo": 10, "usadas": 1, "disponibles": 9}
    assert api_client.get(f"{ruta}/cotizacion.pdf", headers=headers).content.startswith(b"%PDF")
    assert api_client.post(f"{ruta}/respuesta", headers=headers, json={"estado": "otro"}).status_code == 422
    assert api_client.post(f"{ruta}/respuesta", headers=headers, json={"estado": "aceptada"}).json()["estado"] == "aceptada"
    factura = api_client.post(f"{ruta}/facturar", headers=headers)
    assert factura.status_code == 201 and factura.json()["estado"] == "borrador"
    assert api_client.get(base, headers=headers).json()[0]["estado"] == "facturada"
