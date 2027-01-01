import base64
import random
import threading
from datetime import date, timedelta
from decimal import Decimal
from io import BytesIO

import pytest
from fastapi import HTTPException
from openpyxl import load_workbook
from pydantic import ValidationError
from sqlalchemy import func, select

from src.application.compra_service import CompraService
from src.application.exportacion_service import ExportacionService
from src.application.inventario_service import InventarioService
from src.application.kardex_inventario import KardexInventario
from src.application.precios_compra import PreciosCompra
from src.core.alegra_client import AlegraApiError, AlegraTransientError
from src.core.factura_ubl_parser import FacturaUblInvalida, parsear_detalle_ubl
from src.core.security import create_access_token
from src.core.tiempo import hoy_colombia
from src.domain.compra import (
    AnularCompraRequest,
    AsignarProductosRequest,
    CompraManualRequest,
    CompraPorCufeRequest,
    PreciosAnterioresRequest,
    clave_producto,
    numero_clave,
)
from src.infrastructure.db.models import (
    Compra,
    ConsumoLote,
    Existencia,
    LoteInventario,
    MovimientoInventario,
    ProductoProveedor,
    Proveedor,
)
from tests.conftest import _TestSessionLocal
from tests.test_inventario import _ajustar, _crear_empresa, _iniciar, _producto, _usuario

NIT_PROVEEDOR = "800200300"
CUFE = "ab" * 48
HOY = hoy_colombia()


@pytest.fixture
def empresa(db_session):
    return _crear_empresa(db_session)


@pytest.fixture
def proveedor(db_session, empresa):
    return _proveedor(db_session, empresa)


def _proveedor(db, empresa, nit=NIT_PROVEEDOR, nombre="Distribuidora Andina"):
    proveedor = Proveedor(
        empresa_id=empresa.id, tipo_identificacion="31", numero_identificacion=nit, nombre=nombre,
        correo_electronico="p@example.com",
    )
    db.add(proveedor)
    db.commit()
    return proveedor


def _linea(producto, cantidad=10, costo=1000, **extra):
    return {"producto_id": producto.id, "cantidad": cantidad, "costo": costo} | extra


def _datos(proveedor, *lineas, **extra):
    return CompraManualRequest(**({"proveedor_id": proveedor.id, "fecha": HOY, "lineas": list(lineas)} | extra))


def _crear(db, empresa, proveedor, *lineas, **extra):
    return CompraService(db).crear(empresa.id, _datos(proveedor, *lineas, **extra), _usuario(db, empresa).id)


def _confirmar(db, empresa, compra):
    return CompraService(db).confirmar(empresa.id, compra.id, _usuario(db, empresa).id)


def _comprar(db, empresa, proveedor, *lineas, **extra):
    return _confirmar(db, empresa, _crear(db, empresa, proveedor, *lineas, **extra))


def _anular(db, empresa, compra, motivo="Me equivoqué"):
    return CompraService(db).anular(
        empresa.id, compra.id, AnularCompraRequest(motivo=motivo), _usuario(db, empresa).id
    )


def _existencia(db, producto):
    db.expire_all()
    return db.get(Existencia, producto.id)


def _cuadra(db, producto):
    """La regla de siempre: existencia = lo que queda en lotes menos lo vendido sin existencias."""
    db.expire_all()
    lotes = db.execute(
        select(func.coalesce(func.sum(LoteInventario.cantidad), 0)).where(LoteInventario.producto_id == producto.id)
    ).scalar_one()
    pendientes = db.execute(
        select(func.coalesce(func.sum(ConsumoLote.cantidad - ConsumoLote.devuelta), 0)).where(
            ConsumoLote.producto_id == producto.id, ConsumoLote.lote_id.is_(None)
        )
    ).scalar_one()
    movimientos = db.execute(
        select(func.sum(MovimientoInventario.cantidad)).where(MovimientoInventario.producto_id == producto.id)
    ).scalar_one()
    cantidad = db.get(Existencia, producto.id).cantidad
    assert cantidad == lotes - pendientes == movimientos
    assert lotes == 0 or pendientes == 0


# --- Compra manual -----------------------------------------------------------


