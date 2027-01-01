import base64
import random
import threading
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from io import BytesIO

import pytest
from fastapi import HTTPException
from openpyxl import Workbook, load_workbook
from sqlalchemy import func, select

from src.application.exportacion_service import ExportacionService
from src.application.factura_service import FacturaService
from src.application.importacion_inventario_service import ImportacionInventarioService
from src.application.inventario_documentos import InventarioDocumentos
from src.application.inventario_service import InventarioService
from src.application.kardex_inventario import KardexInventario
from src.application.nota_credito_service import NotaCreditoService
from src.application.producto_service import ProductoService
from src.application.reconciliacion_documentos import reconciliar_documentos_enviados
from src.core.security import create_access_token
from src.domain.factura import CrearFacturaRequest, LineaFacturaRequest
from src.domain.importacion_inventario import leer_numero
from src.domain.importacion_terceros import ArchivoTercerosRequest
from src.domain.inventario import (
    AjusteInventarioRequest,
    ConfiguracionInventario,
    ConsultaFaltantesRequest,
    IniciarExistenciaRequest,
)
from src.domain.nota_credito import CrearNotaCreditoRequest, LineaNotaCreditoRequest
from src.domain.producto import ActualizarProductoRequest
from src.infrastructure.db.models import (
    Cliente,
    ConsumoLote,
    Empresa,
    Existencia,
    Factura,
    LoteInventario,
    MovimientoInventario,
    Producto,
    ResolucionDian,
    Suscripcion,
    UsuarioEmpresa,
)
from tests.conftest import HabilitadaEnDianMixin, _TestSessionLocal


class _Alegra(HabilitadaEnDianMixin):
    """Acepta todo, salvo que se pida otro estado legal."""

    def __init__(self):
        self.estado = "ACCEPTED"
        self.emitidos = 0

    def _emitir(self, clave):
        self.emitidos += 1
        return {clave: {"id": f"{clave}-{self.emitidos}", "fullNumber": f"D{self.emitidos}", "legalStatus": self.estado}}

    def create_invoice(self, payload):
        return self._emitir("invoice")

    def create_credit_note(self, payload):
        return self._emitir("creditNote")

    def get_invoice(self, id_):
        return {"invoice": {"id": id_, "legalStatus": self.estado}}

    def fetch_raw(self, url):
        raise RuntimeError("sin red en las pruebas")


def _crear_empresa(db, nit="900618467", *, punto_venta=True, vence=date(2099, 12, 31)):
    empresa = Empresa(
        razon_social="Tienda SAS", numero_identificacion=nit, digito_verificacion="4",
        correo_electronico=f"{nit}@example.com", estado="activo", id_alegra="alegra-1",
    )
    db.add(empresa)
    db.flush()
    db.add(UsuarioEmpresa(empresa_id=empresa.id, nombre="Dueño", email=f"{nit}@example.com", password_hash="x", estado="activo"))
    db.add(
        ResolucionDian(
            empresa_id=empresa.id, numero_resolucion="1", prefijo="SETP", rango_minimo=1, rango_maximo=9000,
            fecha_inicio=date(2026, 1, 1), fecha_fin=date(2099, 12, 31), technical_key="k", consecutivo_actual=1,
        )
    )
    planes = [("documentos", date(2099, 12, 31))] + ([("punto_venta", vence)] if punto_venta else [])
    for producto, fin in planes:
        db.add(
            Suscripcion(
                empresa_id=empresa.id, producto=producto, max_documentos=9000,
                fecha_inicio=date(2026, 1, 1), fecha_fin=fin, estado="activa",
            )
        )
    db.add(
        Cliente(
            empresa_id=empresa.id, tipo_identificacion="13", numero_identificacion="1", nombre="Cliente",
            correo_electronico="c@example.com",
        )
    )
    db.commit()
    return empresa


def _usuario(db, empresa):
    return db.query(UsuarioEmpresa).filter_by(empresa_id=empresa.id).one()


def _producto(db, empresa, codigo="P1", **extra):
    datos = {"nombre": f"Producto {codigo}", "precio": 5000, "unidad_medida": "94", "tipo": "bien"} | extra
    producto = Producto(empresa_id=empresa.id, codigo=codigo, **datos)
    db.add(producto)
    db.commit()
    return producto


