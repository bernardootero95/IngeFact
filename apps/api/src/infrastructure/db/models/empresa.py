import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, LargeBinary, String, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.infrastructure.db.session import Base


class Empresa(Base):
    __tablename__ = "empresas"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    razon_social: Mapped[str] = mapped_column(String(200), nullable=False)
    nombre_comercial: Mapped[str | None] = mapped_column(String(200))
    numero_identificacion: Mapped[str] = mapped_column(String(20), nullable=False, unique=True)
    digito_verificacion: Mapped[str] = mapped_column(String(1), nullable=False)
    tipo_identificacion: Mapped[str] = mapped_column(String(2), nullable=False, default="31")
    direccion: Mapped[str | None] = mapped_column(String(300))
    departamento: Mapped[str | None] = mapped_column(String(2))
    municipio: Mapped[str | None] = mapped_column(String(5))
    regimen: Mapped[str | None] = mapped_column(String(20))
    regimen_fiscal: Mapped[str | None] = mapped_column(String(2))
    tipo_organizacion: Mapped[str | None] = mapped_column(String(10))
    telefono: Mapped[str | None] = mapped_column(String(20))
    correo_electronico: Mapped[str | None] = mapped_column(String(200))
    id_alegra: Mapped[str | None] = mapped_column(String(50))
    notificacion_correo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    # Ver core/logo_empresa.py: PNG/JPEG de max 300 KB, se imprime en los
    # documentos solo si mostrar_logo esta activo.
    logo: Mapped[bytes | None] = mapped_column(LargeBinary, deferred=True)
    logo_mime: Mapped[str | None] = mapped_column(String(20))
    mostrar_logo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    estado: Mapped[str] = mapped_column(String(20), nullable=False, default="activo")
    # Pasos del checklist de primeros pasos que la empresa decidio omitir (ver
    # domain/tenant_dashboard.PASOS_OMITIBLES), p. ej. si solo usa aceptacion.
    pasos_omitidos: Mapped[list[str]] = mapped_column(
        JSONB, nullable=False, default=list, server_default="[]"
    )

    # Regla de inventario, igual en la caja y en la oficina: de entrada avisa y
    # deja vender.
    vender_sin_existencias: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )

    # Ventas de la caja sin factura electronica. Activarlas exige aceptar el
    # aviso legal (queda en aceptaciones_legales).
    remisiones_activas: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    # Con cupo, plazo y abonos por cliente. Apagado, las facturas a credito solo se envian.
    control_credito: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")

    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    eliminado: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    historial_estado_alegra: Mapped[list["CompanyStatus"]] = relationship(back_populates="empresa")
    usuarios: Mapped[list["UsuarioEmpresa"]] = relationship(back_populates="empresa")
    suscripciones: Mapped[list["Suscripcion"]] = relationship(back_populates="empresa")


class CompanyStatus(Base):
    """Historial de intentos de creacion/sincronizacion de la empresa contra Alegra."""

    __tablename__ = "company_status"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False)
    estado: Mapped[str] = mapped_column(String(30), nullable=False)
    detalle: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    creado: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    empresa: Mapped["Empresa"] = relationship(back_populates="historial_estado_alegra")
