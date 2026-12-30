import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.infrastructure.db.session import Base


class Cotizacion(Base):
    """Oferta comercial de un tenant. No va a la DIAN ni descuenta documentos
    del plan. Solo se guardan los estados que decide el usuario: "vencida" y
    "facturada" se deducen (ver domain/cotizacion.estado_visible)."""

    __tablename__ = "cotizaciones"
    __table_args__ = (
        CheckConstraint("estado IN ('borrador', 'emitida', 'aceptada', 'rechazada')", name="ck_cotizaciones_estado"),
        CheckConstraint("valida_hasta >= fecha", name="ck_cotizaciones_validez"),
        Index("ix_cotizaciones_empresa_consecutivo", "empresa_id", "consecutivo", unique=True),
        # Para contar las emitidas del periodo del plan (cotizacion_limite).
        Index("ix_cotizaciones_empresa_fecha_emision", "empresa_id", "fecha_emision"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    cliente_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clientes.id"), nullable=False)
    fecha: Mapped[date] = mapped_column(Date, nullable=False)
    valida_hasta: Mapped[date] = mapped_column(Date, nullable=False)
    # Se asignan al emitirla, nunca en el borrador.
    consecutivo: Mapped[int | None] = mapped_column(Integer)
    numero_completo: Mapped[str | None] = mapped_column(String(30))
    fecha_emision: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    estado: Mapped[str] = mapped_column(String(20), nullable=False, default="borrador")
    subtotal: Mapped[float] = mapped_column(Numeric(14, 2), nullable=False, default=0)
    total_impuestos: Mapped[float] = mapped_column(Numeric(14, 2), nullable=False, default=0)
    total: Mapped[float] = mapped_column(Numeric(14, 2), nullable=False, default=0)
    notas: Mapped[str | None] = mapped_column(Text)
    condiciones: Mapped[str | None] = mapped_column(Text)
    # Ultima factura creada desde esta cotizacion. Si ese borrador se elimina,
    # la cotizacion se puede volver a facturar.
    factura_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("facturas.id", ondelete="SET NULL"), unique=True)

    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    eliminado: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    cliente: Mapped["Cliente"] = relationship()  # noqa: F821
    factura: Mapped["Factura | None"] = relationship(back_populates="cotizacion")  # noqa: F821
    lineas: Mapped[list["CotizacionLinea"]] = relationship(
        back_populates="cotizacion", cascade="all, delete-orphan", order_by="CotizacionLinea.orden"
    )


class CotizacionLinea(Base):
    """Copia de los datos del producto al cotizar (mismo criterio que
    FacturaLinea): el precio ofrecido no cambia si se edita el catalogo."""

    __tablename__ = "cotizacion_lineas"
    __table_args__ = (
        CheckConstraint("cantidad > 0", name="ck_cotizacion_lineas_cantidad_positiva"),
        CheckConstraint("precio_unitario >= 0", name="ck_cotizacion_lineas_precio_no_negativo"),
        CheckConstraint(
            "valor_impuesto_excluido >= 0 AND valor_impuesto_excluido <= subtotal_linea",
            name="ck_cotizacion_lineas_valor_impuesto_excluido_rango",
        ),
        Index("ix_cotizacion_lineas_cotizacion", "cotizacion_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    cotizacion_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("cotizaciones.id", ondelete="CASCADE"), nullable=False
    )
    producto_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("productos.id"), nullable=False)
    orden: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    codigo: Mapped[str | None] = mapped_column(String(50))
    descripcion: Mapped[str] = mapped_column(String(255), nullable=False)
    unidad_medida: Mapped[str] = mapped_column(String(50), nullable=False)
    cantidad: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False)
    precio_unitario: Mapped[float] = mapped_column(Numeric(14, 2), nullable=False)
    tributo: Mapped[str | None] = mapped_column(String(50))
    tarifa_impuesto: Mapped[float] = mapped_column(Numeric(5, 2), nullable=False, default=0)
    subtotal_linea: Mapped[float] = mapped_column(Numeric(14, 2), nullable=False)
    valor_impuesto_excluido: Mapped[float] = mapped_column(Numeric(14, 2), nullable=False, default=0)
    impuesto_linea: Mapped[float] = mapped_column(Numeric(14, 2), nullable=False)
    total_linea: Mapped[float] = mapped_column(Numeric(14, 2), nullable=False)

    cotizacion: Mapped["Cotizacion"] = relationship(back_populates="lineas")


class ConsecutivoCotizacion(Base):
    """Contador interno por empresa (COT-1, COT-2...). Su fila tambien es el
    candado que serializa las emisiones de una empresa: el limite se revisa
    con la fila tomada, en la misma transaccion (CotizacionService.emitir)."""

    __tablename__ = "consecutivos_cotizaciones"

    empresa_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("empresas.id", ondelete="CASCADE"), primary_key=True
    )
    consecutivo_actual: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