@pytest.fixture
def empresa(db_session):
    return _crear_empresa(db_session)


@pytest.fixture
def alegra():
    return _Alegra()


def _iniciar(db, empresa, producto, cantidad, costo=1000, minima=None):
    datos = IniciarExistenciaRequest(cantidad=cantidad, costo_unitario=costo, minima=minima)
    return InventarioService(db).iniciar(empresa.id, producto.id, datos, _usuario(db, empresa).id)


def _ajustar(db, empresa, producto, motivo, cantidad, costo=None):
    datos = AjusteInventarioRequest(motivo=motivo, cantidad=cantidad, costo_unitario=costo)
    return InventarioService(db).ajustar(empresa.id, producto.id, datos, _usuario(db, empresa).id)


def _borrador(db, empresa, *lineas):
    cliente = db.query(Cliente).filter_by(empresa_id=empresa.id).one()
    return FacturaService(db).crear_borrador(
        empresa.id,
        CrearFacturaRequest(
            cliente_id=cliente.id, fecha=date.today(),
            lineas=[LineaFacturaRequest(producto_id=p.id, cantidad=c) for p, c in lineas],
        ),
    )


def _facturar(db, alegra, empresa, *lineas):
    return FacturaService(db, alegra).enviar(empresa.id, _borrador(db, empresa, *lineas).id, "1", "10")


def _nota(db, alegra, empresa, factura, cantidad, motivo="1"):
    servicio = NotaCreditoService(db, alegra)
    lineas = [LineaNotaCreditoRequest(factura_linea_id=factura.lineas[0].id, cantidad=cantidad)]
    nota = servicio.crear_borrador(empresa.id, factura.id, CrearNotaCreditoRequest(motivo_codigo=motivo, lineas=lineas))
    return servicio.enviar(empresa.id, nota.id)


def _hay(db, producto):
    db.expire_all()
    return float(db.get(Existencia, producto.id).cantidad)


def _ultimo(db, empresa, producto, tipo=None):
    movimientos = InventarioService(db).movimientos(empresa.id, producto.id).items
    return next(m for m in movimientos if tipo is None or m.tipo == tipo)


def _verificar_cuadre(db, producto):
    """Las tres cuentas que siempre deben dar igual."""
    db.expire_all()
    existencia = db.get(Existencia, producto.id)
    en_lotes, valor = db.execute(
        select(
            func.coalesce(func.sum(LoteInventario.cantidad), 0),
            func.coalesce(func.sum(LoteInventario.cantidad * LoteInventario.costo_unitario), 0),
        ).where(LoteInventario.producto_id == producto.id)
    ).one()
    pendientes = db.execute(
        select(func.coalesce(func.sum(ConsumoLote.cantidad - ConsumoLote.devuelta), 0)).where(
            ConsumoLote.producto_id == producto.id, ConsumoLote.lote_id.is_(None)
        )
    ).scalar_one()
    movido = db.execute(
        select(func.coalesce(func.sum(MovimientoInventario.cantidad), 0)).where(
            MovimientoInventario.producto_id == producto.id
        )
    ).scalar_one()
    assert existencia.cantidad == en_lotes - pendientes == movido
    assert en_lotes == 0 or pendientes == 0
    # Cada lote: lo que entro = lo que queda + lo que salio y no volvio.
    salidas = dict(
        db.execute(
            select(ConsumoLote.lote_id, func.sum(ConsumoLote.cantidad - ConsumoLote.devuelta))
            .where(ConsumoLote.producto_id == producto.id, ConsumoLote.lote_id.is_not(None))
            .group_by(ConsumoLote.lote_id)
        ).all()
    )
    for lote in db.execute(select(LoteInventario).where(LoteInventario.producto_id == producto.id)).scalars():
        assert lote.cantidad_inicial == lote.cantidad + salidas.get(lote.id, 0)
    return valor


# --- Costo real ------------------------------------------------------------------


