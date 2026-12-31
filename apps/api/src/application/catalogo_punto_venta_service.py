import uuid

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from src.core.tiempo import hoy_colombia
from src.domain.punto_venta import BolsaCatalogoRequest, PlanPuntoVentaRequest, PlanPuntoVentaResponse
from src.infrastructure.db.models import BolsaCatalogo, PlanPuntoVenta, Suscripcion


class CatalogoPuntoVentaService:
    """Planes y bolsas que se pueden vender. No se borran: se desactivan, para
    que dejen de ofrecerse sin tocar a quien ya los compro."""

    def __init__(self, db: Session):
        self.db = db

    def listar_planes(self) -> list[PlanPuntoVentaResponse]:
        clientes = dict(
            self.db.execute(
                select(Suscripcion.plan_id, func.count())
                .where(
                    Suscripcion.estado == "activa",
                    Suscripcion.plan_id.is_not(None),
                    Suscripcion.fecha_fin >= hoy_colombia(),
                )
                .group_by(Suscripcion.plan_id)
            ).all()
        )
        planes = self.db.execute(select(PlanPuntoVenta).order_by(PlanPuntoVenta.precio_anual)).scalars()
        return [
            PlanPuntoVentaResponse.model_validate(plan).model_copy(update={"clientes": clientes.get(plan.id, 0)})
            for plan in planes
        ]

    def obtener_plan(self, plan_id: uuid.UUID) -> PlanPuntoVenta:
        return self._obtener(PlanPuntoVenta, plan_id, "El plan de Punto de venta no existe.")

    def crear_plan(self, data: PlanPuntoVentaRequest) -> PlanPuntoVenta:
        return self._guardar(PlanPuntoVenta(), data)

    def actualizar_plan(self, plan_id: uuid.UUID, data: PlanPuntoVentaRequest) -> PlanPuntoVenta:
        return self._guardar(self.obtener_plan(plan_id), data)

    def listar_bolsas(self) -> list[BolsaCatalogo]:
        return list(self.db.execute(select(BolsaCatalogo).order_by(BolsaCatalogo.cantidad)).scalars())

    def obtener_bolsa(self, bolsa_id: uuid.UUID) -> BolsaCatalogo:
        return self._obtener(BolsaCatalogo, bolsa_id, "La bolsa de documentos no existe.")

    def crear_bolsa(self, data: BolsaCatalogoRequest) -> BolsaCatalogo:
        return self._guardar(BolsaCatalogo(), data)

    def actualizar_bolsa(self, bolsa_id: uuid.UUID, data: BolsaCatalogoRequest) -> BolsaCatalogo:
        return self._guardar(self.obtener_bolsa(bolsa_id), data)

    def _obtener(self, modelo, id_: uuid.UUID, mensaje: str):
        fila = self.db.get(modelo, id_)
        if fila is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, mensaje)
        return fila

    def _guardar(self, fila, data):
        for campo, valor in data.model_dump().items():
            setattr(fila, campo, valor)
        self.db.add(fila)
        try:
            self.db.commit()
        except IntegrityError as exc:
            self.db.rollback()
            raise HTTPException(status.HTTP_409_CONFLICT, f"Ya existe uno con el nombre «{data.nombre}».") from exc
        self.db.refresh(fila)
        return fila