def test_el_borrador_no_mueve_nada_y_al_confirmar_entra_por_unidades(db_session, empresa, proveedor):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 5, costo=900)
    compra = _crear(
        db_session, empresa, proveedor,
        _linea(producto, 12, 24000, unidades_por_empaque=24, tarifa_iva=19), numero="FE-10",
    )
    assert compra.estado == "borrador"
    assert (compra.subtotal, compra.iva, compra.total) == (288000, 54720, 342720)
    assert _existencia(db_session, producto).cantidad == 5

    compra = _confirmar(db_session, empresa, compra)
    linea = compra.lineas[0]
    assert (linea.unidades, linea.precio_unitario, linea.costo_unitario) == (288, 1000, 1000)
    existencia = _existencia(db_session, producto)
    assert (existencia.cantidad, existencia.ultimo_costo) == (293, 1000)
    lote = db_session.query(LoteInventario).order_by(LoteInventario.orden.desc()).first()
    assert (lote.cantidad, lote.costo_unitario) == (288, 1000)
    _cuadra(db_session, producto)


@pytest.mark.parametrize("regimen,con_iva,costo,esperado", [
    ("48", False, 1000, 1000), ("49", False, 1000, 1190), ("48", True, 1190, 1000), ("49", True, 1190, 1190),
    (None, False, 1000, 1000),
])
def test_el_iva_solo_es_costo_si_la_empresa_no_es_responsable(
    db_session, empresa, proveedor, regimen, con_iva, costo, esperado
):
    empresa.regimen_fiscal = regimen
    db_session.commit()
    producto = _producto(db_session, empresa)
    compra = _comprar(
        db_session, empresa, proveedor, _linea(producto, 10, costo, tarifa_iva=19), costos_con_iva=con_iva
    )
    assert (compra.subtotal, compra.iva, compra.total) == (10000, 1900, 11900)
    assert compra.lineas[0].precio_unitario == 1000
    assert compra.lineas[0].costo_unitario == esperado
    assert _existencia(db_session, producto).ultimo_costo == esperado


def test_un_producto_sin_existencias_empieza_a_contarse_con_la_compra(db_session, empresa, proveedor):
    producto = _producto(db_session, empresa)
    compra = _comprar(db_session, empresa, proveedor, _linea(producto, 10, 1500))
    assert _existencia(db_session, producto).cantidad == 10
    assert compra.lineas[0].producto.maneja_existencias
    # La entrada no puede quedar antes del inicio del conteo: se anula completa.
    _anular(db_session, empresa, compra)
    assert _existencia(db_session, producto).cantidad == 0
    _cuadra(db_session, producto)


def test_un_servicio_comprado_no_lleva_existencias(db_session, empresa, proveedor):
    servicio = _producto(db_session, empresa, tipo="servicio")
    assert _comprar(db_session, empresa, proveedor, _linea(servicio)).estado == "confirmada"
    assert db_session.query(Existencia).count() == 0


def test_el_mismo_producto_en_dos_lineas_entra_en_dos_lotes(db_session, empresa, proveedor):
    producto = _producto(db_session, empresa)
    compra = _comprar(db_session, empresa, proveedor, _linea(producto, 10, 1000), _linea(producto, 2, 0))
    assert compra.lineas[1].costo_unitario == 0
    assert [lo.costo_unitario for lo in db_session.query(LoteInventario).order_by(LoteInventario.orden)] == [1000, 0]
    assert _existencia(db_session, producto).cantidad == 12


def test_la_compra_corrige_el_costo_de_lo_vendido_sin_existencias(db_session, empresa, proveedor):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 0, costo=500)
    kardex = KardexInventario(db_session)
    existencia = kardex.bloquear(empresa.id, [producto.id])[producto.id]
    venta = kardex.salida(existencia, Decimal(4), permite_negativo=True, tipo="venta")
    db_session.commit()
    compra = _comprar(db_session, empresa, proveedor, _linea(producto, 10, 800))
    db_session.refresh(venta)
    assert venta.costo_total == 3200
    _cuadra(db_session, producto)
    # Al anularla, lo vendido vuelve a quedar pendiente.
    _anular(db_session, empresa, compra)
    assert _existencia(db_session, producto).cantidad == -4
    _cuadra(db_session, producto)


