import threading
import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from fastapi import HTTPException

from src.application.cola_dian import ColaDian, _espera
from src.application.credito_service import CreditoService
from src.application.exportacion_service import ExportacionService
from src.application.factura_service import FacturaService
from src.application.inventario_service import InventarioService
from src.application.pago_facturas import PagoFacturas
from src.application.producto_service import ProductoService
from src.application.productos_caja import ProductosCaja
from src.application.reconciliacion_documentos import reconciliar_documentos_enviados
from src.application.reenvio_venta import ReenvioVenta
from src.application.resolucion_dian_service import ResolucionDianService
from src.application.turno_service import TurnoService
from src.application.venta_service import VentaService
from src.application.ventas_consulta import VentasConsulta
from src.core.alegra_client import AlegraApiError, AlegraTransientError
from src.core.calculo_venta import LineaPorCobrar, cobrar_lineas
from src.core.security import create_access_token
from src.core.tiempo import hoy_colombia
from src.domain.caja import AbrirTurnoRequest, CerrarTurnoRequest, CrearVentaRequest, MovimientoCajaRequest
from src.domain.credito import AbonoRequest, AutorizarCreditoRequest
from src.domain.factura import FacturaListItemResponse
from src.domain.producto_suscripcion import PRODUCTO_PUNTO_VENTA
from src.domain.resolucion_dian import GuardarResolucionDianRequest
from src.infrastructure.db.models import (
    Caja,
    Cliente,
    CuentaCobrar,
    EnvioDian,
    Factura,
    HabilitacionDian,
    ResolucionDian,
    Suscripcion,
    Turno,
    Venta,
)
from tests.conftest import _TestSessionLocal
from tests.test_inventario import _Alegra as _AlegraBase
from tests.test_inventario import _crear_empresa as _crear_empresa_base
from tests.test_inventario import _hay, _iniciar, _nota, _producto, _usuario, _verificar_cuadre

HOY = hoy_colombia()


class _Alegra(_AlegraBase):
    """Como la real: con la misma clave devuelve el mismo documento."""

    def __init__(self):
        super().__init__()
        self.payloads = []
        self.claves = []
        self.falla = None
        self.documentos = {}

    def create_invoice(self, payload, clave=None):
        self.payloads.append(payload)
        self.claves.append(clave)
        if self.falla:
            raise self.falla
        if clave not in self.documentos:
            self.emitidos += 1
            self.documentos[clave] = {
                "invoice": {
                    "id": f"caja-{self.emitidos}", "fullNumber": f"{payload['prefix']}{payload['number']}",
                    "legalStatus": self.estado, "cufe": f"cufe-{self.emitidos}", "qrCodeContent": "https://dian/qr",
                }
            }
        return self.documentos[clave]


def _crear_empresa(db, nit="900618467", *, remisiones=True, control=True, abrir=True, **extra):
    empresa = _crear_empresa_base(db, nit, **extra)
    empresa.remisiones_activas = remisiones
    empresa.control_credito = control
    caja = Caja(empresa_id=empresa.id, nombre="Caja principal")
    db.add(caja)
    db.flush()
    db.add(
        ResolucionDian(
            empresa_id=empresa.id, caja_id=caja.id, numero_resolucion="2", prefijo="CJ", rango_minimo=1,
            rango_maximo=9000, fecha_inicio=HOY - timedelta(days=30), fecha_fin=HOY + timedelta(days=300),
            technical_key="k", consecutivo_actual=1,
        )
    )
    db.add(HabilitacionDian(empresa_id=empresa.id, tipo="facturacion", estado="habilitada"))
    db.commit()
    if abrir:
        TurnoService(db).abrir(empresa.id, AbrirTurnoRequest(base=50_000), _usuario(db, empresa).id)
    return empresa


@pytest.fixture
def empresa(db_session):
    return _crear_empresa(db_session)


@pytest.fixture
def alegra():
    return _Alegra()


@pytest.fixture
def cafe(db_session, empresa):
    """12.000 con IVA del 19 %."""
    return _producto(db_session, empresa, "CAFE", precio=10084.03, precio_venta=12000, tributo="01", tarifa_impuesto=19)


def _cliente(db, empresa):
    return db.query(Cliente).filter_by(empresa_id=empresa.id, numero_identificacion="1").one()


