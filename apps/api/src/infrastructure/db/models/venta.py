import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.domain.caja import ALCANCES_PRECIO, TIPOS_MOVIMIENTO_CAJA, TIPOS_VENTA
from src.domain.medio_pago import MEDIOS_PAGO
from src.infrastructure.db.session import Base


def _en(columna: str, valores) -> str:
    return f"{columna} IN ({', '.join(repr(v) for v in valores)})"


class Turno(Base):
    """Desde que se abre la caja hasta que se cuenta y se cierra."""

    __tablename__ = "turnos"
    __table_args__ = (
        CheckConstraint("base >= 0", name="ck_turnos_base"),
        # Un solo turno abierto por caja.
        Index("uq_turnos_abierto", "caja_id", unique=True, postgresql_where=text("cerrado IS NULL")),
        Index("ix_turnos_empresa_abierto", "empresa_id", "abierto"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    caja_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cajas.id", ondelete="CASCADE"), nullable=False)
    usuario_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("usuarios_empresas.id", ondelete="SET NULL"))
    abierto: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    base: Mapped[Decimal] = mapped_column(Numeric(16, 2), nullable=False)
    cerrado: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cerrado_por_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("usuarios_empresas.id", ondelete="SET NULL"))
    # Se guarda lo que se esperaba al cerrar: es lo que se firmo.
    efectivo_esperado: Mapped[Decimal | None] = mapped_column(Numeric(16, 2))
    efectivo_contado: Mapped[Decimal | None] = mapped_column(Numeric(16, 2))
    nota_cierre: Mapped[str | None] = mapped_column(String(300))

    caja: Mapped["Caja"] = relationship()  # noqa: F821
    usuario: Mapped["UsuarioEmpresa | None"] = relationship(foreign_keys=[usuario_id])  # noqa: F821
    cerrado_por: Mapped["UsuarioEmpresa | None"] = relationship(foreign_keys=[cerrado_por_id])  # noqa: F821


class MovimientoCaja(Base):
    """Efectivo que entra o sale de la caja sin ser una venta."""

    __tablename__ = "movimientos_caja"
    __table_args__ = (
        CheckConstraint(_en("tipo", TIPOS_MOVIMIENTO_CAJA), name="ck_movimientos_caja_tipo"),
        CheckConstraint("valor > 0", name="ck_movimientos_caja_valor"),
        Index("ix_movimientos_caja_turno", "turno_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    turno_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("turnos.id", ondelete="CASCADE"), nullable=False)
    tipo: Mapped[str] = mapped_column(String(10), nullable=False)
    valor: Mapped[Decimal] = mapped_column(Numeric(16, 2), nullable=False)
    motivo: Mapped[str] = mapped_column(String(200), nullable=False)
    usuario_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("usuarios_empresas.id", ondelete="SET NULL"))
    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    usuario: Mapped["UsuarioEmpresa | None"] = relationship()  # noqa: F821


class Venta(Base):
    """Venta de la caja. Si es factura, el documento que va a la DIAN es
    `factura`; si es remision, no sale de aqui."""

    __tablename__ = "ventas"
    __table_args__ = (
        CheckConstraint(_en("tipo", TIPOS_VENTA), name="ck_ventas_tipo"),
        CheckConstraint("total > 0 AND a_credito >= 0 AND a_credito <= total", name="ck_ventas_valores"),
        CheckConstraint("tipo <> 'factura' OR factura_id IS NOT NULL", name="ck_ventas_con_factura"),
        Index("uq_ventas_factura", "factura_id", unique=True),
        Index("uq_ventas_caja_numero", "caja_id", "tipo", "numero", unique=True),
        Index("ix_ventas_turno", "turno_id"),
        Index("ix_ventas_empresa_creado", "empresa_id", "creado"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    caja_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cajas.id"), nullable=False)
    turno_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("turnos.id"), nullable=False)
    cliente_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clientes.id"), nullable=False)
    usuario_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("usuarios_empresas.id", ondelete="SET NULL"))
    tipo: Mapped[str] = mapped_column(String(10), nullable=False)
    numero: Mapped[str] = mapped_column(String(30), nullable=False)
    factura_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("facturas.id"))
    subtotal: Mapped[Decimal] = mapped_column(Numeric(16, 2), nullable=False)
    impuestos: Mapped[Decimal] = mapped_column(Numeric(16, 2), nullable=False)
    descuentos: Mapped[Decimal] = mapped_column(Numeric(16, 2), nullable=False)
    total: Mapped[Decimal] = mapped_column(Numeric(16, 2), nullable=False)
    # Lo que no se pago en la caja.
    a_credito: Mapped[Decimal] = mapped_column(Numeric(16, 2), nullable=False)
    vencimiento: Mapped[date | None] = mapped_column(Date)
    # Lo que entrego el cliente de mas y se le devolvio.
    cambio: Mapped[Decimal] = mapped_column(Numeric(16, 2), nullable=False)
    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    caja: Mapped["Caja"] = relationship()  # noqa: F821
    cliente: Mapped["Cliente"] = relationship()  # noqa: F821
    usuario: Mapped["UsuarioEmpresa | None"] = relationship()  # noqa: F821
    factura: Mapped["Factura | None"] = relationship()  # noqa: F821
    lineas: Mapped[list["VentaLinea"]] = relationship(cascade="all, delete-orphan", order_by="VentaLinea.orden")
    pagos: Mapped[list["VentaPago"]] = relationship(cascade="all, delete-orphan", order_by="VentaPago.orden")


