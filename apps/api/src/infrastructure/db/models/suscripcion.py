import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Index, Integer, String, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.domain.producto_suscripcion import PRODUCTO_DOCUMENTOS
from src.infrastructure.db.session import Base


class Suscripcion(Base):
    """Paquete vigente de una empresa. Puede tener a lo sumo uno activo por
    producto (blindado con un indice unico parcial): `documentos`, cuyo cupo
    cubre todo el periodo, y `punto_venta`, cuyo cupo es mensual y cuenta
    desde la fecha de compra (ver domain/periodo_mensual.py)."""

    __tablename__ = "suscripciones"
    __table_args__ = (
        Index(
            "ix_suscripciones_empresa_activa",
            "empresa_id",
            "producto",
            unique=True,
            postgresql_where=text("estado = 'activa'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    producto: Mapped[str] = mapped_column(
        String(20), nullable=False, default=PRODUCTO_DOCUMENTOS, server_default=PRODUCTO_DOCUMENTOS
    )
    # Documentos: cupo de todo el periodo. Punto de venta: cupo de cada mes.
    max_documentos: Mapped[int] = mapped_column(Integer, nullable=False)
    # Columna legacy: nunca se incrementa en el codigo (hallazgo 2026-09-09,
    # ver memoria del proyecto) -- el conteo real se calcula on-the-fly en
    # SuscripcionService.contar_documentos_usados. No se elimina para evitar
    # una migracion sin necesidad real; simplemente ya no se lee.
    documentos_usados: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    fecha_inicio: Mapped[date] = mapped_column(Date, nullable=False)
    fecha_fin: Mapped[date] = mapped_column(Date, nullable=False)
    # Momento de la renovacion: los documentos enviados antes, incluso el mismo
    # dia, ya se descontaron del paquete anterior. Vacio = cuenta desde el
    # inicio del dia de fecha_inicio.
    inicio_conteo: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    estado: Mapped[str] = mapped_column(String(20), nullable=False, default="activa")
    # Evita reenviar el aviso de cuota por agotarse en cada documento nuevo
    # una vez cruzado el umbral -- se resetea en cada cambiar_plan().
    alerta_cuota_enviada: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    # Solo Punto de venta. El plan se copia para que editar el catalogo no
    # cambie lo ya vendido.
    plan_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("planes_punto_venta.id", ondelete="SET NULL"))
    plan_nombre: Mapped[str | None] = mapped_column(String(100))
    max_cajas: Mapped[int | None] = mapped_column(Integer)
    max_sedes: Mapped[int | None] = mapped_column(Integer)
    # Desde cuando se calcula lo gastado de las bolsas: lo anterior ya quedo
    # liquidado en BolsaEmpresa.consumida. Vacio = desde el inicio del plan.
    bolsas_desde: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Mes (su primer dia) del que ya se aviso que el cupo se esta agotando.
    alerta_cuota_mes: Mapped[date | None] = mapped_column(Date)

    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    empresa: Mapped["Empresa"] = relationship(back_populates="suscripciones")  # noqa: F821