def _pedido(total, *lineas, tipo="factura", pagos=None, **extra):
    """`lineas`: (producto, cantidad) o (producto, cantidad, {precio, descuento})."""
    return CrearVentaRequest(
        id=extra.pop("id", uuid.uuid4()), tipo=tipo, total=total,
        lineas=[{"producto_id": li[0].id, "cantidad": li[1], **(li[2] if len(li) > 2 else {})} for li in lineas],
        pagos=[{"medio": "efectivo", "valor": total}] if pagos is None else [{"medio": m, "valor": v} for m, v in pagos],
        **extra,
    )


def _vender(db, empresa, *args, **extra):
    return VentaService(db).crear(empresa.id, _pedido(*args, **extra), _usuario(db, empresa).id)


def _turno(db, empresa):
    db.expire_all()
    return VentasConsulta(db).estado_caja(empresa.id).turno


def _enviar(db, alegra, venta):
    db.query(EnvioDian).update({"proximo": venta.creado})
    db.commit()
    return ColaDian(db, alegra).enviar(venta.factura_id)


def _error(funcion, *args, **extra):
    with pytest.raises(HTTPException) as exc:
        funcion(*args, **extra)
    assert exc.value.status_code == 409
    return exc.value.detail


# --- Cuentas -----------------------------------------------------------------


def _cobrar(*lineas, descuento=0):
    return cobrar_lineas(
        [LineaPorCobrar(Decimal(str(c)), Decimal(str(p)), Decimal(str(t)), Decimal(str(d))) for c, p, t, d in lineas],
        Decimal(descuento),
    )


def test_el_total_es_el_precio_exacto_y_el_iva_se_separa():
    linea = _cobrar((2, 12000, 19, 0))[0]
    assert (linea.total, linea.subtotal, linea.impuesto) == (24000, Decimal("20168.07"), Decimal("3831.93"))


def test_lo_pesado_se_cobra_en_pesos_cerrados():
    assert _cobrar(("0.125", 5300, 0, 0))[0].total == 663


@pytest.mark.parametrize("descuento", [1, 100, 3333, 9999, 12345])
def test_el_descuento_general_se_reparte_sin_perder_un_peso(descuento):
    lineas = _cobrar((1, 9900, 19, 900), (3, 1333, 5, 0), (1, 7001, 0, 1), descuento=descuento)
    assert sum(li.total for li in lineas) == 9000 + 3999 + 7000 - descuento
    assert sum(li.descuento for li in lineas) == 901 + descuento
    assert all(li.subtotal + li.impuesto == li.total for li in lineas)


@pytest.mark.parametrize(("linea", "general"), [((1, 1000, 0, 1000), 0), ((1, 1000, 0, 0), 1000), ((1, 1000, 0, 2000), 0)])
def test_un_descuento_no_regala_la_venta(linea, general):
    with pytest.raises(ValueError):
        _cobrar(linea, descuento=general)


def test_el_impuesto_que_ya_trae_el_producto_no_paga_iva():
    linea = cobrar_lineas(
        [LineaPorCobrar(Decimal(1), Decimal(40000), Decimal(19), excluido_unitario=Decimal(5000))]
    )[0]
    assert (linea.excluido, linea.subtotal, linea.total) == (5000, Decimal("34411.76"), 40000)
    assert linea.impuesto == Decimal("5588.24")


# --- Turno -------------------------------------------------------------------


def test_sin_turno_no_se_vende_y_solo_hay_uno_abierto(db_session, cafe):
    empresa = _crear_empresa(db_session, "900000001", abrir=False)
    producto = _producto(db_session, empresa)
    assert "cerrada" in _error(_vender, db_session, empresa, 5000, (producto, 1))
    servicio, usuario = TurnoService(db_session), _usuario(db_session, empresa).id
    servicio.abrir(empresa.id, AbrirTurnoRequest(base=0), usuario)
    assert "ya tiene un turno" in _error(servicio.abrir, empresa.id, AbrirTurnoRequest(base=0), usuario)


