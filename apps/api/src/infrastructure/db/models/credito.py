import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, Numeric, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.domain.medio_pago import MEDIOS_PAGO
from src.infrastructure.db.session import Base

_MEDIOS_SQL = ", ".join(f"'{medio}'" for medio in MEDIOS_PAGO)


class CuentaCobrar(Base):
    """Lo que un cliente quedo debiendo de una factura o de una venta de la caja
    (que puede ser remision, sin factura). El saldo no
    se guarda: sale de las notas y los abonos (ver SaldosCredito). Solo cuenta
    mientras la factura siga enviada o aceptada."""

    __tablename__ = "cuentas_cobrar"
    __table_args__ = (
        CheckConstraint("valor > 0", name="ck_cuentas_cobrar_valor"),
        CheckConstraint("factura_id IS NOT NULL OR venta_id IS NOT NULL", name="ck_cuentas_cobrar_origen"),
        UniqueConstraint("factura_id", name="uq_cuentas_cobrar_factura"),
        UniqueConstraint("venta_id", name="uq_cuentas_cobrar_venta"),
        Index("ix_cuentas_cobrar_empresa_cliente", "empresa_id", "cliente_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    cliente_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clientes.id"), nullable=False)
    factura_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("facturas.id", ondelete="CASCADE"))
    venta_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("ventas.id", ondelete="CASCADE"))
    fecha: Mapped[date] = mapped_column(Date, nullable=False)
    vencimiento: Mapped[date] = mapped_column(Date, nullable=False)
    valor: Mapped[Decimal] = mapped_column(Numeric(16, 2), nullable=False)
    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Abono(Base):
    """Dinero que entrega un cliente por lo que debe. No se edita: se anula."""

    __tablename__ = "abonos"
    __table_args__ = (
        CheckConstraint("valor > 0", name="ck_abonos_valor"),
        CheckConstraint(f"medio IN ({_MEDIOS_SQL})", name="ck_abonos_medio"),
        Index("ix_abonos_empresa_cliente", "empresa_id", "cliente_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    cliente_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clientes.id"), nullable=False)
    fecha: Mapped[date] = mapped_column(Date, nullable=False)
    valor: Mapped[Decimal] = mapped_column(Numeric(16, 2), nullable=False)
    medio: Mapped[str] = mapped_column(String(20), nullable=False)
    nota: Mapped[str | None] = mapped_column(String(300))
    usuario_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("usuarios_empresas.id", ondelete="SET NULL"))
    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    anulado: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    motivo_anulacion: Mapped[str | None] = mapped_column(String(300))

    cliente: Mapped["Cliente"] = relationship()  # noqa: F821
    usuario: Mapped["UsuarioEmpresa | None"] = relationship()  # noqa: F821
    aplicaciones: Mapped[list["AbonoAplicacion"]] = relationship(cascade="all, delete-orphan")


class AbonoAplicacion(Base):
    """Cuanto de un abono pago cada cuenta."""

    __tablename__ = "abono_aplicaciones"
    __table_args__ = (
        CheckConstraint("valor > 0", name="ck_abono_aplicaciones_valor"),
        UniqueConstraint("abono_id", "cuenta_id", name="uq_abono_aplicaciones"),
        Index("ix_abono_aplicaciones_cuenta", "cuenta_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    abono_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("abonos.id", ondelete="CASCADE"), nullable=False)
    cuenta_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cuentas_cobrar.id", ondelete="CASCADE"), nullable=False)
    valor: Mapped[Decimal] = mapped_column(Numeric(16, 2), nullable=False)
