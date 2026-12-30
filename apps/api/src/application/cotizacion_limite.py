"""Limite de cotizaciones: el doble de los documentos del paquete.

Cuentan las emitidas en el periodo del plan que no terminaron en una factura
enviada a la DIAN. Una factura en borrador no libera el cupo (bastaria crearla
y borrarla), y eliminar la cotizacion tampoco: ya se pudo descargar o enviar."""

import uuid

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.application.suscripcion_service import obtener_suscripcion_activa, periodo_de_conteo, verificar_plan_vigente
from src.domain.cotizacion import COTIZACIONES_POR_DOCUMENTO, LimiteCotizacionesResponse
from src.infrastructure.db.models import Cotizacion, Factura

ESTADOS_FACTURA_ENVIADA = ("enviada", "aceptada", "anulada")


def limite_cotizaciones(db: Session, empresa_id: uuid.UUID) -> LimiteCotizacionesResponse:
    suscripcion = obtener_suscripcion_activa(db, empresa_id)
    if suscripcion is None:
        return LimiteCotizacionesResponse(maximo=0, usadas=0, disponibles=0)
    inicio, fin = periodo_de_conteo(suscripcion)
    usadas = db.execute(
        select(func.count())
        .select_from(Cotizacion)
        .outerjoin(Factura, Cotizacion.factura_id == Factura.id)
        .where(
            Cotizacion.empresa_id == empresa_id,
            Cotizacion.fecha_emision >= inicio,
            Cotizacion.fecha_emision <= fin,
            func.coalesce(Factura.estado, "").not_in(ESTADOS_FACTURA_ENVIADA),
        )
    ).scalar_one()
    maximo = suscripcion.max_documentos * COTIZACIONES_POR_DOCUMENTO
    return LimiteCotizacionesResponse(maximo=maximo, usadas=usadas, disponibles=max(maximo - usadas, 0))


def verificar_limite_cotizaciones(db: Session, empresa_id: uuid.UUID) -> None:
    verificar_plan_vigente(db, empresa_id)
    limite = limite_cotizaciones(db, empresa_id)
    if limite.disponibles == 0:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Llegaste al límite de {limite.maximo} cotizaciones sin facturar de tu plan. "
            "Factura las que ya aceptaron tus clientes o amplía tu paquete para emitir más.",
        )
