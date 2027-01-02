"""Medios de pago que se usan al cobrar y su codigo DIAN."""

from dataclasses import dataclass
from typing import Literal

MedioPago = Literal["efectivo", "tarjeta_debito", "tarjeta_credito", "transferencia", "nequi", "daviplata"]


@dataclass(frozen=True)
class Medio:
    nombre: str
    codigo_dian: str


MEDIOS_PAGO: dict[str, Medio] = {
    "efectivo": Medio("Efectivo", "10"),
    "tarjeta_debito": Medio("Tarjeta débito", "49"),
    "tarjeta_credito": Medio("Tarjeta crédito", "48"),
    "transferencia": Medio("Transferencia", "47"),
    "nequi": Medio("Nequi", "47"),
    "daviplata": Medio("Daviplata", "47"),
}