def test_sale_primero_lo_mas_antiguo_con_su_costo(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 10, 1000)
    _ajustar(db_session, empresa, producto, "entrada", 10, 1200)

    _facturar(db_session, alegra, empresa, (producto, 12))

    venta = _ultimo(db_session, empresa, producto, "venta")
    assert venta.costo_total == 12400
    assert [(c.cantidad, c.costo_unitario) for c in venta.costos] == [(10, 1000), (2, 1200)]
    detalle = InventarioService(db_session).detalle(empresa.id, producto.id)
    assert (detalle.cantidad, detalle.valor, detalle.ultimo_costo) == (8, 9600, 1200)
    _verificar_cuadre(db_session, producto)


def test_la_devolucion_vuelve_al_mismo_costo(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 10, 1000)
    _ajustar(db_session, empresa, producto, "entrada", 10, 1200)
    factura = _facturar(db_session, alegra, empresa, (producto, 12))

    _nota(db_session, alegra, empresa, factura, 3)

    # Vuelven las ultimas que salieron: 2 de 1.200 y 1 de 1.000.
    assert _ultimo(db_session, empresa, producto).costo_total == 3400
    assert _hay(db_session, producto) == 11
    assert _verificar_cuadre(db_session, producto) == 13000


def test_vender_sin_existencias_corrige_el_costo_cuando_llega_la_mercancia(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 2, 1000)
    _facturar(db_session, alegra, empresa, (producto, 5))

    venta = _ultimo(db_session, empresa, producto, "venta")
    assert (venta.saldo, venta.costo_total, venta.provisional) == (-3, 5000, True)
    assert InventarioService(db_session).detalle(empresa.id, producto.id).pendientes == 3

    _ajustar(db_session, empresa, producto, "entrada", 2, 1500)
    venta = _ultimo(db_session, empresa, producto, "venta")
    assert (venta.costo_total, venta.provisional) == (2000 + 3000 + 1000, True)

    _ajustar(db_session, empresa, producto, "entrada", 10, 1600)
    venta = _ultimo(db_session, empresa, producto, "venta")
    assert (venta.costo_total, venta.provisional) == (2000 + 3000 + 1600, False)
    assert _hay(db_session, producto) == 9
    _verificar_cuadre(db_session, producto)


def test_devolver_lo_vendido_sin_existencias_no_inventa_mercancia(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 0, 1000)
    factura = _facturar(db_session, alegra, empresa, (producto, 4))
    _nota(db_session, alegra, empresa, factura, 3)
    assert _hay(db_session, producto) == -1
    _ajustar(db_session, empresa, producto, "entrada", 5, 2000)
    assert _hay(db_session, producto) == 4
    assert _verificar_cuadre(db_session, producto) == 8000


def test_lo_devuelto_cubre_primero_otra_venta_sin_existencias(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 5, 1000)
    primera = _facturar(db_session, alegra, empresa, (producto, 5))
    _facturar(db_session, alegra, empresa, (producto, 2))
    _nota(db_session, alegra, empresa, primera, 3)
    assert _hay(db_session, producto) == 1
    assert InventarioService(db_session).detalle(empresa.id, producto.id).pendientes == 0
    _verificar_cuadre(db_session, producto)


@pytest.mark.parametrize("semilla", range(12))
def test_las_cuentas_siempre_cuadran(db_session, empresa, semilla):
    """Entradas, ventas y devoluciones al azar, con y sin existencias."""
    azar = random.Random(semilla)
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, azar.randint(0, 5), 1000)
    kardex = KardexInventario(db_session)
    ventas: list[list] = []
    for _ in range(50):
        existencia = kardex.bloquear(empresa.id, [producto.id])[producto.id]
        cantidad = Decimal(azar.randint(1, 8000)) / 1000
        accion = azar.choice(("entrada", "venta", "venta", "devolucion"))
        if accion == "entrada":
            costo = Decimal(azar.randint(1, 30000)) / 7
            kardex.entrada(existencia, cantidad, round(costo, 4), tipo="ajuste", motivo="entrada")
        elif accion == "venta":
            ventas.append([kardex.salida(existencia, cantidad, permite_negativo=True, tipo="venta"), cantidad])
        elif ventas:
            venta = azar.choice(ventas)
            parte = min(venta[1], cantidad)
            if parte > 0:
                kardex.devolver(existencia, venta[0], parte, tipo="devolucion")
                venta[1] -= parte
        db_session.commit()
        _verificar_cuadre(db_session, producto)


# --- Facturas y notas ------------------------------------------------------------


