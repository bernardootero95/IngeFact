import uuid

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from src.application.suscripcion_service import verificar_plan_vigente
from src.domain.producto_suscripcion import PRODUCTO_PUNTO_VENTA
from src.domain.remision import (
    AVISO_REMISION,
    VERSION_AVISO_REMISION,
    ConfiguracionPuntoVentaResponse,
    ConfigurarRemisionesRequest,
)
from src.infrastructure.db.models import AceptacionLegal, Empresa

MAX_USER_AGENT = 500


class ConfiguracionPuntoVentaService:
    def __init__(self, db: Session):
        self.db = db

    def obtener(self, empresa_id: uuid.UUID) -> ConfiguracionPuntoVentaResponse:
        empresa = self.db.get(Empresa, empresa_id)
        return ConfiguracionPuntoVentaResponse(
            remisiones_activas=empresa.remisiones_activas,
            control_credito=empresa.control_credito,
            aviso_remision=AVISO_REMISION,
            version_aviso=VERSION_AVISO_REMISION,
        )

    def configurar_control_credito(self, empresa_id: uuid.UUID, activo: bool) -> ConfiguracionPuntoVentaResponse:
        """Apagarlo no borra nada: al volver a activarlo siguen los cupos, las
        cuentas y los abonos."""
        verificar_plan_vigente(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        self.db.get(Empresa, empresa_id).control_credito = activo
        self.db.commit()
        return self.obtener(empresa_id)

    def configurar_remisiones(
        self,
        empresa_id: uuid.UUID,
        data: ConfigurarRemisionesRequest,
        *,
        usuario_id: uuid.UUID,
        ip: str | None,
        user_agent: str | None,
    ) -> ConfiguracionPuntoVentaResponse:
        verificar_plan_vigente(self.db, empresa_id, PRODUCTO_PUNTO_VENTA)
        empresa = self.db.get(Empresa, empresa_id)
        if data.activas and not empresa.remisiones_activas:
            if data.version_aviso != VERSION_AVISO_REMISION:
                raise HTTPException(
                    status.HTTP_409_CONFLICT, "Para activar las remisiones debes leer y aceptar el aviso vigente."
                )
            # Cada activacion deja su constancia, con quien y cuando.
            self.db.add(
                AceptacionLegal(
                    usuario_id=usuario_id, empresa_id=empresa_id, version=VERSION_AVISO_REMISION, ip=ip,
                    user_agent=(user_agent or "")[:MAX_USER_AGENT] or None,
                )
            )
        empresa.remisiones_activas = data.activas
        self.db.commit()
        return self.obtener(empresa_id)
