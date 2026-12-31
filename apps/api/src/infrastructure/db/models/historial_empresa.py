import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from src.infrastructure.db.session import Base


class HistorialEmpresa(Base):
    """Que hizo el equipo de IngeFact con los paquetes y el estado de una
    empresa, quien y cuando. El correo se copia para que el registro siga
    diciendo quien fue aunque ese usuario ya no exista."""

    __tablename__ = "historial_empresas"
    __table_args__ = (Index("ix_historial_empresas_empresa_creado", "empresa_id", "creado"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    admin_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("usuarios_admin.id", ondelete="SET NULL"))
    admin_email: Mapped[str | None] = mapped_column(String(200))
    accion: Mapped[str] = mapped_column(String(40), nullable=False)
    detalle: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict, server_default="{}")
    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