def test_el_cierre_cuadra_base_ventas_entradas_y_salidas(db_session, empresa, cafe):
    servicio, usuario = TurnoService(db_session), _usuario(db_session, empresa).id
    _vender(db_session, empresa, 12000, (cafe, 1), pagos=[("efectivo", 20000)])
    _vender(db_session, empresa, 24000, (cafe, 2), pagos=[("nequi", 14000), ("efectivo", 10000)])
    _vender(db_session, empresa, 12000, (cafe, 1), tipo="remision")
    movimiento = MovimientoCajaRequest(id=uuid.uuid4(), tipo="salida", valor=4000, motivo="Bolsas")
    servicio.registrar_movimiento(empresa.id, movimiento, usuario)
    servicio.registrar_movimiento(empresa.id, movimiento, usuario)  # el mismo, repetido
    servicio.registrar_movimiento(
        empresa.id, MovimientoCajaRequest(id=uuid.uuid4(), tipo="entrada", valor=1000, motivo="Sencillo"), usuario
    )
    turno = _turno(db_session, empresa)
    assert (turno.facturas.cantidad, turno.facturas.total) == (2, 36000)
    assert (turno.remisiones.cantidad, turno.remisiones.total) == (1, 12000)
    assert {m.medio: m.valor for m in turno.medios} == {"efectivo": 34000, "nequi": 14000}
    assert turno.efectivo_esperado == 50_000 + 34_000 + 1_000 - 4_000

    cerrado = servicio.cerrar(empresa.id, CerrarTurnoRequest(contado=80_500, nota=" faltó sencillo "), usuario)
    assert (cerrado.diferencia, cerrado.nota_cierre, cerrado.total_ventas) == (-500, "faltó sencillo", 48000)
    assert _turno(db_session, empresa) is None
    assert "cerrada" in _error(servicio.cerrar, empresa.id, CerrarTurnoRequest(contado=0), usuario)
    assert servicio.listar(empresa.id).items[0].diferencia == -500


def test_no_se_saca_mas_efectivo_del_que_hay(db_session, empresa):
    datos = MovimientoCajaRequest(id=uuid.uuid4(), tipo="salida", valor=50_001, motivo="Retiro")
    detalle = _error(TurnoService(db_session).registrar_movimiento, empresa.id, datos, _usuario(db_session, empresa).id)
    assert "$50.000" in detalle


def test_avisa_si_el_turno_quedo_abierto_desde_ayer(db_session, empresa):
    assert _turno(db_session, empresa).de_otro_dia is False
    turno = db_session.query(Turno).one()
    turno.abierto -= timedelta(days=1)
    db_session.commit()
    assert _turno(db_session, empresa).de_otro_dia is True


# --- Venta -------------------------------------------------------------------


def test_la_factura_queda_numerada_y_en_cola_sin_esperar_a_la_dian(db_session, empresa, cafe):
    venta = _vender(db_session, empresa, 24000, (cafe, 2), pagos=[("efectivo", 50000)])
    factura = venta.factura
    assert (venta.numero, venta.cambio, factura.estado) == ("CJ1", 26000, "pendiente")
    assert (factura.total, factura.subtotal, factura.total_impuestos) == (24000, Decimal("20168.07"), Decimal("3831.93"))
    assert factura.cliente.numero_identificacion == "222222222222"
    assert (factura.forma_pago, factura.metodo_pago) == ("1", "10")
    assert db_session.query(EnvioDian).one().factura_id == factura.id
    assert _vender(db_session, empresa, 12000, (cafe, 1)).numero == "CJ2"
    assert db_session.query(Cliente).filter_by(numero_identificacion="222222222222").count() == 1


def test_la_remision_lleva_su_numero_y_no_gasta_cupo_ni_va_a_la_dian(db_session, empresa, cafe):
    _vender(db_session, empresa, 12000, (cafe, 1))
    venta = _vender(db_session, empresa, 12000, (cafe, 1), tipo="remision")
    assert (venta.numero, venta.factura_id) == ("REM1", None)
    assert _vender(db_session, empresa, 12000, (cafe, 1), tipo="remision").numero == "REM2"
    assert db_session.query(Factura).count() == 1
    assert "no se envían" in _error(ReenvioVenta(db_session).reenviar, empresa.id, venta.id)


def test_repetir_el_envio_no_vende_dos_veces(db_session, empresa, cafe):
    _iniciar(db_session, empresa, cafe, 10)
    pedido = _pedido(12000, (cafe, 1))
    servicio, usuario = VentaService(db_session), _usuario(db_session, empresa).id
    assert servicio.crear(empresa.id, pedido, usuario).id == servicio.crear(empresa.id, pedido, usuario).id
    assert db_session.query(Venta).count() == 1 and _hay(db_session, cafe) == 9
    cambiada = pedido.model_copy(update={"total": Decimal(24000)})
    assert "ya quedó registrada como CJ1" in _error(servicio.crear, empresa.id, cambiada, usuario)
    otra = _crear_empresa(db_session, "900000002")
    _error(servicio.crear, otra.id, pedido, _usuario(db_session, otra).id)


