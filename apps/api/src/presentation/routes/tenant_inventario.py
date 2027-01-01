import uuid

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from src.application.importacion_inventario_service import ImportacionInventarioService
from src.application.inventario_service import InventarioService, exigir_punto_venta
from src.core.dependencies import CurrentTenant, get_current_tenant
from src.domain.importacion_inventario import ResultadoInventarioResponse, RevisionInventarioResponse
from src.domain.importacion_terceros import ArchivoTercerosRequest
from src.domain.inventario import (
    AjusteInventarioRequest,
    ConfiguracionInventario,
    ConsultaFaltantesRequest,
    DetalleExistenciaResponse,
    ExistenciaMinimaRequest,
    FaltantesResponse,
    FiltroInventario,
    IniciarExistenciaRequest,
    InventarioResponse,
    MovimientosResponse,
)
from src.infrastructure.db.session import get_db

MEDIA_TYPE_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _con_punto_venta(
    db: Session = Depends(get_db), tenant: CurrentTenant = Depends(get_current_tenant)
) -> CurrentTenant:
    exigir_punto_venta(db, tenant.empresa_id)
    return tenant


router = APIRouter(prefix="/api/v1/tenant/inventario", tags=["tenant"])
Pagina = Query(1, ge=1, le=100_000)


@router.get("", response_model=InventarioResponse)
def listar_inventario(
    search: str | None = Query(None, max_length=100),
    filtro: FiltroInventario = "todos",
    pagina: int = Pagina,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(_con_punto_venta),
):
    return InventarioService(db).listar(tenant.empresa_id, search=search, filtro=filtro, pagina=pagina)


@router.get("/configuracion", response_model=ConfiguracionInventario)
def obtener_configuracion(db: Session = Depends(get_db), tenant: CurrentTenant = Depends(_con_punto_venta)):
    return InventarioService(db).configuracion(tenant.empresa_id)


@router.put("/configuracion", response_model=ConfiguracionInventario)
def guardar_configuracion(
    body: ConfiguracionInventario, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(_con_punto_venta)
):
    return InventarioService(db).configurar(tenant.empresa_id, body)


@router.post("/faltantes", response_model=FaltantesResponse)
def consultar_faltantes(
    body: ConsultaFaltantesRequest, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(_con_punto_venta)
):
    """Lo que se quiere vender y no hay, para avisar antes de enviar la factura."""
    return InventarioService(db).faltantes(tenant.empresa_id, body)


@router.get("/importacion/plantilla")
def descargar_plantilla(db: Session = Depends(get_db), tenant: CurrentTenant = Depends(_con_punto_venta)):
    return Response(
        content=ImportacionInventarioService(db).plantilla(tenant.empresa_id),
        media_type=MEDIA_TYPE_XLSX,
        headers={"Content-Disposition": 'attachment; filename="existencias-iniciales-ingefact.xlsx"'},
    )


@router.post("/importacion/revision", response_model=RevisionInventarioResponse)
def revisar_importacion(
    body: ArchivoTercerosRequest, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(_con_punto_venta)
):
    return ImportacionInventarioService(db).revisar(tenant.empresa_id, body)


@router.post("/importacion", response_model=ResultadoInventarioResponse)
def importar(
    body: ArchivoTercerosRequest, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(_con_punto_venta)
):
    return ImportacionInventarioService(db).importar(tenant.empresa_id, body, tenant.id)


@router.get("/{producto_id}", response_model=DetalleExistenciaResponse)
def obtener_existencia(
    producto_id: uuid.UUID, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(_con_punto_venta)
):
    return InventarioService(db).detalle(tenant.empresa_id, producto_id)


@router.get("/{producto_id}/movimientos", response_model=MovimientosResponse)
def listar_movimientos(
    producto_id: uuid.UUID,
    pagina: int = Pagina,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(_con_punto_venta),
):
    return InventarioService(db).movimientos(tenant.empresa_id, producto_id, pagina)


@router.post("/{producto_id}/inicio", response_model=DetalleExistenciaResponse, status_code=201)
def iniciar_existencia(
    producto_id: uuid.UUID,
    body: IniciarExistenciaRequest,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(_con_punto_venta),
):
    return InventarioService(db).iniciar(tenant.empresa_id, producto_id, body, tenant.id)


@router.post("/{producto_id}/ajustes", response_model=DetalleExistenciaResponse, status_code=201)
def ajustar_existencia(
    producto_id: uuid.UUID,
    body: AjusteInventarioRequest,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(_con_punto_venta),
):
    return InventarioService(db).ajustar(tenant.empresa_id, producto_id, body, tenant.id)


@router.put("/{producto_id}/minima", response_model=DetalleExistenciaResponse)
def cambiar_existencia_minima(
    producto_id: uuid.UUID,
    body: ExistenciaMinimaRequest,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(_con_punto_venta),
):
    return InventarioService(db).cambiar_minima(tenant.empresa_id, producto_id, body.minima)


@router.delete("/{producto_id}", status_code=204)
def dejar_de_controlar(
    producto_id: uuid.UUID, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(_con_punto_venta)
):
    InventarioService(db).dejar_de_controlar(tenant.empresa_id, producto_id)
