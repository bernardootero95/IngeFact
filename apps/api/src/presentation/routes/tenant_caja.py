import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, Query
from sqlalchemy.orm import Session

from src.application.cola_dian import enviar_en_segundo_plano
from src.application.productos_caja import ProductosCaja
from src.application.reenvio_venta import ReenvioVenta
from src.application.turno_service import TurnoService
from src.application.venta_service import VentaService
from src.application.ventas_consulta import VentasConsulta
from src.core.dependencies import CurrentTenant
from src.domain.caja import (
    AbrirTurnoRequest,
    ActualizarPrecioRequest,
    CambiosPrecioResponse,
    CerrarTurnoRequest,
    CrearVentaRequest,
    EstadoCajaResponse,
    FiltroVentas,
    MovimientoCajaRequest,
    ProductoCajaResponse,
    ProductosVigentesRequest,
    ReenviarVentaRequest,
    TurnoResponse,
    TurnosResponse,
    VentaResponse,
    VentasResponse,
)
from src.infrastructure.db.models import Venta
from src.infrastructure.db.session import get_db
from src.presentation.routes.tenant_inventario import con_punto_venta

router = APIRouter(prefix="/api/v1/tenant/caja", tags=["tenant"])
Pagina = Query(1, ge=1, le=100_000)
Busqueda = Query(None, max_length=100)


@router.get("", response_model=EstadoCajaResponse)
def obtener_estado(db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)):
    return VentasConsulta(db).estado_caja(tenant.empresa_id)


# --- Turnos ------------------------------------------------------------------


@router.get("/turnos", response_model=TurnosResponse)
def listar_turnos(
    pagina: int = Pagina, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    return TurnoService(db).listar(tenant.empresa_id, pagina)


@router.post("/turnos", response_model=TurnoResponse, status_code=201)
def abrir_turno(
    body: AbrirTurnoRequest, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    return TurnoService(db).abrir(tenant.empresa_id, body, tenant.id)


@router.get("/turnos/{turno_id}", response_model=TurnoResponse)
def obtener_turno(
    turno_id: uuid.UUID, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    return TurnoService(db).obtener(tenant.empresa_id, turno_id)


@router.post("/movimientos", response_model=TurnoResponse, status_code=201)
def registrar_movimiento(
    body: MovimientoCajaRequest, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    return TurnoService(db).registrar_movimiento(tenant.empresa_id, body, tenant.id)


@router.post("/cierre", response_model=TurnoResponse)
def cerrar_turno(
    body: CerrarTurnoRequest, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    return TurnoService(db).cerrar(tenant.empresa_id, body, tenant.id)


# --- Productos ---------------------------------------------------------------


@router.get("/productos", response_model=list[ProductoCajaResponse])
def buscar_productos(
    search: str | None = Busqueda, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    return ProductosCaja(db).buscar(tenant.empresa_id, search)


@router.post("/productos/vigentes", response_model=list[ProductoCajaResponse])
def consultar_vigentes(
    body: ProductosVigentesRequest, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    return ProductosCaja(db).vigentes(tenant.empresa_id, body.ids)


@router.put("/productos/{producto_id}/precio", response_model=ProductoCajaResponse)
def actualizar_precio(
    producto_id: uuid.UUID,
    body: ActualizarPrecioRequest,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(con_punto_venta),
):
    return ProductosCaja(db).actualizar_precio(tenant.empresa_id, producto_id, body.precio, tenant.id)


@router.get("/cambios-precio", response_model=CambiosPrecioResponse)
def listar_cambios_de_precio(
    pagina: int = Pagina, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    return ProductosCaja(db).cambios_de_precio(tenant.empresa_id, pagina)


# --- Ventas ------------------------------------------------------------------


def _responder(db: Session, venta: Venta, tareas: BackgroundTasks) -> VentaResponse:
    """La factura sale a la DIAN despues de responderle a la caja."""
    if venta.factura is not None and venta.factura.estado == "pendiente":
        tareas.add_task(enviar_en_segundo_plano, venta.factura_id)
    return VentasConsulta(db).detalle(venta)


@router.get("/ventas", response_model=VentasResponse)
def listar_ventas(
    filtro: FiltroVentas = "todas",
    turno_id: uuid.UUID | None = None,
    search: str | None = Busqueda,
    pagina: int = Pagina,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(con_punto_venta),
):
    return VentasConsulta(db).listar(
        tenant.empresa_id, filtro=filtro, turno_id=turno_id, search=search, pagina=pagina
    )


@router.post("/ventas", response_model=VentaResponse, status_code=201)
def crear_venta(
    body: CrearVentaRequest,
    tareas: BackgroundTasks,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(con_punto_venta),
):
    return _responder(db, VentaService(db).crear(tenant.empresa_id, body, tenant.id), tareas)


@router.get("/ventas/{venta_id}", response_model=VentaResponse)
def obtener_venta(
    venta_id: uuid.UUID, db: Session = Depends(get_db), tenant: CurrentTenant = Depends(con_punto_venta)
):
    consulta = VentasConsulta(db)
    return consulta.detalle(consulta.venta(tenant.empresa_id, venta_id))


@router.post("/ventas/{venta_id}/reenviar", response_model=VentaResponse)
def reenviar_venta(
    venta_id: uuid.UUID,
    body: ReenviarVentaRequest,
    tareas: BackgroundTasks,
    db: Session = Depends(get_db),
    tenant: CurrentTenant = Depends(con_punto_venta),
):
    return _responder(db, ReenvioVenta(db).reenviar(tenant.empresa_id, venta_id, body.cliente_id), tareas)
