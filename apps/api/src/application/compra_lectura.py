"""Como se ve una compra en la API."""

import uuid
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.application.precios_compra import PreciosCompra
from src.domain.compra import (
    ESTADO_BORRADOR,
    ComparacionResponse,
    CompraLineaResponse,
    CompraListItemResponse,
    CompraResponse,
    PrecioAnterior,
    ProductoDeLinea,
    factor_de_ajustes,
    por_unidad,
    unidades_de,
    variacion,
)
from src.infrastructure.db.models import Compra, CompraLinea, Existencia


def unitarios(compra: Compra, linea: CompraLinea) -> tuple[Decimal, Decimal]:
    """(precio sin IVA, costo real) por unidad de esa linea."""
    return por_unidad(
        subtotal=linea.subtotal,
        iva=linea.iva,
        otros=linea.otros_impuestos,
        unidades=unidades_de(linea.cantidad, linea.unidades_por_empaque),
        factor=factor_de_ajustes(compra.subtotal, compra.descuento, compra.cargos),
        iva_en_costo=compra.iva_en_costo,
    )


def comparar(anterior: PrecioAnterior | None, precio: Decimal, costo: Decimal) -> ComparacionResponse | None:
    if anterior is None:
        return None
    # Lo que se escribio en el inventario es un costo; lo de otra compra, un precio sin IVA.
    actual = precio if anterior.origen == "compra" else costo
    return ComparacionResponse(
        **anterior.model_dump(), variacion=variacion(actual, Decimal(str(anterior.precio)))
    )


def resumen_de(compra: Compra) -> dict:
    return {
        "id": compra.id,
        "numero": compra.numero,
        "proveedor_nombre": compra.proveedor_nombre,
        "proveedor_nit": compra.proveedor_nit,
        "fecha": compra.fecha,
        "estado": compra.estado,
        "electronica": compra.cufe is not None,
        "total": float(compra.total),
    }


def item_de_lista(compra: Compra) -> CompraListItemResponse:
    return CompraListItemResponse(**resumen_de(compra))


class CompraLectura:
    def __init__(self, db: Session):
        self.db = db

    def detalle(self, compra: Compra) -> CompraResponse:
        producto_ids = {linea.producto_id for linea in compra.lineas if linea.producto_id}
        controlados = self._controlados(producto_ids)
        # En borrador se compara con lo que hay hoy; confirmada, con lo que habia entonces.
        anteriores = (
            PreciosCompra(self.db).anteriores(compra.empresa_id, producto_ids, compra.fecha)
            if compra.estado == ESTADO_BORRADOR
            else {}
        )
        return CompraResponse(
            **resumen_de(compra),
            proveedor_id=compra.proveedor_id,
            cufe=compra.cufe,
            costos_con_iva=compra.costos_con_iva,
            iva_en_costo=compra.iva_en_costo,
            descuento=float(compra.descuento),
            cargos=float(compra.cargos),
            subtotal=float(compra.subtotal),
            iva=float(compra.iva),
            otros_impuestos=float(compra.otros_impuestos),
            total_documento=float(compra.total_documento) if compra.total_documento is not None else None,
            notas=compra.notas,
            motivo_anulacion=compra.motivo_anulacion,
            confirmada=compra.confirmada,
            anulada=compra.anulada,
            lineas=[self._linea(compra, linea, controlados, anteriores) for linea in compra.lineas],
        )

    def _controlados(self, producto_ids: set[uuid.UUID]) -> set[uuid.UUID]:
        return set(
            self.db.execute(
                select(Existencia.producto_id).where(Existencia.producto_id.in_(producto_ids), Existencia.activa)
            ).scalars()
        )

    @staticmethod
    def _linea(
        compra: Compra,
        linea: CompraLinea,
        controlados: set[uuid.UUID],
        anteriores: dict[uuid.UUID, PrecioAnterior],
    ) -> CompraLineaResponse:
        if compra.estado == ESTADO_BORRADOR:
            precio, costo = unitarios(compra, linea)
            anterior = anteriores.get(linea.producto_id)
        else:
            precio, costo = linea.precio_unitario or Decimal(0), linea.costo_unitario or Decimal(0)
            anterior = PrecioAnterior(**linea.anterior) if linea.anterior else None
        producto = linea.producto
        return CompraLineaResponse(
            id=linea.id,
            producto=ProductoDeLinea(
                id=producto.id,
                codigo=producto.codigo,
                nombre=producto.nombre,
                tipo=producto.tipo,
                maneja_existencias=producto.id in controlados,
            )
            if producto
            else None,
            descripcion=linea.descripcion,
            codigo_proveedor=linea.codigo_proveedor,
            codigo_barras=linea.codigo_barras,
            sin_inventario=linea.sin_inventario,
            cantidad=float(linea.cantidad),
            unidades_por_empaque=float(linea.unidades_por_empaque),
            unidades=float(unidades_de(linea.cantidad, linea.unidades_por_empaque)),
            costo=float(linea.costo),
            tarifa_iva=float(linea.tarifa_iva),
            subtotal=float(linea.subtotal),
            iva=float(linea.iva),
            otros_impuestos=float(linea.otros_impuestos),
            precio_unitario=float(precio),
            costo_unitario=float(costo),
            comparacion=comparar(anterior, precio, costo),
        )
