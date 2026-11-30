from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from src.application.pasos_omitidos_service import PasosOmitidosService
from src.application.tenant_actividad_service import TenantActividadService
from src.application.tenant_dashboard_service import TenantDashboardService
from src.core.dependencies import CurrentTenant, get_current_tenant
from src.core.tiempo import hoy_colombia
from src.domain.tenant_actividad import TenantActividadResponse
from src.domain.tenant_dashboard import PasosOmitidosResponse, TenantDashboardResponse
from src.infrastructure.db.session import get_db

router = APIRouter(prefix="/api/v1/tenant/dashboard", tags=["dashboard"])


@router.get("", response_model=TenantDashboardResponse)
def obtener_kpis(
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(get_current_tenant),
):
    """KPIs del panel del tenant: facturacion del mes y del anterior (solo
    facturas aceptadas por la DIAN, mes calendario de Colombia), conteos de
    clientes y productos y si ya hay resolucion y facturas, para el checklist
    de configuracion."""
    return TenantDashboardService(db).obtener(tenant.empresa_id, hoy_colombia())


@router.get("/actividad", response_model=TenantActividadResponse)
def obtener_actividad(
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(get_current_tenant),
):
    """Ultimos 5 documentos (facturas, notas y documentos soporte) y alertas:
    rechazados, en validacion DIAN, borradores, facturas recibidas sin evento
    y resoluciones por agotarse o vencer. Endpoint aparte para que el panel
    pinte los KPIs sin esperar estas consultas."""
    return TenantActividadService(db).obtener(tenant.empresa_id, hoy_colombia())


@router.put("/pasos-omitidos/{paso}", response_model=PasosOmitidosResponse)
def omitir_paso(
    paso: str,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(get_current_tenant),
):
    """Marca un paso del checklist de primeros pasos como omitido (p. ej. la
    resolucion para una empresa que solo usa aceptacion). Idempotente. La
    habilitacion DIAN no se puede omitir (422)."""
    return PasosOmitidosResponse(pasos_omitidos=PasosOmitidosService(db).omitir(tenant.empresa_id, paso))


@router.delete("/pasos-omitidos/{paso}", response_model=PasosOmitidosResponse)
def restaurar_paso(
    paso: str,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(get_current_tenant),
):
    """Deshace la omision: el paso vuelve a contar como pendiente si no esta hecho."""
    return PasosOmitidosResponse(pasos_omitidos=PasosOmitidosService(db).restaurar(tenant.empresa_id, paso))
