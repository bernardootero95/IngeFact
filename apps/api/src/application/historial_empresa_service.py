import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.core.dependencies import CurrentAdmin
from src.infrastructure.db.models import HistorialEmpresa

PLAN_NUEVO = "plan_nuevo"
PLAN_RENOVADO = "plan_renovado"
PLAN_AMPLIADO = "plan_ampliado"
PLAN_CORREGIDO = "plan_corregido"
BOLSA_VENDIDA = "bolsa_vendida"
EMPRESA_SUSPENDIDA = "empresa_suspendida"
EMPRESA_REACTIVADA = "empresa_reactivada"

LIMITE_HISTORIAL = 200


class HistorialEmpresaService:
    def __init__(self, db: Session):
        self.db = db

    def registrar(
        self, empresa_id: uuid.UUID, accion: str, detalle: dict | None = None, admin: CurrentAdmin | None = None
    ) -> None:
        """Agrega el movimiento sin hacer commit: queda en la misma
        transaccion del cambio que describe."""
        self.db.add(
            HistorialEmpresa(
                empresa_id=empresa_id,
                admin_id=admin.id if admin else None,
                admin_email=admin.email if admin else None,
                accion=accion,
                detalle=detalle or {},
            )
        )

    def listar(self, empresa_id: uuid.UUID) -> list[HistorialEmpresa]:
        return list(
            self.db.execute(
                select(HistorialEmpresa)
                .where(HistorialEmpresa.empresa_id == empresa_id)
                .order_by(HistorialEmpresa.creado.desc())
                .limit(LIMITE_HISTORIAL)
            ).scalars()
        )


def foto_del_plan(suscripcion) -> dict:
    """Lo que hay que recordar de un paquete para explicar un cambio."""
    return {
        "plan": suscripcion.plan_nombre,
        "max_documentos": suscripcion.max_documentos,
        "fecha_inicio": suscripcion.fecha_inicio.isoformat(),
        "fecha_fin": suscripcion.fecha_fin.isoformat(),
    }
