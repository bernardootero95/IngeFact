from datetime import date

import pytest
from fastapi import HTTPException

import base64

import httpx

from src.application.factura_service import FacturaService, notificar_factura_aceptada
from src.core.alegra_client import AlegraApiError, AlegraTransientError
from src.domain.factura import ActualizarFacturaRequest, CrearFacturaRequest, LineaFacturaRequest
from src.infrastructure.db.models import Cliente, Empresa, Producto, ResolucionDian, Suscripcion
from tests.conftest import HabilitadaEnDianMixin


def _crear_empresa(db_session, **overrides) -> Empresa:
    data = {
        "razon_social": "Empresa Demo SAS",
        "numero_identificacion": "900618467",
        "digito_verificacion": "4",
        "correo_electronico": "demo@example.com",
        "estado": "activo",
        "id_alegra": "alegra-empresa-1",
    }
    data.update(overrides)
    empresa = Empresa(**data)
    db_session.add(empresa)
    db_session.commit()
    db_session.refresh(empresa)
    return empresa


def _crear_cliente(db_session, empresa_id, **overrides) -> Cliente:
    data = {
        "empresa_id": empresa_id,
        "tipo_identificacion": "13",
        "numero_identificacion": "1000000000",
        "nombre": "Cliente de prueba",
        "correo_electronico": "cliente@example.com",
    }
    data.update(overrides)
    cliente = Cliente(**data)
    db_session.add(cliente)
    db_session.commit()
    db_session.refresh(cliente)
    return cliente


def _crear_producto(db_session, empresa_id, **overrides) -> Producto:
    data = {
        "empresa_id": empresa_id,
        "codigo": "PROD-001",
        "nombre": "Producto de prueba",
        "precio": 100000,
        "unidad_medida": "94",
        "tributo": "01",
        "tarifa_impuesto": 19,
    }
    data.update(overrides)
    producto = Producto(**data)
    db_session.add(producto)
    db_session.commit()
    db_session.refresh(producto)
    return producto


def _crear_resolucion(db_session, empresa_id, **overrides) -> ResolucionDian:
    data = {
        "empresa_id": empresa_id,
        "numero_resolucion": "18760000001",
        "prefijo": "SETP",
        "rango_minimo": 1,
        "rango_maximo": 1000,
        "fecha_inicio": date(2026, 1, 1),
        "fecha_fin": date(2030, 1, 1),
        "technical_key": "fc8eac422eba16e22ffd8c6f94b3f40a6e38162c",
        "consecutivo_actual": 1,
    }
    data.update(overrides)
    resolucion = ResolucionDian(**data)
    db_session.add(resolucion)
    db_session.commit()
    db_session.refresh(resolucion)
    return resolucion


def _crear_suscripcion(db_session, empresa_id, **overrides) -> Suscripcion:
    data = {
        "empresa_id": empresa_id,
        "max_documentos": 1000,
        "fecha_inicio": date(2026, 1, 1),
        "fecha_fin": date(2030, 1, 1),
        "estado": "activa",
    }
    data.update(overrides)
    suscripcion = Suscripcion(**data)
    db_session.add(suscripcion)
    db_session.commit()
    db_session.refresh(suscripcion)
    return suscripcion


def _payload(cliente_id, producto_id, **overrides) -> CrearFacturaRequest:
    data = {
        "cliente_id": cliente_id,
        "fecha": date.today(),
        "lineas": [LineaFacturaRequest(producto_id=producto_id, cantidad=2)],
    }
    data.update(overrides)
    return CrearFacturaRequest(**data)


class _FakeAlegraClient(HabilitadaEnDianMixin):
    def __init__(self, response: dict | None = None, error: AlegraApiError | None = None, raw_response: bytes = b""):
        self._response = response
        self._error = error
        self._raw_response = raw_response
        self.last_payload = None

    def create_invoice(self, payload: dict) -> dict:
        self.last_payload = payload
        if self._error:
            raise self._error
        return self._response or {}

    def get_invoice(self, invoice_id: str) -> dict:
        if self._error:
            raise self._error
        return self._response or {}

    def fetch_raw(self, url: str) -> bytes:
        if self._error:
            raise self._error
        return self._raw_response