def test_editar_y_eliminar_solo_en_borrador(db_session, empresa, proveedor):
    producto, otro = _producto(db_session, empresa), _producto(db_session, empresa, "P2")
    servicio = CompraService(db_session)
    compra = _crear(db_session, empresa, proveedor, _linea(producto), numero="A1")
    editada = servicio.actualizar(empresa.id, compra.id, _datos(proveedor, _linea(otro, 3, 200), numero="A1"))
    assert [(li.producto.codigo, li.cantidad) for li in editada.lineas] == [("P2", 3)]
    confirmada = _confirmar(db_session, empresa, editada)
    for intento in (
        lambda: servicio.actualizar(empresa.id, compra.id, _datos(proveedor, _linea(otro))),
        lambda: servicio.eliminar(empresa.id, compra.id),
        lambda: _confirmar(db_session, empresa, confirmada),
    ):
        with pytest.raises(HTTPException) as exc:
            intento()
        assert exc.value.status_code == 409
    assert _existencia(db_session, otro).cantidad == 3

    borrador = _crear(db_session, empresa, proveedor, _linea(producto))
    servicio.eliminar(empresa.id, borrador.id)
    assert db_session.get(Compra, borrador.id) is None


def test_no_se_repite_la_factura_de_un_proveedor(db_session, empresa, proveedor):
    producto = _producto(db_session, empresa)
    compra = _comprar(db_session, empresa, proveedor, _linea(producto), numero="FE-123")
    for numero in ("FE123", "fe 123"):
        with pytest.raises(HTTPException) as exc:
            _crear(db_session, empresa, proveedor, _linea(producto), numero=numero)
        assert exc.value.status_code == 409
    _crear(db_session, empresa, _proveedor(db_session, empresa, "1", "Otro"), _linea(producto), numero="FE123")
    _crear(db_session, empresa, proveedor, _linea(producto))
    _crear(db_session, empresa, proveedor, _linea(producto))
    _anular(db_session, empresa, compra)
    assert _crear(db_session, empresa, proveedor, _linea(producto), numero="FE123").estado == "borrador"


def test_validaciones_de_la_compra(db_session, empresa, proveedor):
    producto = _producto(db_session, empresa)
    with pytest.raises(HTTPException) as exc:
        _crear(db_session, empresa, proveedor, _linea(producto), fecha=HOY + timedelta(days=1))
    assert exc.value.status_code == 422
    for malo in ({"cantidad": 0}, {"costo": -1}, {"tarifa_iva": 101}, {"unidades_por_empaque": 0},
                 {"cantidad": 0.001, "unidades_por_empaque": 0.001}):
        with pytest.raises(ValidationError):
            _datos(proveedor, _linea(producto) | malo)
    with pytest.raises(ValidationError):
        _datos(proveedor)


def test_otra_empresa_no_ve_ni_usa_nada(db_session, empresa, proveedor):
    producto = _producto(db_session, empresa)
    compra = _crear(db_session, empresa, proveedor, _linea(producto))
    otra = _crear_empresa(db_session, "800999888")
    servicio = CompraService(db_session)
    for intento in (
        lambda: servicio.detalle(otra.id, compra.id),
        lambda: _confirmar(db_session, otra, compra),
        lambda: servicio.eliminar(otra.id, compra.id),
        lambda: PreciosCompra(db_session).de_producto(otra.id, producto.id),
        lambda: _crear(db_session, otra, proveedor, _linea(producto)),
        lambda: _crear(db_session, otra, _proveedor(db_session, otra), _linea(producto)),
    ):
        with pytest.raises(HTTPException) as exc:
            intento()
        assert exc.value.status_code == 404
    assert servicio.listar(otra.id).total == 0


# --- Anular ------------------------------------------------------------------


def test_anular_devuelve_lo_vendido_a_los_otros_lotes(db_session, empresa, proveedor):
    producto = _producto(db_session, empresa)
    primera = _comprar(db_session, empresa, proveedor, _linea(producto, 10, 1000))
    _comprar(db_session, empresa, proveedor, _linea(producto, 10, 1500))
    _ajustar(db_session, empresa, producto, "dano", 4)
    anulada = _anular(db_session, empresa, primera)
    assert (anulada.estado, anulada.motivo_anulacion) == ("anulada", "Me equivoqué")
    existencia = _existencia(db_session, producto)
    assert (existencia.cantidad, existencia.ultimo_costo) == (6, 1500)
    averia = db_session.query(MovimientoInventario).filter_by(tipo="ajuste").one()
    assert averia.costo_total == 6000
    _cuadra(db_session, producto)
    with pytest.raises(HTTPException) as exc:
        _anular(db_session, empresa, primera)
    assert exc.value.status_code == 409