def test_si_algo_falla_no_queda_nada_ni_se_pierde_el_numero(db_session, empresa, cafe, monkeypatch):
    _iniciar(db_session, empresa, cafe, 10)
    with monkeypatch.context() as m:
        m.setattr(VentaService, "_anotar_credito", lambda *a: (_ for _ in ()).throw(RuntimeError("corte")))
        with pytest.raises(RuntimeError):
            _vender(db_session, empresa, 12000, (cafe, 1))
    db_session.rollback()
    assert db_session.query(Venta).count() == db_session.query(Factura).count() == 0
    assert _hay(db_session, cafe) == 10
    assert _vender(db_session, empresa, 12000, (cafe, 1)).numero == "CJ1"


@pytest.mark.parametrize(
    ("pagos", "mensaje"),
    [
        ([], "Faltan $12.000"),
        ([("efectivo", 11_999)], "Faltan $1 "),
        ([("nequi", 12_001)], "sin efectivo supera"),
        ([("efectivo", 1_000), ("tarjeta_debito", 15_000)], "sin efectivo supera"),
    ],
)
def test_el_pago_debe_cuadrar(db_session, empresa, cafe, pagos, mensaje):
    assert mensaje in _error(_vender, db_session, empresa, 12000, (cafe, 1), pagos=pagos)


def test_si_el_precio_cambio_mientras_tanto_no_cobra_otra_cosa(db_session, empresa, cafe):
    ProductosCaja(db_session).actualizar_precio(empresa.id, cafe.id, Decimal(13000), _usuario(db_session, empresa).id)
    assert "ahora es $13.000" in _error(_vender, db_session, empresa, 12000, (cafe, 1))


def test_las_remisiones_apagadas_no_se_usan(db_session):
    empresa = _crear_empresa(db_session, remisiones=False)
    producto = _producto(db_session, empresa)
    assert "apagadas" in _error(_vender, db_session, empresa, 5000, (producto, 1), tipo="remision")


def test_sin_cupo_solo_remisiones_y_con_el_plan_vencido_nada(db_session, empresa, cafe):
    plan = db_session.query(Suscripcion).filter_by(empresa_id=empresa.id, producto=PRODUCTO_PUNTO_VENTA).one()
    plan.max_documentos = 1
    db_session.commit()
    _vender(db_session, empresa, 12000, (cafe, 1))  # aun sin enviar, ya ocupa el cupo
    assert "agotó el cupo" in _error(_vender, db_session, empresa, 12000, (cafe, 1))
    db_session.rollback()
    estado = VentasConsulta(db_session).estado_caja(empresa.id)
    assert "agotó el cupo" in estado.motivo_sin_factura and estado.motivo_sin_venta is None
    _vender(db_session, empresa, 12000, (cafe, 1), tipo="remision")

    plan.fecha_fin = HOY - timedelta(days=1)
    db_session.commit()
    assert "venció" in _error(_vender, db_session, empresa, 12000, (cafe, 1), tipo="remision")
    assert "venció" in VentasConsulta(db_session).estado_caja(empresa.id).motivo_sin_venta
    TurnoService(db_session).cerrar(empresa.id, CerrarTurnoRequest(contado=0), _usuario(db_session, empresa).id)


def test_sin_resolucion_de_la_caja_avisa_que_falta(db_session, empresa, cafe):
    db_session.query(ResolucionDian).filter(ResolucionDian.caja_id.is_not(None)).delete()
    db_session.commit()
    assert "Falta la resolución" in _error(_vender, db_session, empresa, 12000, (cafe, 1))
    _vender(db_session, empresa, 12000, (cafe, 1), tipo="remision")


def test_dos_ventas_a_la_vez_no_repiten_numero(db_session, empresa, cafe):
    _iniciar(db_session, empresa, cafe, 100)
    usuario, numeros, errores = _usuario(db_session, empresa).id, [], []
    pedidos = [_pedido(12000, (cafe, 1)) for _ in range(6)]
    empresa_id = empresa.id

    def vender(pedido):
        with _TestSessionLocal() as db:
            try:
                numeros.append(VentaService(db).crear(empresa_id, pedido, usuario).numero)
            except Exception as exc:  # noqa: BLE001
                errores.append(exc)

    hilos = [threading.Thread(target=vender, args=(p,)) for p in pedidos]
    [h.start() for h in hilos]
    [h.join() for h in hilos]
    assert errores == [] and sorted(numeros) == [f"CJ{i}" for i in range(1, 7)]
    assert _hay(db_session, cafe) == 94


