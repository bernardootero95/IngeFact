"""Lo que una factura a credito le hace a la deuda del cliente. Solo aplica a
las empresas que activaron el control de credito (viene con Punto de venta); a
las demas no les cambia nada."""

import logging
import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.application.saldos_credito import SaldosCredito
from src.application.suscripcion_service import motivo_plan_no_vigente, obtener_suscripcion_activa
from src.domain.credito import CERO
from src.domain.factura import FORMA_PAGO_CREDITO
from src.domain.producto_suscripcion import PRODUCTO_PUNTO_VENTA
from src.infrastructure.db.models import Cliente, CuentaCobrar, Empresa, Factura

logger = logging.getLogger(__name__)


def formatear_pesos(valor) -> str:
    return f"${valor:,.0f}".replace(",", ".")


def controla_credito(db: Session, empresa_id: uuid.UUID) -> bool:
    """Con el plan vencido lo sigue viendo; sin el paquete, no."""
    return (
        db.get(Empresa, empresa_id).control_credito
        and obtener_suscripcion_activa(db, empresa_id, PRODUCTO_PUNTO_VENTA) is not None
    )


class CreditoFacturas:
    def __init__(self, db: Session):
        self.db = db

    def exigir_credito(self, factura: Factura) -> None:
        """Con Punto de venta vencido no se bloquea: la empresa ya no puede
        autorizar clientes y se quedaria sin poder facturar."""
        if not controla_credito(self.db, factura.empresa_id):
            return
        if motivo_plan_no_vigente(self.db, factura.empresa_id, PRODUCTO_PUNTO_VENTA) is None:
            self.exigir_cupo(factura.empresa_id, factura.cliente, factura.total)

    def exigir_cupo(self, empresa_id: uuid.UUID, cliente: Cliente, valor) -> None:
        if not cliente.credito_activo:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"{cliente.nombre} no tiene crédito autorizado. Autorízalo en Créditos o cobra de contado.",
            )
        disponible = max(cliente.credito_cupo - SaldosCredito(self.db).de_cliente(empresa_id, cliente.id).saldo, CERO)
        if valor > disponible:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"La venta supera el crédito de {cliente.nombre}: le quedan {formatear_pesos(disponible)} de "
                f"{formatear_pesos(cliente.credito_cupo)}.",
            )

    def al_enviar_factura(self, factura: Factura) -> None:
        """Nunca impide guardar lo que respondio la DIAN."""
        self.db.flush()
        try:
            with self.db.begin_nested():
                self._anotar(factura)
        except Exception:  # noqa: BLE001 -- ver el docstring.
            logger.exception("No se pudo anotar el credito de la factura %s", factura.id)

    def _anotar(self, factura: Factura) -> None:
        if factura.caja_id is not None:
            # La anoto la venta: puede haberse pagado una parte.
            return
        cuenta = self.db.execute(
            select(CuentaCobrar).where(CuentaCobrar.factura_id == factura.id)
        ).scalar_one_or_none()
        a_credito = factura.forma_pago == FORMA_PAGO_CREDITO and factura.total > 0
        if not a_credito:
            # Se rechazo a credito y se corrigio de contado.
            if cuenta is not None:
                self.db.delete(cuenta)
            return
        if cuenta is None:
            if not controla_credito(self.db, factura.empresa_id):
                return
            cuenta = CuentaCobrar(empresa_id=factura.empresa_id, factura_id=factura.id)
            self.db.add(cuenta)
        cuenta.cliente_id = factura.cliente_id
        cuenta.fecha = factura.fecha
        cuenta.vencimiento = factura.fecha_vencimiento or factura.fecha
        cuenta.valor = factura.total
