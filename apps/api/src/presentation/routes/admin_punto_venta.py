import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from src.application.catalogo_punto_venta_service import CatalogoPuntoVentaService
from src.core.dependencies import get_current_admin
from src.domain.punto_venta import (
    BolsaCatalogoRequest,
    BolsaCatalogoResponse,
    PlanPuntoVentaRequest,
    PlanPuntoVentaResponse,
)
from src.infrastructure.db.session import get_db

router = APIRouter(
    prefix="/api/v1/admin/punto-venta", tags=["punto-venta"], dependencies=[Depends(get_current_admin)]
)


@router.get("/planes", response_model=list[PlanPuntoVentaResponse])
def listar_planes(db: Session = Depends(get_db)):
    return CatalogoPuntoVentaService(db).listar_planes()


@router.post("/planes", response_model=PlanPuntoVentaResponse, status_code=201)
def crear_plan(body: PlanPuntoVentaRequest, db: Session = Depends(get_db)):
    return CatalogoPuntoVentaService(db).crear_plan(body)


@router.put("/planes/{plan_id}", response_model=PlanPuntoVentaResponse)
def actualizar_plan(plan_id: uuid.UUID, body: PlanPuntoVentaRequest, db: Session = Depends(get_db)):
    return CatalogoPuntoVentaService(db).actualizar_plan(plan_id, body)


@router.get("/bolsas", response_model=list[BolsaCatalogoResponse])
def listar_bolsas(db: Session = Depends(get_db)):
    return CatalogoPuntoVentaService(db).listar_bolsas()


@router.post("/bolsas", response_model=BolsaCatalogoResponse, status_code=201)
def crear_bolsa(body: BolsaCatalogoRequest, db: Session = Depends(get_db)):
    return CatalogoPuntoVentaService(db).crear_bolsa(body)


@router.put("/bolsas/{bolsa_id}", response_model=BolsaCatalogoResponse)
def actualizar_bolsa(bolsa_id: uuid.UUID, body: BolsaCatalogoRequest, db: Session = Depends(get_db)):
    return CatalogoPuntoVentaService(db).actualizar_bolsa(bolsa_id, body)