def test_solo_descuenta_cuando_la_dian_acepta_y_una_sola_vez(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 10)
    alegra.estado = "PENDING"
    factura = _facturar(db_session, alegra, empresa, (producto, 4))
    assert factura.estado == "enviada"
    assert _hay(db_session, producto) == 10

    alegra.estado = "ACCEPTED"
    for _ in range(2):
        reconciliar_documentos_enviados(db_session, alegra, antiguedad=timedelta(0))
    InventarioDocumentos(db_session).al_aceptar_factura(factura)
    db_session.commit()
    assert _hay(db_session, producto) == 6


def test_una_factura_rechazada_no_descuenta(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 10)
    alegra.estado = "REJECTED"
    _facturar(db_session, alegra, empresa, (producto, 4))
    assert _hay(db_session, producto) == 10


@pytest.mark.parametrize(("motivo", "quedan"), [("1", 10), ("2", 10), ("3", 6), ("4", 6)])
def test_solo_devoluciones_y_anulaciones_regresan_mercancia(db_session, empresa, alegra, motivo, quedan):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 10)
    factura = _facturar(db_session, alegra, empresa, (producto, 4))
    _nota(db_session, alegra, empresa, factura, 4, motivo)
    assert _hay(db_session, producto) == quedan


def test_producto_repetido_en_la_factura_y_productos_sin_control(db_session, empresa, alegra):
    producto, libre = _producto(db_session, empresa), _producto(db_session, empresa, "P2")
    servicio = _producto(db_session, empresa, "S1", tipo="servicio")
    _iniciar(db_session, empresa, producto, 10)
    _facturar(db_session, alegra, empresa, (producto, 2), (libre, 5), (servicio, 1), (producto, 3))
    assert _hay(db_session, producto) == 5
    assert db_session.query(MovimientoInventario).filter_by(tipo="venta").count() == 2


def test_lo_enviado_antes_de_empezar_a_contar_no_se_descuenta(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    alegra.estado = "PENDING"
    factura = _facturar(db_session, alegra, empresa, (producto, 4))
    _iniciar(db_session, empresa, producto, 10)
    alegra.estado = "ACCEPTED"
    reconciliar_documentos_enviados(db_session, alegra, antiguedad=timedelta(0))
    assert _hay(db_session, producto) == 10

    # Pero si la devuelven ahora, esa mercancia si entra.
    db_session.refresh(factura)
    _nota(db_session, alegra, empresa, factura, 1)
    assert _hay(db_session, producto) == 11
    _verificar_cuadre(db_session, producto)


def test_un_problema_de_inventario_no_pierde_la_factura_y_luego_se_completa(db_session, empresa, alegra, monkeypatch):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 10)

    def falla(*args, **kwargs):
        raise RuntimeError("fallo simulado")

    with monkeypatch.context() as parche:
        parche.setattr(KardexInventario, "salida", falla)
        factura = _facturar(db_session, alegra, empresa, (producto, 4))
    assert factura.estado == "aceptada"
    assert _hay(db_session, producto) == 10

    reconciliar_documentos_enviados(db_session, alegra)
    assert _hay(db_session, producto) == 6


def test_dos_ventas_a_la_vez_no_pierden_unidades(db_session, empresa):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 100)
    ids = [_borrador(db_session, empresa, (producto, 3)).id for _ in range(8)]
    db_session.query(Factura).update({"estado": "aceptada", "fecha_envio": datetime.now(timezone.utc)})
    db_session.commit()

    def descontar(factura_id):
        db = _TestSessionLocal()
        try:
            InventarioDocumentos(db).al_aceptar_factura(db.get(Factura, factura_id))
            db.commit()
        finally:
            db.close()

    # Cada factura llega dos veces, como el envio y el webhook juntos.
    hilos = [threading.Thread(target=descontar, args=(i,)) for i in ids * 2]
    for hilo in hilos:
        hilo.start()
    for hilo in hilos:
        hilo.join(timeout=30)
    assert _hay(db_session, producto) == 76
    _verificar_cuadre(db_session, producto)


# --- Vender sin existencias --------------------------------------------------------


def _bloquear_sin_existencias(db, empresa):
    InventarioService(db).configurar(empresa.id, ConfiguracionInventario(vender_sin_existencias=False))


