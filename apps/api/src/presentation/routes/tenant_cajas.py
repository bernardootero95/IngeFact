import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from src.application.caja_service import CajaService
from src.application.resolucion_dian_service import ResolucionDianService
from src.core.dependencies import CurrentTenant, get_current_tenant
from src.domain.punto_venta import CajaResponse
from src.domain.resolucion_dian import GuardarResolucionDianRequest, ResolucionDianResponse
from src.infrastructure.db.models import Caja
from src.infrastructure.db.session import get_db

router = APIRouter(prefix="/api/v1/tenant/cajas", tags=["tenant"])


def _mi_caja(
    caja_id: uuid.UUID,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(get_current_tenant),
) -> Caja:
    return CajaService(db).obtener(tenant.empresa_id, caja_id)


@router.get("", response_model=list[CajaResponse])
def listar_cajas(db: Session = Depends(get_db), tenant: CurrentTenant = Depends(get_current_tenant)):
    return CajaService(db).listar(tenant.empresa_id)


@router.get("/{caja_id}/resolucion", response_model=ResolucionDianResponse)
def obtener_resolucion(db: Session = Depends(get_db), caja: Caja = Depends(_mi_caja)):
    return ResolucionDianResponse.from_model(ResolucionDianService(db).obtener_o_404(caja.empresa_id, caja.id))


@router.put("/{caja_id}/resolucion", response_model=ResolucionDianResponse)
def guardar_resolucion(
    body: GuardarResolucionDianRequest, db: Session = Depends(get_db), caja: Caja = Depends(_mi_caja)
):
    return ResolucionDianResponse.from_model(ResolucionDianService(db).guardar(caja.empresa_id, body, caja.id))


@router.post("/{caja_id}/resolucion/validar", response_model=ResolucionDianResponse)
def validar_resolucion(db: Session = Depends(get_db), caja: Caja = Depends(_mi_caja)):
    return ResolucionDianResponse.from_model(ResolucionDianService(db).validar_ante_alegra(caja.empresa_id, caja.id))
