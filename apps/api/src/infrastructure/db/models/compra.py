import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.domain.compra import ESTADO_BORRADOR, ESTADOS_COMPRA
from src.infrastructure.db.session import Base

_ESTADOS_SQL = ", ".join(f"'{estado}'" for estado in ESTADOS_COMPRA)
_VIGENTE = text("estado <> 'anulada'")


def _dinero() -> Mapped[Decimal]:
    return mapped_column(Numeric(16, 2), nullable=False, default=0, server_default="0")


class Compra(Base):
    """Factura de un proveedor. En borrador no mueve nada; al confirmarla
    entra al inventario y ya no se edita: se anula.

    El nombre y el NIT del proveedor se copian: la compra no cambia si
    despues se edita o se elimina del directorio."""

    __tablename__ = "compras"
    __table_args__ = (
        CheckConstraint(f"estado IN ({_ESTADOS_SQL})", name="ck_compras_estado"),
        Index("ix_compras_empresa_fecha", "empresa_id", "fecha"),
        # La misma factura del proveedor no se registra dos veces.
        Index(
            "uq_compras_numero", "empresa_id", "proveedor_nit", "numero_clave", unique=True, postgresql_where=_VIGENTE
        ),
        Index("uq_compras_cufe", "empresa_id", "cufe", unique=True, postgresql_where=_VIGENTE),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    proveedor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("proveedores.id", ondelete="SET NULL"))
    proveedor_nombre: Mapped[str] = mapped_column(String(255), nullable=False)
    proveedor_nit: Mapped[str] = mapped_column(String(50), nullable=False)
    numero: Mapped[str | None] = mapped_column(String(50))
    # El numero sin guiones ni espacios: FE-123 y FE123 son la misma factura.
    numero_clave: Mapped[str | None] = mapped_column(String(50))
    # Solo si se leyo de la DIAN: entonces cantidades y valores no se editan.
    cufe: Mapped[str | None] = mapped_column(String(200))
    fecha: Mapped[date] = mapped_column(Date, nullable=False)
    estado: Mapped[str] = mapped_column(
        String(20), nullable=False, default=ESTADO_BORRADOR, server_default=ESTADO_BORRADOR
    )
    # Los costos escritos ya traen el IVA adentro.
    costos_con_iva: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    # La empresa no es responsable de IVA: el que paga hace parte del costo.
    iva_en_costo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    descuento: Mapped[Decimal] = _dinero()
    cargos: Mapped[Decimal] = _dinero()
    subtotal: Mapped[Decimal] = _dinero()
    iva: Mapped[Decimal] = _dinero()
    otros_impuestos: Mapped[Decimal] = _dinero()
    total: Mapped[Decimal] = _dinero()
    # Lo que dice la factura electronica que hay que pagar.
    total_documento: Mapped[Decimal | None] = mapped_column(Numeric(16, 2))
    notas: Mapped[str | None] = mapped_column(String(500))
    motivo_anulacion: Mapped[str | None] = mapped_column(String(300))
    usuario_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("usuarios_empresas.id", ondelete="SET NULL"))
    confirmada: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    anulada: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    lineas: Mapped[list["CompraLinea"]] = relationship(
        back_populates="compra", cascade="all, delete-orphan", order_by="CompraLinea.posicion"
    )


class CompraLinea(Base):
    __tablename__ = "compra_lineas"
    __table_args__ = (
        CheckConstraint("cantidad > 0 AND unidades_por_empaque > 0", name="ck_compra_lineas_cantidad"),
        CheckConstraint("costo >= 0 AND subtotal >= 0", name="ck_compra_lineas_costo"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    compra_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("compras.id", ondelete="CASCADE"), nullable=False, index=True
    )
    posicion: Mapped[int] = mapped_column(Integer, nullable=False)
    producto_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("productos.id", ondelete="SET NULL"), index=True)
    descripcion: Mapped[str] = mapped_column(String(500), nullable=False)
    codigo_proveedor: Mapped[str | None] = mapped_column(String(100))
    codigo_barras: Mapped[str | None] = mapped_column(String(100))
    # Un flete o un servicio de la factura: no es mercancia.
    sin_inventario: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    # Como se compro: 12 cajas de 24, a tanto la caja.
    cantidad: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    unidades_por_empaque: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False, default=1, server_default="1")
    costo: Mapped[Decimal] = mapped_column(Numeric(18, 4), nullable=False)
    tarifa_iva: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=0, server_default="0")
    subtotal: Mapped[Decimal] = _dinero()
    iva: Mapped[Decimal] = _dinero()
    otros_impuestos: Mapped[Decimal] = _dinero()
    # Por unidad, al confirmar: sin IVA para comparar, y lo que cuesta de
    # verdad en el inventario.
    precio_unitario: Mapped[Decimal | None] = mapped_column(Numeric(18, 4))
    costo_unitario: Mapped[Decimal | None] = mapped_column(Numeric(18, 4))
    # Con que compra se comparo al confirmar (PrecioAnterior).
    anterior: Mapped[dict | None] = mapped_column(JSONB)

    compra: Mapped["Compra"] = relationship(back_populates="lineas")
    producto: Mapped["Producto | None"] = relationship()  # noqa: F821


class ProductoProveedor(Base):
    """Que producto propio es cada producto de un proveedor, para no volver a
    elegirlo en su siguiente factura."""

    __tablename__ = "productos_proveedor"
    __table_args__ = (
        UniqueConstraint("empresa_id", "proveedor_nit", "clave", name="uq_productos_proveedor_clave"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    proveedor_nit: Mapped[str] = mapped_column(String(50), nullable=False)
    # Resumen del codigo y la descripcion del proveedor (domain/compra.clave_producto).
    clave: Mapped[str] = mapped_column(String(64), nullable=False)
    producto_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("productos.id", ondelete="CASCADE"), index=True)
    unidades_por_empaque: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False, default=1, server_default="1")
    sin_inventario: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
