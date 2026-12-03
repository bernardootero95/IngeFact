from datetime import datetime

from sqlalchemy import DateTime, Integer, Numeric, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from src.infrastructure.db.session import Base


class ConciliacionAlegra(Base):
    """Lo que Alegra le facturo a IngeFact en un mes, escrito a mano por el
    admin desde su factura, para compararlo con los documentos que IngeFact
    registra como emitidos ese mes (ver documentos_alegra)."""

    __tablename__ = "conciliaciones_alegra"

    # Mes calendario en hora de Colombia, "AAAA-MM".
    mes: Mapped[str] = mapped_column(String(7), primary_key=True)
    documentos_facturados: Mapped[int | None] = mapped_column(Integer)
    valor_facturado: Mapped[float | None] = mapped_column(Numeric(14, 2))
    notas: Mapped[str | None] = mapped_column(Text)
    actualizado: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