def test_anular_no_toca_un_producto_que_se_volvio_a_contar(db_session, empresa, proveedor):
    producto = _producto(db_session, empresa)
    compra = _comprar(db_session, empresa, proveedor, _linea(producto, 10, 1000))
    InventarioService(db_session).dejar_de_controlar(empresa.id, producto.id)
    _iniciar(db_session, empresa, producto, 7)
    _anular(db_session, empresa, compra)
    assert _existencia(db_session, producto).cantidad == 7
    _cuadra(db_session, producto)


def test_al_azar_las_cuentas_siempre_cuadran(db_session, empresa, proveedor):
    azar = random.Random(7)
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 5)
    kardex, compras, ventas = KardexInventario(db_session), [], []
    for _ in range(80):
        paso = azar.choice(["comprar", "comprar", "vender", "vender", "anular", "devolver"])
        if paso == "comprar":
            lineas = [_linea(producto, azar.randint(1, 9), azar.randint(1, 99)) for _ in range(azar.randint(1, 2))]
            compras.append(_comprar(db_session, empresa, proveedor, *lineas))
        elif paso == "anular" and compras:
            _anular(db_session, empresa, compras.pop(azar.randrange(len(compras))))
        else:
            existencia = kardex.bloquear(empresa.id, [producto.id])[producto.id]
            if paso == "vender":
                n = Decimal(azar.randint(1, 12))
                ventas.append([kardex.salida(existencia, n, permite_negativo=True, tipo="venta"), n])
            elif paso == "devolver" and ventas:
                venta = azar.choice(ventas)
                if venta[1] > 0:
                    parte = Decimal(azar.randint(1, int(venta[1])))
                    kardex.devolver(existencia, venta[0], parte, tipo="devolucion")
                    venta[1] -= parte
            db_session.commit()
        _cuadra(db_session, producto)
    for movimiento, _ in ventas:
        esperado = sum(c.cantidad * c.costo_unitario for c in movimiento.consumos)
        assert movimiento.costo_total == round(esperado, 2)


def test_dos_confirmaciones_a_la_vez_entran_una_sola_vez(db_session, empresa, proveedor):
    producto = _producto(db_session, empresa)
    compra = _crear(db_session, empresa, proveedor, _linea(producto, 10))
    usuario_id, resultados, barrera = _usuario(db_session, empresa).id, [], threading.Barrier(2)
    empresa_id = empresa.id
    db_session.commit()

    def confirmar():
        with _TestSessionLocal() as db:
            barrera.wait()
            try:
                CompraService(db).confirmar(empresa_id, compra.id, usuario_id)
                resultados.append(200)
            except HTTPException as exc:
                resultados.append(exc.status_code)

    hilos = [threading.Thread(target=confirmar) for _ in range(2)]
    [h.start() for h in hilos]
    [h.join(20) for h in hilos]
    assert sorted(resultados) == [200, 409]
    assert _existencia(db_session, producto).cantidad == 10


# --- Precios -----------------------------------------------------------------


def test_compara_con_la_ultima_compra_sin_iva(db_session, empresa, proveedor):
    producto = _producto(db_session, empresa)
    otro = _proveedor(db_session, empresa, "1", "El Surtidor")
    primera = _comprar(
        db_session, empresa, proveedor, _linea(producto, 1, 24000, unidades_por_empaque=24),
        fecha=HOY - timedelta(days=5),
    )
    assert primera.lineas[0].comparacion is None
    borrador = _crear(db_session, empresa, otro, _linea(producto, 10, 1309, tarifa_iva=19), costos_con_iva=True)
    comparacion = borrador.lineas[0].comparacion
    assert (comparacion.precio, comparacion.proveedor, comparacion.variacion) == (1000, "Distribuidora Andina", 10)
    assert comparacion.compra_id == primera.id
    confirmada = _confirmar(db_session, empresa, borrador)
    # Lo que se informo entonces no cambia aunque se anule la anterior.
    _anular(db_session, empresa, primera)
    guardada = CompraService(db_session).detalle(empresa.id, confirmada.id)
    assert guardada.lineas[0].comparacion == comparacion
    bajo = _crear(db_session, empresa, proveedor, _linea(producto, 10, 990))
    assert bajo.lineas[0].comparacion.variacion == -10


