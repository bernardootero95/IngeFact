import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.domain.punto_venta import CajaResponse
from src.infrastructure.db.models import Caja, ResolucionDian
from src.infrastructure.db.models.caja import NOMBRE_CAJA_PRINCIPAL


class CajaService:
    """Cajas de Punto de venta de una empresa. Por ahora solo la principal,
    que se crea al venderle su primer plan."""

    def __init__(self, db: Session):
        self.db = db

    def asegurar_principal(self, empresa_id: uuid.UUID) -> None:
        """Crea la caja principal si no tiene ninguna (no hace commit)."""
        if self.db.execute(select(Caja.id).where(Caja.empresa_id == empresa_id).limit(1)).first() is None:
            self.db.add(Caja(empresa_id=empresa_id, nombre=NOMBRE_CAJA_PRINCIPAL))

    def listar(self, empresa_id: uuid.UUID) -> list[CajaResponse]:
        filas = self.db.execute(
            select(Caja, ResolucionDian.id)
            .outerjoin(ResolucionDian, ResolucionDian.caja_id == Caja.id)
            .where(Caja.empresa_id == empresa_id)
            .order_by(Caja.creado)
        ).all()
        return [CajaResponse(id=c.id, nombre=c.nombre, resolucion_configurada=r is not None) for c, r in filas]

    def principal(self, empresa_id: uuid.UUID) -> Caja:
        """La caja donde se vende. Mientras haya una sola por empresa."""
        caja = self.db.execute(
            select(Caja).where(Caja.empresa_id == empresa_id).order_by(Caja.creado).limit(1)
        ).scalar_one_or_none()
        if caja is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Tu empresa no tiene una caja. Escríbenos para activarla.")
        return caja

    def obtener(self, empresa_id: uuid.UUID, caja_id: uuid.UUID) -> Caja:
        caja = self.db.execute(
            select(Caja).where(Caja.id == caja_id, Caja.empresa_id == empresa_id)
        ).scalar_one_or_none()
        if caja is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Caja no encontrada.")
        return caja