def test_de_entrada_avisa_y_deja_vender(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 1)
    borrador = _borrador(db_session, empresa, (producto, 3))
    # Dos lineas del mismo producto se suman.
    consulta = ConsultaFaltantesRequest(
        lineas=[{"producto_id": producto.id, "cantidad": 1}, {"producto_id": producto.id, "cantidad": 2}]
    )
    aviso = InventarioService(db_session).faltantes(empresa.id, consulta)
    assert (aviso.bloquea, aviso.faltantes[0].pedida, aviso.faltantes[0].disponible) == (False, 3, 1)
    assert FacturaService(db_session, alegra).enviar(empresa.id, borrador.id, "1", "10").estado == "aceptada"


def test_si_la_empresa_lo_elige_no_deja_vender_ni_gasta_numero(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 5)
    _bloquear_sin_existencias(db_session, empresa)
    alegra.estado = "PENDING"
    _facturar(db_session, alegra, empresa, (producto, 4))
    # Quedan 5, pero 4 ya van en una factura que espera a la DIAN.
    with pytest.raises(HTTPException) as error:
        _facturar(db_session, alegra, empresa, (producto, 2))
    assert error.value.status_code == 409
    assert "pides 2 y hay 1" in error.value.detail
    assert alegra.emitidos == 1
    _facturar(db_session, alegra, empresa, (producto, 1))


def test_con_punto_de_venta_vencido_no_bloquea_la_oficina(db_session, alegra):
    empresa = _crear_empresa(db_session)
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 1)
    _bloquear_sin_existencias(db_session, empresa)
    db_session.query(Suscripcion).filter_by(producto="punto_venta").update({"fecha_fin": date(2026, 2, 1)})
    db_session.commit()
    _facturar(db_session, alegra, empresa, (producto, 3))
    assert _hay(db_session, producto) == -2
    with pytest.raises(HTTPException) as error:
        _ajustar(db_session, empresa, producto, "entrada", 5, 100)
    assert error.value.status_code == 409


# --- Ajustes y control -------------------------------------------------------------


def test_ajustes(db_session, empresa):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 10, 1000)
    assert _ajustar(db_session, empresa, producto, "conteo", 8).cantidad == 8
    assert _ajustar(db_session, empresa, producto, "conteo", 9.5).cantidad == 9.5
    assert _ajustar(db_session, empresa, producto, "conteo", 9.5).cantidad == 9.5
    assert _ajustar(db_session, empresa, producto, "dano", 1.5).cantidad == 8
    with pytest.raises(HTTPException) as error:
        _ajustar(db_session, empresa, producto, "perdida", 8.001)
    assert "Solo hay 8 en existencia" in error.value.detail
    db_session.rollback()
    assert len(InventarioService(db_session).movimientos(empresa.id, producto.id).items) == 4
    assert _verificar_cuadre(db_session, producto) == 8000


def test_una_entrada_pide_su_costo():
    with pytest.raises(ValueError, match="cuánto costó"):
        AjusteInventarioRequest(motivo="entrada", cantidad=1)
    with pytest.raises(ValueError, match="mayor a 0"):
        AjusteInventarioRequest(motivo="dano", cantidad=0)


def test_iniciar_dos_veces_y_servicios(db_session, empresa):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 1)
    with pytest.raises(HTTPException) as error:
        _iniciar(db_session, empresa, producto, 1)
    assert error.value.status_code == 409
    db_session.rollback()
    with pytest.raises(HTTPException):
        _iniciar(db_session, empresa, _producto(db_session, empresa, "S1", tipo="servicio"), 1)


@pytest.mark.parametrize("vendidas", [3, 8])
def test_volver_a_contar_despues_de_dejar_el_control(db_session, empresa, alegra, vendidas):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 5, 1000)
    _facturar(db_session, alegra, empresa, (producto, vendidas))
    InventarioService(db_session).dejar_de_controlar(empresa.id, producto.id)
    _facturar(db_session, alegra, empresa, (producto, 1))
    assert _iniciar(db_session, empresa, producto, 20, 3000).cantidad == 20
    reconciliar_documentos_enviados(db_session, alegra)
    assert _hay(db_session, producto) == 20
    assert _verificar_cuadre(db_session, producto) == 60000


