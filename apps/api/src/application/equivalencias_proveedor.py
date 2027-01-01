import uuid
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from src.domain.compra import clave_producto
from src.infrastructure.db.models import Compra, CompraLinea, Producto, ProductoProveedor


@dataclass(frozen=True)
class Equivalencia:
    producto_id: uuid.UUID | None = None
    unidades_por_empaque: Decimal = Decimal(1)
    sin_inventario: bool = False


class EquivalenciasProveedor:
    """Recuerda que producto propio es cada producto de un proveedor."""

    def __init__(self, db: Session):
        self.db = db

    def proponer(self, compra: Compra) -> None:
        """Llena las lineas con lo que se eligio en compras anteriores o, si
        es la primera vez, con el producto que tenga el mismo codigo de barras."""
        recordadas = self._recordadas(compra)
        por_barras = self._por_codigo_barras(compra)
        for linea in compra.lineas:
            clave = clave_producto(linea.codigo_proveedor, linea.descripcion)
            producto_id = por_barras.get(linea.codigo_barras)
            e = recordadas.get(clave) or Equivalencia(producto_id=producto_id)
            linea.producto_id = e.producto_id
            linea.unidades_por_empaque = e.unidades_por_empaque
            linea.sin_inventario = e.sin_inventario

    def _recordadas(self, compra: Compra) -> dict[str, Equivalencia]:
        claves = {clave_producto(linea.codigo_proveedor, linea.descripcion) for linea in compra.lineas}
        filas = self.db.execute(
            select(ProductoProveedor)
            .outerjoin(Producto, Producto.id == ProductoProveedor.producto_id)
            .where(
                ProductoProveedor.empresa_id == compra.empresa_id,
                ProductoProveedor.proveedor_nit == compra.proveedor_nit,
                ProductoProveedor.clave.in_(claves),
                # Un producto eliminado ya no sirve; sin producto es un flete o servicio.
                or_(ProductoProveedor.sin_inventario, Producto.eliminado.is_(None)),
            )
        ).scalars()
        return {f.clave: Equivalencia(f.producto_id, f.unidades_por_empaque, f.sin_inventario) for f in filas}

    def _por_codigo_barras(self, compra: Compra) -> dict[str, uuid.UUID]:
        codigos = {linea.codigo_barras for linea in compra.lineas if linea.codigo_barras}
        if not codigos:
            return {}
        return dict(
            self.db.execute(
                select(Producto.codigo_barras, Producto.id).where(
                    Producto.empresa_id == compra.empresa_id,
                    Producto.codigo_barras.in_(codigos),
                    Producto.eliminado.is_(None),
                )
            ).all()
        )

    def recordar(self, compra: Compra) -> None:
        # Si la misma descripcion se repite en la factura, manda la ultima.
        filas = {clave_producto(li.codigo_proveedor, li.descripcion): self._fila(compra, li) for li in compra.lineas}
        # Siempre en el mismo orden, para que dos compras a la vez no se crucen.
        valores = [{"id": uuid.uuid4(), "clave": clave, **filas[clave]} for clave in sorted(filas)]
        orden = insert(ProductoProveedor).values(valores)
        self.db.execute(
            orden.on_conflict_do_update(
                constraint="uq_productos_proveedor_clave",
                set_={
                    campo: orden.excluded[campo] for campo in ("producto_id", "unidades_por_empaque", "sin_inventario")
                },
            )
        )

    @staticmethod
    def _fila(compra: Compra, linea: CompraLinea) -> dict:
        return {
            "empresa_id": compra.empresa_id,
            "proveedor_nit": compra.proveedor_nit,
            "producto_id": linea.producto_id,
            "unidades_por_empaque": linea.unidades_por_empaque,
            "sin_inventario": linea.sin_inventario,
        }