class VentaLinea(Base):
    """Lo que vio el cliente: precio con IVA y descuento. La factura lleva los
    mismos valores, con el IVA separado y el descuento ya restado."""

    __tablename__ = "venta_lineas"
    __table_args__ = (
        CheckConstraint("cantidad > 0", name="ck_venta_lineas_cantidad"),
        CheckConstraint("total > 0", name="ck_venta_lineas_total"),
        Index("ix_venta_lineas_venta", "venta_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    venta_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("ventas.id", ondelete="CASCADE"), nullable=False)
    orden: Mapped[int] = mapped_column(Integer, nullable=False)
    producto_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("productos.id"), nullable=False)
    factura_linea_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("factura_lineas.id", ondelete="SET NULL"))
    codigo: Mapped[str | None] = mapped_column(String(50))
    descripcion: Mapped[str] = mapped_column(String(255), nullable=False)
    unidad_medida: Mapped[str] = mapped_column(String(50), nullable=False)
    cantidad: Mapped[Decimal] = mapped_column(Numeric(13, 3), nullable=False)
    precio: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    # El de la linea mas su parte del de toda la venta.
    descuento: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    tributo: Mapped[str | None] = mapped_column(String(50))
    tarifa_impuesto: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    subtotal: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    valor_impuesto_excluido: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    impuesto: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    total: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)

    factura_linea: Mapped["FacturaLinea | None"] = relationship()  # noqa: F821


class VentaPago(Base):
    """Lo que quedo en la caja por cada medio, ya sin el cambio."""

    __tablename__ = "venta_pagos"
    __table_args__ = (
        CheckConstraint(_en("medio", MEDIOS_PAGO), name="ck_venta_pagos_medio"),
        CheckConstraint("valor > 0", name="ck_venta_pagos_valor"),
        Index("ix_venta_pagos_venta", "venta_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    venta_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("ventas.id", ondelete="CASCADE"), nullable=False)
    orden: Mapped[int] = mapped_column(Integer, nullable=False)
    medio: Mapped[str] = mapped_column(String(20), nullable=False)
    valor: Mapped[Decimal] = mapped_column(Numeric(16, 2), nullable=False)


class CambioPrecio(Base):
    """Un precio cambiado desde la caja: solo en una venta, o en el producto."""

    __tablename__ = "cambios_precio"
    __table_args__ = (
        CheckConstraint(_en("alcance", ALCANCES_PRECIO), name="ck_cambios_precio_alcance"),
        Index("ix_cambios_precio_empresa_creado", "empresa_id", "creado"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    producto_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("productos.id", ondelete="CASCADE"), nullable=False)
    venta_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("ventas.id", ondelete="CASCADE"))
    usuario_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("usuarios_empresas.id", ondelete="SET NULL"))
    alcance: Mapped[str] = mapped_column(String(10), nullable=False)
    anterior: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    nuevo: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    producto: Mapped["Producto"] = relationship()  # noqa: F821
    venta: Mapped["Venta | None"] = relationship()
    usuario: Mapped["UsuarioEmpresa | None"] = relationship()  # noqa: F821


class EnvioDian(Base):
    """Factura de la caja que espera salir a la DIAN. Existe solo mientras la
    factura esta 'pendiente'; ver ColaDian."""

    __tablename__ = "envios_dian"
    __table_args__ = (Index("ix_envios_dian_proximo", "proximo"),)

    factura_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("facturas.id", ondelete="CASCADE"), primary_key=True)
    # Alegra devuelve el mismo documento si se repite con la misma clave.
    clave: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, default=uuid.uuid4)
    intentos: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    proximo: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    error: Mapped[str | None] = mapped_column(Text)
