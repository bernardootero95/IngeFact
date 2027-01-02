import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Numeric,
    String,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.domain.inventario import TIPOS_MOVIMIENTO
from src.infrastructure.db.session import Base

_TIPOS_SQL = ", ".join(f"'{tipo}'" for tipo in TIPOS_MOVIMIENTO)


class Existencia(Base):
    """Cuanto hay de un producto. La fila existe desde que la empresa empieza
    a manejar sus existencias; `activa` en falso es que dejo de hacerlo (se
    conserva su historial).

    `cantidad` siempre es la suma de lo que queda en los lotes menos lo que
    se vendio sin existencias. Solo la cambia KardexInventario."""

    __tablename__ = "existencias"
    __table_args__ = (Index("ix_existencias_empresa_id", "empresa_id"),)

    producto_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("productos.id", ondelete="CASCADE"), primary_key=True
    )
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    activa: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")
    cantidad: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False, default=0, server_default="0")
    minima: Mapped[Decimal | None] = mapped_column(Numeric(14, 3))
    # Costo de la ultima entrada: se propone en los ajustes y es el costo
    # provisional de lo que se vende sin existencias.
    ultimo_costo: Mapped[Decimal] = mapped_column(Numeric(16, 4), nullable=False, default=0, server_default="0")
    # Desde cuando se cuenta: lo facturado antes ya no estaba en el conteo inicial.
    desde: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    producto: Mapped["Producto"] = relationship()  # noqa: F821


class MovimientoInventario(Base):
    """Cada entrada o salida, con el saldo que dejo y su costo real."""

    __tablename__ = "movimientos_inventario"
    __table_args__ = (
        CheckConstraint(f"tipo IN ({_TIPOS_SQL})", name="ck_movimientos_inventario_tipo"),
        CheckConstraint("cantidad <> 0", name="ck_movimientos_inventario_cantidad"),
        Index("ix_movimientos_inventario_producto_orden", "producto_id", "orden"),
        Index("ix_movimientos_inventario_empresa_id", "empresa_id"),
        # Una linea de factura o de nota mueve las existencias una sola vez.
        Index(
            "uq_movimientos_inventario_factura_linea",
            "factura_linea_id",
            unique=True,
            postgresql_where=text("nota_credito_linea_id IS NULL"),
        ),
        Index("uq_movimientos_inventario_nota_linea", "nota_credito_linea_id", unique=True),
        Index("uq_movimientos_inventario_venta_linea", "venta_linea_id", "tipo", unique=True),
        # Una linea de compra entra una vez y, si se anula, sale una vez.
        Index("uq_movimientos_inventario_compra_linea", "compra_linea_id", "tipo", unique=True),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    # Varios movimientos de una misma transaccion comparten la hora.
    orden: Mapped[int] = mapped_column(BigInteger, Identity(always=True), nullable=False)
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    producto_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("productos.id", ondelete="CASCADE"), nullable=False)
    tipo: Mapped[str] = mapped_column(String(20), nullable=False)
    motivo: Mapped[str | None] = mapped_column(String(30))
    nota: Mapped[str | None] = mapped_column(String(300))
    # Positiva si entra, negativa si sale.
    cantidad: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    saldo: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    # Siempre positivo. Se recalcula cuando llega la mercancia que se habia
    # vendido sin existencias.
    costo_total: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    factura_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("facturas.id", ondelete="CASCADE"), index=True)
    factura_linea_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("factura_lineas.id", ondelete="CASCADE"))
    nota_credito_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("notas_credito.id", ondelete="CASCADE"), index=True
    )
    nota_credito_linea_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("nota_credito_lineas.id", ondelete="CASCADE")
    )
    compra_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("compras.id", ondelete="CASCADE"), index=True)
    compra_linea_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("compra_lineas.id", ondelete="CASCADE"))
    # Solo en remisiones: si hay factura, el movimiento es de la factura.
    venta_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("ventas.id", ondelete="CASCADE"), index=True)
    venta_linea_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("venta_lineas.id", ondelete="CASCADE"))
    usuario_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("usuarios_empresas.id", ondelete="SET NULL"))
    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    consumos: Mapped[list["ConsumoLote"]] = relationship(back_populates="movimiento", order_by="ConsumoLote.orden")
    factura: Mapped["Factura | None"] = relationship()  # noqa: F821
    nota_credito: Mapped["NotaCredito | None"] = relationship()  # noqa: F821
    compra: Mapped["Compra | None"] = relationship()  # noqa: F821
    venta: Mapped["Venta | None"] = relationship()  # noqa: F821
    usuario: Mapped["UsuarioEmpresa | None"] = relationship()  # noqa: F821


class LoteInventario(Base):
    """Lo que entro junto y a un mismo costo. Sale primero el mas antiguo."""

    __tablename__ = "lotes_inventario"
    __table_args__ = (
        CheckConstraint("cantidad >= 0", name="ck_lotes_inventario_cantidad"),
        CheckConstraint("costo_unitario >= 0", name="ck_lotes_inventario_costo"),
        Index("ix_lotes_inventario_producto_orden", "producto_id", "orden"),
        Index("ix_lotes_inventario_empresa_id", "empresa_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    orden: Mapped[int] = mapped_column(BigInteger, Identity(always=True), nullable=False)
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    producto_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("productos.id", ondelete="CASCADE"), nullable=False)
    movimiento_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("movimientos_inventario.id", ondelete="CASCADE"), nullable=False, index=True
    )
    cantidad_inicial: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    # Lo que queda.
    cantidad: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    costo_unitario: Mapped[Decimal] = mapped_column(Numeric(16, 4), nullable=False)
    # Su compra se anulo: nunca entro.
    anulado: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ConsumoLote(Base):
    """De que lote salio cada unidad de una salida y cuanto costo. Sin lote:
    se vendio sin existencias y su costo es provisional hasta que entre la
    mercancia."""

    __tablename__ = "consumos_lote"
    __table_args__ = (
        CheckConstraint("cantidad > 0 AND devuelta >= 0 AND devuelta <= cantidad", name="ck_consumos_lote_cantidad"),
        Index("ix_consumos_lote_movimiento_id", "movimiento_id"),
        Index(
            "ix_consumos_lote_pendientes", "producto_id", "orden", postgresql_where=text("lote_id IS NULL")
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    orden: Mapped[int] = mapped_column(BigInteger, Identity(always=True), nullable=False)
    producto_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("productos.id", ondelete="CASCADE"), nullable=False)
    movimiento_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("movimientos_inventario.id", ondelete="CASCADE"), nullable=False
    )
    lote_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("lotes_inventario.id", ondelete="CASCADE"), index=True
    )
    cantidad: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False)
    devuelta: Mapped[Decimal] = mapped_column(Numeric(14, 3), nullable=False, default=0, server_default="0")
    costo_unitario: Mapped[Decimal] = mapped_column(Numeric(16, 4), nullable=False)

    movimiento: Mapped["MovimientoInventario"] = relationship(back_populates="consumos")
    lote: Mapped["LoteInventario | None"] = relationship()