# --- Inventario --------------------------------------------------------------


def test_la_mercancia_sale_al_vender_y_la_dian_no_la_descuenta_otra_vez(db_session, empresa, alegra, cafe):
    _iniciar(db_session, empresa, cafe, 10)
    venta = _vender(db_session, empresa, 36000, (cafe, 3))
    assert _hay(db_session, cafe) == 7
    assert _enviar(db_session, alegra, venta) == "aceptada"
    assert _hay(db_session, cafe) == 7
    _nota(db_session, alegra, empresa, db_session.get(Factura, venta.factura_id), 1)
    assert _hay(db_session, cafe) == 8
    _verificar_cuadre(db_session, cafe)


def test_lo_enviado_desde_la_caja_no_se_resta_dos_veces_de_lo_disponible(db_session, empresa, alegra, cafe):
    empresa.vender_sin_existencias = False
    db_session.commit()
    _iniciar(db_session, empresa, cafe, 4)
    alegra.estado = None
    venta = _vender(db_session, empresa, 24000, (cafe, 2))
    assert _enviar(db_session, alegra, venta) == "enviada"
    _vender(db_session, empresa, 24000, (cafe, 2))
    assert "No hay existencias" in _error(_vender, db_session, empresa, 12000, (cafe, 1))


def test_lo_vendido_antes_de_contar_no_se_descuenta_al_aceptarlo(db_session, empresa, alegra, cafe):
    venta = _vender(db_session, empresa, 12000, (cafe, 1))
    _iniciar(db_session, empresa, cafe, 10)
    assert _enviar(db_session, alegra, venta) == "aceptada"
    reconciliar_documentos_enviados(db_session, alegra)
    assert _hay(db_session, cafe) == 10


def test_la_remision_descuenta_y_aparece_en_los_movimientos(db_session, empresa, cafe):
    _iniciar(db_session, empresa, cafe, 10)
    venta = _vender(db_session, empresa, 24000, (cafe, 2), tipo="remision")
    assert _hay(db_session, cafe) == 8
    movimiento = InventarioService(db_session).movimientos(empresa.id, cafe.id).items[0]
    assert (movimiento.documento, movimiento.venta_id, movimiento.cantidad) == ("REM1", venta.id, -2)
    _verificar_cuadre(db_session, cafe)


# --- Precios -----------------------------------------------------------------


def test_cambiar_el_precio_solo_en_la_venta_queda_registrado(db_session, empresa, cafe):
    venta = _vender(db_session, empresa, 10000, (cafe, 1, {"precio": 10000}))
    assert ProductoService(db_session).obtener(empresa.id, cafe.id).precio_final == 12000
    cambio = ProductosCaja(db_session).cambios_de_precio(empresa.id).items[0]
    assert (cambio.alcance, cambio.anterior, cambio.nuevo, cambio.venta) == ("venta", 12000, 10000, venta.numero)
    # Con el mismo precio no hay nada que registrar.
    _vender(db_session, empresa, 12000, (cafe, 1, {"precio": 12000}))
    assert ProductosCaja(db_session).cambios_de_precio(empresa.id).total == 1


def test_actualizar_el_precio_del_producto_lo_cambia_en_todas_partes(db_session, empresa, cafe):
    _iniciar(db_session, empresa, cafe, 1, costo=10_000)
    usuario = _usuario(db_session, empresa).id
    visto = ProductosCaja(db_session).actualizar_precio(empresa.id, cafe.id, Decimal(11900), usuario)
    assert (visto.precio, visto.costo) == (11900, 11900)
    producto = ProductoService(db_session).obtener(empresa.id, cafe.id)
    assert (producto.precio, producto.precio_final) == (10000, 11900)
    assert ProductosCaja(db_session).cambios_de_precio(empresa.id).items[0].usuario == "Dueño"


def test_el_lector_encuentra_primero_el_codigo_exacto(db_session, empresa, cafe):
    _producto(db_session, empresa, "AAA", nombre="Agua 770", codigo_barras="7701234567")
    _producto(db_session, empresa, "ZZZ", nombre="Zumo", codigo_barras="770")
    resultados = ProductosCaja(db_session).buscar(empresa.id, "770")
    assert [(p.nombre, p.exacto) for p in resultados] == [("Zumo", True), ("Agua 770", False)]
    assert ProductosCaja(db_session).buscar(empresa.id, "cafe")[0].exacto is True
    assert ProductosCaja(db_session).buscar(empresa.id, "%") == []
    ajeno = _producto(db_session, _crear_empresa(db_session, "900000009"), "X")
    vigentes = ProductosCaja(db_session).vigentes(empresa.id, [cafe.id, ajeno.id])
    assert [(p.nombre, p.precio) for p in vigentes] == [("Producto CAFE", 12000)]


