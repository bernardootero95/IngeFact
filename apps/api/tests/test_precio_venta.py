import pytest
from pydantic import ValidationError

from src.application.producto_service import ProductoService
from src.core.calculo_linea import calcular_linea, precio_sin_impuesto
from src.domain.factura_externa import ItemFacturaExternaRequest
from src.domain.producto import ActualizarProductoRequest, CrearProductoRequest, ProductoResponse
from tests.test_inventario import _crear_empresa


def _datos(**extra):
    return {"codigo": "A", "nombre": "Arroz", "unidad_medida": "94", "tributo": "01", "tarifa_impuesto": 19} | extra


@pytest.mark.parametrize("venta,tarifa,excluido", [(2500, 19, 0), (2500, 5, 0), (999, 0, 0), (50, 19, 0), (61710, 19, 9000)])
def test_el_precio_sin_iva_vuelve_a_dar_el_de_venta(venta, tarifa, excluido):
    base = precio_sin_impuesto(venta, tarifa, excluido)
    assert abs(calcular_linea(1, base, tarifa, excluido).total_linea - venta) <= 0.01


def test_se_escribe_el_precio_final_y_discrimina_el_iva(db_session):
    empresa = _crear_empresa(db_session)
    servicio = ProductoService(db_session)
    producto = servicio.crear(empresa.id, CrearProductoRequest(**_datos(precio_venta=2500)))
    respuesta = ProductoResponse.from_model(producto)
    assert (respuesta.precio, respuesta.precio_final, respuesta.precio_incluye_iva) == (2100.84, 2500, True)

    # Con otra tarifa el cliente paga lo mismo: cambia lo que es IVA.
    producto = servicio.actualizar(
        empresa.id, producto.id, ActualizarProductoRequest(**_datos(precio_venta=2500, tarifa_impuesto=5))
    )
    assert (float(producto.precio), producto.precio_final) == (2380.95, 2500)

    # Sin el precio final (como la API externa) manda el precio antes de IVA.
    producto = servicio.actualizar(empresa.id, producto.id, ActualizarProductoRequest(**_datos(precio=1000)))
    assert (producto.precio_venta, producto.precio_final) == (None, 1190)


def test_la_api_externa_solo_borra_el_precio_final_si_cambia_el_precio(db_session):
    empresa = _crear_empresa(db_session)
    servicio = ProductoService(db_session)
    servicio.crear(empresa.id, CrearProductoRequest(**_datos(precio_venta=2500)))
    item = {"codigo": "A", "nombre": "Arroz", "unidad_medida": "94", "tributo": "01", "tarifa_impuesto": 19,
            "cantidad": 1, "precio_unitario": 2100.84}
    assert servicio.obtener_o_crear(empresa.id, ItemFacturaExternaRequest(**item)).precio_final == 2500
    item["precio_unitario"] = 3000
    assert servicio.obtener_o_crear(empresa.id, ItemFacturaExternaRequest(**item)).precio_final == 3570


@pytest.mark.parametrize("malo", [{}, {"precio_venta": -1}, {"precio_venta": "nan"}, {"precio": -1},
                                  {"precio_venta": 1000, "valor_impuesto_excluido": 1001}])
def test_precio_invalido(malo):
    with pytest.raises(ValidationError):
        CrearProductoRequest(**_datos(**malo))
