from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from src.application.conciliacion_alegra_service import ConciliacionAlegraService, acumular
from src.application.documentos_alegra import NOMBRE_TIPO
from src.core.dependencies import CurrentAdmin, get_current_admin
from src.domain.conciliacion_alegra import (
    MAX_MESES_HISTORICO,
    DetalleMesResponse,
    GuardarConciliacionRequest,
    HistoricoResponse,
)
from src.infrastructure.db.session import get_db

router = APIRouter(prefix="/api/v1/admin/conciliacion", tags=["conciliacion"])

MEDIA_TYPE_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


@router.get("/historico", response_model=HistoricoResponse)
def historico(
    meses: int = Query(default=12, ge=1, le=MAX_MESES_HISTORICO),
    anio: int | None = Query(default=None, ge=2000, le=2100),
    db: Session = Depends(get_db),
    _admin: CurrentAdmin = Depends(get_current_admin),
):
    """Documentos emitidos, finanzas y lo cobrado por Alegra, mes a mes, con
    el acumulado del periodo. Con `anio` devuelve ese anio (enero hasta el
    mes actual); si no, los ultimos `meses` meses."""
    servicio = ConciliacionAlegraService(db)
    resumenes = servicio.historico_anual(anio) if anio is not None else servicio.historico(meses)
    return {
        "meses": resumenes,
        "acumulado": acumular(resumenes),
        "anios_disponibles": servicio.anios_disponibles(),
        "nombres_tipo": NOMBRE_TIPO,
    }


@router.get("/{mes}", response_model=DetalleMesResponse)
def detalle(mes: str, db: Session = Depends(get_db), _admin: CurrentAdmin = Depends(get_current_admin)):
    """Cada documento cobrable del mes, por empresa y por tipo."""
    return {**ConciliacionAlegraService(db).detalle(mes), "nombres_tipo": NOMBRE_TIPO}


@router.put("/{mes}", response_model=DetalleMesResponse)
def guardar(
    mes: str,
    payload: GuardarConciliacionRequest,
    db: Session = Depends(get_db),
    _admin: CurrentAdmin = Depends(get_current_admin),
):
    """Guarda lo que dice la factura de Alegra del mes y el costo real del servidor."""
    datos = ConciliacionAlegraService(db).guardar(
        mes,
        documentos_facturados=payload.documentos_facturados,
        valor_facturado=payload.valor_facturado,
        costo_servidor=payload.costo_servidor,
        notas=payload.notas,
    )
    return {**datos, "nombres_tipo": NOMBRE_TIPO}


@router.get("/{mes}/excel")
def descargar_excel(mes: str, db: Session = Depends(get_db), _admin: CurrentAdmin = Depends(get_current_admin)):
    contenido = ConciliacionAlegraService(db).libro_excel(mes)
    return Response(
        content=contenido,
        media_type=MEDIA_TYPE_XLSX,
        headers={"Content-Disposition": f'attachment; filename="ingefact-conciliacion-alegra-{mes}.xlsx"'},
    )
