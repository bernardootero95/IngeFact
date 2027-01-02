from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from src.application.configuracion_punto_venta_service import ConfiguracionPuntoVentaService
from src.core.dependencies import CurrentTenant
from src.domain.remision import (
    ConfiguracionPuntoVentaResponse,
    ConfigurarControlCreditoRequest,
    ConfigurarRemisionesRequest,
)
from src.infrastructure.db.session import get_db
from src.presentation.routes.tenant_inventario import con_punto_venta

router = APIRouter(prefix="/api/v1/tenant/punto-venta", tags=["tenant"])


@router.get("/configuracion", response_model=ConfiguracionPuntoVentaResponse)
def obtener_configuracion(db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)):
    return ConfiguracionPuntoVentaService(db).obtener(tenant.empresa_id)


@router.put("/control-credito", response_model=ConfiguracionPuntoVentaResponse)
def configurar_control_credito(
    body: ConfigurarControlCreditoRequest,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(con_punto_venta),
):
    return ConfiguracionPuntoVentaService(db).configurar_control_credito(tenant.empresa_id, body.activo)


@router.put("/remisiones", response_model=ConfiguracionPuntoVentaResponse)
def configurar_remisiones(
    body: ConfigurarRemisionesRequest,
    request: Request,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(con_punto_venta),
):
    return ConfiguracionPuntoVentaService(db).configurar_remisiones(
        tenant.empresa_id, body, usuario_id=tenant.id,
        ip=request.client.host if request.client else None, user_agent=request.headers.get("user-agent"),
    )