# --- Credito -----------------------------------------------------------------


def _autorizar(db, empresa, cupo=20_000, plazo=15):
    cliente = _cliente(db, empresa)
    CreditoService(db).autorizar(
        empresa.id, cliente.id, AutorizarCreditoRequest(activo=True, cupo=cupo, plazo_dias=plazo)
    )
    return cliente


@pytest.mark.parametrize("tipo", ["factura", "remision"])
def test_a_credito_se_debe_solo_lo_que_no_se_pago(db_session, empresa, alegra, cafe, tipo):
    cliente = _autorizar(db_session, empresa)
    venta = _vender(
        db_session, empresa, 24000, (cafe, 2), tipo=tipo, pagos=[("efectivo", 9000)], a_credito=True,
        cliente_id=cliente.id,
    )
    assert (venta.a_credito, venta.vencimiento) == (15000, HOY + timedelta(days=15))
    turno = _turno(db_session, empresa)
    assert (turno.a_credito, turno.efectivo_esperado) == (15000, 59000)
    if tipo == "factura":
        # Aunque la DIAN la rechace, la mercancia ya se entrego.
        alegra.estado = "REJECTED"
        assert _enviar(db_session, alegra, venta) == "rechazada"
        factura = db_session.get(Factura, venta.factura_id)
        assert PagoFacturas(db_session).de(empresa.id, [factura])[factura.id].saldo == 15000
    credito = CreditoService(db_session).detalle(empresa.id, cliente.id)
    assert (credito.saldo, credito.disponible, credito.cuentas[0].numero) == (15000, 5000, venta.numero)
    assert "le quedan $5.000" in _error(
        _vender, db_session, empresa, 12000, (cafe, 1), pagos=[], a_credito=True, cliente_id=cliente.id
    )
    db_session.rollback()
    pagado = CreditoService(db_session).abonar(
        empresa.id, cliente.id, AbonoRequest(id=uuid.uuid4(), valor=15000, medio="efectivo", fecha=HOY),
        _usuario(db_session, empresa).id,
    )
    assert pagado.saldo == 0 and pagado.abonos[0].aplicaciones[0].numero == venta.numero
    assert ExportacionService(db_session).libro_excel(empresa.id)


def test_quien_no_puede_comprar_a_credito(db_session, empresa, cafe):
    assert "consumidor final" in _error(_vender, db_session, empresa, 12000, (cafe, 1), pagos=[], a_credito=True)
    db_session.rollback()
    cliente = _cliente(db_session, empresa)
    assert "no tiene crédito" in _error(
        _vender, db_session, empresa, 12000, (cafe, 1), pagos=[], a_credito=True, cliente_id=cliente.id
    )
    db_session.rollback()
    assert "no es a crédito" in _error(
        _vender, db_session, empresa, 12000, (cafe, 1), a_credito=True, cliente_id=cliente.id
    )


def test_con_el_control_apagado_la_factura_a_credito_solo_se_envia(db_session, alegra):
    empresa = _crear_empresa(db_session, control=False)
    producto, cliente = _producto(db_session, empresa), _cliente(db_session, empresa)
    datos = {"pagos": [], "a_credito": True, "cliente_id": cliente.id}
    assert "hasta cuándo" in _error(_vender, db_session, empresa, 5000, (producto, 1), **datos)
    db_session.rollback()
    datos["vencimiento"] = HOY + timedelta(days=8)
    assert "control de crédito" in _error(_vender, db_session, empresa, 5000, (producto, 1), tipo="remision", **datos)
    db_session.rollback()
    venta = _vender(db_session, empresa, 5000, (producto, 1), **datos)
    assert _enviar(db_session, alegra, venta) == "aceptada"
    assert db_session.query(CuentaCobrar).count() == 0
    assert alegra.payloads[0]["payments"] == [
        {"paymentForm": "2", "paymentMethod": "ZZZ", "amount": 5000.0, "paymentDueDate": datos["vencimiento"].isoformat()}
    ]


