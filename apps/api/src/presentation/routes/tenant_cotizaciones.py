import uuid

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from src.application.cotizacion_limite import limite_cotizaciones
from src.application.cotizacion_service import CotizacionService
from src.core.dependencies import CurrentTenant, get_current_tenant
from src.core.tiempo import hoy_colombia
from src.domain.cotizacion import (
    CotizacionListItemResponse,
    CotizacionResponse,
    GuardarCotizacionRequest,
    LimiteCotizacionesResponse,
    ResponderCotizacionRequest,
)
from src.domain.envio_correo import EnviarPorCorreoRequest
from src.domain.factura import FacturaResponse
from src.infrastructure.db.session import get_db

router = APIRouter(prefix="/api/v1/tenant/cotizaciones", tags=["tenant"])


@router.get("", response_model=list[CotizacionListItemResponse])
def listar_cotizaciones(db: Session = Depends(get_db), tenant: CurrentTenant = Depends(get_current_tenant)):
    hoy = hoy_colombia()
    return [CotizacionListItemResponse.from_model(c, hoy) for c in CotizacionService(db).listar(tenant.empresa_id)]


# Antes de "/{cotizacion_id}": si no, "limite" se leeria como un id.
@router.get("/limite", response_model=LimiteCotizacionesResponse)
def obtener_limite(db: Session = Depends(get_db), tenant: CurrentTenant = Depends(get_current_tenant)):
    return limite_cotizaciones(db, tenant.empresa_id)


@router.get("/{cotizacion_id}", response_model=CotizacionResponse)
def obtener_cotizacion(
    cotizacion_id: uuid.UUID, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(get_current_tenant)
):
    return CotizacionResponse.from_model(CotizacionService(db).obtener(tenant.empresa_id, cotizacion_id), hoy_colombia())


@router.post("", response_model=CotizacionResponse, status_code=201)
def crear_cotizacion(
    body: GuardarCotizacionRequest,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(get_current_tenant),
):
    return CotizacionResponse.from_model(CotizacionService(db).crear(tenant.empresa_id, body), hoy_colombia())


@router.put("/{cotizacion_id}", response_model=CotizacionResponse)
def actualizar_cotizacion(
    cotizacion_id: uuid.UUID,
    body: GuardarCotizacionRequest,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(get_current_tenant),
):
    cotizacion = CotizacionService(db).actualizar(tenant.empresa_id, cotizacion_id, body)
    return CotizacionResponse.from_model(cotizacion, hoy_colombia())


@router.delete("/{cotizacion_id}", status_code=204)
def eliminar_cotizacion(
    cotizacion_id: uuid.UUID, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(get_current_tenant)
):
    CotizacionService(db).eliminar(tenant.empresa_id, cotizacion_id)


@router.post("/{cotizacion_id}/duplicar", response_model=CotizacionResponse, status_code=201)
def duplicar_cotizacion(
    cotizacion_id: uuid.UUID, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(get_current_tenant)
):
    return CotizacionResponse.from_model(CotizacionService(db).duplicar(tenant.empresa_id, cotizacion_id), hoy_colombia())


@router.post("/{cotizacion_id}/emitir", response_model=CotizacionResponse)
def emitir_cotizacion(
    cotizacion_id: uuid.UUID, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(get_current_tenant)
):
    return CotizacionResponse.from_model(CotizacionService(db).emitir(tenant.empresa_id, cotizacion_id), hoy_colombia())


@router.post("/{cotizacion_id}/respuesta", response_model=CotizacionResponse)
def responder_cotizacion(
    cotizacion_id: uuid.UUID,
    body: ResponderCotizacionRequest,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(get_current_tenant),
):
    cotizacion = CotizacionService(db).responder(tenant.empresa_id, cotizacion_id, body.estado)
    return CotizacionResponse.from_model(cotizacion, hoy_colombia())


@router.post("/{cotizacion_id}/facturar", response_model=FacturaResponse, status_code=201)
def facturar_cotizacion(
    cotizacion_id: uuid.UUID, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(get_current_tenant)
):
    return FacturaResponse.from_model(CotizacionService(db).facturar(tenant.empresa_id, cotizacion_id))


@router.get("/{cotizacion_id}/cotizacion.pdf")
def descargar_pdf(
    cotizacion_id: uuid.UUID, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(get_current_tenant)
):
    pdf = CotizacionService(db).generar_pdf(tenant.empresa_id, cotizacion_id)
    return Response(content=pdf, media_type="application/pdf")


@router.post("/{cotizacion_id}/enviar-correo", status_code=204)
def enviar_por_correo(
    cotizacion_id: uuid.UUID,
    body: EnviarPorCorreoRequest | None = None,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(get_current_tenant),
):
    CotizacionService(db).enviar_por_correo(tenant.empresa_id, cotizacion_id, body.correo if body else None)