def test_una_compra_atrasada_se_compara_con_las_de_antes(db_session, empresa, proveedor):
    producto = _producto(db_session, empresa)
    for dias, costo in ((10, 1000), (1, 2000)):
        _comprar(db_session, empresa, proveedor, _linea(producto, 1, costo), fecha=HOY - timedelta(days=dias))
    atrasada = _crear(db_session, empresa, proveedor, _linea(producto, 1, 1100), fecha=HOY - timedelta(days=5))
    assert atrasada.lineas[0].comparacion.precio == 1000


def test_sin_compras_compara_con_el_costo_escrito_en_inventario(db_session, empresa, proveedor):
    empresa.regimen_fiscal = "49"
    db_session.commit()
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 5, costo=1190)
    compra = _crear(db_session, empresa, proveedor, _linea(producto, 1, 1000, tarifa_iva=19))
    comparacion = compra.lineas[0].comparacion
    assert (comparacion.origen, comparacion.precio, comparacion.variacion) == ("inventario", 1190, 0)
    datos = PreciosAnterioresRequest(fecha=HOY, producto_ids=[producto.id])
    assert CompraService(db_session).precios_anteriores(empresa.id, datos)[0].precio == 1190


def test_historial_por_proveedor(db_session, empresa, proveedor):
    producto = _producto(db_session, empresa)
    otro = _proveedor(db_session, empresa, "1", "El Surtidor")
    for dias, quien, costo in ((9, proveedor, 1000), (6, otro, 950), (3, proveedor, 1200)):
        _comprar(db_session, empresa, quien, _linea(producto, 2, costo), fecha=HOY - timedelta(days=dias))
    _anular(db_session, empresa, _comprar(db_session, empresa, otro, _linea(producto, 2, 1)))
    precios = PreciosCompra(db_session).de_producto(empresa.id, producto.id)
    assert [c.precio_unitario for c in precios.compras] == [1200, 950, 1000]
    assert [(p.proveedor_nombre, p.compras, p.ultimo_precio, p.menor_precio) for p in precios.proveedores] == [
        ("Distribuidora Andina", 2, 1200, 1000), ("El Surtidor", 1, 950, 950),
    ]


# --- Por CUFE ----------------------------------------------------------------


def _xml_linea(descripcion="Arroz x 24", codigo="ARZ", cantidad="2", subtotal="48000.00", barras=None, iva="9120.00",
               otros=""):
    estandar = (
        f'<cac:StandardItemIdentification><cbc:ID schemeID="010">{barras}</cbc:ID></cac:StandardItemIdentification>'
        if barras else '<cac:StandardItemIdentification><cbc:ID schemeID="999">X</cbc:ID></cac:StandardItemIdentification>'
    )
    return f"""<cac:InvoiceLine><cbc:ID>1</cbc:ID>
      <cbc:InvoicedQuantity unitCode="BX">{cantidad}</cbc:InvoicedQuantity>
      <cbc:LineExtensionAmount currencyID="COP">{subtotal}</cbc:LineExtensionAmount>
      <cac:AllowanceCharge><cbc:ChargeIndicator>false</cbc:ChargeIndicator><cbc:Amount>777</cbc:Amount></cac:AllowanceCharge>
      <cac:TaxTotal><cbc:TaxAmount>{iva}</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxAmount>{iva}</cbc:TaxAmount>
        <cac:TaxCategory><cbc:Percent>19.00</cbc:Percent><cac:TaxScheme><cbc:ID>01</cbc:ID></cac:TaxScheme></cac:TaxCategory>
      </cac:TaxSubtotal></cac:TaxTotal>{otros}
      <cac:Item><cbc:Description>{descripcion}</cbc:Description>
        <cac:SellersItemIdentification><cbc:ID>{codigo}</cbc:ID></cac:SellersItemIdentification>{estandar}</cac:Item>
      <cac:Price><cbc:PriceAmount>1</cbc:PriceAmount></cac:Price></cac:InvoiceLine>"""