def test_un_producto_con_existencias_no_pasa_a_servicio(db_session, empresa):
    producto = _producto(db_session, empresa)
    _iniciar(db_session, empresa, producto, 1)
    datos = ActualizarProductoRequest(tipo="servicio", codigo="P1", nombre="X", precio=1, unidad_medida="94")
    with pytest.raises(HTTPException) as error:
        ProductoService(db_session).actualizar(empresa.id, producto.id, datos)
    assert error.value.status_code == 409


def test_lista_filtros_y_resumen(db_session, empresa):
    bien, baja, agotado = (_producto(db_session, empresa, c) for c in ("A", "B", "C"))
    _producto(db_session, empresa, "D")
    _producto(db_session, empresa, "S", tipo="servicio")
    _iniciar(db_session, empresa, bien, 10, 100, 2)
    _iniciar(db_session, empresa, baja, 2, 100, 2)
    _iniciar(db_session, empresa, agotado, 0, 100)
    servicio = InventarioService(db_session)
    codigos = {f: [i.codigo for i in servicio.listar(empresa.id, filtro=f).items]
               for f in ("todos", "bajas", "agotados", "sin_control")}
    assert codigos == {"todos": ["A", "B", "C"], "bajas": ["B"], "agotados": ["C"], "sin_control": ["D"]}
    resumen = servicio.listar(empresa.id, search="producto a").resumen
    assert (resumen.productos, resumen.sin_control, resumen.bajas, resumen.agotados, resumen.valor_total) == (
        3, 1, 1, 1, 1200,
    )


# --- Excel ---------------------------------------------------------------------------


def _archivo(filas, titulos=("Código *", "Producto", "Existencia *", "Costo por unidad *", "Avisar cuando queden")):
    libro = Workbook()
    libro.active.append(list(titulos))
    for fila in filas:
        libro.active.append(list(fila))
    salida = BytesIO()
    libro.save(salida)
    return ArchivoTercerosRequest(
        nombre_archivo="x.xlsx", contenido_base64=base64.b64encode(salida.getvalue()).decode()
    )


def test_carga_inicial_por_excel(db_session, empresa):
    for codigo in ("001", "B", "C", "D"):
        _producto(db_session, empresa, codigo)
    _producto(db_session, empresa, "S", tipo="servicio")
    _iniciar(db_session, empresa, db_session.query(Producto).filter_by(codigo="D").one(), 7)
    archivo = _archivo([
        ("001", "", 10, 1500.5, 3), ("B", "", "1.200,5", "$ 2.000", None), ("C", "", None, None, None),
        ("D", "", 9, 9, None), ("Z", "", 1, 1, None), ("S", "", 1, 1, None), ("001", "", 1, 1, None),
        ("C", "", "abc", 5, None), ("C", "", 5, None, None), ("C", "", -1, 5, None),
    ])
    servicio = ImportacionInventarioService(db_session)
    revision = servicio.revisar(empresa.id, archivo)
    assert [(n.codigo, n.cantidad, n.costo_unitario, n.minima) for n in revision.nuevos] == [
        ("001", 10, 1500.5, 3), ("B", 1200.5, 2000, None),
    ]
    assert (revision.existentes, revision.sin_llenar, revision.valor_total) == (1, 1, 2416005)
    assert [(e.fila, e.errores[0]) for e in revision.con_error] == [
        (6, "No tienes un producto con ese código."),
        (7, "Es un servicio: no maneja existencias."),
        (8, "Está repetido: tiene el mismo código de la fila 2."),
        (9, "Existencia: escribe solo el número."),
        (10, "Falta costo por unidad."),
        (11, "Existencia: debe ser un número mayor o igual a 0."),
    ]
    assert db_session.query(Existencia).count() == 1

    usuario = _usuario(db_session, empresa).id
    assert servicio.importar(empresa.id, archivo, usuario).importados == 2
    repetido = servicio.importar(empresa.id, archivo, usuario)
    assert (repetido.importados, repetido.existentes) == (0, 4)


