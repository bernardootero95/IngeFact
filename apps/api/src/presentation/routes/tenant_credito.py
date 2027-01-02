import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from src.application.credito_service import CreditoService
from src.core.dependencies import CurrentTenant
from src.domain.credito import (
    AbonoRequest,
    AnularAbonoRequest,
    AutorizarCreditoRequest,
    CreditoDetalleResponse,
    CreditosResponse,
    FiltroCredito,
)
from src.infrastructure.db.session import get_db
from src.presentation.routes.tenant_inventario import con_punto_venta

router = APIRouter(prefix="/api/v1/tenant/creditos", tags=["tenant"])


@router.get("", response_model=CreditosResponse)
def listar_creditos(
    search: str | None = Query(None, max_length=100),
    filtro: FiltroCredito = "todos",
    pagina: int = Query(1, ge=1, le=100_000),
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(con_punto_venta),
):
    return CreditoService(db).listar(tenant.empresa_id, search=search, filtro=filtro, pagina=pagina)


@router.get("/clientes/{cliente_id}", response_model=CreditoDetalleResponse)
def obtener_credito(
    cliente_id: uuid.UUID, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    return CreditoService(db).detalle(tenant.empresa_id, cliente_id)


@router.put("/clientes/{cliente_id}", response_model=CreditoDetalleResponse)
def autorizar_credito(
    cliente_id: uuid.UUID,
    body: AutorizarCreditoRequest,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(con_punto_venta),
):
    return CreditoService(db).autorizar(tenant.empresa_id, cliente_id, body)


@router.post("/clientes/{cliente_id}/abonos", response_model=CreditoDetalleResponse, status_code=201)
def registrar_abono(
    cliente_id: uuid.UUID,
    body: AbonoRequest,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(con_punto_venta),
):
    return CreditoService(db).abonar(tenant.empresa_id, cliente_id, body, tenant.id)


@router.post("/abonos/{abono_id}/anular", response_model=CreditoDetalleResponse)
def anular_abono(
    abono_id: uuid.UUID,
    body: AnularAbonoRequest,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(con_punto_venta),
):
    return CreditoService(db).anular_abono(tenant.empresa_id, abono_id, body)