def _xml(*lineas, numero="FEV123", comprador="900618467", ajustes="", total="57120.00", moneda="COP"):
    return f"""<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:ID>{numero}</cbc:ID><cbc:IssueDate>2026-12-01</cbc:IssueDate><cbc:DocumentCurrencyCode>{moneda}</cbc:DocumentCurrencyCode>
  <cac:AccountingSupplierParty><cac:Party><cac:PartyTaxScheme><cbc:RegistrationName>Andina SAS</cbc:RegistrationName>
    <cbc:CompanyID>{NIT_PROVEEDOR}</cbc:CompanyID></cac:PartyTaxScheme></cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party><cac:PartyTaxScheme><cbc:CompanyID>{comprador}</cbc:CompanyID>
    </cac:PartyTaxScheme></cac:Party></cac:AccountingCustomerParty>
  <cac:PaymentMeans><cbc:ID>1</cbc:ID></cac:PaymentMeans>{ajustes}
  <cac:LegalMonetaryTotal><cbc:PayableAmount>{total}</cbc:PayableAmount></cac:LegalMonetaryTotal>
  {"".join(lineas or [_xml_linea()])}</Invoice>"""


class _Dian:
    def __init__(self, xml=None, estado="AUTHORIZED", error=None):
        self.xml, self.estado, self.error, self.consultas = xml or _xml(), estado, error, 0

    def get_document_by_track_id(self, cufe):
        self.consultas += 1
        if self.error:
            raise self.error
        return {"dianStatus": self.estado, "xmlDocument": {"content": base64.b64encode(self.xml.encode()).decode()}}


def _por_cufe(db, empresa, dian=None, cufe=CUFE):
    return CompraService(db, dian or _Dian()).crear_por_cufe(
        empresa.id, CompraPorCufeRequest(cufe=cufe), _usuario(db, empresa).id
    )


def _asignar(db, empresa, compra, *lineas):
    datos = AsignarProductosRequest(lineas=[{"id": li.id} | d for li, d in zip(compra.lineas, lineas)])
    return CompraService(db).asignar(empresa.id, compra.id, datos)


def test_lee_las_lineas_del_xml():
    otros = """<cac:TaxTotal><cac:TaxSubtotal><cbc:TaxAmount>100</cbc:TaxAmount><cac:TaxCategory>
      <cac:TaxScheme><cbc:ID>04</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal>"""
    ajustes = """<cac:AllowanceCharge><cbc:ChargeIndicator>false</cbc:ChargeIndicator><cbc:Amount>50</cbc:Amount></cac:AllowanceCharge>
      <cac:AllowanceCharge><cbc:ChargeIndicator>true</cbc:ChargeIndicator><cbc:Amount>20</cbc:Amount></cac:AllowanceCharge>"""
    detalle = parsear_detalle_ubl(_xml(_xml_linea(barras="7701", otros=otros), ajustes=ajustes))
    # El descuento de la linea ya viene restado: no es de toda la factura.
    assert (detalle.descuento, detalle.cargos, detalle.moneda) == (50, 20, "COP")
    linea = detalle.lineas[0]
    assert (linea.descripcion, linea.codigo, linea.codigo_barras) == ("Arroz x 24", "ARZ", "7701")
    assert (linea.cantidad, linea.subtotal) == (2, 48000)
    assert (linea.tarifa_iva, linea.iva, linea.otros_impuestos) == (19, 9120, 100)
    assert parsear_detalle_ubl(_xml()).lineas[0].codigo_barras is None
    for malo in ("NaN", "-3", "abc"):
        with pytest.raises(FacturaUblInvalida):
            parsear_detalle_ubl(_xml(_xml_linea(subtotal=malo)))


def test_por_cufe_se_elige_el_producto_una_vez_y_se_recuerda(db_session, empresa, proveedor):
    producto = _producto(db_session, empresa)
    flete = _xml_linea("Flete", "FLT", "1", "5000", iva="0")
    compra = _por_cufe(db_session, empresa, _Dian(_xml(_xml_linea(), flete, total="62120")))
    # De contado tambien se registra: la regla del credito es de los eventos.
    assert (compra.estado, compra.numero, compra.proveedor_id) == ("borrador", "FEV123", proveedor.id)
    assert (compra.total, compra.total_documento) == (62120, 62120)
    with pytest.raises(HTTPException) as exc:
        _confirmar(db_session, empresa, compra)
    assert "Arroz x 24" in exc.value.detail

    compra = _asignar(
        db_session, empresa, compra, {"producto_id": producto.id, "unidades_por_empaque": 24}, {"sin_inventario": True}
    )
    confirmada = _confirmar(db_session, empresa, compra)
    assert confirmada.lineas[0].costo_unitario == 1000
    assert _existencia(db_session, producto).cantidad == 48

    siguiente = _por_cufe(
        db_session, empresa, _Dian(_xml(_xml_linea("ARROZ  X 24", subtotal="52800"), flete, numero="FEV124")), "cd" * 48
    )
    linea = siguiente.lineas[0]
    assert (linea.producto.id, linea.unidades_por_empaque) == (producto.id, 24)
    assert linea.comparacion.variacion == 10
    assert siguiente.lineas[1].sin_inventario
    _confirmar(db_session, empresa, siguiente)
    assert db_session.query(ProductoProveedor).count() == 2


