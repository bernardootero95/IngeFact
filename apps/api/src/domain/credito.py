"""Ventas a credito: autorizacion por cliente, lo que debe y sus abonos."""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field, field_validator, model_validator

from src.core.tiempo import hoy_colombia
from src.domain.medio_pago import MedioPago

MAX_VALOR = Decimal("99999999999")
MAX_PLAZO_DIAS = 365
CERO = Decimal("0")
IDENTIFICACION_CONSUMIDOR_FINAL = "222222222222"

FiltroCredito = Literal["todos", "deben", "vencidos"]


def _centavos(valor: Decimal) -> Decimal:
    return round(valor, 2)


Dinero = Annotated[Decimal, Field(gt=0, le=MAX_VALOR, allow_inf_nan=False), AfterValidator(_centavos)]


class AutorizarCreditoRequest(BaseModel):
    activo: bool
    cupo: Dinero | None = None
    plazo_dias: int | None = Field(default=None, ge=1, le=MAX_PLAZO_DIAS)

    @model_validator(mode="after")
    def completo_si_se_autoriza(self) -> "AutorizarCreditoRequest":
        if self.activo and (not self.cupo or self.plazo_dias is None):
            raise ValueError("Escribe el cupo y el plazo del crédito.")
        return self


class AbonoRequest(BaseModel):
    # Lo genera quien llama: si se repite el envio, no se registra dos veces.
    id: uuid.UUID
    valor: Dinero
    medio: MedioPago
    fecha: date
    nota: str | None = Field(default=None, max_length=300)

    @field_validator("valor")
    @classmethod
    def al_menos_un_centavo(cls, v: Decimal) -> Decimal:
        if v <= 0:
            raise ValueError("El valor debe ser mayor a 0.")
        return v

    @field_validator("fecha")
    @classmethod
    def sin_fecha_futura(cls, v: date) -> date:
        if v > hoy_colombia():
            raise ValueError("La fecha no puede ser futura.")
        return v

    @field_validator("nota")
    @classmethod
    def nota_limpia(cls, v: str | None) -> str | None:
        return (v or "").strip() or None


class AnularAbonoRequest(BaseModel):
    motivo: str = Field(max_length=300)

    @field_validator("motivo")
    @classmethod
    def motivo_obligatorio(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Escribe por qué lo anulas.")
        return v


class CreditoClienteResponse(BaseModel):
    cliente_id: uuid.UUID
    nombre: str
    identificacion: str
    activo: bool
    cupo: float | None
    plazo_dias: int | None
    saldo: float
    vencido: float
    # Lo que aun se le puede vender a credito; None si no esta autorizado.
    disponible: float | None
    # Lo pagado de mas en facturas que despues tuvieron nota credito.
    a_favor: float
    proximo_vencimiento: date | None


class CreditosResponse(BaseModel):
    items: list[CreditoClienteResponse]
    total: int
    pagina: int
    por_pagina: int
    saldo: float
    vencido: float


class CuentaResponse(BaseModel):
    id: uuid.UUID
    # Sin factura: es una remision de la caja.
    factura_id: uuid.UUID | None
    venta_id: uuid.UUID | None
    numero: str | None
    fecha: date
    vencimiento: date
    valor: float
    abonado: float
    saldo: float
    dias_vencida: int


class AplicacionResponse(BaseModel):
    numero: str | None
    valor: float


class AbonoResponse(BaseModel):
    id: uuid.UUID
    fecha: date
    creado: datetime
    valor: float
    medio: str
    medio_nombre: str
    nota: str | None
    usuario: str | None
    aplicaciones: list[AplicacionResponse]
    anulado: datetime | None
    motivo_anulacion: str | None


class CreditoDetalleResponse(CreditoClienteResponse):
    cuentas: list[CuentaResponse]
    abonos: list[AbonoResponse]
