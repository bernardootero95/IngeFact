import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, Integer, Numeric, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from src.infrastructure.db.session import Base


class PlanPuntoVenta(Base):
    """Catalogo de planes de Punto de venta que vende el admin. Un cambio
    aqui no altera lo ya vendido: la Suscripcion y la VentaPaquete copian los
    datos del plan al momento de la venta."""

    __tablename__ = "planes_punto_venta"
    __table_args__ = (
        CheckConstraint("documentos_mes > 0", name="ck_planes_punto_venta_documentos"),
        CheckConstraint("precio_anual >= 0", name="ck_planes_punto_venta_precio"),
        CheckConstraint("max_cajas > 0 AND max_sedes > 0", name="ck_planes_punto_venta_limites"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    nombre: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    descripcion: Mapped[str | None] = mapped_column(String(300))
    documentos_mes: Mapped[int] = mapped_column(Integer, nullable=False)
    precio_anual: Mapped[float] = mapped_column(Numeric(14, 2), nullable=False)
    # Hoy solo existe la caja principal; quedan guardados para cuando una
    # empresa pueda tener varias cajas y sedes.
    max_cajas: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    max_sedes: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    activo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, server_default="true")

    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
