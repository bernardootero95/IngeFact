import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, Numeric, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from src.infrastructure.db.session import Base


class BolsaCatalogo(Base):
    """Bolsa de documentos que el admin le vende a una empresa con Punto de
    venta: se gasta cuando se agota el cupo del mes."""

    __tablename__ = "bolsas_catalogo"
    __table_args__ = (
        CheckConstraint("cantidad > 0", name="ck_bolsas_catalogo_cantidad"),
        CheckConstraint("precio >= 0", name="ck_bolsas_catalogo_precio"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    nombre: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    cantidad: Mapped[int] = mapped_column(Integer, nullable=False)
    precio: Mapped[float] = mapped_column(Numeric(14, 2), nullable=False)
    activo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")

    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class BolsaEmpresa(Base):
    """Bolsa comprada por una empresa. `consumida` solo guarda lo gastado en
    meses ya liquidados (ver application/bolsas_service.py); lo gastado desde
    entonces se calcula contando documentos, igual que el cupo."""

    __tablename__ = "bolsas_empresa"
    __table_args__ = (
        CheckConstraint("consumida >= 0 AND consumida <= cantidad", name="ck_bolsas_empresa_consumida"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False, index=True
    )
    nombre: Mapped[str] = mapped_column(String(100), nullable=False)
    cantidad: Mapped[int] = mapped_column(Integer, nullable=False)
    consumida: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