def test_propone_por_codigo_de_barras_y_olvida_productos_eliminados(db_session, empresa):
    producto = _producto(db_session, empresa, codigo_barras="7701234567897")
    xml = _xml(_xml_linea(barras="7701234567897"))
    compra = _por_cufe(db_session, empresa, _Dian(xml))
    assert compra.proveedor_id is None
    assert compra.lineas[0].producto.id == producto.id
    _confirmar(db_session, empresa, compra)
    producto.eliminado = func.now()
    db_session.commit()
    otra = _por_cufe(db_session, empresa, _Dian(_xml(_xml_linea(barras="7701234567897"), numero="F2")), "cd" * 48)
    assert otra.lineas[0].producto is None


def test_los_descuentos_y_cargos_generales_se_reparten(db_session, empresa):
    a, b = _producto(db_session, empresa, "A"), _producto(db_session, empresa, "B")
    ajustes = "<cac:AllowanceCharge><cbc:ChargeIndicator>false</cbc:ChargeIndicator><cbc:Amount>1000</cbc:Amount></cac:AllowanceCharge>"
    xml = _xml(
        _xml_linea("A", "A", "1", "7500", iva="0"), _xml_linea("B", "B", "1", "2500", iva="0"),
        ajustes=ajustes, total="9000",
    )
    compra = _por_cufe(db_session, empresa, _Dian(xml))
    compra = _confirmar(
        db_session, empresa, _asignar(db_session, empresa, compra, {"producto_id": a.id}, {"producto_id": b.id})
    )
    assert compra.total == 9000
    assert [li.costo_unitario for li in compra.lineas] == [6750, 2250]


def test_una_factura_por_cufe_no_se_registra_dos_veces(db_session, empresa, proveedor):
    producto, dian = _producto(db_session, empresa), _Dian()
    _crear(db_session, empresa, proveedor, _linea(producto), numero="FEV-123")
    with pytest.raises(HTTPException) as exc:
        _por_cufe(db_session, empresa, dian)
    assert exc.value.status_code == 409
    db_session.query(Compra).delete()
    db_session.commit()
    _por_cufe(db_session, empresa, dian)
    consultas = dian.consultas
    with pytest.raises(HTTPException) as exc:
        _por_cufe(db_session, empresa, dian, CUFE.upper())
    assert exc.value.status_code == 409
    assert dian.consultas == consultas


@pytest.mark.parametrize("dian,codigo", [
    (_Dian(_xml(comprador="111")), 409), (_Dian(_xml(moneda="USD")), 422), (_Dian(estado="REJECTED"), 422),
    (_Dian(_xml(_xml_linea(cantidad="0"))), 422), (_Dian("<Invoice/>"), 422),
    (_Dian(_xml(_xml_linea(cantidad="0.0001"))), 422), (_Dian(_xml(_xml_linea(subtotal="9" * 16))), 422),
    (_Dian(error=AlegraApiError(404, {})), 404), (_Dian(error=AlegraTransientError("x")), 502),
])
def test_facturas_que_no_se_pueden_registrar(db_session, empresa, dian, codigo):
    with pytest.raises(HTTPException) as exc:
        _por_cufe(db_session, empresa, dian)
    assert exc.value.status_code == codigo
    db_session.rollback()
    assert db_session.query(Compra).count() == 0


def test_lo_leido_de_la_dian_no_se_edita_a_mano(db_session, empresa, proveedor):
    producto = _producto(db_session, empresa)
    electronica = _por_cufe(db_session, empresa)
    manual = _crear(db_session, empresa, proveedor, _linea(producto))
    servicio = CompraService(db_session)
    with pytest.raises(HTTPException) as exc:
        servicio.actualizar(empresa.id, electronica.id, _datos(proveedor, _linea(producto)))
    assert exc.value.status_code == 409
    with pytest.raises(HTTPException) as exc:
        _asignar(db_session, empresa, manual, {"producto_id": producto.id})
    assert exc.value.status_code == 409
    with pytest.raises(HTTPException) as exc:
        servicio.asignar(
            empresa.id, electronica.id, AsignarProductosRequest(lineas=[{"id": manual.lineas[0].id}])
        )
    assert exc.value.status_code == 422