def test_crear_borrador_calcula_totales_en_servidor_y_no_asigna_consecutivo(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    service = FacturaService(db_session)

    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    assert factura.estado == "borrador"
    assert factura.consecutivo is None
    assert factura.numero_completo is None
    assert float(factura.subtotal) == 200000
    assert float(factura.total_impuestos) == 38000
    assert float(factura.total) == 238000
    assert len(factura.lineas) == 1
    assert factura.lineas[0].descripcion == producto.nombre
    assert factura.lineas[0].codigo == producto.codigo
    assert factura.lineas[0].unidad_medida == producto.unidad_medida


def test_crear_borrador_cliente_de_otro_tenant_falla_404(db_session):
    empresa_a = _crear_empresa(db_session)
    empresa_b = _crear_empresa(db_session, numero_identificacion="900618468", id_alegra="alegra-empresa-2")
    cliente_b = _crear_cliente(db_session, empresa_b.id)
    producto_a = _crear_producto(db_session, empresa_a.id)
    service = FacturaService(db_session)

    with pytest.raises(HTTPException) as exc_info:
        service.crear_borrador(empresa_a.id, _payload(cliente_b.id, producto_a.id))
    assert exc_info.value.status_code == 404


def test_crear_borrador_producto_de_otro_tenant_falla_404(db_session):
    empresa_a = _crear_empresa(db_session)
    empresa_b = _crear_empresa(db_session, numero_identificacion="900618468", id_alegra="alegra-empresa-2")
    cliente_a = _crear_cliente(db_session, empresa_a.id)
    producto_b = _crear_producto(db_session, empresa_b.id)
    service = FacturaService(db_session)

    with pytest.raises(HTTPException) as exc_info:
        service.crear_borrador(empresa_a.id, _payload(cliente_a.id, producto_b.id))
    assert exc_info.value.status_code == 404


def test_listar_no_mezcla_facturas_de_otro_tenant(db_session):
    empresa_a = _crear_empresa(db_session)
    empresa_b = _crear_empresa(db_session, numero_identificacion="900618468", id_alegra="alegra-empresa-2")
    cliente_a = _crear_cliente(db_session, empresa_a.id)
    producto_a = _crear_producto(db_session, empresa_a.id)
    service = FacturaService(db_session)
    service.crear_borrador(empresa_a.id, _payload(cliente_a.id, producto_a.id))

    assert len(service.listar(empresa_a.id)) == 1
    assert len(service.listar(empresa_b.id)) == 0


def test_obtener_de_otro_tenant_falla_404(db_session):
    empresa_a = _crear_empresa(db_session)
    empresa_b = _crear_empresa(db_session, numero_identificacion="900618468", id_alegra="alegra-empresa-2")
    cliente_a = _crear_cliente(db_session, empresa_a.id)
    producto_a = _crear_producto(db_session, empresa_a.id)
    service = FacturaService(db_session)
    factura = service.crear_borrador(empresa_a.id, _payload(cliente_a.id, producto_a.id))

    with pytest.raises(HTTPException) as exc_info:
        service.obtener(empresa_b.id, factura.id)
    assert exc_info.value.status_code == 404


def test_actualizar_borrador_reemplaza_lineas_y_recalcula(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    otro_producto = _crear_producto(db_session, empresa.id, codigo="PROD-002", precio=50000, tarifa_impuesto=0)
    service = FacturaService(db_session)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    actualizada = service.actualizar_borrador(
        empresa.id,
        factura.id,
        ActualizarFacturaRequest(
            cliente_id=cliente.id,
            fecha=date.today(),
            lineas=[LineaFacturaRequest(producto_id=otro_producto.id, cantidad=3)],
        ),
    )

    assert len(actualizada.lineas) == 1
    assert actualizada.lineas[0].descripcion == otro_producto.nombre
    assert float(actualizada.subtotal) == 150000
    assert float(actualizada.total_impuestos) == 0
    assert float(actualizada.total) == 150000


def test_eliminar_borrador_es_soft_delete(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    service = FacturaService(db_session)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    service.eliminar_borrador(empresa.id, factura.id)

    assert service.listar(empresa.id) == []
    with pytest.raises(HTTPException):
        service.obtener(empresa.id, factura.id)


def test_duplicar_factura_aceptada_crea_borrador_nuevo_con_las_mismas_lineas(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={"invoice": {"id": "inv-1", "cufe": "cufe-1", "fullNumber": "SETP1", "legalStatus": "ACCEPTED"}}
    )
    service = FacturaService(db_session, alegra_client=fake)
    original = service.crear_borrador(
        empresa.id,
        _payload(
            cliente.id,
            producto.id,
            fecha=date(2026, 1, 15),
            lineas=[LineaFacturaRequest(producto_id=producto.id, cantidad=3, precio_unitario=120000)],
        ),
    )
    service.enviar(empresa.id, original.id, forma_pago="1", metodo_pago="10")

    copia = service.duplicar(empresa.id, original.id)

    assert copia.id != original.id
    assert copia.estado == "borrador"
    assert copia.consecutivo is None and copia.numero_completo is None and copia.cufe is None
    assert copia.cliente_id == cliente.id
    assert copia.fecha != date(2026, 1, 15)
    assert copia.forma_pago == "1" and copia.metodo_pago == "10"
    assert [(float(l.cantidad), float(l.precio_unitario)) for l in copia.lineas] == [(3, 120000)]
    assert float(copia.total) == float(original.total)
    assert len(service.listar(empresa.id)) == 2


def test_duplicar_factura_de_otro_tenant_falla_404(db_session):
    empresa_a = _crear_empresa(db_session)
    empresa_b = _crear_empresa(db_session, numero_identificacion="900618468", id_alegra="alegra-empresa-2")
    cliente_a = _crear_cliente(db_session, empresa_a.id)
    producto_a = _crear_producto(db_session, empresa_a.id)
    service = FacturaService(db_session)
    factura = service.crear_borrador(empresa_a.id, _payload(cliente_a.id, producto_a.id))

    with pytest.raises(HTTPException) as exc_info:
        service.duplicar(empresa_b.id, factura.id)
    assert exc_info.value.status_code == 404


def test_actualizar_o_eliminar_factura_no_borrador_falla_409(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={"invoice": {"id": "inv-1", "cufe": "cufe-1", "fullNumber": "SETP1", "legalStatus": "ACCEPTED"}}
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    with pytest.raises(HTTPException) as exc_info:
        service.actualizar_borrador(empresa.id, factura.id, _payload(cliente.id, producto.id))
    assert exc_info.value.status_code == 409

    with pytest.raises(HTTPException) as exc_info:
        service.eliminar_borrador(empresa.id, factura.id)
    assert exc_info.value.status_code == 409


def test_enviar_sin_resolucion_falla_404(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    service = FacturaService(db_session, alegra_client=_FakeAlegraClient())
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    with pytest.raises(HTTPException) as exc_info:
        service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")
    assert exc_info.value.status_code == 404


def test_enviar_resolucion_vencida_falla_409(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id, fecha_inicio=date(2020, 1, 1), fecha_fin=date(2021, 1, 1))
    service = FacturaService(db_session, alegra_client=_FakeAlegraClient())
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    with pytest.raises(HTTPException) as exc_info:
        service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")
    assert exc_info.value.status_code == 409


def test_enviar_sin_suscripcion_activa_falla_409(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={"invoice": {"id": "inv-1", "cufe": "cufe-1", "fullNumber": "SETP1", "legalStatus": "ACCEPTED"}}
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    with pytest.raises(HTTPException) as exc_info:
        service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")
    assert exc_info.value.status_code == 409
    assert fake.last_payload is None

    resolucion = db_session.query(ResolucionDian).filter(ResolucionDian.empresa_id == empresa.id).one()
    assert resolucion.consecutivo_actual == 1  # no se gasto un consecutivo


def test_enviar_con_cupo_agotado_falla_409(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id, max_documentos=1)
    fake_aceptada = _FakeAlegraClient(
        response={"invoice": {"id": "inv-1", "cufe": "cufe-1", "fullNumber": "SETP1", "legalStatus": "ACCEPTED"}}
    )
    service = FacturaService(db_session, alegra_client=fake_aceptada)
    primera = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    service.enviar(empresa.id, primera.id, forma_pago="1", metodo_pago="10")

    segunda = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    fake_no_debe_llamarse = _FakeAlegraClient()
    service_segunda = FacturaService(db_session, alegra_client=fake_no_debe_llamarse)

    with pytest.raises(HTTPException) as exc_info:
        service_segunda.enviar(empresa.id, segunda.id, forma_pago="1", metodo_pago="10")
    assert exc_info.value.status_code == 409
    assert fake_no_debe_llamarse.last_payload is None

    resolucion = db_session.query(ResolucionDian).filter(ResolucionDian.empresa_id == empresa.id).one()
    assert resolucion.consecutivo_actual == 2  # solo avanzo con el primer envio, no con el bloqueado


def test_enviar_incrementa_consecutivo_y_marca_aceptada(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={
            "invoice": {
                "id": "inv-1",
                "cufe": "cufe-123",
                "fullNumber": "SETP1",
                "legalStatus": "ACCEPTED",
                "qrCodeContent": "NumFac: SETP1\nCUFE: cufe-123",
            }
        }
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    enviada = service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    assert enviada.estado == "aceptada"
    assert enviada.cufe == "cufe-123"
    assert enviada.qr_code_content == "NumFac: SETP1\nCUFE: cufe-123"
    # El primer numero realmente asignado es rango_minimo (1) -- bug real
    # corregido 2026-09-24, antes se saltaba al 2.
    assert enviada.consecutivo == 1
    assert enviada.numero_completo == "SETP1"
    assert enviada.fecha_envio is not None
    assert enviada.fecha_respuesta is not None

    resolucion = db_session.query(ResolucionDian).filter(ResolucionDian.empresa_id == empresa.id).one()
    assert resolucion.consecutivo_actual == 2


def test_enviar_accepted_with_observations_marca_aceptada(db_session):
    """Hallazgo real contra el sandbox: la DIAN puede devolver
    ACCEPTED_WITH_OBSERVATIONS (aceptado con notificaciones no bloqueantes,
    ej. reglas FAZ09/FAJ43b) -- es una aceptacion real, no un estado
    intermedio. No confundir con REJECTED ni dejarlo en 'enviada'."""
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={
            "invoice": {
                "id": "inv-1",
                "cufe": "cufe-123",
                "fullNumber": "SETP1",
                "legalStatus": "ACCEPTED_WITH_OBSERVATIONS",
            }
        }
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    enviada = service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    assert enviada.estado == "aceptada"
    assert enviada.cufe == "cufe-123"
    assert enviada.fecha_respuesta is not None


def test_enviar_rechazada_guarda_razon_mapeada(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={
            "invoice": {
                "id": "inv-1",
                "cufe": "cufe-123",
                "fullNumber": "SETP1",
                "legalStatus": "REJECTED",
                "governmentResponse": {"code": "89", "message": "NIT no autorizado"},
            }
        }
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    enviada = service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    assert enviada.estado == "rechazada"
    assert "Resolucion DIAN" in enviada.razon_rechazo


def test_enviar_accepted_with_observations_guarda_notificaciones_dian(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={
            "invoice": {
                "id": "inv-1",
                "cufe": "cufe-123",
                "fullNumber": "SETP1",
                "legalStatus": "ACCEPTED_WITH_OBSERVATIONS",
                "governmentResponse": {
                    "code": "00",
                    "message": "Procesado Correctamente.",
                    "errorMessages": ["FAZ09: observacion no bloqueante", "FAJ43b: otra observacion"],
                },
            }
        }
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    enviada = service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    assert enviada.estado == "aceptada"
    assert enviada.notificaciones_dian == ["FAZ09: observacion no bloqueante", "FAJ43b: otra observacion"]


def test_editar_factura_rechazada_la_vuelve_a_borrador_y_permite_reenviar(db_session):
    """Una factura rechazada no es un callejon sin salida: el usuario corrige
    los datos (PUT), la factura vuelve a 'borrador' con los datos del intento
    fallido limpios, y un reenvio reutiliza el MISMO consecutivo -- la DIAN
    si vio el intento rechazado, pero Alegra permite reenviar el mismo
    `number` mientras no quede ACCEPTED (ver docs/alegra-investigacion.md)."""
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    otro_producto = _crear_producto(db_session, empresa.id, codigo="PROD-002", precio=50000, tarifa_impuesto=0)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={
            "invoice": {
                "id": "inv-1",
                "cufe": "cufe-rechazada",
                "fullNumber": "SETP1",
                "legalStatus": "REJECTED",
                "governmentResponse": {
                    "code": "89",
                    "message": "NIT no autorizado",
                    "errorMessages": ["Regla FAB10b violada"],
                },
            }
        }
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    rechazada = service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")
    assert rechazada.estado == "rechazada"
    assert rechazada.consecutivo == 1

    corregida = service.actualizar_borrador(
        empresa.id,
        factura.id,
        ActualizarFacturaRequest(
            cliente_id=cliente.id,
            fecha=date.today(),
            lineas=[LineaFacturaRequest(producto_id=otro_producto.id, cantidad=1)],
        ),
    )
    assert corregida.estado == "borrador"
    # El numero se conserva -- se reenviara con el mismo consecutivo.
    assert corregida.consecutivo == 1
    assert corregida.cufe is None
    assert corregida.razon_rechazo is None
    assert corregida.notificaciones_dian is None

    fake._response = {
        "invoice": {
            "id": "inv-2",
            "cufe": "cufe-aceptada",
            "fullNumber": "SETP1",
            "legalStatus": "ACCEPTED",
        }
    }
    reenviada = service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    assert reenviada.estado == "aceptada"
    assert reenviada.cufe == "cufe-aceptada"
    assert reenviada.razon_rechazo is None
    # Mismo consecutivo del intento rechazado -- no se pidio uno nuevo.
    assert reenviada.consecutivo == 1

    resolucion = db_session.query(ResolucionDian).filter(ResolucionDian.empresa_id == empresa.id).one()
    db_session.refresh(resolucion)
    # El reenvio no volvio a incrementar el contador.
    assert resolucion.consecutivo_actual == 2


def test_dos_rechazos_seguidos_de_la_misma_factura_reusan_siempre_el_mismo_numero(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={"invoice": {"id": "inv-1", "fullNumber": "SETP1", "legalStatus": "REJECTED"}}
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    for _ in range(2):
        corregida = service.actualizar_borrador(
            empresa.id,
            factura.id,
            ActualizarFacturaRequest(
                cliente_id=cliente.id,
                fecha=date.today(),
                lineas=[LineaFacturaRequest(producto_id=producto.id, cantidad=1)],
            ),
        )
        assert corregida.consecutivo == 1
        rechazada = service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")
        assert rechazada.consecutivo == 1
        assert rechazada.estado == "rechazada"


def test_eliminar_factura_rechazada_es_soft_delete(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={
            "invoice": {
                "id": "inv-1",
                "legalStatus": "REJECTED",
                "governmentResponse": {"code": "89", "message": "NIT no autorizado"},
            }
        }
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    service.eliminar_borrador(empresa.id, factura.id)

    assert service.listar(empresa.id) == []


def test_enviar_con_lineas_mixtas_taxable_total_solo_suma_lineas_con_impuesto(db_session):
    """Bug real reproducido contra el sandbox: si la factura mezcla lineas
    con y sin impuesto, totalAmounts.taxableTotal (Base Imponible) debe ser
    solo la suma de las lineas CON impuesto -- incluir las lineas sin
    impuesto ahi produce el rechazo 'Regla FAU04: Base Imponible es
    distinto a la suma de los valores de las bases imponibles de todas
    lineas de detalle'."""
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto_sin_iva = _crear_producto(
        db_session, empresa.id, codigo="SIN-IVA", precio=25000, tributo=None, tarifa_impuesto=0
    )
    producto_con_iva = _crear_producto(
        db_session, empresa.id, codigo="CON-IVA", precio=100000, tributo="01", tarifa_impuesto=19
    )
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={"invoice": {"id": "inv-1", "cufe": "cufe-1", "fullNumber": "SETP1", "legalStatus": "ACCEPTED"}}
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(
        empresa.id,
        CrearFacturaRequest(
            cliente_id=cliente.id,
            fecha=date.today(),
            lineas=[
                LineaFacturaRequest(producto_id=producto_sin_iva.id, cantidad=1),
                LineaFacturaRequest(producto_id=producto_con_iva.id, cantidad=1),
            ],
        ),
    )

    service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    totales = fake.last_payload["totalAmounts"]
    assert totales["grossTotal"] == 125000  # 25000 + 100000, todas las lineas
    assert totales["taxableTotal"] == 100000  # solo la linea con IVA


def test_enviar_error_alegra_se_mapea_y_no_queda_en_estado_intermedio(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(error=AlegraApiError(400, {"errors": [{"message": "instance requires x"}]}))
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    with pytest.raises(HTTPException) as exc_info:
        service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")
    assert exc_info.value.status_code == 400

    sin_cambios = service.obtener(empresa.id, factura.id)
    assert sin_cambios.estado == "borrador"
    resolucion = db_session.query(ResolucionDian).filter(ResolucionDian.empresa_id == empresa.id).one()
    db_session.refresh(resolucion)
    # Alegra rechazo el payload sin crear ningun documento: el consecutivo se devuelve para no quemar el numero.
    assert resolucion.consecutivo_actual == 1


def test_obtener_url_xml_pide_una_url_fresca_a_alegra(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={"invoice": {"id": "inv-1", "fullNumber": "SETP1", "legalStatus": "ACCEPTED"}}
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    fake._response = {"files": {"xml": "https://s3.example.com/factura.xml"}}
    url = service.obtener_url_xml(empresa.id, factura.id)

    assert url == "https://s3.example.com/factura.xml"


def test_obtener_url_xml_factura_sin_enviar_falla_409(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    service = FacturaService(db_session, alegra_client=_FakeAlegraClient())
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    with pytest.raises(HTTPException) as exc_info:
        service.obtener_url_xml(empresa.id, factura.id)
    assert exc_info.value.status_code == 409


_XML_CON_FIRMA = (
    b'<?xml version="1.0" encoding="UTF-8"?>'
    b'<Invoice xmlns:ds="http://www.w3.org/2000/09/xmldsig#">'
    b'<ds:SignatureValue Id="xmldsig-1-sigvalue">firma-base64-de-prueba</ds:SignatureValue>'
    b"</Invoice>"
)
_XML_SIN_FIRMA = b'<?xml version="1.0" encoding="UTF-8"?><Invoice></Invoice>'


def test_obtener_firma_digital_la_extrae_del_xml_y_la_cachea(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={"invoice": {"id": "inv-1", "fullNumber": "SETP1", "legalStatus": "ACCEPTED"}},
        raw_response=_XML_CON_FIRMA,
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")
    fake._response = {"files": {"xml": "https://s3.example.com/factura.xml"}}

    firma = service.obtener_firma_digital(empresa.id, factura.id)
    assert firma == "firma-base64-de-prueba"

    actualizada = service.obtener(empresa.id, factura.id)
    assert actualizada.firma_digital == "firma-base64-de-prueba"

    # Segunda llamada no vuelve a pedirle nada a Alegra -- usa el cache.
    fake._error = AlegraApiError(500, {})
    assert service.obtener_firma_digital(empresa.id, factura.id) == "firma-base64-de-prueba"


def test_obtener_firma_digital_sin_firma_en_el_xml_falla_404(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={"invoice": {"id": "inv-1", "fullNumber": "SETP1", "legalStatus": "ACCEPTED"}},
        raw_response=_XML_SIN_FIRMA,
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")
    fake._response = {"files": {"xml": "https://s3.example.com/factura.xml"}}

    with pytest.raises(HTTPException) as exc_info:
        service.obtener_firma_digital(empresa.id, factura.id)
    assert exc_info.value.status_code == 404


def test_notificar_factura_aceptada_envia_correo_con_qr_y_xml_adjunto(db_session, fake_email_client):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={
            "invoice": {
                "id": "inv-1",
                "cufe": "cufe-123",
                "fullNumber": "SETP1",
                "legalStatus": "ACCEPTED",
                "qrCodeContent": "contenido-qr",
            },
            "files": {"xml": "https://s3.example.com/factura.xml"},
        },
        raw_response=_XML_CON_FIRMA,
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    enviada = service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    notificar_factura_aceptada(db_session, enviada, fake, fake_email_client)

    assert len(fake_email_client.sent) == 1
    correo = fake_email_client.sent[0]
    assert correo["to"] == "cliente@example.com"
    adjuntos_por_nombre = {a["filename"]: a for a in correo["attachments"]}
    assert set(adjuntos_por_nombre) == {"SETP1.png", "SETP1.pdf", "SETP1.xml"}
    assert base64.b64decode(adjuntos_por_nombre["SETP1.xml"]["content"]) == _XML_CON_FIRMA
    assert adjuntos_por_nombre["SETP1.png"]["content_id"] == "qr-code"


class _FakeAlegraSoloUnaDescarga(_FakeAlegraClient):
    """La segunda descarga del XML falla como en Sentry INGEFACT-API-2
    (2026-12-07): el correo no debe depender de bajarlo otra vez."""

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.descargas = 0

    def fetch_raw(self, url: str) -> bytes:
        self.descargas += 1
        if self.descargas > 1:
            raise httpx.ReadTimeout("la segunda descarga se quedo colgada")
        return super().fetch_raw(url)


def test_notificar_factura_aceptada_descarga_el_xml_una_sola_vez(db_session, fake_email_client):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    respuesta = {
        "invoice": {"id": "inv-1", "cufe": "cufe-123", "fullNumber": "SETP1", "legalStatus": "ACCEPTED"},
        "files": {"xml": "https://s3.example.com/factura.xml"},
    }
    service = FacturaService(db_session, alegra_client=_FakeAlegraClient(response=respuesta))
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    enviada = service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")
    assert enviada.firma_digital is None  # sin XML en el fake: el correo automatico no salio

    fake = _FakeAlegraSoloUnaDescarga(response=respuesta, raw_response=_XML_CON_FIRMA)
    notificar_factura_aceptada(db_session, enviada, fake, fake_email_client)

    assert fake.descargas == 1
    assert len(fake_email_client.sent) == 1
    db_session.refresh(enviada)
    assert enviada.firma_digital


class _FakeAlegraGetInvoiceFallaPrimero(_FakeAlegraClient):
    """get_invoice responde con `errores_get` (en orden) antes de responder
    bien -- simula a Alegra cuando todavia no deja consultar una factura
    recien creada (Sentry INGEFACT-API-2)."""

    def __init__(self, errores_get: list[AlegraApiError], **kwargs):
        super().__init__(**kwargs)
        self._errores_get = list(errores_get)
        self.llamadas_get = 0

    def get_invoice(self, invoice_id: str) -> dict:
        self.llamadas_get += 1
        if self._errores_get:
            raise self._errores_get.pop(0)
        return super().get_invoice(invoice_id)


def _respuesta_factura_aceptada() -> dict:
    return {
        "invoice": {
            "id": "inv-1",
            "cufe": "cufe-123",
            "fullNumber": "SETP1",
            "legalStatus": "ACCEPTED",
            "qrCodeContent": "contenido-qr",
        },
        "files": {"xml": "https://s3.example.com/factura.xml"},
    }


def _preparar_factura_para_correo(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    return empresa, cliente, producto


def test_enviar_reintenta_el_xml_si_alegra_aun_no_deja_consultar_la_factura(
    db_session, fake_email_client, monkeypatch
):
    esperas = []
    monkeypatch.setattr("src.core.alegra_reintentos.time.sleep", esperas.append)
    monkeypatch.setattr("src.application.factura_service.EmailClient", lambda: fake_email_client)
    empresa, cliente, producto = _preparar_factura_para_correo(db_session)
    fake = _FakeAlegraGetInvoiceFallaPrimero(
        [AlegraApiError(403, {})], response=_respuesta_factura_aceptada(), raw_response=_XML_CON_FIRMA
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    enviada = service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    assert enviada.estado == "aceptada"
    assert len(esperas) == 1
    assert len(fake_email_client.sent) == 1
    assert fake_email_client.sent[0]["to"] == "cliente@example.com"


def test_enviar_sin_xml_tras_los_reintentos_no_rompe_el_envio_ni_manda_correo(
    db_session, fake_email_client, monkeypatch
):
    esperas = []
    monkeypatch.setattr("src.core.alegra_reintentos.time.sleep", esperas.append)
    monkeypatch.setattr("src.application.factura_service.EmailClient", lambda: fake_email_client)
    empresa, cliente, producto = _preparar_factura_para_correo(db_session)
    fake = _FakeAlegraGetInvoiceFallaPrimero(
        [AlegraApiError(403, {}) for _ in range(10)],
        response=_respuesta_factura_aceptada(),
        raw_response=_XML_CON_FIRMA,
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    enviada = service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    assert enviada.estado == "aceptada"
    assert fake.llamadas_get == 4
    assert len(esperas) == 3
    assert fake_email_client.sent == []


def test_reenvio_manual_por_correo_no_reintenta_el_xml(db_session, fake_email_client, monkeypatch):
    esperas = []
    monkeypatch.setattr("src.core.alegra_reintentos.time.sleep", esperas.append)
    monkeypatch.setattr("src.application.factura_service.EmailClient", lambda: fake_email_client)
    empresa, cliente, producto = _preparar_factura_para_correo(db_session)
    fake = _FakeAlegraGetInvoiceFallaPrimero([], response=_respuesta_factura_aceptada(), raw_response=_XML_CON_FIRMA)
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")
    fake._errores_get = [AlegraApiError(403, {})]

    with pytest.raises(HTTPException) as exc_info:
        service.enviar_por_correo(empresa.id, factura.id)

    assert exc_info.value.status_code == 502
    assert esperas == []


def test_notificar_factura_aceptada_no_hace_nada_si_no_esta_aceptada(db_session, fake_email_client):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    service = FacturaService(db_session)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    notificar_factura_aceptada(db_session, factura, None, fake_email_client)

    assert fake_email_client.sent == []


def test_generar_pdf_representacion_borrador_falla_409(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    service = FacturaService(db_session)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    with pytest.raises(HTTPException) as exc_info:
        service.generar_pdf_representacion(empresa.id, factura.id)
    assert exc_info.value.status_code == 409


def test_generar_pdf_representacion_factura_aceptada_devuelve_bytes(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={
            "invoice": {"id": "inv-1", "cufe": "cufe-123", "fullNumber": "SETP1", "legalStatus": "ACCEPTED"},
            "files": {"xml": "https://s3.example.com/factura.xml"},
        },
        raw_response=_XML_CON_FIRMA,
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    pdf_bytes = service.generar_pdf_representacion(empresa.id, factura.id)

    assert isinstance(pdf_bytes, bytes)
    assert len(pdf_bytes) > 0


def test_enviar_por_correo_factura_no_aceptada_falla_409(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    service = FacturaService(db_session)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    with pytest.raises(HTTPException) as exc_info:
        service.enviar_por_correo(empresa.id, factura.id)
    assert exc_info.value.status_code == 409


def test_enviar_por_correo_cliente_sin_correo_falla_400(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id, correo_electronico="")
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={"invoice": {"id": "inv-1", "fullNumber": "SETP1", "legalStatus": "ACCEPTED"}},
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    with pytest.raises(HTTPException) as exc_info:
        service.enviar_por_correo(empresa.id, factura.id)
    assert exc_info.value.status_code == 400


def test_enviar_por_correo_reporta_502_si_falla_el_envio(db_session, monkeypatch):
    """El reenvio manual (a diferencia del envio automatico best-effort) debe
    reportar un fallo real de Resend al usuario en vez de fallar en
    silencio."""
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={
            "invoice": {"id": "inv-1", "fullNumber": "SETP1", "legalStatus": "ACCEPTED"},
            "files": {"xml": "https://s3.example.com/factura.xml"},
        },
        raw_response=_XML_CON_FIRMA,
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    from src.core.email_client import EmailSendError

    class _FailingEmailClient:
        def send(self, **kwargs):
            raise EmailSendError("fallo simulado de Resend")

    monkeypatch.setattr("src.application.factura_service.EmailClient", _FailingEmailClient)

    with pytest.raises(HTTPException) as exc_info:
        service.enviar_por_correo(empresa.id, factura.id)
    assert exc_info.value.status_code == 502


def test_enviar_por_correo_manda_al_correo_pedido_y_no_al_del_cliente(db_session, monkeypatch):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={
            "invoice": {"id": "inv-1", "fullNumber": "SETP1", "legalStatus": "ACCEPTED"},
            "files": {"xml": "https://s3.example.com/factura.xml"},
        },
        raw_response=_XML_CON_FIRMA,
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    enviados = []

    class _RecordingEmailClient:
        def send(self, to, subject, html, attachments=None):
            enviados.append(to)

    monkeypatch.setattr("src.application.factura_service.EmailClient", _RecordingEmailClient)

    service.enviar_por_correo(empresa.id, factura.id, "otro@example.com")

    assert enviados == ["otro@example.com"]


def test_crear_borrador_excluye_impuesto_monofasico_de_la_base_del_iva(db_session):
    """ICL/IBUA ya pagado y embebido en el precio: el subtotal no cambia, solo
    el IVA se calcula sobre la base reducida (60.000 al cliente)."""
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id, precio=51857.14, valor_impuesto_excluido=9000)
    service = FacturaService(db_session)

    factura = service.crear_borrador(
        empresa.id,
        CrearFacturaRequest(
            cliente_id=cliente.id, fecha=date.today(), lineas=[LineaFacturaRequest(producto_id=producto.id, cantidad=1)]
        ),
    )

    linea = factura.lineas[0]
    assert float(linea.subtotal_linea) == 51857.14
    assert float(linea.valor_impuesto_excluido) == 9000
    assert float(linea.impuesto_linea) == 8142.86
    assert float(linea.total_linea) == 60000.00
    assert float(factura.total) == 60000.00


def test_crear_borrador_excluido_se_multiplica_por_la_cantidad(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id, precio=50000, valor_impuesto_excluido=9000)
    service = FacturaService(db_session)

    factura = service.crear_borrador(
        empresa.id,
        CrearFacturaRequest(
            cliente_id=cliente.id, fecha=date.today(), lineas=[LineaFacturaRequest(producto_id=producto.id, cantidad=3)]
        ),
    )

    linea = factura.lineas[0]
    assert float(linea.valor_impuesto_excluido) == 27000
    assert float(linea.impuesto_linea) == 23370  # 19% de (150000 - 27000)


def test_crear_borrador_excluido_mayor_al_subtotal_por_precio_bajo_falla_400(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id, precio=51857.14, valor_impuesto_excluido=9000)
    service = FacturaService(db_session)

    with pytest.raises(HTTPException) as exc:
        service.crear_borrador(
            empresa.id,
            CrearFacturaRequest(
                cliente_id=cliente.id,
                fecha=date.today(),
                lineas=[LineaFacturaRequest(producto_id=producto.id, cantidad=1, precio_unitario=5000)],
            ),
        )

    assert exc.value.status_code == 400


def test_enviar_con_impuesto_excluido_manda_base_reducida_a_alegra(db_session):
    """Validado contra el sandbox real: DIAN acepta taxableAmount < subtotal
    de la misma linea. taxableTotal debe ser la suma de esas bases (FAU04)."""
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id, precio=51857.14, valor_impuesto_excluido=9000)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={"invoice": {"id": "inv-1", "cufe": "cufe-1", "fullNumber": "SETP1", "legalStatus": "ACCEPTED"}}
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(
        empresa.id,
        CrearFacturaRequest(
            cliente_id=cliente.id, fecha=date.today(), lineas=[LineaFacturaRequest(producto_id=producto.id, cantidad=1)]
        ),
    )

    service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    item = fake.last_payload["items"][0]
    assert item["subtotal"] == 51857.14
    assert item["taxAmount"] == 8142.86
    assert len(item["taxes"]) == 1  # el excluido NO se envia como tributo
    assert item["taxes"][0]["taxableAmount"] == 42857.14
    totales = fake.last_payload["totalAmounts"]
    assert totales["grossTotal"] == 51857.14
    assert totales["taxableTotal"] == 42857.14
    assert totales["taxTotal"] == 8142.86
    assert totales["payableTotal"] == 60000.00



def test_enviar_tras_un_rechazo_4xx_de_alegra_reutiliza_el_mismo_numero(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(error=AlegraApiError(400, {"errors": [{"message": "instance requires x"}]}))
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    with pytest.raises(HTTPException):
        service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    # El usuario corrige el dato y reenvia: no debe haber un hueco en la numeracion.
    fake._error = None
    fake._response = {"invoice": {"id": "inv-1", "fullNumber": "SETP2", "legalStatus": "ACCEPTED"}}
    enviada = service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    assert enviada.consecutivo == 1


def test_enviar_error_transitorio_de_alegra_no_revierte_el_consecutivo(db_session):
    # Un timeout/5xx es ambiguo: Alegra pudo haber creado el documento igual, asi que
    # devolver el numero podria reutilizar uno ya emitido ante la DIAN.
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(error=AlegraTransientError("timeout"))
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))

    with pytest.raises(HTTPException) as exc_info:
        service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")
    assert exc_info.value.status_code == 502

    resolucion = db_session.query(ResolucionDian).filter(ResolucionDian.empresa_id == empresa.id).one()
    db_session.refresh(resolucion)
    assert resolucion.consecutivo_actual == 2


def test_reenvio_de_rechazada_que_vuelve_a_fallar_no_toca_el_contador(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(
        response={"invoice": {"id": "inv-1", "fullNumber": "SETP1", "legalStatus": "REJECTED"}}
    )
    service = FacturaService(db_session, alegra_client=fake)
    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")
    service.actualizar_borrador(
        empresa.id,
        factura.id,
        ActualizarFacturaRequest(
            cliente_id=cliente.id,
            fecha=date.today(),
            lineas=[LineaFacturaRequest(producto_id=producto.id, cantidad=1)],
        ),
    )

    # El reenvio esta vez lo rechaza Alegra mismo (4xx), no la DIAN.
    fake._response = None
    fake._error = AlegraApiError(400, {"errors": [{"message": "instance requires x"}]})
    with pytest.raises(HTTPException):
        service.enviar(empresa.id, factura.id, forma_pago="1", metodo_pago="10")

    resolucion = db_session.query(ResolucionDian).filter(ResolucionDian.empresa_id == empresa.id).one()
    db_session.refresh(resolucion)
    # El reenvio no incremento el contador (reutilizo el 2), asi que el 4xx
    # tampoco debe decrementarlo -- si lo hiciera, bajaria a 1 aunque el
    # numero 2 sigue legitimamente asignado a esta factura.
    assert resolucion.consecutivo_actual == 2


def test_notas_se_normalizan_y_vacias_quedan_en_none():
    import uuid

    base = {"cliente_id": uuid.uuid4(), "fecha": date.today(), "lineas": [LineaFacturaRequest(producto_id=uuid.uuid4(), cantidad=1)]}
    assert CrearFacturaRequest(**base, notas="  Orden de compra 123  ").notas == "Orden de compra 123"
    assert CrearFacturaRequest(**base, notas="   ").notas is None
    with pytest.raises(ValueError):
        CrearFacturaRequest(**base, notas="x" * 501)


def test_notas_se_guardan_actualizan_y_se_copian_al_duplicar(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    service = FacturaService(db_session)

    factura = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id, notas="Pago a 30 dias"))
    assert factura.notas == "Pago a 30 dias"

    actualizada = service.actualizar_borrador(
        empresa.id, factura.id, ActualizarFacturaRequest(**_payload(cliente.id, producto.id, notas="OC 456").model_dump())
    )
    assert actualizada.notas == "OC 456"
    assert service.duplicar(empresa.id, factura.id).notas == "OC 456"


def test_enviar_incluye_note_solo_si_hay_notas(db_session):
    empresa = _crear_empresa(db_session)
    cliente = _crear_cliente(db_session, empresa.id)
    producto = _crear_producto(db_session, empresa.id)
    _crear_resolucion(db_session, empresa.id)
    _crear_suscripcion(db_session, empresa.id)
    fake = _FakeAlegraClient(response={"invoice": {"id": "inv-1", "fullNumber": "SETP1"}})
    service = FacturaService(db_session, alegra_client=fake)

    con_notas = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id, notas="Gracias por su compra"))
    service.enviar(empresa.id, con_notas.id, forma_pago="1", metodo_pago="10")
    assert fake.last_payload["note"] == ["Gracias por su compra"]

    sin_notas = service.crear_borrador(empresa.id, _payload(cliente.id, producto.id))
    service.enviar(empresa.id, sin_notas.id, forma_pago="1", metodo_pago="10")
    assert "note" not in fake.last_payload