# --- Envio a la DIAN ---------------------------------------------------------


def test_lo_que_se_le_manda_a_la_dian(db_session, empresa, alegra, cafe):
    pan = _producto(db_session, empresa, "PAN", precio=1000)
    venta = _vender(
        db_session, empresa, 21000, (cafe, 2, {"descuento": 1000}), (pan, 3), descuento=5000,
        pagos=[("nequi", 5000), ("transferencia", 6000), ("efectivo", 10000)],
    )
    assert _enviar(db_session, alegra, venta) == "aceptada"
    payload = alegra.payloads[0]
    assert (payload["prefix"], payload["number"]) == ("CJ", 1)
    assert payload["payments"] == [
        {"paymentForm": "1", "paymentMethod": "47", "amount": 11000.0},
        {"paymentForm": "1", "paymentMethod": "10", "amount": 10000.0},
    ]
    assert payload["totalAmounts"]["payableTotal"] == 21000
    assert sum(round(i["subtotal"] + i["taxAmount"], 2) for i in payload["items"]) == 21000
    assert payload["totalAmounts"]["taxableTotal"] == payload["items"][0]["taxes"][0]["taxableAmount"]
    assert "email" not in payload["customer"]
    detalle = VentasConsulta(db_session).detalle(venta)
    assert (detalle.estado_dian, detalle.cufe, detalle.qr) == ("aceptada", "cufe-1", "https://dian/qr")
    assert (detalle.descuentos, detalle.resolucion.prefijo) == (6000, "CJ")
    assert db_session.query(EnvioDian).count() == 0


def test_sin_conexion_se_reintenta_con_la_misma_clave(db_session, empresa, alegra, cafe):
    venta = _vender(db_session, empresa, 12000, (cafe, 1))
    alegra.falla = AlegraTransientError("timeout")
    assert _enviar(db_session, alegra, venta) == "pendiente"
    # No le toca todavia: otro intento inmediato no hace nada.
    assert ColaDian(db_session, alegra).enviar(venta.factura_id) is None
    assert ColaDian(db_session).pendientes() == []
    db_session.expire_all()
    assert "no está respondiendo" in VentasConsulta(db_session).detalle(venta).error_envio

    alegra.falla = None
    ReenvioVenta(db_session).reenviar(empresa.id, venta.id)
    assert ColaDian(db_session).pendientes() == [venta.factura_id]
    assert ColaDian(db_session, alegra).enviar(venta.factura_id) == "aceptada"
    assert alegra.claves[0] == alegra.claves[1] and alegra.emitidos == 1


@pytest.mark.parametrize("codigo", [401, 429])
def test_un_problema_de_la_cuenta_no_rechaza_la_factura(db_session, empresa, alegra, cafe, codigo):
    venta = _vender(db_session, empresa, 12000, (cafe, 1))
    alegra.falla = AlegraApiError(codigo, {})
    assert _enviar(db_session, alegra, venta) == "pendiente"


def test_dos_procesos_no_envian_la_misma(db_session, empresa, alegra, cafe):
    venta = _vender(db_session, empresa, 12000, (cafe, 1))
    factura_id, resultados = venta.factura_id, []

    def enviar():
        with _TestSessionLocal() as db:
            resultados.append(ColaDian(db, alegra).enviar(factura_id))

    hilos = [threading.Thread(target=enviar) for _ in range(5)]
    [h.start() for h in hilos]
    [h.join() for h in hilos]
    assert sorted(resultados, key=str) == [None] * 4 + ["aceptada"]
    assert len(alegra.payloads) == 1


def test_la_rechazada_se_corrige_y_se_reenvia_con_su_numero(db_session, empresa, alegra, cafe):
    venta = _vender(db_session, empresa, 12000, (cafe, 1))
    alegra.falla = AlegraApiError(400, {"errors": [{"message": "correo inválido"}]})
    assert _enviar(db_session, alegra, venta) == "rechazada"
    consulta = VentasConsulta(db_session)
    assert consulta.estado_caja(empresa.id).por_corregir == 1
    assert consulta.listar(empresa.id, filtro="por_corregir").items[0].id == venta.id
    assert "correo inválido" in consulta.detalle(venta).razon_rechazo
    assert "desde la caja" in _error(FacturaService(db_session).eliminar_borrador, empresa.id, venta.factura_id)
    [en_lista] = FacturaService(db_session).listar(empresa.id)
    assert FacturaListItemResponse.from_model(en_lista).caja_id  # el listado de la oficina no la deja editar

    alegra.falla = None
    cliente = _cliente(db_session, empresa)
    ReenvioVenta(db_session).reenviar(empresa.id, venta.id, cliente.id)
    assert ColaDian(db_session, alegra).enviar(venta.factura_id) == "aceptada"
    db_session.expire_all()
    assert (venta.numero, venta.cliente_id, venta.factura.cliente_id) == ("CJ1", cliente.id, cliente.id)
    assert alegra.claves[0] != alegra.claves[1]
    assert "ya se envió" in _error(ReenvioVenta(db_session).reenviar, empresa.id, venta.id)


