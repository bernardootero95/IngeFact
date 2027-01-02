"""Como va el pago de una factura. Es aparte de su estado ante la DIAN: una
factura aceptada puede estar vencida, y una anulada sigue aceptada."""

from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel

from src.domain.factura import FORMA_PAGO_CREDITO, FacturaListItemResponse, FacturaResponse

EstadoPago = Literal["pagada", "abonada", "vigente", "vencida", "anulada", "sin_seguimiento"]
NOMBRES_ESTADO_PAGO: dict[str, str] = {
    "pagada": "Pagada",
    "abonada": "Abonada",
    "vigente": "Vigente",
    "vencida": "Vencida",
    "anulada": "Anulada",
    "sin_seguimiento": "Sin seguimiento",
}


class PagoFactura(BaseModel):
    estado: EstadoPago
    # Lo que debe por ella; None si no se le lleva la cuenta (contado, sin seguimiento).
    valor: float | None = None
    abonado: float | None = None
    saldo: float | None = None
    vencimiento: date | None = None


def estado_de_cuenta(estado_factura: str, saldo: Decimal, abonado: Decimal, vencimiento: date, hoy: date) -> EstadoPago:
    if estado_factura == "anulada":
        return "anulada"
    if saldo <= 0:
        return "pagada"
    if vencimiento < hoy:
        return "vencida"
    return "abonada" if abonado > 0 else "vigente"


def estado_sin_cuenta(estado_factura: str, forma_pago: str | None) -> EstadoPago | None:
    """None si todavia no es una venta: borrador o rechazada."""
    # Las de la caja a credito tienen su cuenta: aqui solo llegan las de contado.
    if estado_factura in ("borrador", "rechazada"):
        return None
    if estado_factura == "anulada":
        return "anulada"
    # Se envio a credito antes de activar el control: no se sabe si la pagaron.
    return "sin_seguimiento" if forma_pago == FORMA_PAGO_CREDITO else "pagada"


class FacturaConPagoResponse(FacturaResponse):
    # None = la empresa no controla el credito, o la factura no se ha emitido.
    pago: PagoFactura | None = None


class FacturaConPagoListItemResponse(FacturaListItemResponse):
    pago: PagoFactura | None = None
