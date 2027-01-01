import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from src.application.compra_service import CompraService
from src.application.precios_compra import PreciosCompra
from src.core.dependencies import CurrentTenant
from src.domain.compra import (
    AnularCompraRequest,
    AsignarProductosRequest,
    CompraManualRequest,
    CompraPorCufeRequest,
    CompraResponse,
    ComprasResponse,
    EstadoCompra,
    PrecioAnteriorDeProducto,
    PreciosAnterioresRequest,
    PreciosProductoResponse,
)
from src.infrastructure.db.session import get_db
from src.presentation.routes.tenant_inventario import con_punto_venta

router = APIRouter(prefix="/api/v1/tenant/compras", tags=["tenant"])


@router.get("", response_model=ComprasResponse)
def listar_compras(
    search: str | None = Query(None, max_length=100),
    estado: EstadoCompra | None = None,
    pagina: int = Query(1, ge=1, le=100_000),
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(con_punto_venta),
):
    return CompraService(db).listar(tenant.empresa_id, search=search, estado=estado, pagina=pagina)


@router.post("", response_model=CompraResponse, status_code=status.HTTP_201_CREATED)
def crear_compra(
    body: CompraManualRequest, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    return CompraService(db).crear(tenant.empresa_id, body, tenant.id)


@router.post("/por-cufe", response_model=CompraResponse, status_code=status.HTTP_201_CREATED)
def crear_compra_por_cufe(
    body: CompraPorCufeRequest, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    return CompraService(db).crear_por_cufe(tenant.empresa_id, body, tenant.id)


@router.post("/precios-anteriores", response_model=list[PrecioAnteriorDeProducto])
def consultar_precios_anteriores(
    body: PreciosAnterioresRequest, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    return CompraService(db).precios_anteriores(tenant.empresa_id, body)


@router.get("/precios/{producto_id}", response_model=PreciosProductoResponse)
def historial_de_precios(
    producto_id: uuid.UUID, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    return PreciosCompra(db).de_producto(tenant.empresa_id, producto_id)


@router.get("/{compra_id}", response_model=CompraResponse)
def obtener_compra(
    compra_id: uuid.UUID, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    return CompraService(db).detalle(tenant.empresa_id, compra_id)


@router.put("/{compra_id}", response_model=CompraResponse)
def actualizar_compra(
    compra_id: uuid.UUID,
    body: CompraManualRequest,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(con_punto_venta),
):
    return CompraService(db).actualizar(tenant.empresa_id, compra_id, body)


@router.put("/{compra_id}/productos", response_model=CompraResponse)
def asignar_productos(
    compra_id: uuid.UUID,
    body: AsignarProductosRequest,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(con_punto_venta),
):
    return CompraService(db).asignar(tenant.empresa_id, compra_id, body)


@router.delete("/{compra_id}", status_code=status.HTTP_204_NO_CONTENT)
def eliminar_borrador(
    compra_id: uuid.UUID, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    CompraService(db).eliminar(tenant.empresa_id, compra_id)


@router.post("/{compra_id}/confirmar", response_model=CompraResponse)
def confirmar_compra(
    compra_id: uuid.UUID, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    return CompraService(db).confirmar(tenant.empresa_id, compra_id, tenant.id)


@router.post("/{compra_id}/anular", response_model=CompraResponse)
def anular_compra(
    compra_id: uuid.UUID,
    body: AnularCompraRequest,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(con_punto_venta),
):
    return CompraService(db).anular(tenant.empresa_id, compra_id, body, tenant.id)
