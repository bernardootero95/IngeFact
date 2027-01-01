import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.application.producto_service import ProductoService
from src.domain.compra import (
    ESTADO_CONFIRMADA,
    PrecioAnterior,
    PrecioDeCompra,
    PrecioDeProveedor,
    PreciosProductoResponse,
    unidades_de,
)
from src.domain.inventario import TIPO_AJUSTE, TIPO_INICIAL
from src.infrastructure.db.models import Compra, CompraLinea, LoteInventario, MovimientoInventario

# Del historial se miran las ultimas compras; suficientes para comparar proveedores.
MAX_HISTORIAL = 500


class PreciosCompra:
    """A cuanto se ha comprado cada producto, siempre por unidad y sin IVA."""

    def __init__(self, db: Session):
        self.db = db

    def anteriores(
        self, empresa_id: uuid.UUID, producto_ids: set[uuid.UUID], hasta: date
    ) -> dict[uuid.UUID, PrecioAnterior]:
        """La ultima compra de cada producto a esa fecha. Si nunca se ha
        comprado, el ultimo costo que se escribio en el inventario."""
        if not producto_ids:
            return {}
        filas = self.db.execute(
            select(CompraLinea, Compra)
            .join(Compra, Compra.id == CompraLinea.compra_id)
            .where(
                Compra.empresa_id == empresa_id,
                Compra.estado == ESTADO_CONFIRMADA,
                Compra.fecha <= hasta,
                CompraLinea.producto_id.in_(producto_ids),
            )
            .distinct(CompraLinea.producto_id)
            .order_by(
                CompraLinea.producto_id, Compra.fecha.desc(), Compra.confirmada.desc(), CompraLinea.posicion.desc()
            )
        ).all()
        precios = {
            linea.producto_id: PrecioAnterior(
                origen="compra",
                precio=float(linea.precio_unitario),
                proveedor=compra.proveedor_nombre,
                fecha=compra.fecha,
                compra_id=compra.id,
            )
            for linea, compra in filas
        }
        return self._costos_escritos(empresa_id, producto_ids - precios.keys()) | precios

    def _costos_escritos(
        self, empresa_id: uuid.UUID, producto_ids: set[uuid.UUID]
    ) -> dict[uuid.UUID, PrecioAnterior]:
        if not producto_ids:
            return {}
        filas = self.db.execute(
            select(LoteInventario.producto_id, LoteInventario.costo_unitario, LoteInventario.creado)
            .join(MovimientoInventario, MovimientoInventario.id == LoteInventario.movimiento_id)
            .where(
                LoteInventario.empresa_id == empresa_id,
                LoteInventario.producto_id.in_(producto_ids),
                LoteInventario.costo_unitario > 0,
                MovimientoInventario.tipo.in_((TIPO_INICIAL, TIPO_AJUSTE)),
            )
            .distinct(LoteInventario.producto_id)
            .order_by(LoteInventario.producto_id, LoteInventario.orden.desc())
        ).all()
        return {
            producto_id: PrecioAnterior(origen="inventario", precio=float(costo), fecha=creado.date())
            for producto_id, costo, creado in filas
        }

    def de_producto(self, empresa_id: uuid.UUID, producto_id: uuid.UUID) -> PreciosProductoResponse:
        ProductoService(self.db).obtener(empresa_id, producto_id)
        filas = self.db.execute(
            select(CompraLinea, Compra)
            .join(Compra, Compra.id == CompraLinea.compra_id)
            .where(
                Compra.empresa_id == empresa_id,
                Compra.estado == ESTADO_CONFIRMADA,
                CompraLinea.producto_id == producto_id,
            )
            .order_by(Compra.fecha.desc(), Compra.confirmada.desc(), CompraLinea.posicion.desc())
            .limit(MAX_HISTORIAL)
        ).all()
        proveedores: dict[str, PrecioDeProveedor] = {}
        for linea, compra in filas:
            precio = float(linea.precio_unitario or Decimal(0))
            # Viene del mas reciente al mas antiguo: el primero es el ultimo precio.
            p = proveedores.setdefault(
                compra.proveedor_nit,
                PrecioDeProveedor(
                    proveedor_nombre=compra.proveedor_nombre,
                    proveedor_nit=compra.proveedor_nit,
                    compras=0,
                    ultimo_precio=precio,
                    ultima_fecha=compra.fecha,
                    menor_precio=precio,
                ),
            )
            p.compras += 1
            p.menor_precio = min(p.menor_precio, precio)
        return PreciosProductoResponse(
            proveedores=list(proveedores.values()),
            compras=[
                PrecioDeCompra(
                    compra_id=compra.id,
                    numero=compra.numero,
                    proveedor_nombre=compra.proveedor_nombre,
                    fecha=compra.fecha,
                    unidades=float(unidades_de(linea.cantidad, linea.unidades_por_empaque)),
                    precio_unitario=float(linea.precio_unitario),
                    costo_unitario=float(linea.costo_unitario),
                )
                for linea, compra in filas
            ],
        )