def test_la_plantilla_trae_los_productos_sin_control_como_texto(db_session, empresa):
    _producto(db_session, empresa, "007", nombre="=1+1")
    _iniciar(db_session, empresa, _producto(db_session, empresa, "B"), 1)
    hoja = load_workbook(BytesIO(ImportacionInventarioService(db_session).plantilla(empresa.id)))["Existencias"]
    assert [[c.value for c in fila[:2]] for fila in hoja.iter_rows(min_row=2)] == [["007", "=1+1"]]
    assert hoja["B2"].data_type == "s"


@pytest.mark.parametrize(
    ("valor", "esperado"),
    [(5, 5), (2.5, 2.5), ("1.200", 1200), ("1.200,50", 1200.5), ("2,5", 2.5), ("2.5", 2.5), ("$ 1.000.000", 1000000)],
)
def test_numeros_escritos_como_texto(valor, esperado):
    assert leer_numero(valor) == Decimal(str(esperado))


def test_la_descarga_incluye_el_inventario_solo_si_lo_maneja(db_session, empresa, alegra):
    producto = _producto(db_session, empresa)
    hojas = load_workbook(BytesIO(ExportacionService(db_session).libro_excel(empresa.id))).sheetnames
    assert "Inventario" not in hojas
    _iniciar(db_session, empresa, producto, 5)
    _facturar(db_session, alegra, empresa, (producto, 2))
    libro = load_workbook(BytesIO(ExportacionService(db_session).libro_excel(empresa.id)))
    assert libro["Inventario"]["D2"].value == 3
    assert libro["Movimientos de inventario"]["F3"].value == -2


# --- HTTP ------------------------------------------------------------------------------


def _sesion(db, empresa):
    usuario = _usuario(db, empresa)
    return {"Authorization": f"Bearer {create_access_token(user_id=str(usuario.id), user_type='tenant', rol='tenant')}"}


def test_http_sin_punto_de_venta_no_hay_inventario(api_client, db_session):
    empresa = _crear_empresa(db_session, punto_venta=False)
    producto = _producto(db_session, empresa)
    cabeceras = _sesion(db_session, empresa)
    base = "/api/v1/tenant/inventario"
    respuestas = [
        api_client.get(base, headers=cabeceras),
        api_client.get(f"{base}/configuracion", headers=cabeceras),
        api_client.get(f"{base}/importacion/plantilla", headers=cabeceras),
        api_client.get(f"{base}/{producto.id}", headers=cabeceras),
        api_client.post(f"{base}/{producto.id}/inicio", json={"cantidad": 1, "costo_unitario": 1}, headers=cabeceras),
    ]
    assert {r.status_code for r in respuestas} == {403}


def test_http_flujo_y_aislamiento_entre_empresas(api_client, db_session):
    propia, ajena = _crear_empresa(db_session), _crear_empresa(db_session, "900111222")
    producto = _producto(db_session, propia)
    url = f"/api/v1/tenant/inventario/{producto.id}"
    cabeceras, otras = _sesion(db_session, propia), _sesion(db_session, ajena)
    inicio = {"cantidad": 5, "costo_unitario": 1000, "minima": 2}
    assert api_client.post(f"{url}/inicio", json=inicio, headers=otras).status_code == 404
    assert api_client.post(f"{url}/inicio", json=inicio, headers=cabeceras).json()["valor"] == 5000

    ajuste = {"motivo": "dano", "cantidad": 4, "nota": " se cayó "}
    assert api_client.post(f"{url}/ajustes", json=ajuste, headers=cabeceras).json()["nivel"] == "baja"
    movimiento = api_client.get(f"{url}/movimientos", headers=cabeceras).json()["items"][0]
    assert (movimiento["descripcion"], movimiento["nota"], movimiento["cantidad"]) == ("Daño", "se cayó", -4)

    for metodo, ruta, cuerpo in (
        ("GET", url, None), ("GET", f"{url}/movimientos", None), ("POST", f"{url}/ajustes", ajuste),
        ("PUT", f"{url}/minima", {"minima": 1}), ("DELETE", url, None),
    ):
        assert api_client.request(metodo, ruta, json=cuerpo, headers=otras).status_code == 404
    assert api_client.get("/api/v1/tenant/inventario", headers=otras).json()["items"] == []
    assert api_client.post(f"{url}/inicio", json={"cantidad": -1, "costo_unitario": 1}, headers=cabeceras).status_code == 422
    assert api_client.delete(url, headers=cabeceras).status_code == 204