def test_si_el_numero_ya_estaba_usado_toma_otro(db_session, empresa, alegra, cafe):
    venta = _vender(db_session, empresa, 12000, (cafe, 1))
    alegra.falla = AlegraApiError(400, {"errors": [{"message": "Regla: 90, Documento procesado anteriormente"}]})
    _enviar(db_session, alegra, venta)
    ReenvioVenta(db_session).reenviar(empresa.id, venta.id)
    assert (venta.numero, venta.factura.numero_completo, venta.factura.consecutivo) == ("CJ2", "CJ2", 2)


def test_no_se_cambia_el_prefijo_con_facturas_por_salir(db_session, empresa, alegra, cafe):
    venta = _vender(db_session, empresa, 12000, (cafe, 1))
    servicio = ResolucionDianService(db_session, alegra)
    actual = servicio.obtener(empresa.id, venta.caja_id)
    nueva = GuardarResolucionDianRequest(
        numero_resolucion="3", prefijo="NV", rango_minimo=actual.rango_minimo, rango_maximo=actual.rango_maximo,
        fecha_inicio=actual.fecha_inicio, fecha_fin=actual.fecha_fin, technical_key="k",
    )
    assert "por enviar" in _error(servicio.guardar, empresa.id, nueva, venta.caja_id)
    _enviar(db_session, alegra, venta)
    assert servicio.guardar(empresa.id, nueva, venta.caja_id).prefijo == "NV"
    assert _vender(db_session, empresa, 12000, (cafe, 1)).numero == "NV2"


def test_la_espera_entre_intentos_crece_hasta_media_hora():
    assert [_espera(n).total_seconds() for n in (1, 2, 3, 50)] == [20, 40, 80, 1800]


# --- API ---------------------------------------------------------------------


def _cabeceras(db, empresa):
    usuario = _usuario(db, empresa)
    token = create_access_token(user_id=str(usuario.id), user_type="tenant", rol="tenant")
    return {"Authorization": f"Bearer {token}"}


def test_vender_por_la_api_y_no_ver_lo_de_otra_empresa(api_client, db_session, empresa, cafe):
    cabeceras = _cabeceras(db_session, empresa)
    assert api_client.get("/api/v1/tenant/caja", headers=cabeceras).json()["turno"]["base"] == 50000
    cuerpo = _pedido(12000, (cafe, 1)).model_dump(mode="json")
    r = api_client.post("/api/v1/tenant/caja/ventas", json=cuerpo, headers=cabeceras)
    assert r.status_code == 201, r.text
    assert (r.json()["numero"], r.json()["estado_dian"], r.json()["recibido"]) == ("CJ1", "pendiente", 12000)
    ruta = f"/api/v1/tenant/caja/ventas/{r.json()['id']}"
    assert api_client.get(ruta, headers=cabeceras).status_code == 200
    factura = api_client.get(f"/api/v1/tenant/facturas/{r.json()['factura_id']}", headers=cabeceras).json()
    assert factura["estado"] == "pendiente"
    assert api_client.get("/api/v1/tenant/clientes", headers=cabeceras).status_code == 200

    otra = _crear_empresa(db_session, "900000003")
    ajena = _cabeceras(db_session, otra)
    assert api_client.get(ruta, headers=ajena).status_code == 404
    assert api_client.post(f"{ruta}/reenviar", json={}, headers=ajena).status_code == 404
    cuerpo["id"] = str(uuid.uuid4())
    assert api_client.post("/api/v1/tenant/caja/ventas", json=cuerpo, headers=ajena).status_code == 404


def test_sin_punto_de_venta_no_hay_caja(api_client, db_session):
    empresa = _crear_empresa_base(db_session, punto_venta=False)
    assert api_client.get("/api/v1/tenant/caja", headers=_cabeceras(db_session, empresa)).status_code == 403
