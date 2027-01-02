import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from src.infrastructure.db.session import Base

NOMBRE_CAJA_PRINCIPAL = "Caja principal"


class Caja(Base):
    """Caja de Punto de venta de una empresa. Cada una tiene su propia
    resolucion (ResolucionDian.caja_id) y sus facturas la llevan en
    Factura.caja_id. Por ahora solo se crea la principal, al vender el
    primer plan de Punto de venta."""

    __tablename__ = "cajas"
    __table_args__ = (UniqueConstraint("empresa_id", "nombre", name="uq_cajas_empresa_nombre"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    nombre: Mapped[str] = mapped_column(String(100), nullable=False)
    # Numero de la ultima remision: van aparte de las facturas.
    consecutivo_remision: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