def test_claves():
    assert numero_clave(" fe-0 12 ") == "FE012"
    assert numero_clave("--") is None
    assert clave_producto("A", "Café  Molido") == clave_producto("a", "cafe molido")
    assert clave_producto("A", "x") != clave_producto("A", "y")


# --- API, exportacion y plan -------------------------------------------------


def _auth(db, empresa):
    usuario = _usuario(db, empresa)
    token = create_access_token(user_id=str(usuario.id), user_type="tenant", rol="tenant")
    return {"Authorization": f"Bearer {token}"}


def test_por_la_api(api_client, db_session, empresa, proveedor):
    producto, auth = _producto(db_session, empresa), _auth(db_session, empresa)
    cuerpo = {
        "proveedor_id": str(proveedor.id), "numero": "FE-1", "fecha": str(HOY),
        "lineas": [{"producto_id": str(producto.id), "cantidad": 3, "costo": 1000}],
    }
    url = "/api/v1/tenant/compras"
    creada = api_client.post(url, json=cuerpo, headers=auth)
    assert creada.status_code == 201, creada.text
    una = f"{url}/{creada.json()['id']}"
    assert api_client.put(una, json=cuerpo, headers=auth).status_code == 200
    assert api_client.post(f"{una}/confirmar", headers=auth).json()["estado"] == "confirmada"
    assert api_client.get(url, params={"search": "fe1", "estado": "confirmada"}, headers=auth).json()["total"] == 1
    assert api_client.get(url, params={"estado": "borrador"}, headers=auth).json()["total"] == 0
    precios = {"fecha": str(HOY), "producto_ids": [str(producto.id)]}
    assert api_client.post(f"{url}/precios-anteriores", json=precios, headers=auth).json()[0]["precio"] == 1000
    assert len(api_client.get(f"{url}/precios/{producto.id}", headers=auth).json()["compras"]) == 1
    movimientos = api_client.get(f"/api/v1/tenant/inventario/{producto.id}/movimientos", headers=auth).json()["items"]
    assert (movimientos[0]["descripcion"], movimientos[0]["documento"]) == ("Compra", "FE-1")
    assert movimientos[0]["compra_id"] == creada.json()["id"]
    assert api_client.post(f"{una}/anular", json={"motivo": " "}, headers=auth).status_code == 422
    assert api_client.post(f"{una}/anular", json={"motivo": "Error"}, headers=auth).json()["estado"] == "anulada"
    assert api_client.delete(una, headers=auth).status_code == 409
    assert api_client.get(url).status_code == 401


def test_sin_el_paquete_no_entra_y_vencido_solo_consulta(api_client, db_session):
    sin = _crear_empresa(db_session, "800111222", punto_venta=False)
    assert api_client.get("/api/v1/tenant/compras", headers=_auth(db_session, sin)).status_code == 403
    vencida = _crear_empresa(db_session, "800111333", vence=date(2026, 6, 1))
    assert api_client.get("/api/v1/tenant/compras", headers=_auth(db_session, vencida)).status_code == 200
    producto, proveedor = _producto(db_session, vencida), _proveedor(db_session, vencida)
    for intento in (
        lambda: _crear(db_session, vencida, proveedor, _linea(producto)), lambda: _por_cufe(db_session, vencida)
    ):
        with pytest.raises(HTTPException) as exc:
            intento()
        assert exc.value.status_code in (402, 403, 409)


def test_exporta_las_compras(db_session, empresa, proveedor):
    _comprar(db_session, empresa, proveedor, _linea(_producto(db_session, empresa), 2, 500), numero="FE-1")
    libro = load_workbook(BytesIO(ExportacionService(db_session).libro_excel(empresa.id)))
    fila = [c.value for c in libro["Compras"][2]]
    assert fila[1:5] == ["FE-1", "Confirmada", "Distribuidora Andina", NIT_PROVEEDOR]
    assert [c.value for c in libro["Movimientos de inventario"][2]][3:5] == ["Compra", "FE-1"]
